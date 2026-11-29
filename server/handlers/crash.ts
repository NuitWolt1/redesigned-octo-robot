import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readRequestBody, verifyTelegramInitData } from '../admin.js';
import { crashPointOf, multiplierAt } from '../crashmath.js';
import { fairFloat, fairTake, logGame } from '../fair.js';
import { databaseIsConfigured, databaseRequest } from '../supabase.js';

type Round = { id: string; telegram_id: string; bet: number | string; crash_point: number | string; status: string; multiplier: number | string | null; payout: number | string; seed_hash: string | null; client_seed: string | null; nonce: number | null; started_at: string };
const MIN_BET = 10;
const MAX_BET = Number(process.env.CRASH_MAX_BET) > 0 ? Number(process.env.CRASH_MAX_BET) : 10000;
const MAX_PAYOUT = 1_000_000;
const round2 = (n: number) => Math.round(n * 100) / 100;
const floor2 = (n: number) => Math.floor(n * 100 + 1e-9) / 100;

async function activeRound(userId: string): Promise<Round | undefined> {
  return (await databaseRequest<Round[]>('crash_rounds', new URLSearchParams({ select: '*', telegram_id: `eq.${userId}`, status: 'eq.active', limit: '1' }), 'GET'))[0];
}
async function balanceOf(userId: string): Promise<number> {
  const r = (await databaseRequest<{ balance: number | string }[]>('user_stats', new URLSearchParams({ select: 'balance', telegram_id: `eq.${userId}` }), 'GET'))[0];
  return Number(r?.balance ?? 0);
}
async function finish(r: Round, status: 'cashed' | 'crashed', multiplier: number, payout: number, extra: Record<string, unknown> = {}) {
  const done = await databaseRequest<Round>('rpc/crash_finish', new URLSearchParams(), 'POST', { p_round_id: r.id, p_telegram_id: r.telegram_id, p_status: status, p_mult: multiplier, p_payout: payout });
  await logGame({ telegram_id: r.telegram_id, game: 'crash', win: status === 'cashed', stake_rub: Number(r.bet), payout_rub: payout, detail: { multiplier, crashPoint: Number(r.crash_point), ...extra }, seed_hash: r.seed_hash ?? '', client_seed: r.client_seed ?? '', nonce: r.nonce ?? 0 });
  return done;
}
const summary = (r: Round, status: 'cashed' | 'crashed', multiplier: number, payout: number) => ({
  status, multiplier, payout, bet: Number(r.bet), crashPoint: Number(r.crash_point), fair: { hash: r.seed_hash, clientSeed: r.client_seed, nonce: r.nonce }
});
const limits = { min: MIN_BET, max: MAX_BET, growth: 0.07 };

// Crash: ставка с баланса, множитель растёт по серверному времени. Точка краха задаётся честным числом заранее и скрыта до конца раунда.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed.' }); }
  if (!databaseIsConfigured()) return res.status(503).json({ error: 'Database is not configured.' });
  try {
    const body = readRequestBody(req.body);
    const user = verifyTelegramInitData(typeof body.initData === 'string' ? body.initData : '');
    if (!user) return res.status(403).json({ error: 'Open the Mini App inside Telegram.' });

    if (body.action === 'state') {
      const r = await activeRound(user.id);
      if (!r) return res.status(200).json({ active: null, balance: await balanceOf(user.id), limits });
      if (multiplierAt(Date.now() - Date.parse(r.started_at)) >= Number(r.crash_point)) {
        await finish(r, 'crashed', Number(r.crash_point), 0);
        return res.status(200).json({ active: null, finished: summary(r, 'crashed', Number(r.crash_point), 0), balance: await balanceOf(user.id), limits });
      }
      return res.status(200).json({ active: { id: r.id, bet: Number(r.bet), startedAt: Date.parse(r.started_at), serverNow: Date.now() }, balance: await balanceOf(user.id), limits });
    }

    if (body.action === 'bet') {
      const bet = round2(Number(body.bet));
      if (!Number.isFinite(bet) || bet < MIN_BET || bet > MAX_BET) return res.status(400).json({ error: 'invalid_bet' });
      const auto = body.auto === undefined || body.auto === null || body.auto === '' ? null : round2(Number(body.auto));
      if (auto !== null && (!Number.isFinite(auto) || auto < 1.01 || auto > 1000)) return res.status(400).json({ error: 'invalid_auto' });

      const stale = await activeRound(user.id);
      if (stale) {
        if (multiplierAt(Date.now() - Date.parse(stale.started_at)) >= Number(stale.crash_point)) await finish(stale, 'crashed', Number(stale.crash_point), 0);
        else return res.status(409).json({ error: 'round_active' });
      }
      const ticket = await fairTake(user.id);
      const crash = crashPointOf(fairFloat(ticket.serverSeed, ticket.clientSeed, ticket.nonce, 'crash'));
      let round: Round;
      try {
        round = await databaseRequest<Round>('rpc/crash_bet', new URLSearchParams(), 'POST', { p_telegram_id: user.id, p_bet: bet, p_crash: crash, p_hash: ticket.hash, p_client: ticket.clientSeed, p_nonce: ticket.nonce });
      } catch (error) {
        if (error instanceof Error && error.message === 'insufficient_funds') return res.status(402).json({ error: 'insufficient_funds' });
        throw error;
      }
      if (auto !== null) {
        const win = crash >= auto;
        const payout = win ? Math.min(MAX_PAYOUT, floor2(bet * auto)) : 0;
        await finish(round, win ? 'cashed' : 'crashed', win ? auto : crash, payout, { auto });
        return res.status(200).json({ finished: summary(round, win ? 'cashed' : 'crashed', win ? auto : crash, payout), balance: await balanceOf(user.id) });
      }
      return res.status(200).json({ active: { id: round.id, bet, startedAt: Date.parse(round.started_at), serverNow: Date.now() }, balance: await balanceOf(user.id), limits });
    }

    if (body.action === 'cashout') {
      const id = String(body.roundId ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'Invalid request.' });
      const r = (await databaseRequest<Round[]>('crash_rounds', new URLSearchParams({ select: '*', id: `eq.${id}`, telegram_id: `eq.${user.id}` }), 'GET'))[0];
      if (!r) return res.status(404).json({ error: 'not_found' });
      if (r.status !== 'active') return res.status(409).json({ error: 'round_closed' });
      const crash = Number(r.crash_point);
      const m = multiplierAt(Date.now() - Date.parse(r.started_at));
      try {
        if (m >= crash) { await finish(r, 'crashed', crash, 0); return res.status(200).json({ finished: summary(r, 'crashed', crash, 0), balance: await balanceOf(user.id) }); }
        const payout = Math.min(MAX_PAYOUT, floor2(Number(r.bet) * m));
        await finish(r, 'cashed', m, payout);
        return res.status(200).json({ finished: summary(r, 'cashed', m, payout), balance: await balanceOf(user.id) });
      } catch (error) {
        if (error instanceof Error && error.message === 'round_closed') return res.status(409).json({ error: 'round_closed' });
        throw error;
      }
    }
    return res.status(400).json({ error: 'Unknown action.' });
  } catch (error) {
    console.error('Crash API error:', error);
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Unexpected server error.' });
  }
}
