const crypto = require('crypto');
const { Redis } = require('@upstash/redis');

// 5개 보드 정의. submit.js는 원본 런 사실만 받고, 어떤 보드를 어떻게 갱신할지는 서버가 판단한다.
const BOARDS = {
  floor10_time: { label: '10층 최단클리어 기록', metric: 'time', better: 'min' },
  endless_floor: { label: '무한모드 최고층', metric: 'floor', better: 'max' },
  hardcore_floor10_time: { label: '하드코어 10층 최단클리어 시간', metric: 'time', better: 'min' },
  hardcore_clears: { label: '하드코어 클리어 횟수', metric: 'count', better: 'max' },
  weakest_floor10_time: { label: '가장 약한 자 10층 클리어 최단시간', metric: 'time', better: 'min' },
};

const TOP_N = 100;
const MIN_FLOOR10_CLEAR_TIME_SEC = 60;
const MAX_ACTIVE_TIME_SEC = 3 * 3600;
const MIN_FLOOR = 1;
const MAX_FLOOR_NORMAL = 10;
const MAX_FLOOR_ENDLESS = 500;
const CHARID_RE = /^[a-z0-9_]{1,32}$/;
const RESULTS = new Set(['clear', 'death', 'giveup']);
const RUN_TICKET_TTL_SEC = 4 * 3600;
const RUN_TICKET_SKEW_SEC = 8;
const SEASON_CLEAR_TTL_SEC = 14 * 24 * 3600;
const MIN_FLOOR_ADVANCE_SEC = 5;
const MIN_CLEAR_FINISH_SEC = 12;

let redis = null;

function getRedis() {
  if (redis) return redis;
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    const err = new Error('missing_upstash_redis_env');
    err.userMessage = 'UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN 이 필요합니다.';
    throw err;
  }
  redis = Redis.fromEnv();
  return redis;
}

function boardKey(board) {
  return `underdark:leaderboard:${board}`;
}

// ===== 주간 시즌 (floor10_time 전용) =====
// 시즌 = 서비스 런칭 주를 시즌 1로 시작한다. ISO 주차(W28 등)는 유저에게 노출하지 않고,
// 시즌 보드만 S001/S002... 키로 분리해 "매주 기록 리셋"을 구현한다.
const SEASON_BOARD = 'floor10_time';
const SEASON_ID_RE = /^S\d{3}$/;
const HALL_OF_FAME_SEASONS = 52;
const FINALIZE_LOOKBACK = 4;
const WEEK_MS = 7 * 24 * 3600 * 1000;
const SEASON_ONE_START_MS = Date.UTC(2026, 6, 6); // 2026-07-06 Mon 00:00 UTC = 시즌 1 시작

function seasonNumber(date = new Date()) {
  const elapsed = Math.floor((date.getTime() - SEASON_ONE_START_MS) / WEEK_MS);
  return Math.max(1, elapsed + 1);
}

function seasonIdFromNumber(n) {
  return `S${String(Math.max(1, n)).padStart(3, '0')}`;
}

