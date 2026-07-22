const { json } = require('../lib/api-lib');

module.exports = async (_req, res) => {
  const build = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_URL || 'dev';
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  return json(res, 200, { ok: true, build });
};
