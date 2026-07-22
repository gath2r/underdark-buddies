const { enforceRateLimit, json, requireUser } = require('../../lib/api-lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method_not_allowed' });
  try {
    const user = await requireUser(req);
    if (!user) return json(res, 401, { ok: false, error: 'unauthorized' });
    req.rateLimitUser = user.username;
    await enforceRateLimit(req, { bucket: 'leaderboard_backfill', limit: 5, windowSec: 300, scope: 'user' });
    return json(res, 410, {
      ok: false,
      error: 'backfill_disabled',
      message: '보안 강화를 위해 로컬 최고기록 일괄 업로드는 종료되었습니다. 신규 런 기록만 자동 검증 후 반영됩니다.',
    });
  } catch (err) {
    const status = err.statusCode || 500;
    return json(res, status, { ok: false, error: err.message, message: err.userMessage || '기록 업로드에 실패했습니다.' });
  }
};
