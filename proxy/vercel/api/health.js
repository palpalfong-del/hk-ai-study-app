import { applyCorsHeaders, detectConfiguredBackends, verifyPasscode } from '../lib/proxy-core.js';

export default async function handler(req, res) {
  applyCorsHeaders(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method Not Allowed' });

  const auth = verifyPasscode(req);
  if (!auth.ok) return res.status(401).json({ ok: false, error: auth.error });

  const configuredBackends = detectConfiguredBackends();
  return res.status(200).json({
    ok: true,
    passcodeProtected: auth.protected,
    configuredBackends,
    region: process.env.VERCEL_REGION || 'sin1',
    timestamp: new Date().toISOString()
  });
}