function legacyIsoWeekId(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function isoWeekId(date = new Date()) {
  return seasonIdFromNumber(seasonNumber(date));
}

function currentSeasonId(now = new Date()) {
  return seasonIdFromNumber(seasonNumber(now));
}

function seasonAliasIds(seasonId, now = new Date()) {
  const aliases = [seasonId];
  // 최근 핫픽스에서 현재 시즌 키가 ISO 주차(예: 2026-W28)에서 S001로 바뀌었다.
  // 배포가 기록을 지운 게 아니라 이전 키를 안 읽어서 사라진 것처럼 보였으므로,
  // 현재 시즌 조회만 레거시 ISO 키도 함께 읽어 기존 등록 기록을 보존 표시한다.
  if (seasonId === currentSeasonId(now)) aliases.push(legacyIsoWeekId(now));
  return Array.from(new Set(aliases));
}

// 현재 시즌 종료 시각(다음 시즌 시작)의 epoch ms
function currentSeasonEndsAt(now = new Date()) {
  return SEASON_ONE_START_MS + seasonNumber(now) * WEEK_MS;
}

function pastSeasonIds(count, now = new Date()) {
  const ids = [];
  const current = seasonNumber(now);
  for (let i = 1; i <= count; i++) {
    const n = current - i;
    if (n < 1) break;
    ids.push(seasonIdFromNumber(n));
  }
  return ids;
}

function seasonBoardKey(seasonId) {
  return `underdark:leaderboard:${SEASON_BOARD}:season:${seasonId}`;
}

function seasonWinnerKey(seasonId) {
  return `underdark:leaderboard:${SEASON_BOARD}:season:${seasonId}:winner`;
}


function runTicketKey(runToken) {
  return `underdark:leaderboard:run-ticket:${runToken}`;
}

function seasonClearKey(seasonId, username) {
  return `underdark:leaderboard:${SEASON_BOARD}:season:${seasonId}:clear:${username}`;
}


function minimumRunTimeSec(run, startFloor = 1) {
  const normalizedStartFloor = Math.max(1, normalizeNumber(startFloor) || 1);
  const floor = normalizeNumber(run?.floor) || normalizedStartFloor;
  const result = run?.result || 'death';
  let sec = Math.max(0, floor - normalizedStartFloor) * MIN_FLOOR_ADVANCE_SEC;
  if (result === 'clear') sec += MIN_CLEAR_FINISH_SEC;
  return Math.max(sec, result === 'clear' && floor >= 10 && !run?.endless ? MIN_FLOOR10_CLEAR_TIME_SEC : 0);
}


function validateRunStartPayload(body) {
  const b = body || {};
  if (typeof b.hardcore !== 'boolean') return { ok: false, error: 'bad_hardcore' };
  if (typeof b.endless !== 'boolean') return { ok: false, error: 'bad_endless' };
  if (typeof b.charId !== 'string' || !CHARID_RE.test(b.charId)) return { ok: false, error: 'bad_char_id' };
  const startFloor = normalizeNumber(b.startFloor) || 1;
  if (!Number.isInteger(startFloor) || startFloor < 1 || startFloor > 3) return { ok: false, error: 'bad_start_floor' };
  return { ok: true, data: { hardcore: b.hardcore, endless: b.endless, charId: b.charId, startFloor } };
}

async function issueRunTicket(username, data) {
  const client = getRedis();
  const issuedAt = Date.now();
  const startFloor = Math.max(1, normalizeNumber(data?.startFloor) || 1);
  const runToken = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(24).toString('base64url');
  await client.set(runTicketKey(runToken), {
    username,
    charId: data.charId,
    endless: !!data.endless,
    hardcore: !!data.hardcore,
    issuedAt,
    startFloor,
    maxFloor: startFloor,
  }, { ex: RUN_TICKET_TTL_SEC, nx: true });
  return { runToken, issuedAt, expiresInSec: RUN_TICKET_TTL_SEC, startFloor };
}


async function advanceRunTicket(username, runToken, floor) {
  if (!runToken || typeof runToken !== 'string') return { ok: false, error: 'missing_run_token' };
  const client = getRedis();
  const key = runTicketKey(runToken);
  const raw = await client.get(key);
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'bad_run_token' };
  if (raw.username !== username) return { ok: false, error: 'run_token_user_mismatch' };
  const nextFloor = Number(floor);
  if (!Number.isFinite(nextFloor) || nextFloor < 2 || nextFloor > MAX_FLOOR_ENDLESS) return { ok: false, error: 'bad_floor' };
  const currentMax = Number(raw.maxFloor || raw.startFloor || 1);
  if (nextFloor <= currentMax) return { ok: true, maxFloor: currentMax, replay: true };
  if (nextFloor > currentMax + 3) return { ok: false, error: 'floor_checkpoint_out_of_order' };
  const elapsedSec = (Date.now() - Number(raw.issuedAt || 0)) / 1000;
  const startFloor = Math.max(1, normalizeNumber(raw.startFloor) || 1);
  if (elapsedSec + RUN_TICKET_SKEW_SEC < minimumRunTimeSec({ floor: nextFloor, result: 'death', endless: !!raw.endless }, startFloor)) {
    return { ok: false, error: 'floor_checkpoint_too_fast' };
  }
  raw.maxFloor = nextFloor;
  await client.set(key, raw, { ex: RUN_TICKET_TTL_SEC, xx: true });
  return { ok: true, maxFloor: nextFloor, elapsedSec };
}

