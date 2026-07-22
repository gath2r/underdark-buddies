const { json, readBody, requireUser, userPath, writeJson } = require('../lib/api-lib');

module.exports = async (req, res) => {
  try {
    const user = await requireUser(req);
    if (!user) return json(res, 401, { ok: false, error: 'unauthorized' });

    if (req.method === 'GET') {
      return json(res, 200, { ok: true, save: user.save || null, updatedAt: user.updatedAt || null });
    }

    if (req.method === 'PUT') {
      const body = await readBody(req);
      if (!body || typeof body.save !== 'object' || !body.save) {
        return json(res, 400, { ok: false, error: 'bad_save', message: '저장 데이터가 올바르지 않습니다.' });
      }
      const nextUser = { ...user, save: body.save, updatedAt: new Date().toISOString() };
      await writeJson(userPath(user.username), nextUser);
      return json(res, 200, { ok: true, updatedAt: nextUser.updatedAt });
    }

    if (req.method === 'DELETE') {
      const nextUser = { ...user, save: null, updatedAt: new Date().toISOString() };
      await writeJson(userPath(user.username), nextUser);
      return json(res, 200, { ok: true, updatedAt: nextUser.updatedAt });
    }

    return json(res, 405, { ok: false, error: 'method_not_allowed' });
  } catch (err) {
    return json(res, 500, { ok: false, error: err.message, message: '클라우드 저장 처리에 실패했습니다.' });
  }
};
