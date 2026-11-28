import type { VercelRequest, VercelResponse } from '@vercel/node';
import { isBotRequest, readRequestBody, verifyAdminInitData, verifyTelegramInitData } from '../admin.js';
import { emo } from '../emoji.js';
import { escapeHtml, notify, notifyAdmins } from '../notify.js';
import { getRates } from '../rates.js';
import { databaseIsConfigured, databaseRequest } from '../supabase.js';

type Row = { id: string; telegram_id: string; method: string; currency: string; amount: number | string; amount_rub: number | string; details: string; bank: string | null; status: string; created_at: string };
type Profile = { rub_card: string | null; rub_card_bank: string | null; rub_phone: string | null; rub_bank: string | null; ton_wallet: string | null };
const toItem = (r: Row, withDetails = false) => ({
  id: r.id, telegramId: r.telegram_id, method: r.method, currency: r.currency, amount: Number(r.amount), amountRub: Number(r.amount_rub),
  status: r.status, createdAt: Date.parse(r.created_at), ...(withDetails ? { details: r.details, bank: r.bank } : {})
});
const CURRENCIES: Record<string, string[]> = { card: ['RUB'], sbp: ['RUB'], ton: ['GRAM', 'USDT'] };
const DECIMALS: Record<string, number> = { RUB: 2, USDT: 2, GRAM: 3 };
const METHOD_RU: Record<string, string> = { card: 'Банковская карта', sbp: 'СБП', ton: 'TON-кошелёк' };
const amountText = (r: Row) => `${Number(r.amount)} ${r.currency === 'RUB' ? '₽' : r.currency}`;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed.' }); }
  if (!databaseIsConfigured()) return res.status(503).json({ error: 'Database is not configured.' });
  try {
    const body = readRequestBody(req.body);
    const initData = typeof body.initData === 'string' ? body.initData : '';
    const fromBot = isBotRequest(req.headers['x-bot-auth']);
    const list = (query: Record<string, string>) => databaseRequest<Row[]>('withdrawals', new URLSearchParams({ select: '*', ...query }), 'GET');

    if (body.action === 'create' || body.action === 'me') {
      const user = verifyTelegramInitData(initData);
      if (!user) return res.status(403).json({ error: 'Open the Mini App inside Telegram.' });
      if (body.action === 'me') return res.status(200).json({ items: (await list({ telegram_id: `eq.${user.id}`, order: 'created_at.desc', limit: '20' })).map(r => toItem(r)) });

      const method = String(body.method ?? ''), currency = String(body.currency ?? '');
      if (!CURRENCIES[method]?.includes(currency)) return res.status(400).json({ error: 'This currency is not available for the selected method.' });
      const d = 10 ** DECIMALS[currency];
      const amount = Math.floor(Number(body.amount) * d) / d;
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) return res.status(400).json({ error: 'Invalid amount.' });

      // Вывод строго по сохранённым реквизитам: значения из тела запроса не принимаются.
      const profile = (await databaseRequest<Profile[]>('user_profile', new URLSearchParams({ select: '*', telegram_id: `eq.${user.id}` }), 'GET'))[0];
      const details = method === 'card' ? profile?.rub_card : method === 'sbp' ? profile?.rub_phone : profile?.ton_wallet;
      const bank = method === 'card' ? profile?.rub_card_bank : method === 'sbp' ? profile?.rub_bank : null;
      if (!details || (method !== 'ton' && !bank)) return res.status(400).json({ error: 'no_details' });

      let amountRub = amount;
      if (currency !== 'RUB') {
        const rates = await getRates();
        if (!rates) return res.status(503).json({ error: 'Rates are unavailable. Try again later.' });
        amountRub = amount * (currency === 'GRAM' ? rates.rates.gram : rates.rates.usd);
      }
      amountRub = Math.ceil(amountRub * 100) / 100;
      if (amountRub < 1) return res.status(400).json({ error: 'Amount is too small.' });

      let created: Row;
      try {
        created = await databaseRequest<Row>('rpc/create_withdrawal', new URLSearchParams(), 'POST', { p_telegram_id: user.id, p_method: method, p_currency: currency, p_amount: amount, p_amount_rub: amountRub, p_details: details, p_bank: bank ?? null });
      } catch (error) {
        if (error instanceof Error && error.message === 'insufficient_funds') return res.status(400).json({ error: 'insufficient_funds' });
        throw error;
      }
      const markup = { inline_keyboard: [[{ text: '✅ Выплачено', callback_data: `wd:paid:${created.id}` }, { text: '❌ Отклонить', callback_data: `wd:rejected:${created.id}` }]] };
      await Promise.all([
        notifyAdmins(`💸 <b>Заявка на вывод</b> #${created.id.slice(0, 8)}\n${emo('👤')} <code>${user.id}</code>\nСпособ: ${METHOD_RU[method]}${bank ? ` · ${escapeHtml(bank)}` : ''}\nРеквизиты: <code>${escapeHtml(details)}</code>\nСумма: <b>${amountText(created)}</b> (заморожено ${amountRub} ₽)`, markup),
        notify(user.id, `${emo('✅')} Заявка на вывод создана: <b>${amountText(created)}</b>\nСумма заморожена до обработки администратором (до 48 часов).`)
      ]);
      const stats = (await databaseRequest<{ balance: number; frozen: number }[]>('user_stats', new URLSearchParams({ select: 'balance,frozen', telegram_id: `eq.${user.id}` }), 'GET'))[0];
      return res.status(200).json({ item: toItem(created), balance: Number(stats?.balance ?? 0), frozen: Number(stats?.frozen ?? 0) });
    }

    if (!fromBot && !verifyAdminInitData(initData)) return res.status(403).json({ error: 'Administrator access required.' });
    if (body.action === 'pending') return res.status(200).json({ items: (await list({ status: 'eq.pending', order: 'created_at.asc', limit: '30' })).map(r => toItem(r, true)) });
    if (body.action === 'resolve') {
      const id = String(body.id ?? ''), status = String(body.status ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(id) || !['paid', 'rejected'].includes(status)) return res.status(400).json({ error: 'Invalid request.' });
      let done: Row;
      try { done = await databaseRequest<Row>('rpc/resolve_withdrawal', new URLSearchParams(), 'POST', { p_id: id, p_status: status }); }
      catch (error) {
        if (error instanceof Error && ['already_resolved', 'not_found'].includes(error.message)) return res.status(409).json({ error: error.message });
        throw error;
      }
      await notify(done.telegram_id, status === 'paid' ? `${emo('✅')} Вывод выполнен: <b>${amountText(done)}</b>` : `❌ Заявка на вывод отклонена. ${Number(done.amount_rub)} ₽ возвращены на баланс.`);
      return res.status(200).json({ item: toItem(done, true) });
    }
    return res.status(400).json({ error: 'Unknown action.' });
  } catch (error) {
    console.error('Withdraw API error:', error);
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Unexpected server error.' });
  }
}
