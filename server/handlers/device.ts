import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ADMIN_IDS, isBotRequest, readRequestBody, verifyAdminInitData, verifyTelegramInitData } from '../admin.js';
import { databaseIsConfigured, databaseRequest } from '../supabase.js';
import { emo } from '../emoji.js';

type IpEntry = { ip: string; at: string };
type DeviceInfo = { label?: string; ua?: string; screen?: string; lang?: string; tz?: string; version?: string; ip?: string; username?: string; place?: string; lastSeen?: string; ips?: IpEntry[] };
type DeviceRow = { telegram_id: string; device_id: string; first_seen: string; info: DeviceInfo | null };

const DEVICE_ID = /^[a-zA-Z0-9_-]{8,64}$/;
const MAX_IPS = 20;
const TOUCH_INTERVAL_MS = 30 * 60 * 1000;
const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const short = (v: unknown, n = 80) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const clientIp = (req: VercelRequest) => short(String(req.headers['x-forwarded-for'] || '').split(',')[0], 45);
const clientPlace = (req: VercelRequest) => {
  let city = '';
  try { city = decodeURIComponent(short(req.headers['x-vercel-ip-city'], 60)); } catch { city = ''; }
  return [short(req.headers['x-vercel-ip-country'], 4), city].filter(Boolean).join(', ');
};

function describe(ua: string, platform: string) {
  const android = ua.match(/Android[^;)]*;\s*([^;)]+)/);
  const os = /iPhone/.test(ua) ? 'iPhone (iOS)' : /iPad/.test(ua) ? 'iPad' : android ? `Android · ${android[1].trim()}` : /Windows/.test(ua) ? 'Windows' : /Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Unknown';
  return platform ? `${os} · Telegram ${platform}` : os;
}

const toDevice = (r: DeviceRow) => ({
  telegramId: r.telegram_id,
  deviceId: r.device_id,
  label: r.info?.label || '',
  ua: r.info?.ua || '',
  screen: r.info?.screen || '',
  lang: r.info?.lang || '',
  tz: r.info?.tz || '',
  username: r.info?.username || '',
  ip: r.info?.ip || '',
  place: r.info?.place || '',
  firstSeen: Date.parse(r.first_seen) || 0,
  lastSeen: Date.parse(r.info?.lastSeen || r.first_seen) || 0,
  ips: (r.info?.ips || []).map(i => ({ ip: i.ip, at: Date.parse(i.at) || 0 }))
});