async function consumeRunTicket(username, runToken, run) {
  if (!runToken || typeof runToken !== 'string') return { ok: false, error: 'missing_run_token' };
  const client = getRedis();
  const key = runTicketKey(runToken);
  let raw = null;
  if (typeof client.getdel === 'function') raw = await client.getdel(key);
  else {
    raw = await client.get(key);
    if (raw) await client.del(key);
  }
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'bad_run_token' };
  if (raw.username !== username) return { ok: false, error: 'run_token_user_mismatch' };
  if (raw.charId !== run.charId) return { ok: false, error: 'run_token_char_mismatch' };
  if (!!raw.endless !== !!run.endless) return { ok: false, error: 'run_token_mode_mismatch' };
  if (!!raw.hardcore !== !!run.hardcore) return { ok: false, error: 'run_token_mode_mismatch' };
  const issuedAt = Number(raw.issuedAt || 0);
  if (!Number.isFinite(issuedAt) || issuedAt <= 0) return { ok: false, error: 'bad_run_token' };
  const elapsedSec = (Date.now() - issuedAt) / 1000;
  const startFloor = Math.max(1, normalizeNumber(raw.startFloor) || 1);
  const claimedMin = minimumRunTimeSec(run, startFloor);
  const maxFloor = Number(raw.maxFloor || startFloor);
  if (maxFloor < run.floor) return { ok: false, error: 'missing_floor_checkpoint' };
  if (elapsedSec + RUN_TICKET_SKEW_SEC < claimedMin) return { ok: false, error: 'run_too_fast_for_floor' };
  if (run.timeSec + RUN_TICKET_SKEW_SEC < claimedMin) return { ok: false, error: 'claimed_time_too_fast' };
  if (elapsedSec + RUN_TICKET_SKEW_SEC < run.timeSec) return { ok: false, error: 'run_time_ahead_of_server_clock' };
  return { ok: true, elapsedSec, issuedAt, maxFloor, startFloor };
}

async function recordSeasonClearCandidate(username, timeSec, seasonId = currentSeasonId()) {
  const client = getRedis();
  const key = seasonClearKey(seasonId, username);
  const before = normalizeNumber(await client.get(key));
  if (before != null && before <= timeSec) return before;
  await client.set(key, timeSec, { ex: SEASON_CLEAR_TTL_SEC });
  return timeSec;
}

async function getSeasonClearCandidate(username, seasonId = currentSeasonId()) {
  const client = getRedis();
  return normalizeNumber(await client.get(seasonClearKey(seasonId, username)));
}


// ===== 시즌 닉네임 =====
// 시즌 랭킹 표시용 닉네임. 시즌별로 따로 저장하고 시즌 중에는 언제든 수정 가능.
// 명예의 전당은 계정 아이디를 그대로 노출하므로 닉네임을 조회하지 않는다.
const NICKNAME_RE = /^[가-힣a-zA-Z0-9_-]{1,12}$/;
const NICKNAME_TTL_SEC = 60 * 24 * 3600; // 지난 시즌 닉네임은 표시처가 없어 60일 후 자동 소멸

function sanitizeNickname(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { ok: true, nickname: null }; // 빈 값 = 닉네임 해제(아이디로 표시)
  if (!NICKNAME_RE.test(trimmed)) return { ok: false, error: 'bad_nickname' };
  return { ok: true, nickname: trimmed };
}

function seasonNicknameKey(seasonId) {
  return `underdark:leaderboard:${SEASON_BOARD}:season:${seasonId}:nicknames`;
}

async function setSeasonNickname(seasonId, username, nickname) {
  const client = getRedis();
  const key = seasonNicknameKey(seasonId);
  if (nickname == null) {
    await client.hdel(key, username);
    return null;
  }
  await client.hset(key, { [username]: nickname });
  await client.expire(key, NICKNAME_TTL_SEC);
  return nickname;
}

async function loadSeasonNicknames(seasonId) {
  const client = getRedis();
  const map = await client.hgetall(seasonNicknameKey(seasonId));
  return map && typeof map === 'object' ? map : {};
}

// 시즌 보드는 floor10_time과 동일하게 "낮을수록 좋음" min 보드
async function upsertSeasonBoard(seasonId, username, timeSec) {
  const client = getRedis();
  const key = seasonBoardKey(seasonId);
  const before = normalizeNumber(await client.zscore(key, username));
  await client.zadd(key, { lt: true }, { score: timeSec, member: username });
  const after = normalizeNumber(await client.zscore(key, username));
  const updated = before == null || after !== before;
  return { updated, isBest: after === timeSec, value: after, seasonId };
}

