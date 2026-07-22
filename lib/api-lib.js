const crypto = require('crypto');
const { Redis } = require('@upstash/redis');
const { get, put } = require('@vercel/blob');

const USERNAME_RE = /^[a-z0-9_-]{3,20}$/;
const PASSWORD_MIN = 4;
const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;

let redis = null;

function json(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 2_000_000) {
        reject(new Error('too_large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('bad_json'));
      }
    });
    req.on('error', reject);
  });
}

function normalizeUsername(value) {
  return String(value || '').trim().toLowerCase();
}

function assertCredentials(username, password) {
  if (!USERNAME_RE.test(username)) {
    const err = new Error('bad_username');
    err.userMessage = '아이디는 3~20자 영문 소문자, 숫자, _, - 만 가능합니다.';
    throw err;
  }
  if (typeof password !== 'string' || password.length < PASSWORD_MIN || password.length > 72) {
    const err = new Error('bad_password');
    err.userMessage = '비밀번호는 4~72자여야 합니다.';
    throw err;
  }
}

function userPath(username) {
  return `users/${username}.json`;
}

function leaderboardPath(board) {
  return `leaderboards/${board}.json`;
}

async function readJson(pathname) {
  const result = await get(pathname, { access: 'private' });
  if (!result || result.statusCode !== 200) return null;
  const text = await new Response(result.stream).text();
  return JSON.parse(text);
}

async function writeJson(pathname, value) {
  await put(pathname, JSON.stringify(value), {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json; charset=utf-8',
    cacheControlMaxAge: 0,
  });
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(password, salt, 120000, 32, 'sha256').toString('hex');
  return { salt, hash };
}

function timingSafeEqual(a, b) {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  if (aa.length != bb.length) return false;
  return crypto.timingSafeEqual(aa, bb);
}

function authSecret() {
  if (!process.env.AUTH_SECRET) throw new Error('missing_auth_secret');
  return process.env.AUTH_SECRET;
}

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

function signToken(payload) {
  const now = Date.now();
  const tokenPayload = {
    ...payload,
    iat: Number.isFinite(payload?.iat) ? payload.iat : now,
    exp: Number.isFinite(payload?.exp) ? payload.exp : now + SESSION_TTL_MS,
  };
  const body = b64url(JSON.stringify(tokenPayload));
  const sig = crypto.createHmac('sha256', authSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', authSecret()).update(body).digest('base64url');
  if (!timingSafeEqual(sig, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload || typeof payload.u !== 'string') return null;
    if (payload.exp && Number(payload.exp) < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function getBearerToken(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

async function requireUser(req) {
  const token = getBearerToken(req);
  const payload = verifyToken(token);
  if (!payload) return null;
  const user = await readJson(userPath(payload.u));
  if (!user) return null;
  return user;
}

function getRedisOptional() {
  if (redis) return redis;
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return null;
  redis = Redis.fromEnv();
  return redis;
}

function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket?.remoteAddress || 'unknown';
}

function hashValue(value) {
  return crypto.createHmac('sha256', authSecret()).update(String(value || '')).digest('hex');
}

function requestAuditMeta(req) {
  const ip = clientIp(req);
  const ua = String(req.headers['user-agent'] || '');
  const referer = String(req.headers.referer || req.headers.referrer || '');
  const origin = String(req.headers.origin || '');
  return {
    ipHash: hashValue(ip),
    ua,
    referer,
    origin,
  };
}

async function writeAuditJson(pathname, value) {
  await put(pathname, JSON.stringify(value), {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json; charset=utf-8',
    cacheControlMaxAge: 0,
  });
}

async function logSignupAudit(req, payload) {
  const now = new Date();
  const stamp = now.toISOString();
  const safeUser = normalizeUsername(payload?.username || 'unknown') || 'unknown';
  const nonce = crypto.randomBytes(4).toString('hex');
  const pathname = `audit/signup/${stamp.slice(0, 10)}/${stamp.replace(/[:.]/g, '-')}_${safeUser}_${nonce}.json`;
  await writeAuditJson(pathname, {
    at: stamp,
    kind: 'signup',
    username: safeUser,
    outcome: payload?.outcome || 'unknown',
    reason: payload?.reason || null,
    ...requestAuditMeta(req),
  });
}

async function enforceRateLimit(req, { bucket, limit, windowSec, scope = 'ip' }) {
  const client = getRedisOptional();
  if (!client) return { ok: true, skipped: true };
  const rawScope = scope === 'user'
    ? String(req.rateLimitUser || req.rateLimitUsername || '').trim() || clientIp(req)
    : clientIp(req);
  const key = `underdark:ratelimit:${bucket}:${rawScope}`;
  const count = await client.incr(key);
  if (count === 1) await client.expire(key, windowSec);
  if (count > limit) {
    const err = new Error('rate_limited');
    err.statusCode = 429;
    err.userMessage = '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.';
    throw err;
  }
  return { ok: true, count };
}

module.exports = {
  PASSWORD_MIN,
  assertCredentials,
  enforceRateLimit,
  getBearerToken,
  hashPassword,
  logSignupAudit,
  json,
  leaderboardPath,
  normalizeUsername,
  readBody,
  readJson,
  requireUser,
  signToken,
  timingSafeEqual,
  userPath,
  verifyToken,
  writeJson,
};