async function lookup(query: string) {
  const q = query.trim();
  let rows: DeviceRow[];
  let by: 'user' | 'device';
  if (/^[0-9]{1,15}$/.test(q)) {
    by = 'user';
    rows = await databaseRequest<DeviceRow[]>('user_devices', new URLSearchParams({ select: 'telegram_id,device_id,first_seen,info', telegram_id: `eq.${q}`, order: 'first_seen.desc', limit: '200' }), 'GET');
  } else if (DEVICE_ID.test(q)) {
    by = 'device';
    rows = await databaseRequest<DeviceRow[]>('user_devices', new URLSearchParams({ select: 'telegram_id,device_id,first_seen,info', device_id: `eq.${q}`, order: 'first_seen.desc', limit: '200' }), 'GET');
  } else return null;
  return { by, items: rows.map(toDevice).sort((a, b) => b.lastSeen - a.lastSeen) };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed.' }); }
  if (!databaseIsConfigured()) return res.status(200).json({ ok: false });
  try {
    const body = readRequestBody(req.body);
    const initData = typeof body.initData === 'string' ? body.initData : '';

    if (body.action === 'lookup') {
      if (!isBotRequest(req.headers['x-bot-auth']) && !verifyAdminInitData(initData)) return res.status(403).json({ error: 'Administrator access required.' });
      const found = await lookup(String(body.query ?? ''));
      if (!found) return res.status(400).json({ error: 'Enter a Telegram ID or a device ID.' });
      return res.status(200).json(found);
    }

    const user = verifyTelegramInitData(initData);
    if (!user) return res.status(403).json({ error: 'Open the Mini App inside Telegram.' });
    const deviceId = String(body.deviceId ?? '');
    if (!DEVICE_ID.test(deviceId)) return res.status(400).json({ error: 'Invalid device ID.' });

    const known = await databaseRequest<{ device_id: string; info: DeviceInfo | null }[]>('user_devices', new URLSearchParams({ select: 'device_id,info', telegram_id: `eq.${user.id}` }), 'GET');
    const ip = clientIp(req);
    const place = clientPlace(req);
    const now = new Date();

    const existing = known.find(d => d.device_id === deviceId);
    if (existing) {
      const info = existing.info || {};
      const last = Date.parse(info.lastSeen || '') || 0;
      const ipChanged = Boolean(ip) && ip !== info.ip;
      if (ipChanged || now.getTime() - last > TOUCH_INTERVAL_MS) {
        const ips = ip && !(info.ips || []).some(i => i.ip === ip) ? [...(info.ips || []), { ip, at: now.toISOString() }].slice(-MAX_IPS) : info.ips;
        await databaseRequest<unknown[]>('user_devices', new URLSearchParams({ select: 'device_id', telegram_id: `eq.${user.id}`, device_id: `eq.${deviceId}` }), 'PATCH', { info: { ...info, ...(ip ? { ip } : {}), ...(place ? { place } : {}), ...(ips ? { ips } : {}), lastSeen: now.toISOString() } });
      }
      return res.status(200).json({ ok: true, isNew: false });
    }

    const info = (body.info && typeof body.info === 'object' ? body.info : {}) as Record<string, unknown>;
    const ua = short(req.headers['user-agent'], 300);
    const label = describe(ua, short(info.platform, 20));
    let tgUser: { first_name?: string; last_name?: string; username?: string } = {};
    try { tgUser = JSON.parse(new URLSearchParams(initData).get('user') || '{}'); } catch { tgUser = {}; }
    const username = short(tgUser.username, 32).toLowerCase();
    await databaseRequest<unknown[]>('user_devices', new URLSearchParams({ select: 'device_id' }), 'POST', {
      telegram_id: user.id,
      device_id: deviceId,
      info: { label, ua, screen: short(info.screen, 20), lang: short(info.lang, 20), tz: short(info.tz, 40), version: short(info.version, 10), ip, place, username, lastSeen: now.toISOString(), ips: ip ? [{ ip, at: now.toISOString() }] : [] }
    });
    if (known.length >= 10) return res.status(200).json({ ok: true, isNew: true, notified: false });

    const name = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') || 'Без имени';
    const text = [
      known.length === 0 ? `${emo('🆕')} <b>Новый пользователь</b>` : `${emo('📱')} <b>Новое устройство</b>`,
      `${emo('👤')} ${esc(name)}${tgUser.username ? ` (@${esc(tgUser.username)})` : ''}`,
      `🆔 <code>${user.id}</code>`,
      `<b>ID устройства:</b> <code>${esc(deviceId)}</code>`,
      `${/iPhone|iPad|Android/.test(label) ? emo('📱') : emo('💻')} ${esc(label)}`,
      info.screen ? `🖥 ${esc(short(info.screen, 20))} · ${esc(short(info.lang, 20))}` : '',
      ip || place ? `${emo('🌐')} ${esc(place)}${ip ? ` · <code>${esc(ip)}</code>` : ''}` : '',
      `${emo('⏰')} ${now.toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })} (МСК)`,
      `${emo('🔢')} Устройств у пользователя: ${known.length + 1}`
    ].filter(Boolean).join('\n');

    const token = process.env.BOT_TOKEN;
    const chats = (process.env.LOG_CHAT_ID || '').split(',').map(s => s.trim()).filter(Boolean);
    const targets = chats.length ? chats : [...ADMIN_IDS];
    await Promise.allSettled(targets.map(chat_id => fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id, text, parse_mode: 'HTML', disable_web_page_preview: true }),
      signal: AbortSignal.timeout(6000)
    })));
    return res.status(200).json({ ok: true, isNew: true, notified: true });
  } catch (error) {
    console.error('Device API error:', error);
    return res.status(200).json({ ok: false });
  }
}
