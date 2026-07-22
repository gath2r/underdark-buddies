const { enforceRateLimit, json, readBody, requireUser } = require('../../lib/api-lib');
const {
  advanceRunTicket,
  issueRunTicket,
  validateRunStartPayload,
  validateRunPayload,
  deriveUpdates,
  upsertBoard,
  finalizeSeasons,
  consumeRunTicket,
  recordSeasonClearCandidate,
  currentSeasonId,
} = require('../../lib/leaderboard-shared');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method_not_allowed' });
  try {
    const user = await requireUser(req);
    if (!user) return json(res, 401, { ok: false, error: 'unauthorized' });
    req.rateLimitUser = user.username;
    const body = await readBody(req);
    const action = body.action === 'checkpoint'
      ? 'checkpoint'
      : body.action === 'submit'
        ? 'submit'
        : 'start';
    if (action === 'checkpoint') {
      await enforceRateLimit(req, { bucket: 'leaderboard_checkpoint', limit: 120, windowSec: 60, scope: 'user' });
      const result = await advanceRunTicket(user.username, body.runToken, body.floor);
      if (!result.ok) {
        return json(res, 400, { ok: false, error: result.error, message: '층 진행 검증에 실패했습니다.' });
      }
      return json(res, 200, { ok: true, maxFloor: result.maxFloor, replay: !!result.replay });
    }
    if (action === 'submit') {
      await enforceRateLimit(req, { bucket: 'leaderboard_submit', limit: 30, windowSec: 60, scope: 'user' });
      const validation = validateRunPayload(body);
      if (!validation.ok) {
        return json(res, 400, { ok: false, error: validation.error, message: '기록 제출 데이터가 올바르지 않습니다.' });
      }
      const ticket = await consumeRunTicket(user.username, body.runToken, validation.data);
      if (!ticket.ok) {
        return json(res, 400, { ok: false, error: ticket.error, message: '검증되지 않은 런 기록은 랭킹에 반영할 수 없습니다.' });
      }

      const eligibleForBestBoards = !ticket.startFloor || ticket.startFloor <= 1;
      const updates = deriveUpdates(validation.data).filter(u => eligibleForBestBoards || u.kind === 'increment');
      const result = {};
      for (const u of updates) {
        result[u.board] = await upsertBoard(u.board, user.username, u.value, u.kind);
      }

      if (eligibleForBestBoards && validation.data.result === 'clear' && !validation.data.endless && !validation.data.hardcore) {
        await recordSeasonClearCandidate(user.username, validation.data.timeSec, currentSeasonId());
      }

      try { await finalizeSeasons(); } catch {}
      return json(res, 200, { ok: true, updated: result });
    }

    await enforceRateLimit(req, { bucket: 'leaderboard_run_start', limit: 40, windowSec: 60, scope: 'user' });
    const validation = validateRunStartPayload(body);
    if (!validation.ok) {
      return json(res, 400, { ok: false, error: validation.error, message: '런 시작 데이터가 올바르지 않습니다.' });
    }
    const ticket = await issueRunTicket(user.username, validation.data);
    return json(res, 200, { ok: true, runToken: ticket.runToken, issuedAt: ticket.issuedAt, expiresInSec: ticket.expiresInSec, startFloor: ticket.startFloor });
  } catch (err) {
    const status = err.statusCode || 500;
    return json(res, status, { ok: false, error: err.message, message: err.userMessage || '런 검증 처리에 실패했습니다.' });
  }
};
