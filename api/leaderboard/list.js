const { json, requireUser } = require('../../lib/api-lib');
const {
  BOARDS,
  TOP_N,
  SEASON_BOARD,
  SEASON_ID_RE,
  currentSeasonId,
  loadSeasonBoard,
  finalizeSeasons,
  loadBoard,
} = require('../../lib/leaderboard-shared');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return json(res, 405, { ok: false, error: 'method_not_allowed' });
  try {
    const user = await requireUser(req);
    if (!user) return json(res, 401, { ok: false, error: 'unauthorized' });

    const params = new URLSearchParams((req.url.split('?')[1]) || '');
    const board = params.get('board');
    if (!BOARDS[board]) return json(res, 400, { ok: false, error: 'bad_board' });

    const limit = Math.min(TOP_N, Math.max(1, parseInt(params.get('limit'), 10) || 10));

    // season 파라미터가 있으면 주간 시즌 보드에서 조회 (floor10_time 전용).
    // 파라미터 없는 기존 호출은 전과 동일하게 통산 보드를 반환한다.
    const seasonParam = params.get('season');
    if (seasonParam) {
      if (board !== SEASON_BOARD) return json(res, 400, { ok: false, error: 'season_not_supported' });
      const seasonId = seasonParam === 'current' ? currentSeasonId() : seasonParam;
      if (!SEASON_ID_RE.test(seasonId)) return json(res, 400, { ok: false, error: 'bad_season' });
      try { await finalizeSeasons(); } catch {}
      const list = await loadSeasonBoard(seasonId, limit);
      return json(res, 200, { ok: true, board, seasonId, entries: list });
    }

    const list = await loadBoard(board, limit);
    return json(res, 200, { ok: true, board, entries: list });
  } catch (err) {
    return json(res, 500, { ok: false, error: err.message, message: '리더보드 조회에 실패했습니다.' });
  }
};
