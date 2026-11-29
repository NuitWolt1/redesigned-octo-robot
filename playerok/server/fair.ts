import { createHash, createHmac, randomBytes } from 'node:crypto';
import { databaseRequest } from './supabase.js';

// Provably fair: результат = HMAC-SHA256(serverSeed, `${clientSeed}:${nonce}:${game}:${index}`).
// Хеш серверного сида показывается игроку заранее, сам сид раскрывается после смены сида.
export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
export const newSeedPair = () => { const seed = randomBytes(32).toString('hex'); return { seed, hash: sha256(seed), client: randomBytes(6).toString('hex') }; };

/** Число в [0, 1): первые 52 бита HMAC. Те же формулы использует проверка в приложении. */
export function fairFloat(serverSeed: string, clientSeed: string, nonce: number, game: string, index = 0): number {
  const h = createHmac('sha256', serverSeed).update(`${clientSeed}:${nonce}:${game}:${index}`).digest('hex');
  return parseInt(h.slice(0, 13), 16) / 2 ** 52;
}

export type Ticket = { serverSeed: string; hash: string; clientSeed: string; nonce: number };
export const publicTicket = (t: Ticket) => ({ hash: t.hash, clientSeed: t.clientSeed, nonce: t.nonce });

/** Атомарно берёт следующий nonce (создаёт пару сидов при первом обращении). */
export async function fairTake(telegramId: string): Promise<Ticket> {
  const p = newSeedPair();
  const rows = await databaseRequest<{ r_seed: string; r_hash: string; r_client: string; r_nonce: number }[]>('rpc/fair_take', new URLSearchParams(), 'POST', { p_telegram_id: telegramId, p_seed: p.seed, p_hash: p.hash, p_client: p.client });
  const r = rows[0];
  if (!r) throw new Error('Fair seed is unavailable.');
  return { serverSeed: r.r_seed, hash: r.r_hash, clientSeed: r.r_client, nonce: Number(r.r_nonce) };
}

export async function logGame(row: { telegram_id: string; game: 'upgrade' | 'crash' | 'contract'; win: boolean; stake_rub: number; payout_rub: number; detail: Record<string, unknown>; seed_hash: string; client_seed: string; nonce: number }): Promise<void> {
  try { await databaseRequest<unknown[]>('game_history', new URLSearchParams({ select: 'id' }), 'POST', row); }
  catch (error) { console.error('Game log failed:', error); }
}