async function loadSeasonBoard(seasonId, limit = TOP_N) {
  const client = getRedis();
  const byUser = new Map();
  for (const id of seasonAliasIds(seasonId)) {
    // withScores 한 번으로 멤버+점수를 같이 받는다 — 멤버별 ZSCORE는 Upstash REST에서
    // 요청 N개가 되어 시즌 조회가 수 초씩 걸리는 원인이었다.
    const flat = await client.zrange(seasonBoardKey(id), 0, Math.max(0, TOP_N - 1), { withScores: true });
    for (let i = 0; i + 1 < flat.length; i += 2) {
      const username = String(flat[i]);
      const value = normalizeNumber(flat[i + 1]);
      const prev = byUser.get(username);
      if (value != null && (prev == null || value < prev)) byUser.set(username, value);
    }
  }
  return Array.from(byUser.entries())
    .map(([username, value]) => ({ username, value }))
    .sort((a, b) => a.value - b.value || a.username.localeCompare(b.username))
    .slice(0, Math.max(0, limit));
}

async function findSeasonRank(seasonId, username) {
  const entries = await loadSeasonBoard(seasonId, TOP_N);
  const idx = entries.findIndex(entry => entry.username === username);
  if (idx < 0) return { value: null, rank: null };
  return { value: entries[idx].value, rank: idx + 1 };
}

// @upstash/redis는 set에 객체를 주면 JSON 직렬화하고 get/mget에서 자동 파싱하지만,
// 방어적으로 문자열도 처리한다.
function parseWinner(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(raw); } catch { return null; }
}

// cron 없이 list/me/submit/season 호출 시점에 지난 시즌 1위를 확정한다.
// SET NX라 중복 호출/동시 호출에도 idempotent. 최근 FINALIZE_LOOKBACK주까지 소급.
async function finalizeSeasons(now = new Date()) {
  const ids = pastSeasonIds(FINALIZE_LOOKBACK, now);
  if (!ids.length) return; // 시즌 1에는 지난 시즌이 없다 — 빈 MGET은 Upstash가 에러로 거부한다
  const client = getRedis();
  const winners = await client.mget(...ids.map(seasonWinnerKey));
  for (let i = 0; i < ids.length; i++) {
    if (parseWinner(winners[i])) continue;
    const key = seasonBoardKey(ids[i]);
    const top = await client.zrange(key, 0, 0);
    if (!top.length) continue;
    const username = top[0];
    const value = normalizeNumber(await client.zscore(key, username));
    await client.set(
      seasonWinnerKey(ids[i]),
      { seasonId: ids[i], username, value, finalizedAt: Date.now() },
      { nx: true },
    );
  }
}

// 명예의 전당: 최근 52개(1년) 시즌 우승 기록을 우승 횟수로 집계
async function loadHallOfFame(now = new Date()) {
  const ids = pastSeasonIds(HALL_OF_FAME_SEASONS, now);
  if (!ids.length) return []; // 시즌 1: 빈 MGET이 던진 에러가 season API 전체를 500으로 만들었다
  const client = getRedis();
  const raws = await client.mget(...ids.map(seasonWinnerKey));
  const byUser = new Map();
  for (let i = 0; i < ids.length; i++) {
    const winner = parseWinner(raws[i]);
    if (!winner || typeof winner.username !== 'string') continue;
    const entry = byUser.get(winner.username) || { username: winner.username, wins: 0, lastSeasonId: null, bestValue: null };
    entry.wins += 1;
    // ids는 최신 시즌부터 과거 순이라 첫 번째로 만난 시즌이 가장 최근 우승
    if (!entry.lastSeasonId) entry.lastSeasonId = winner.seasonId || ids[i];
    if (winner.value != null && (entry.bestValue == null || winner.value < entry.bestValue)) {
      entry.bestValue = normalizeNumber(winner.value);
    }
    byUser.set(winner.username, entry);
  }
  return Array.from(byUser.values()).sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    return (b.lastSeasonId || '').localeCompare(a.lastSeasonId || '');
  });
}

function normalizeNumber(value) {
  return value == null ? null : Number(value);
}

