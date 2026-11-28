import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getRates } from '../rates.js';

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
  const result = await getRates();
  if (!result) return res.status(503).json({ error: 'Rates are unavailable.' });
  return res.status(200).json({ ...result.rates, stale: result.stale, updatedAt: result.updatedAt });
}
