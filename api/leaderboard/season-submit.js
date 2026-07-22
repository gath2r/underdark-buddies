const { enforceRateLimit, json, requireUser } = require('../../lib/api-lib');
const {
  currentSeasonId,
  upsertSeasonBoard,
  finalizeSeasons,
  getSeasonClearCandidate,
} = require('../../lib/leaderboard-shared');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method_not_allowed' });

  try {
    const user = await requireUser(req);
    if (!user) return json(res, 401, { ok: false, error: 'unauthorized' });
    req.rateLimitUser = user.username;
    await enforceRateLimit(req, { bucket: 'leaderboard_season_submit', limit: 20, windowSec: 60, scope: 'user' });

    const seasonId = currentSeasonId();
    const timeSec = await getSeasonClearCandidate(user.username, seasonId);
    if (!timeSec || timeSec <= 0) {
      return json(res, 200, { ok: true, uploaded: false, message: '현재 시즌에 서버에서 검증된 10층 클리어 기록이 없습니다.' });
    }

    const season = await upsertSeasonBoard(seasonId, user.username, timeSec);
    try { await finalizeSeasons(); } catch {}

    return json(res, 200, {
      ok: true,
      uploaded: true,
      seasonId,
      season,
      message: season.updated
        ? `현재 시즌 ${seasonId}에 검증된 10층 기록을 업로드했습니다.`
        : `현재 시즌 ${seasonId}에는 이미 더 좋은 검증 기록이 등록되어 있습니다.`,
    });
  } catch (err) {
    const status = err.statusCode || 500;
    return json(res, status, { ok: false, error: err.message, message: err.userMessage || '시즌 기록 업로드에 실패했습니다.' });
  }
};
