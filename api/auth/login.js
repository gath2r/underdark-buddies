const {
  assertCredentials,
  enforceRateLimit,
  hashPassword,
  json,
  normalizeUsername,
  readBody,
  readJson,
  signToken,
  timingSafeEqual,
  userPath,
} = require('../../lib/api-lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method_not_allowed' });
  try {
    const body = await readBody(req);
    const username = normalizeUsername(body.username);
    const password = String(body.password || '');
    await enforceRateLimit(req, { bucket: 'auth_login_ip', limit: 20, windowSec: 60, scope: 'ip' });
    req.rateLimitUsername = username;
    await enforceRateLimit(req, { bucket: 'auth_login_user', limit: 10, windowSec: 300, scope: 'user' });
    assertCredentials(username, password);

    const user = await readJson(userPath(username));
    if (!user) return json(res, 401, { ok: false, error: 'invalid_credentials', message: '아이디 또는 비밀번호가 틀렸습니다.' });

    const hashed = hashPassword(password, user.passwordSalt).hash;
    if (!timingSafeEqual(hashed, user.passwordHash)) {
      return json(res, 401, { ok: false, error: 'invalid_credentials', message: '아이디 또는 비밀번호가 틀렸습니다.' });
    }

    const token = signToken({ u: username, iat: Date.now() });
    return json(res, 200, { ok: true, username, token, save: user.save || null });
  } catch (err) {
    return json(res, 400, { ok: false, error: err.message, message: err.userMessage || '로그인에 실패했습니다.' });
  }
};
