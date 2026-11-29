import type { VercelRequest, VercelResponse } from '@vercel/node';
import { isBotRequest, readRequestBody } from '../server/admin.js';
import { isBlocked } from '../server/ban.js';
import adminCheck from '../server/handlers/admin-check.js';
import adminStats from '../server/handlers/admin-stats.js';
import ban from '../server/handlers/ban.js';
import buy from '../server/handlers/buy.js';
import contract from '../server/handlers/contract.js';
import crash from '../server/handlers/crash.js';
import device from '../server/handlers/device.js';
import fair from '../server/handlers/fair.js';
import floors from '../server/handlers/floors.js';
import game from '../server/handlers/game.js';
import giftLookup from '../server/handlers/gift-lookup.js';
import history from '../server/handlers/history.js';
import img from '../server/handlers/img.js';
import manager from '../server/handlers/manager.js';
import mygifts from '../server/handlers/mygifts.js';
import profile from '../server/handlers/profile.js';
import rates from '../server/handlers/rates.js';
import stats from '../server/handlers/stats.js';
import withdraw from '../server/handlers/withdraw.js';

// Один serverless-вход вместо одиннадцати (лимит Vercel Hobby — 12 функций).
// Адреса /api/stats, /api/profile и т.д. сохранены через rewrites в vercel.json.
const routes: Record<string, (req: VercelRequest, res: VercelResponse) => unknown> = {
  'admin-check': adminCheck, 'admin-stats': adminStats, ban, buy, contract, crash, device, fair, floors, game, 'gift-lookup': giftLookup, history, img, manager, mygifts, profile, rates, stats, withdraw
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const name = String(Array.isArray(req.query.fn) ? req.query.fn[0] : req.query.fn ?? '');
  const route = Object.prototype.hasOwnProperty.call(routes, name) ? routes[name] : undefined;
  if (!route) return res.status(404).json({ error: 'Not found.' });
  // Забаненные (по Telegram ID, username, IP или устройству) не получают доступ ни к одной функции. Бот и админы не блокируются.
  if (name !== 'ban' && name !== 'admin-check' && name !== 'img' && !isBotRequest(req.headers['x-bot-auth'])) {
    const body = req.method === 'POST' ? readRequestBody(req.body) : {};
    if (await isBlocked(req, typeof body.initData === 'string' ? body.initData : '')) return res.status(403).json({ error: 'banned' });
  }
  return route(req, res);
}
