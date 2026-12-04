import { applyCorsHeaders, runImageThroughBackend, verifyPasscode } from '../lib/proxy-core.js';

export default async function handler(req, res) {
  applyCorsHeaders(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const auth = verifyPasscode(req);
  if (!auth.ok) return res.status(401).json({ error: auth.error });

  try {
    const result = await runImageThroughBackend(req.body);
    return res.status(200).json(result);
  } catch (err) {
    const code = err.statusCode || 500;
    return res.status(code).json({ error: err.message || '生圖代理內部錯誤' });
  }
}
