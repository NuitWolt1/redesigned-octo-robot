import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readRequestBody, verifyTelegramInitData } from '../admin.js';
import { escapeHtml, notify, notifyAdmins } from '../notify.js';
import { databaseIsConfigured, databaseRequest } from '../supabase.js';

type Market = { id: string; collection: string; gift_number: number; price_rub: number | string | null; seller_id: string | null };
type Bought = { id: string; serial: string; collection: string; gift_number: number };
type Stats = { balance: number | string; spent: number | string; purchases: number | string; frozen?: number | string };
const ERRORS: Record<string, [number, string]> = {
  gift_unavailable: [404, 'gift_unavailable'], own_gift: [400, 'own_gift'], insufficient_funds: [402, 'insufficient_funds'], price_changed: [409, 'price_changed']
};
const ID = /^[A-Za-z0-9_-]{1,120}$/;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed.' }); }
  if (!databaseIsConfigured()) return res.status(503).json({ error: 'Database is not configured.' });
  try {
    const body = readRequestBody(req.body);
    const user = verifyTelegramInitData(typeof body.initData === 'string' ? body.initData : '');
    if (!user) return res.status(403).json({ error: 'Open the Mini App inside Telegram.' });
    if (body.action !== 'buy') return res.status(400).json({ error: 'Unknown action.' });

    const giftId = String(body.giftId ?? '');
    const price = Math.round(Number(body.price) * 100) / 100;
    if (!ID.test(giftId) || !Number.isFinite(price) || price <= 0) return res.status(400).json({ error: 'Invalid request.' });

    const listing = (await databaseRequest<Market[]>('market_gifts', new URLSearchParams({ select: 'id,collection,gift_number,price_rub,seller_id', id: `eq.${giftId}` }), 'GET'))[0];
    if (!listing || listing.price_rub === null) return res.status(404).json({ error: 'gift_unavailable' });

    let bought: Bought;
    try {
      bought = await databaseRequest<Bought>('rpc/buy_market_gift', new URLSearchParams(), 'POST', { p_telegram_id: user.id, p_gift_id: giftId, p_price: price });
    } catch (error) {
      const known = error instanceof Error ? ERRORS[error.message] : undefined;
      if (known) return res.status(known[0]).json({ error: known[1] });
      throw error;
    }

    const stats = (await databaseRequest<Stats[]>('user_stats', new URLSearchParams({ select: 'balance,spent,purchases,frozen', telegram_id: `eq.${user.id}` }), 'GET'))[0];
    const title = `${escapeHtml(listing.collection)} #${listing.gift_number}`;
    void notify(user.id, `Покупка завершена: <b>${title}</b> за ${price} ₽. Подарок уже в разделе «Мои подарки».`);
    if (listing.seller_id) {
      const fee = Math.round(price * 0.05 * 100) / 100;
      const payout = Math.round((price - fee) * 100) / 100;
      void notify(listing.seller_id, `Ваш подарок продан: <b>${title}</b>.\nЦена: ${price} ₽\nКомиссия 5%: ${fee} ₽\nНа баланс зачислено: <b>+${payout} ₽</b>.`);
    }
    void notifyAdmins(`<b>Покупка на маркете</b>\nПокупатель: <code>${user.id}</code>\n${title} — ${price} ₽${listing.seller_id ? `\nПродавец: <code>${listing.seller_id}</code>` : ''}`);
    const managerId = (process.env.MANAGER_ID || '951457448').trim();
    const managerFee = Math.round(price * 0.05 * 100) / 100;
    void notify(managerId, listing.seller_id
      ? `Комиссия маркета: <b>+${managerFee} ₽</b> за продажу ${title}.`
      : `Продан админский NFT: <b>${title}</b>\nВыручка: +${price} ₽\nКомиссия 5%: +${managerFee} ₽\nВсего на баланс: <b>+${(price + managerFee).toFixed(2)} ₽</b>.`);
    return res.status(200).json({
      ok: true, gift: { id: bought.id, collection: bought.collection, number: bought.gift_number },
      stats: { balance: Number(stats?.balance ?? 0), spent: Number(stats?.spent ?? 0), purchases: Number(stats?.purchases ?? 0), frozen: Number(stats?.frozen ?? 0) }
    });
  } catch (error) {
    console.error('Buy API error:', error);
    return res.status(500).json({ error: 'Unexpected server error.' });
  }
}
