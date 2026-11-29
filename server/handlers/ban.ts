import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ADMIN_IDS, isBotRequest, readRequestBody, verifyAdminInitData } from '../admin.js';
import { type Ban, type BanKind, isBlocked, loadBans, normalizeBan } from '../ban.js';
import { databaseIsConfigured, databaseRequest } from '../supabase.js';

type Device = { device_id: string; info: { ip?: string; username?: string } | null };
const toItem = (b: Ban) => ({ id: b.id, kind: b.kind, value: b.value, reason: b.reason, by: b.created_by ?? null, at: Date.parse(b.created_at) });

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed.' }); }
  if (!databaseIsConfigured()) return res.status(200).json({ banned: false, items: [] });
  try {
    const body = readRequestBody(req.body);
    const initData = typeof body.initData === 'string' ? body.initData : '';
    if (body.action === 'status') return res.status(200).json({ banned: await isBlocked(req, initData) });

    const fromBot = isBotRequest(req.headers['x-bot-auth']);
    const admin = fromBot ? null : verifyAdminInitData(initData);
    if (!fromBot && !admin) return res.status(403).json({ error: 'Administrator access required.' });
    const by = fromBot ? 'bot' : admin!.id;
    const reason = String(body.reason ?? '').trim().slice(0, 120) || null;
    const save = async (rows: { kind: BanKind; value: string }[]) => {
      if (!rows.length) return;
      await databaseRequest<unknown[]>('bans', new URLSearchParams({ select: 'id', on_conflict: 'kind,value' }), 'POST', rows.map(r => ({ ...r, reason, created_by: by })), 'resolution=merge-duplicates,return=representation');
    };
    const remove = (rows: { kind: string; value: string }[]) => Promise.all(rows.map(r => databaseRequest<unknown[]>('bans', new URLSearchParams({ kind: `eq.${r.kind}`, value: `eq.${r.value}`, select: 'id' }), 'DELETE')));
    // Всё, что известно о пользователе: ID, username, устройства и IP из журнала устройств.
    const everything = async (telegramId: string) => {
      const devices = await databaseRequest<Device[]>('user_devices', new URLSearchParams({ select: 'device_id,info', telegram_id: `eq.${telegramId}` }), 'GET');
      const rows: { kind: BanKind; value: string }[] = [{ kind: 'user', value: telegramId }];
      for (const d of devices) {
        rows.push({ kind: 'device', value: d.device_id });
        const ip = normalizeBan('ip', d.info?.ip); if (ip) rows.push({ kind: 'ip', value: ip });
        const name = normalizeBan('username', d.info?.username); if (name) rows.push({ kind: 'username', value: name });
      }
      return rows.filter((r, i) => rows.findIndex(x => x.kind === r.kind && x.value === r.value) === i);
    };

    if (body.action === 'list') return res.status(200).json({ items: (await loadBans(true)).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).map(toItem) });
    if (body.action === 'add' || body.action === 'unban') {
      const kind = String(body.kind ?? ''); const value = normalizeBan(kind, body.value);
      if (!value) return res.status(400).json({ error: 'invalid_value' });
      if (kind === 'user' && ADMIN_IDS.has(value)) return res.status(400).json({ error: 'cannot_ban_admin' });
      if (body.action === 'add') await save([{ kind: kind as BanKind, value }]); else await remove([{ kind, value }]);
    } else if (body.action === 'ban_user' || body.action === 'unban_user') {
      const id = normalizeBan('user', body.telegramId);
      if (!id) return res.status(400).json({ error: 'invalid_value' });
      if (ADMIN_IDS.has(id)) return res.status(400).json({ error: 'cannot_ban_admin' });
      const rows = await everything(id);
      if (body.action === 'ban_user') await save(rows); else await remove(rows);
    } else if (body.action === 'remove') {
      const id = String(body.id ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'invalid_value' });
      await databaseRequest<unknown[]>('bans', new URLSearchParams({ id: `eq.${id}`, select: 'id' }), 'DELETE');
    } else return res.status(400).json({ error: 'Unknown action.' });
    return res.status(200).json({ items: (await loadBans(true)).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).map(toItem) });
  } catch (error) {
    console.error('Ban API error:', error);
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Unexpected server error.' });
  }
}
