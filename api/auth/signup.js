const {
  assertCredentials,
  enforceRateLimit,
  hashPassword,
  json,
  logSignupAudit,
  normalizeUsername,
  readBody,
  readJson,
  signToken,
  userPath,
  writeJson,
} = require('../../lib/api-lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method_not_allowed' });
  let username = 'unknown';
  try {
    const body = await readBody(req);
    username = normalizeUsername(body.username);
    const password = String(body.password || '');
    await enforceRateLimit(req, { bucket: 'auth_signup_ip', limit: 8, windowSec: 3600, scope: 'ip' });
    assertCredentials(username, password);

    const existing = await readJson(userPath(username));
    if (existing) {
      await logSignupAudit(req, { username, outcome: 'rejected', reason: 'duplicate_username' });
      return json(res, 409, { ok: false, error: 'duplicate_username', message: '이미 사용 중인 아이디입니다.' });
    }

    const { salt, hash } = hashPassword(password);
    const now = new Date().toISOString();
    const user = {
      username,
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: now,
      updatedAt: now,
      save: body.save && typeof body.save === 'object' ? body.save : null,
    };
    await writeJson(userPath(username), user);
    await logSignupAudit(req, { username, outcome: 'created' });
    const token = signToken({ u: username, iat: Date.now() });
    return json(res, 200, { ok: true, username, token, save: user.save });
  } catch (err) {
    try {
      await logSignupAudit(req, { username, outcome: 'rejected', reason: err.message || 'signup_failed' });
    } catch {}
    return json(res, 400, { ok: false, error: err.message, message: err.userMessage || '회원가입에 실패했습니다.' });
  }
};
