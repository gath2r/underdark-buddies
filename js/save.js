// ===== 저장 시스템 (localStorage) =====
const SAVE_KEY = 'underdark_buddies_v1';

// 무한 모드 하루 1회 골드 정산 판정용 로컬 날짜 키 (예: '2026-07-11')
function localDateKey() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

const SEASON_ONE_START_MS = Date.UTC(2026, 6, 6); // 2026-07-06 Mon 00:00 UTC = 시즌 1 시작
const SEASON_WEEK_MS = 7 * 24 * 3600 * 1000;

function currentLocalSeasonMeta(now = new Date()) {
  const elapsed = Math.floor((now.getTime() - SEASON_ONE_START_MS) / SEASON_WEEK_MS);
  const seasonNumber = Math.max(1, elapsed + 1);
  return {
    seasonNumber,
    seasonId: `S${String(seasonNumber).padStart(3, '0')}`,
    endsAt: SEASON_ONE_START_MS + seasonNumber * SEASON_WEEK_MS,
  };
}

function currentLocalSeasonId(now = new Date()) {
  return currentLocalSeasonMeta(now).seasonId;
}

function defaultCharState(charId) {
  const c = CHARACTERS[charId];
  const stats = {};
  for (const k of STAT_KEYS) stats[k] = { level: 1, cap: statCapForCharacter(c, k), transcended: false };
  return { id: charId, stats };
}

function defaultSave() {
  return {
    gold: 150,
    selected: 'tomi',
    owned: { tomi: defaultCharState('tomi'), weakest_one: defaultCharState('weakest_one') },
    relics: [],
    equippedRelics: [],       // 로비에서 장착한 유물 (최대 RELIC_MAX_EQUIP개) — 장착된 것만 효과 발동
    hardcoreCharClears: {},   // charId -> true. 해당 캐릭터로 하드코어 10층 클리어 달성 여부 (S유물 해금 조건 추적)
    season2Fragments: {},     // 시즌2 조각 id('1'~'10') -> 보유 개수. 하드코어 10층 클리어 시 캐릭터 무관 랜덤 1개 지급 (중복 보정 없음)
    consumables: {},          // id -> count
    transcendTokens: 0,
    tickets: 0,
    endlessUnlocked: false,
    endlessGoldClaimDate: '',  // 무한 모드 골드 보상을 마지막으로 수령한 로컬 날짜 (하루 1회 제한)
    records: {
      bestFloor: 0, bestEndless: 0, hardcoreBestFloor: 0,
      weakestClear: false, weakestClearTimeSec: 0,
      bestTimeSec: 0, hardcoreBestTimeSec: 0, hardcoreClears: 0,
      seasonBestTimeSec: 0, seasonBestTimeSeasonId: '',
      runs: 0
    },
    useConsumables: {},       // id -> bool (다음 런에 사용)
    lastUsedConsumables: {},  // id -> bool (직전 런에서 실제 소비한 소모품)
    autoUseConsumables: {},   // id -> bool (직전 사용한 소모품을 자동으로 다시 선택)
    settings: { musicEnabled: true }
  };
}

function normalizeConsumableFlags(map) {
  const next = {};
  if (!map || typeof map !== 'object') return next;
  for (const cd of CONSUMABLES) {
    if (typeof map[cd.id] === 'boolean') next[cd.id] = map[cd.id];
  }
  return next;
}

function primeAutoUseConsumables(save) {
  if (!save || typeof save !== 'object') return save;
  save.useConsumables ||= {};
  save.lastUsedConsumables ||= {};
  save.autoUseConsumables ||= {};
  for (const cd of CONSUMABLES) {
    const id = cd.id;
    if ((save.consumables[id] || 0) <= 0) {
      delete save.useConsumables[id];
      continue;
    }
    if (typeof save.useConsumables[id] === 'boolean') continue;
    if (save.autoUseConsumables[id] && save.lastUsedConsumables[id]) save.useConsumables[id] = true;
  }
  return save;
}

