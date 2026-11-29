import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readRequestBody, verifyTelegramInitData } from '../admin.js';
import { emo } from '../emoji.js';
import { fairFloat, fairTake, logGame, publicTicket } from '../fair.js';
import { resolveFloor } from '../marketfloors.js';
import { escapeHtml, notifyAdmins } from '../notify.js';
import { databaseIsConfigured, databaseRequest } from '../supabase.js';

type Gift = { id: string; telegram_id?: string; serial: string; collection: string; gift_number: number; model: string; backdrop: string; symbol: string; image: string; source: string; price_rub: number | string | null };
const UUID = /^[0-9a-f-]{36}$/i;
const EDGE = 0.95;            // 5% комиссии контракта
const MIN_POOL_SHARE = 0.4;   // нижняя граница цены награды от бюджета
const ERRORS: Record<string, [number, string]> = {
  bad_selection: [400, 'bad_selection'], gift_not_found: [404, 'gift_not_found'], gift_listed: [400, 'gift_listed'], target_not_found: [404, 'target_not_found'], no_floor: [400, 'no_floor'], price_changed: [409, 'price_changed']
};
const round2 = (n: number) => Math.round(n * 100) / 100;
const brief = (g: Gift) => ({ collection: g.collection, number: g.gift_number, model: g.model, backdrop: g.backdrop, symbol: g.symbol, image: g.image, source: g.source });

// Contract: 3–10 своих подарков по флору → один случайный подарок маркета с ценой от 40% до 100% бюджета (сумма флоров − 5%).
// Награда выбирается честным числом (provably fair) из пула, который игрок видит заранее.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed.' }); }
  if (!databaseIsConfigured()) return res.status(503).json({ error: 'Database is not configured.' });
  try {
    const body = readRequestBody(req.body);
    const user = verifyTelegramInitData(typeof body.initData === 'string' ? body.initData : '');
    if (!user) return res.status(403).json({ error: 'Open the Mini App inside Telegram.' });
    if (body.action !== 'play') return res.status(400).json({ error: 'Unknown action.' });

    const ids = [...new Set((Array.isArray(body.giftIds) ? body.giftIds : []).map(String))];
    if (ids.length < 3 || ids.length > 10 || ids.some(i => !UUID.test(i))) return res.status(400).json({ error: 'bad_selection' });
    const gifts = await databaseRequest<Gift[]>('user_gifts', new URLSearchParams({ select: '*', id: `in.(${ids.join(',')})`, telegram_id: `eq.${user.id}` }), 'GET');
    if (gifts.length !== ids.length) return res.status(404).json({ error: 'gift_not_found' });
    if (gifts.some(g => g.price_rub !== null)) return res.status(400).json({ error: 'gift_listed' });

    const byId = new Map(gifts.map(g => [g.id, g]));
    const ordered = ids.map(i => byId.get(i)!);
    const values: number[] = [];
    for (const g of ordered) {
      const floor = await resolveFloor(g.collection);
      if (floor.ok === false) { const err = (floor as { error: string }).error; return res.status(err === 'floor_unavailable' ? 503 : 400).json({ error: err }); }
      values.push(round2(floor.floor.rub));
    }
    const total = round2(values.reduce((a, b) => a + b, 0));
    const budget = round2(total * EDGE);
    const market = await databaseRequest<Gift[]>('market_gifts', new URLSearchParams({ select: '*', seller_id: 'is.null', price_rub: 'not.is.null', limit: '5000' }), 'GET');
    const pool = market.filter(g => Number(g.price_rub) <= budget && Number(g.price_rub) >= budget * MIN_POOL_SHARE).sort((a, b) => Number(a.price_rub) - Number(b.price_rub) || a.id.localeCompare(b.id));
    if (!pool.length) return res.status(400).json({ error: 'no_candidates' });

    const ticket = await fairTake(user.id);
    const index = Math.min(pool.length - 1, Math.floor(fairFloat(ticket.serverSeed, ticket.clientSeed, ticket.nonce, 'contract') * pool.length));
    const target = pool[index];
    const targetPrice = round2(Number(target.price_rub));
    try {
      await databaseRequest<unknown>('rpc/play_contract', new URLSearchParams(), 'POST', { p_telegram_id: user.id, p_gift_ids: ids, p_values: values, p_target_id: target.id, p_target_price: targetPrice });
    } catch (error) {
      const known = error instanceof Error ? ERRORS[error.message] : undefined;
      if (known) return res.status(known[0]).json({ error: known[1] });
      throw error;
    }
    await logGame({ telegram_id: user.id, game: 'contract', win: targetPrice >= total, stake_rub: total, payout_rub: targetPrice, detail: { gifts: ordered.map(g => `${g.collection} #${g.gift_number}`), target: `${target.collection} #${target.gift_number}`, budget, pool: pool.length, index }, seed_hash: ticket.hash, client_seed: ticket.clientSeed, nonce: ticket.nonce });
    await notifyAdmins(`${emo('🎁')} <b>Contract</b>\n${emo('👤')} <code>${user.id}</code>\nОтдал ${ids.length} NFT на ${total} ₽\nПолучил: ${escapeHtml(target.collection)} #${target.gift_number} (${targetPrice} ₽)`);
    return res.status(200).json({ total, budget, targetPrice, pool: { count: pool.length, min: Number(pool[0].price_rub), max: Number(pool[pool.length - 1].price_rub) }, index, target: brief(target), stakes: ordered.map(brief), fair: publicTicket(ticket) });
  } catch (error) {
    console.error('Contract API error:', error);
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Unexpected server error.' });
  }
}