function validateRunPayload(body) {
  const b = body || {};
  if (!RESULTS.has(b.result)) return { ok: false, error: 'bad_result' };
  if (typeof b.hardcore !== 'boolean') return { ok: false, error: 'bad_hardcore' };
  if (typeof b.endless !== 'boolean') return { ok: false, error: 'bad_endless' };
  if (!Number.isInteger(b.floor)) return { ok: false, error: 'bad_floor' };
  if (b.endless) {
    if (b.floor < MIN_FLOOR || b.floor > MAX_FLOOR_ENDLESS) return { ok: false, error: 'floor_out_of_range' };
  } else {
    if (b.floor < MIN_FLOOR || b.floor > MAX_FLOOR_NORMAL) return { ok: false, error: 'floor_out_of_range' };
    if (b.result === 'clear' && b.floor !== 10) return { ok: false, error: 'clear_requires_floor_10' };
  }
  if (typeof b.timeSec !== 'number' || !Number.isFinite(b.timeSec) || b.timeSec < 0) {
    return { ok: false, error: 'bad_time' };
  }
  if (b.timeSec > MAX_ACTIVE_TIME_SEC) return { ok: false, error: 'time_out_of_range' };
  if (!b.endless && b.result === 'clear' && b.timeSec < MIN_FLOOR10_CLEAR_TIME_SEC) {
    return { ok: false, error: 'time_out_of_range' };
  }
  if (typeof b.charId !== 'string' || !CHARID_RE.test(b.charId)) return { ok: false, error: 'bad_char_id' };
  return {
    ok: true,
    data: {
      result: b.result,
      hardcore: b.hardcore,
      endless: b.endless,
      floor: b.floor,
      timeSec: b.timeSec,
      charId: b.charId,
      runToken: typeof b.runToken === 'string' ? b.runToken : '',
    },
  };
}

function deriveUpdates(run) {
  const updates = [];
  if (run.endless) {
    updates.push({ board: 'endless_floor', kind: 'best', value: run.floor });
  }
  if (run.result === 'clear' && !run.endless) {
    if (run.hardcore) {
      updates.push({ board: 'hardcore_floor10_time', kind: 'best', value: run.timeSec });
      updates.push({ board: 'hardcore_clears', kind: 'increment', value: 1 });
    } else {
      updates.push({ board: 'floor10_time', kind: 'best', value: run.timeSec });
    }
    if (run.charId === 'weakest_one') {
      updates.push({ board: 'weakest_floor10_time', kind: 'best', value: run.timeSec });
    }
  }
  return updates;
}

function validateRecordSnapshotPayload(body) {
  const records = body?.records;
  if (!records || typeof records !== 'object' || Array.isArray(records)) {
    return { ok: false, error: 'bad_records' };
  }

  const values = {
    bestEndless: Number(records.bestEndless || 0),
    bestTimeSec: Number(records.bestTimeSec || 0),
    hardcoreBestTimeSec: Number(records.hardcoreBestTimeSec || 0),
    seasonBestTimeSec: Number(records.seasonBestTimeSec || 0),
    seasonBestTimeSeasonId: typeof records.seasonBestTimeSeasonId === 'string' ? records.seasonBestTimeSeasonId : '',
    hardcoreClears: Number(records.hardcoreClears || 0),
    weakestClear: !!records.weakestClear,
    weakestClearTimeSec: Number(records.weakestClearTimeSec || 0),
  };

  if (!Number.isInteger(values.bestEndless) || values.bestEndless < 0 || values.bestEndless > MAX_FLOOR_ENDLESS) {
    return { ok: false, error: 'bad_best_endless' };
  }
  if (!Number.isFinite(values.bestTimeSec) || values.bestTimeSec < 0 || values.bestTimeSec > MAX_ACTIVE_TIME_SEC) {
    return { ok: false, error: 'bad_best_time' };
  }
  if (!Number.isFinite(values.hardcoreBestTimeSec) || values.hardcoreBestTimeSec < 0 || values.hardcoreBestTimeSec > MAX_ACTIVE_TIME_SEC) {
    return { ok: false, error: 'bad_hardcore_best_time' };
  }
  if (!Number.isFinite(values.seasonBestTimeSec) || values.seasonBestTimeSec < 0 || values.seasonBestTimeSec > MAX_ACTIVE_TIME_SEC) {
    return { ok: false, error: 'bad_season_best_time' };
  }
  if (values.seasonBestTimeSeasonId && !SEASON_ID_RE.test(values.seasonBestTimeSeasonId)) {
    return { ok: false, error: 'bad_season_best_time_season' };
  }
  if (!Number.isInteger(values.hardcoreClears) || values.hardcoreClears < 0 || values.hardcoreClears > 9999) {
    return { ok: false, error: 'bad_hardcore_clears' };
  }
  if (!Number.isFinite(values.weakestClearTimeSec) || values.weakestClearTimeSec < 0 || values.weakestClearTimeSec > MAX_ACTIVE_TIME_SEC) {
    return { ok: false, error: 'bad_weakest_time' };
  }
  if (values.bestTimeSec > 0 && values.bestTimeSec < MIN_FLOOR10_CLEAR_TIME_SEC) {
    return { ok: false, error: 'bad_best_time' };
  }
  if (values.hardcoreBestTimeSec > 0 && values.hardcoreBestTimeSec < MIN_FLOOR10_CLEAR_TIME_SEC) {
    return { ok: false, error: 'bad_hardcore_best_time' };
  }
  if (values.seasonBestTimeSec > 0 && values.seasonBestTimeSec < MIN_FLOOR10_CLEAR_TIME_SEC) {
    return { ok: false, error: 'bad_season_best_time' };
  }
  if (values.seasonBestTimeSec > 0 && !values.seasonBestTimeSeasonId) {
    return { ok: false, error: 'missing_season_best_time_season' };
  }
  if (values.weakestClearTimeSec > 0 && values.weakestClearTimeSec < MIN_FLOOR10_CLEAR_TIME_SEC) {
    return { ok: false, error: 'bad_weakest_time' };
  }
  if (values.weakestClear && values.weakestClearTimeSec <= 0) {
    return { ok: false, error: 'missing_weakest_time' };
  }

  return { ok: true, data: values };
}