function normalizeSave(s) {
  const d = defaultSave();
  const next = (s && typeof s === 'object') ? (typeof structuredClone !== 'undefined' ? structuredClone(s) : JSON.parse(JSON.stringify(s))) : {};
  for (const k in d) if (!(k in next)) next[k] = d[k];
  for (const id in next.owned) {
    if (!CHARACTERS[id]) delete next.owned[id];
  }
  if (!next.owned.tomi) next.owned.tomi = defaultCharState('tomi');
  if (!next.owned.weakest_one) next.owned.weakest_one = defaultCharState('weakest_one');
  for (const id in next.owned) {
    const ch = CHARACTERS[id];
    const cs = next.owned[id];
    cs.stats ||= {};
    for (const k of STAT_KEYS) {
      if (!cs.stats[k]) cs.stats[k] = { level: 1, cap: statCapForCharacter(ch, k), transcended: false };
      if (typeof cs.stats[k].level !== 'number') cs.stats[k].level = 1;
      if (typeof cs.stats[k].transcended !== 'boolean') cs.stats[k].transcended = false;
      if (cs.stats[k].cap == null || k === 'speed') cs.stats[k].cap = cs.stats[k].transcended && k !== 'speed' ? TIER_CAP.S : statCapForCharacter(ch, k);
    }
  }
  if (!next.owned[next.selected]) next.selected = 'tomi';
  next.records ||= {};
  if (typeof next.records.hardcoreBestFloor !== 'number') next.records.hardcoreBestFloor = 0;
  if (typeof next.records.hardcoreBestTimeSec !== 'number') next.records.hardcoreBestTimeSec = 0;
  if (typeof next.records.hardcoreClears !== 'number') next.records.hardcoreClears = 0;
  if (typeof next.records.weakestClearTimeSec !== 'number') next.records.weakestClearTimeSec = 0;
  if (typeof next.records.seasonBestTimeSec !== 'number') next.records.seasonBestTimeSec = 0;
  if (typeof next.records.seasonBestTimeSeasonId !== 'string') next.records.seasonBestTimeSeasonId = '';
  // 구버전 로컬 bestTimeSec에는 달성 시즌 정보가 없으므로 시즌 업로드에는 쓰지 않는다.
  if (next.records.seasonBestTimeSeasonId !== currentLocalSeasonId()) next.records.seasonBestTimeSec = 0;
  next.settings ||= {};
  if (typeof next.settings.musicEnabled !== 'boolean') next.settings.musicEnabled = true;
  if (typeof next.endlessGoldClaimDate !== 'string') next.endlessGoldClaimDate = '';
  next.useConsumables = normalizeConsumableFlags(next.useConsumables);
  next.lastUsedConsumables = normalizeConsumableFlags(next.lastUsedConsumables);
  next.autoUseConsumables = normalizeConsumableFlags(next.autoUseConsumables);

  // 유물 개편 마이그레이션: 구 유물 ID를 신규 ID로 치환하고, 기존 보유자는 대응 전용 유물을 잃지 않게 복구한다.
  const RELIC_ID_MIGRATION = {
    mil_light: 'mil_lantern',
    run_shoes: 'leather_runners',
    ancient_runestone: 'taiga_sangun_roarstone',
    soulgold_urn: 'mori_greedsoul_bag',
    twisted_karma_clock: 'draco_batear_clock',
  };
  const hadEquipField = Array.isArray(s && s.equippedRelics);
  next.relics = Array.from(new Set(
    (Array.isArray(next.relics) ? next.relics : [])
      .map(id => RELIC_ID_MIGRATION[id] || id)
      .filter(id => RELICS.some(r => r.id === id))
  ));
  next.equippedRelics = Array.isArray(next.equippedRelics) ? next.equippedRelics.map(id => RELIC_ID_MIGRATION[id] || id) : [];

  // 캐릭터별 하드코어 클리어 기록이 있으면 대응 S유물을 항상 복구/지급한다.
  next.hardcoreCharClears = (next.hardcoreCharClears && typeof next.hardcoreCharClears === 'object') ? next.hardcoreCharClears : {};
  for (const cid in next.hardcoreCharClears) {
    if (!CHARACTERS[cid]) delete next.hardcoreCharClears[cid];
    else next.hardcoreCharClears[cid] = !!next.hardcoreCharClears[cid];
  }
  for (const cid in next.hardcoreCharClears) {
    if (!next.hardcoreCharClears[cid]) continue;
    const hcRelic = relicForHardcoreChar(cid);
    if (hcRelic && !next.relics.includes(hcRelic.id)) next.relics.push(hcRelic.id);
  }

  next.relics = Array.from(new Set(next.relics));
  next.equippedRelics = Array.from(new Set(next.equippedRelics.filter(id => next.relics.includes(id)))).slice(0, RELIC_MAX_EQUIP);
  // 구버전 세이브(장착 개념 없음)는 보유 유물을 최대치까지 자동 장착해 기존 효과를 보존한다.
  if (!hadEquipField && next.relics.length) next.equippedRelics = next.relics.slice(0, RELIC_MAX_EQUIP);

  // 시즌2 조각 마이그레이션/기본값: 정의된 조각 id(1~10)만 남기고, 개수는 0 이상 정수로 정규화
  const rawFragments = (next.season2Fragments && typeof next.season2Fragments === 'object') ? next.season2Fragments : {};
  next.season2Fragments = {};
  for (const f of SEASON2_FRAGMENTS) {
    const n = rawFragments[f.id];
    if (Number.isFinite(n) && n > 0) next.season2Fragments[f.id] = Math.floor(n);
  }

  return primeAutoUseConsumables(next);
}

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    return normalizeSave(JSON.parse(raw));
  } catch (e) { return defaultSave(); }
}

