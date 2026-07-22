const { json, requireUser } = require('../../lib/api-lib');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return json(res, 405, { ok: false, error: 'method_not_allowed' });
  try {
    const user = await requireUser(req);
    if (!user) return json(res, 401, { ok: false, error: 'unauthorized' });
    return json(res, 200, { ok: true, username: user.username });
  } catch (err) {
    return json(res, 500, { ok: false, error: err.message, message: '세션 확인에 실패했습니다.' });
  }
};