function deriveRecordSnapshotUpdates(records) {
  const updates = [];
  if (records.bestTimeSec > 0) updates.push({ board: 'floor10_time', kind: 'best', value: records.bestTimeSec });
  if (records.bestEndless > 0) updates.push({ board: 'endless_floor', kind: 'best', value: records.bestEndless });
  if (records.hardcoreBestTimeSec > 0) updates.push({ board: 'hardcore_floor10_time', kind: 'best', value: records.hardcoreBestTimeSec });
  if (records.hardcoreClears > 0) updates.push({ board: 'hardcore_clears', kind: 'best', value: records.hardcoreClears });
  if (records.weakestClear && records.weakestClearTimeSec > 0) {
    updates.push({ board: 'weakest_floor10_time', kind: 'best', value: records.weakestClearTimeSec });
  }
  return updates;
}

async function loadBoard(board, limit = TOP_N) {
  const def = BOARDS[board];
  if (!def) throw new Error('bad_board');
  const client = getRedis();
  const members = await client.zrange(boardKey(board), 0, Math.max(0, limit - 1), def.better === 'max' ? { rev: true } : undefined);
  if (!members.length) return [];
  const scores = await Promise.all(members.map(member => client.zscore(boardKey(board), member)));
  return members.map((username, idx) => ({ username, value: normalizeNumber(scores[idx]) }));
}

async function upsertBoard(board, username, delta, kind) {
  const def = BOARDS[board];
  const client = getRedis();
  const key = boardKey(board);

  if (kind === 'increment') {
    const value = normalizeNumber(await client.zincrby(key, delta, username));
    return { updated: true, isBest: true, value };
  }

  const before = normalizeNumber(await client.zscore(key, username));
  const options = def.better === 'min' ? { lt: true } : { gt: true };
  await client.zadd(key, options, { score: delta, member: username });
  const after = normalizeNumber(await client.zscore(key, username));
  const updated = before == null || after !== before;
  return { updated, isBest: after === delta, value: after };
}

async function findRank(board, username) {
  const def = BOARDS[board];
  const client = getRedis();
  const key = boardKey(board);
  const value = normalizeNumber(await client.zscore(key, username));
  if (value == null) return { value: null, rank: null, achievedAt: null };
  const zeroBasedRank = def.better === 'max'
    ? await client.zrevrank(key, username)
    : await client.zrank(key, username);
  return { value, rank: zeroBasedRank == null ? null : zeroBasedRank + 1, achievedAt: null };
}

module.exports = {
  BOARDS,
  TOP_N,
  SEASON_BOARD,
  SEASON_ID_RE,
  validateRunPayload,
  validateRunStartPayload,
  validateRecordSnapshotPayload,
  deriveUpdates,
  deriveRecordSnapshotUpdates,
  loadBoard,
  upsertBoard,
  findRank,
  isoWeekId,
  currentSeasonId,
  currentSeasonEndsAt,
  pastSeasonIds,
  seasonBoardKey,
  seasonWinnerKey,
  sanitizeNickname,
  setSeasonNickname,
  loadSeasonNicknames,
  issueRunTicket,
  advanceRunTicket,
  consumeRunTicket,
  recordSeasonClearCandidate,
  getSeasonClearCandidate,
  upsertSeasonBoard,
  loadSeasonBoard,
  findSeasonRank,
  finalizeSeasons,
  loadHallOfFame,
};
