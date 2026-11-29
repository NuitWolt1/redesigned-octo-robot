import type { VercelRequest } from '@vercel/node';
import { ADMIN_IDS, verifyTelegramInitData } from './admin.js';
import { databaseIsConfigured, databaseRequest } from './supabase.js';

export type BanKind = 'user' | 'username' | 'ip' | 'device';
export type Ban = { id: string; kind: BanKind; value: string; reason: string | null; created_by?: string | null; created_at: string };

let cache = { at: 0, items: [] as Ban[] };
/** Список банов небольшой, поэтому держим его в памяти и обновляем раз в 20 секунд. */
export async function loadBans(force = false): Promise<Ban[]> {
  if (!databaseIsConfigured()) return [];
  if (!force && Date.now() - cache.at < 20_000) return cache.items;
  try { cache = { at: Date.now(), items: await databaseRequest<Ban[]>('bans', new URLSearchParams({ select: '*', limit: '5000' }), 'GET') }; }
  catch { cache.at = Date.now(); }
  return cache.items;
}

export const clientIp = (req: VercelRequest) => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim().slice(0, 45);

export function matchBan(bans: Ban[], who: { id?: string; username?: string; ip?: string; device?: string }): Ban | undefined {
  return bans.find(b => (b.kind === 'user' && !!who.id && b.value === who.id) || (b.kind === 'username' && !!who.username && b.value === who.username)
    || (b.kind === 'ip' && !!who.ip && b.value === who.ip) || (b.kind === 'device' && !!who.device && b.value === who.device));
}

export async function isBlocked(req: VercelRequest, initData: string): Promise<boolean> {
  const bans = await loadBans();
  if (!bans.length) return false;
  let id = '', username = '';
  if (initData) {
    const u = verifyTelegramInitData(initData);
    if (u) { id = u.id; try { username = String(JSON.parse(new URLSearchParams(initData).get('user') || '{}').username || '').toLowerCase(); } catch { /* ignore */ } }
  }
  if (id && ADMIN_IDS.has(id)) return false;
  return !!matchBan(bans, { id, username, ip: clientIp(req), device: String(req.headers['x-device-id'] || '').slice(0, 64) });
}

/** Приводит значение к виду, в котором оно хранится; null — значение неверное. */
export function normalizeBan(kind: string, raw: unknown): string | null {
  const v = String(raw ?? '').trim();
  if (kind === 'user') return /^[0-9]{1,15}$/.test(v) ? v : null;
  if (kind === 'username') { const u = v.replace(/^@/, '').toLowerCase(); return /^[a-z0-9_]{3,32}$/.test(u) ? u : null; }
  if (kind === 'ip') return /^[0-9a-fA-F:.]{3,45}$/.test(v) && /[.:]/.test(v) ? v.toLowerCase() : null;
  if (kind === 'device') return /^[A-Za-z0-9_-]{8,64}$/.test(v) ? v : null;
  return null;
}