function hasLocalSave() {
  return localStorage.getItem(SAVE_KEY) != null;
}

// 앱인토스 네이티브 저장소 백업에서 복구 (기기 첫 실행 등 로컬 저장이 비어있을 때만).
async function hydrateFromToss() {
  if (!window.TossBridge?.isToss?.() || hasLocalSave()) return null;
  try {
    const raw = await window.TossBridge.loadSave(SAVE_KEY);
    return raw ? normalizeSave(JSON.parse(raw)) : null;
  } catch (e) { return null; }
}

function saveGame(s, options = {}) {
  const json = JSON.stringify(s);
  localStorage.setItem(SAVE_KEY, json);
  if (!options.skipRemote && window.Auth?.requestSync) window.Auth.requestSync(s);
  if (window.TossBridge?.saveDebounced) window.TossBridge.saveDebounced(SAVE_KEY, json);
}

// 훈련소 스탯 + 캐릭터 패시브 → 실제 전투 수치 변환
function computeStats(save, charId) {
  const cs = save.owned[charId];
  const ch = CHARACTERS[charId];
  const lv = k => cs.stats[k].level;
  const hasRelic = id => (save.equippedRelics || []).includes(id);
  const pt = ch.passive.type;
  const tierBaseBonus = { C: 0, B: 0.03, A: 0.06, S: 0.08, SPECIAL: 0 }[ch.capTier || ch.tier] || 0;
  const st = {
    maxHp: 18 + lv('hp') * 4,
    def: ((lv('def') - 1) * 0.6) * (pt === 'spike_armor' ? 1.15 : 1) + (pt === 'spike_armor' ? 0.8 : 0)
      + (hasRelic('gasi_iron_spine') ? 1 : 0) + (hasRelic('dochi_bristle_core') ? 1 : 0)
      + (hasRelic('amaltheia_aegis_shard') ? 2 : 0),
    // 밸런스 조정: 근접 기본 공격은 3점대로 낮추고, 원거리는 조준 난이도를 감안해 5점대 시작으로 상향
    atkMelee: 3.6 * (1 + (lv('atk_melee') - 1) * 0.13) * (hasRelic('rusty_pocketknife') ? 1.05 : 1)
      * (hasRelic('dondon_boar_totem') ? 1.10 : 1),
    atkRanged: 5.4 * (1 + (lv('atk_ranged') - 1) * 0.13) * (hasRelic('rusty_pocketknife') ? 1.05 : 1),
    goldMult: 1 + (lv('gold_find') - 1) * 0.03 + (pt === 'greedy' ? 0.35 : 0) + (hasRelic('pinko_gold_truffle') ? 0.20 : 0),
    karmaMult: (1 + (lv('xp_find') - 1) * 0.04) * (hasRelic('purifying_coin') ? 0.85 : 1) * (hasRelic('soot_charm') ? 0.95 : 1),   // 업보 충전 (구 경험치 획득)
    visionR: (4.6 + (lv('vision') - 1) * 0.12) * (pt === 'lumi_glow' ? (hasRelic('lumi_first_lantern') ? 0.92 : 0.82) : 1) * (hasRelic('void_blindfold') ? 0.7 : 1) * (hasRelic('cracked_monocle') ? 1.08 : 1),
    // 업보 시스템 기준 기본 시야각은 90°. 유물/드라코 패시브로 확장.
    visionAngle: (90 + (hasRelic('mil_lantern') ? 15 : 0) + (pt === 'dark_eyes' ? 30 : 0)) * (hasRelic('void_blindfold') ? 0.7 : 1) * Math.PI / 180,
    speed: 62 * (1 + (lv('speed') - 1) * 0.02) * (hasRelic('leather_runners') ? 1.08 : 1) * (pt === 'light_step' ? 1.10 : 1)
      * (hasRelic('tomi_mooncarrot_medal') ? 1.06 : 1),
    magnetR: 22 * (hasRelic('chipped_magnet') ? 1.25 : 1),
    dmgMult: 1 + (hasRelic('void_blindfold') ? 0.35 : 0),   // 맹인의 검은 안대: 모든 피해 증가
    affinity: ch.affinity,
    passive: pt,
    active: ch.active,
    karmaEase: pt === 'dark_eyes',                  // 드라코: 업보 시야 페널티 완화
    circularVision: pt === 'lumi_glow',             // 루미: 360도 시야
    reflect: (pt === 'spike_armor' ? 0.3 : 0) + (hasRelic('gasi_iron_spine') ? 0.15 : 0) + (hasRelic('dochi_bristle_core') ? 0.15 : 0) + (hasRelic('amaltheia_aegis_shard') ? 0.10 : 0),        // 접촉 피해 반사율
    chestChoices: (pt === 'cheek_pouch' ? 4 : 3) + (hasRelic('tori_ancestor_acorn') ? 1 : 0),     // 상자 선택지 수
    rerolls: (pt === 'recycle' ? 3 : 0) + (hasRelic('roni_junk_king_crown') ? 2 : 0)               // 판당 상자 리롤 횟수
  };
  if (ch.affinity === 'melee') {
    st.maxHp *= 1 + tierBaseBonus;
    st.def *= 1 + tierBaseBonus;
    st.atkMelee *= 1 + tierBaseBonus;
  } else if (ch.affinity === 'ranged') {
    st.atkRanged *= 1 + tierBaseBonus;
    st.visionR *= 1 + tierBaseBonus;
    st.speed *= 1 + tierBaseBonus * 0.5;
  }
  if (pt === 'greedy') st.maxHp = Math.round(st.maxHp * 0.8);
  if (hasRelic('taiga_sangun_roarstone')) st.maxHp = Math.round(st.maxHp * 0.9);
  if (hasRelic('patched_kneepad')) st.maxHp += 6;
  return st;
}
