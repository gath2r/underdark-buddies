const { json, readBody, requireUser } = require('../../lib/api-lib');
const {
  currentSeasonId,
  sanitizeNickname,
  setSeasonNickname,
  loadSeasonNicknames,
} = require('../../lib/leaderboard-shared');

// 현재 시즌 표시용 닉네임 조회(GET)/설정(POST). 빈 값으로 보내면 해제되어 아이디로 표시된다.
// 시즌이 바뀌면 자동으로 초기화(새 시즌 키)되며, 명예의 전당에는 적용되지 않는다.
module.exports = async (req, res) => {
  try {
    const user = await requireUser(req);
    if (!user) return json(res, 401, { ok: false, error: 'unauthorized' });

    const seasonId = currentSeasonId();

    if (req.method === 'GET') {
      const nicknames = await loadSeasonNicknames(seasonId);
      const nickname = typeof nicknames[user.username] === 'string' ? nicknames[user.username] : null;
      return json(res, 200, { ok: true, seasonId, nickname });
    }

    if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method_not_allowed' });

    const body = await readBody(req);
    const parsed = sanitizeNickname(body?.nickname);
    if (!parsed.ok) {
      return json(res, 400, {
        ok: false,
        error: parsed.error,
        message: '닉네임은 1~12자의 한글, 영문, 숫자, _, - 만 가능합니다.',
      });
    }

    const nickname = await setSeasonNickname(seasonId, user.username, parsed.nickname);
    return json(res, 200, {
      ok: true,
      seasonId,
      nickname,
      message: nickname
        ? `이번 시즌 닉네임을 '${nickname}'(으)로 설정했습니다.`
        : '닉네임을 해제했습니다. 아이디로 표시됩니다.',
    });
  } catch (err) {
    return json(res, 500, { ok: false, error: err.message, message: '닉네임 처리에 실패했습니다.' });
  }
};
