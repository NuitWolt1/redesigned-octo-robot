import type { VercelRequest, VercelResponse } from '@vercel/node';
import { databaseIsConfigured, databaseRequest } from '../supabase.js';
import { refreshAllFloors } from '../marketfloors.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'Method not allowed.' }); }
  if (!databaseIsConfigured()) return res.status(503).json({ error: 'Database is not configured.' });
  try {
    const [market, mine] = await Promise.all([
      databaseRequest<{ collection: string }[]>('market_gifts', new URLSearchParams({ select: 'collection', limit: '5000' }), 'GET'),
      databaseRequest<{ collection: string }[]>('user_gifts', new URLSearchParams({ select: 'collection', limit: '5000' }), 'GET')
    ]);
    const floors = await refreshAllFloors([...market, ...mine].map(r => r.collection));
    const items: Record<string, { collection: string; rub: number; gram: number | null; source: string; updatedAt: number }> = {};
    for (const f of floors) items[f.key] = { collection: f.collection, rub: f.rub, gram: f.gram, source: f.source, updatedAt: f.updatedAt };
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=240');
    return res.status(200).json({ items, updatedAt: Date.now() });
  } catch (error) {
    console.error('Floors API error:', error);
    return res.status(500).json({ error: 'Floors are unavailable.' });
  }
}
