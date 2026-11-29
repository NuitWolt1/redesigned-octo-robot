import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readRequestBody, verifyTelegramInitData } from '../admin.js';
import { newSeedPair } from '../fair.js';
import { databaseIsConfigured, databaseRequest } from '../supabase.js';

type Seed = { server_seed_hash: string; client_seed: string; nonce: number; created_at: string };
type Revealed = { server_seed: string; server_seed_hash: string; client_seed: string; games: number; revealed_at: string };
type Game = { id: string; game: string; win: boolean; stake_rub: number | string; payout_rub: number | string; detail: Record<string, unknown>; seed_hash: string | null; client_seed: string | null; nonce: number | null; created_at: string };

async function state(id: string) {
  const p = newSeedPair();
  await databaseRequest<unknown[]>('fair_seeds', new URLSearchParams({ select: 'telegram_id', on_conflict: 'telegram_id' }), 'POST', { telegram_id: id, server_seed: p.seed, server_seed_hash: p.hash, client_seed: p.client }, 'resolution=ignore-duplicates,return=representation');
  const [seed] = await databaseRequest<Seed[]>('fair_seeds', new URLSearchParams({ select: 'server_seed_hash,client_seed,nonce,created_at', telegram_id: `eq.${id}` }), 'GET');
  const revealed = await databaseRequest<Revealed[]>('fair_history', new URLSearchParams({ select: '*', telegram_id: `eq.${id}`, order: 'revealed_at.desc', limit: '20' }), 'GET');
  return {
    hash: seed.server_seed_hash, clientSeed: seed.client_seed, nonce: Number(seed.nonce), since: Date.parse(seed.created_at),
    revealed: revealed.map(r => ({ hash: r.server_seed_hash, serverSeed: r.server_seed, clientSeed: r.client_seed, games: r.games, at: Date.parse(r.revealed_at) }))
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed.' }); }
  if (!databaseIsConfigured()) return res.status(503).json({ error: 'Database is not configured.' });
  try {
    const body = readRequestBody(req.body);
    const user = verifyTelegramInitData(typeof body.initData === 'string' ? body.initData : '');
    if (!user) return res.status(403).json({ error: 'Open the Mini App inside Telegram.' });

    if (body.action === 'state') return res.status(200).json(await state(user.id));
    if (body.action === 'client_seed') {
      const seed = String(body.clientSeed ?? '').trim();
      if (!/^[A-Za-z0-9_-]{1,32}$/.test(seed)) return res.status(400).json({ error: 'invalid_seed' });
      await state(user.id);
      await databaseRequest<unknown[]>('fair_seeds', new URLSearchParams({ telegram_id: `eq.${user.id}`, select: 'telegram_id' }), 'PATCH', { client_seed: seed });
      return res.status(200).json(await state(user.id));
    }
    if (body.action === 'rotate') {
      await state(user.id);
      const p = newSeedPair();
      await databaseRequest<Revealed | null>('rpc/fair_rotate', new URLSearchParams(), 'POST', { p_telegram_id: user.id, p_seed: p.seed, p_hash: p.hash });
      return res.status(200).json(await state(user.id));
    }
    if (body.action === 'history') {
      const games = await databaseRequest<Game[]>('game_history', new URLSearchParams({ select: '*', telegram_id: `eq.${user.id}`, order: 'created_at.desc', limit: '30' }), 'GET');
      const revealed = await databaseRequest<Pick<Revealed, 'server_seed' | 'server_seed_hash'>[]>('fair_history', new URLSearchParams({ select: 'server_seed,server_seed_hash', telegram_id: `eq.${user.id}` }), 'GET');
      const seeds = new Map(revealed.map(r => [r.server_seed_hash, r.server_seed]));
      return res.status(200).json({ items: games.map(g => ({
        id: g.id, game: g.game, win: g.win, stake: Number(g.stake_rub), payout: Number(g.payout_rub), detail: g.detail, at: Date.parse(g.created_at),
        fair: g.seed_hash ? { hash: g.seed_hash, clientSeed: g.client_seed, nonce: g.nonce, serverSeed: seeds.get(g.seed_hash) ?? null } : null
      })) });
    }
    return res.status(400).json({ error: 'Unknown action.' });
  } catch (error) {
    console.error('Fair API error:', error);
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Unexpected server error.' });
  }
}
