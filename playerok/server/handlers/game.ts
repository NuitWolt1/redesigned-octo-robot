import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readRequestBody, verifyTelegramInitData } from '../admin.js';
import { emo } from '../emoji.js';
import { escapeHtml, notifyAdmins } from '../notify.js';
import { databaseIsConfigured, databaseRequest } from '../supabase.js';
import { resolveFloor } from '../marketfloors.js';
import { fairFloat, fairTake, logGame, publicTicket } from '../fair.js';

type Gift = { id: string; telegram_id?: string; serial: string; collection: string; gift_number: number; model: string; backdrop: string; symbol: string; image: string; source: string; price_rub: number | string | null; seller_id?: string | null };
type Game = { id: string; win: boolean; chance: number | string; roll: number | string };
const UUID = /^[0-9a-f-]{36}$/i;
const ERRORS: Record<string, [number, string]> = {
  gift_not_found: [404, 'gift_not_found'], gift_listed: [400, 'gift_listed'], target_not_found: [404, 'target_not_found'], no_floor: [400, 'no_floor'], floor_unavailable: [503, 'floor_unavailable'], price_changed: [409, 'price_changed']
};
const round2 = (n: number) => Math.round(n * 100) / 100;
const brief = (g: Gift) => ({ collection: g.collection, number: g.gift_number, model: g.model, backdrop: g.backdrop, symbol: g.symbol, image: g.image, source: g.source });

// Upgrade: цена своего NFT = флор его коллекции (минимальная цена в маркете), шанс = флор / цена выбранного NFT.
// Бросок делается только на сервере (crypto.randomInt), результат применяется одной транзакцией в SQL.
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

    const giftId = String(body.giftId ?? ''), targetId = String(body.targetId ?? '');
    if (!UUID.test(giftId) || !/^[A-Za-z0-9_-]{1,120}$/.test(targetId)) return res.status(400).json({ error: 'Invalid request.' });
    const gift = (await databaseRequest<Gift[]>('user_gifts', new URLSearchParams({ select: '*', id: `eq.${giftId}` }), 'GET'))[0];
    if (!gift || gift.telegram_id !== user.id) return res.status(404).json({ error: 'gift_not_found' });
    if (gift.price_rub !== null) return res.status(400).json({ error: 'gift_listed' });
    const target = (await databaseRequest<Gift[]>('market_gifts', new URLSearchParams({ select: '*', id: `eq.${targetId}`, seller_id: 'is.null', price_rub: 'not.is.null' }), 'GET'))[0];
    if (!target) return res.status(404).json({ error: 'target_not_found' });

    const floor = await resolveFloor(gift.collection);
    if (floor.ok === false) { const err = (floor as { error: string }).error; return res.status(err === 'floor_unavailable' ? 503 : 400).json({ error: err }); }
    const value = round2(floor.floor.rub);
    const targetPrice = round2(Number(target.price_rub));
    if (!(targetPrice > value)) return res.status(400).json({ error: 'target_too_cheap' });
    let chance = Math.floor((value / targetPrice) * 10000) / 100; // проценты, округление в пользу маркета
    if (chance < 1) return res.status(400).json({ error: 'chance_too_low' });
    chance = Math.min(chance, 95);
    // Provably fair: roll = floor(f × 1e7) / 1e5, где f = HMAC-SHA256(serverSeed, clientSeed:nonce:upgrade:0)
    const ticket = await fairTake(user.id);
    const roll = Math.floor(fairFloat(ticket.serverSeed, ticket.clientSeed, ticket.nonce, 'upgrade') * 10_000_000) / 100_000; // 0 … 99.99999
    const win = roll < chance;

    let game: Game;
    try {
      game = await databaseRequest<Game>('rpc/play_upgrade', new URLSearchParams(), 'POST', { p_telegram_id: user.id, p_gift_id: giftId, p_target_id: targetId, p_value: value, p_target_price: targetPrice, p_chance: chance, p_roll: roll, p_win: win });
    } catch (error) {
      const known = error instanceof Error ? ERRORS[error.message] : undefined;
      if (known) return res.status(known[0]).json({ error: known[1] });
      throw error;
    }
    await logGame({ telegram_id: user.id, game: 'upgrade', win, stake_rub: value, payout_rub: win ? targetPrice : 0, detail: { stake: `${gift.collection} #${gift.gift_number}`, target: `${target.collection} #${target.gift_number}`, chance, roll }, seed_hash: ticket.hash, client_seed: ticket.clientSeed, nonce: ticket.nonce });
    if (win) await notifyAdmins(`${emo('🎁')} <b>Upgrade: выигрыш</b>\n${emo('👤')} <code>${user.id}</code>\nСтавка: ${escapeHtml(gift.collection)} #${gift.gift_number} (${value} ₽)\nПолучил: ${escapeHtml(target.collection)} #${target.gift_number} (${targetPrice} ₽)\nШанс: ${chance}% · выпало ${roll.toFixed(2)}`);
    return res.status(200).json({ win, roll, chance, value, targetPrice, floorSource: floor.floor.source, gameId: game.id, fair: publicTicket(ticket), stake: brief(gift), target: brief(target) });
  } catch (error) {
    console.error('Game API error:', error);
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Unexpected server error.' });
  }
}
