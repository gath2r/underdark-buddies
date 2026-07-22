const { json, requireUser } = require('../../lib/api-lib');
const {
  BOARDS,
  SEASON_BOARD,
  SEASON_ID_RE,
  currentSeasonId,
  findSeasonRank,
  finalizeSeasons,
  findRank,
} = require('../../lib/leaderboard-shared');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return json(res, 405, { ok: false, error: 'method_not_allowed' });
  try {
    const user = await requireUser(req);
    if (!user) return json(res, 401, { ok: false, error: 'unauthorized' });

    const params = new URLSearchParams((req.url.split('?')[1]) || '');
    const board = params.get('board');
    if (!BOARDS[board]) return json(res, 400, { ok: false, error: 'bad_board' });

    // season 파라미터가 있으면 주간 시즌 보드 기준 내 순위 (floor10_time 전용).
    const seasonParam = params.get('season');
    if (seasonParam) {
      if (board !== SEASON_BOARD) return json(res, 400, { ok: false, error: 'season_not_supported' });
      const seasonId = seasonParam === 'current' ? currentSeasonId() : seasonParam;
      if (!SEASON_ID_RE.test(seasonId)) return json(res, 400, { ok: false, error: 'bad_season' });
      try { await finalizeSeasons(); } catch {}
      const mine = await findSeasonRank(seasonId, user.username);
      return json(res, 200, { ok: true, board, seasonId, ...mine });
    }

    const mine = await findRank(board, user.username);
    return json(res, 200, { ok: true, board, ...mine });
  } catch (err) {
    return json(res, 500, { ok: false, error: err.message, message: '내 기록 조회에 실패했습니다.' });
  }
};
