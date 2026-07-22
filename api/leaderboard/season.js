const { json, requireUser } = require('../../lib/api-lib');
const {
  TOP_N,
  SEASON_BOARD,
  currentSeasonId,
  currentSeasonEndsAt,
  loadSeasonBoard,
  findSeasonRank,
  finalizeSeasons,
  loadHallOfFame,
  loadSeasonNicknames,
} = require('../../lib/leaderboard-shared');

// 현재 주간 시즌 랭킹 + 내 순위 + 명예의 전당을 한 번에 반환한다.
// 호출 시점에 지난 시즌 확정(finalize)도 함께 수행 — cron 대체.
module.exports = async (req, res) => {
  if (req.method !== 'GET') return json(res, 405, { ok: false, error: 'method_not_allowed' });
  try {
    const user = await requireUser(req);
    if (!user) return json(res, 401, { ok: false, error: 'unauthorized' });

    const params = new URLSearchParams((req.url.split('?')[1]) || '');
    const limit = Math.min(TOP_N, Math.max(1, parseInt(params.get('limit'), 10) || 10));

    try { await finalizeSeasons(); } catch {}

    const seasonId = currentSeasonId();
    const [entries, me, hall, nicknames] = await Promise.all([
      loadSeasonBoard(seasonId, limit),
      findSeasonRank(seasonId, user.username),
      loadHallOfFame(),
      loadSeasonNicknames(seasonId).catch(() => ({})),
    ]);

    // 시즌 랭킹에만 닉네임을 얹는다. 명예의 전당(hall)은 아이디 그대로 노출.
    const withNickname = entries.map(entry => ({
      ...entry,
      nickname: typeof nicknames[entry.username] === 'string' ? nicknames[entry.username] : null,
    }));
    const myNickname = typeof nicknames[user.username] === 'string' ? nicknames[user.username] : null;

    return json(res, 200, {
      ok: true,
      board: SEASON_BOARD,
      seasonId,
      endsAt: currentSeasonEndsAt(),
      entries: withNickname,
      me,
      myNickname,
      hall,
    });
  } catch (err) {
    return json(res, 500, { ok: false, error: err.message, message: '시즌 랭킹 조회에 실패했습니다.' });
  }
};
