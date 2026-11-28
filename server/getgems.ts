import { databaseIsConfigured, databaseRequest } from './supabase.js';
import { getRates } from './rates.js';

const API = 'https://api.getgems.io/public-api';
const FRESH_MS = 5 * 60 * 1000;
const STALE_MAX_MS = 60 * 60 * 1000;
const MAP_TTL_MS = 6 * 60 * 60 * 1000;
const FLOOR_KEYS = ['floorPrice', 'floor_price', 'floor', 'minPrice'];

export type FloorSource = 'getgems' | 'market';
export type Floor = { key: string; collection: string; gram: number | null; rub: number; source: FloorSource; updatedAt: number };
export type FloorResult = { ok: true; floor: Floor } | { ok: false; error: 'no_floor' | 'floor_unavailable' };

type FloorRow = { collection_key: string; collection: string; floor_gram: number | string | null; floor_rub: number | string; source: FloorSource; updated_at: string };

const round2 = (n: number) => Math.round(n * 100) / 100;
export const floorKey = (collection: string) => collection.trim().toLowerCase();
const normName = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '');
const toFloor = (r: FloorRow): Floor => ({ key: r.collection_key, collection: r.collection, gram: r.floor_gram === null ? null : Number(r.floor_gram), rub: Number(r.floor_rub), source: r.source, updatedAt: Date.parse(r.updated_at) });

function headers(): Record<string, string> {
  const h: Record<string, string> = { accept: 'application/json' };
  const key = process.env.GETGEMS_API_KEY?.trim();
  if (key) h.Authorization = key;
  return h;
}

async function ggGet(path: string, auth: boolean): Promise<unknown> {
  const h = headers();
  if (!auth) delete h.Authorization;
  const response = await fetch(`${API}${path}`, { headers: h, signal: AbortSignal.timeout(6000), cache: 'no-store' });
  const text = await response.text();
  if (!response.ok) throw new Error(`getgems_${response.status}`);
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('getgems_bad_json'); }
  if (data && typeof data === 'object' && (data as { success?: unknown }).success === false) throw new Error('getgems_failed');
  return data && typeof data === 'object' && 'response' in data ? (data as { response: unknown }).response : data;
}

function toGram(value: unknown): number | null {
  if (typeof value === 'string' && /^\d+$/.test(value) && value.length > 6) return Number(value) / 1e9;
  const n = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  return Number.isInteger(n) && n >= 1e7 ? n / 1e9 : n;
}

export function extractFloorGram(payload: unknown): number | null {
  const queue: { node: unknown; depth: number }[] = [{ node: payload, depth: 0 }];
  while (queue.length) {
    const { node, depth } = queue.shift()!;
    if (!node || typeof node !== 'object' || Array.isArray(node)) continue;
    const obj = node as Record<string, unknown>;
    for (const k of FLOOR_KEYS) {
      if (k in obj) {
        const direct = toGram(obj[k]);
        if (direct) return direct;
        if (obj[k] && typeof obj[k] === 'object') queue.push({ node: obj[k], depth: depth + 1 });
        for (const inner of ['value', 'amount', 'price', 'ton', 'gram']) {
          const nested = obj[k] && typeof obj[k] === 'object' ? toGram((obj[k] as Record<string, unknown>)[inner]) : null;
          if (nested) return nested;
        }
      }
    }
    if (depth < 2) for (const v of Object.values(obj)) if (v && typeof v === 'object') queue.push({ node: v, depth: depth + 1 });
  }
  return null;
}

function parseOverrides(raw: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try { for (const [k, v] of Object.entries(JSON.parse(trimmed) as Record<string, unknown>)) if (typeof v === 'string' && /^[A-Za-z0-9_-]{40,60}$/.test(v)) out[normName(k)] = v; } catch { return out; }
    return out;
  }
  for (const part of trimmed.split(/[;\n]/)) {
    const i = part.lastIndexOf('=');
    if (i < 1) continue;
    const name = normName(part.slice(0, i)), addr = part.slice(i + 1).trim();
    if (name && /^[A-Za-z0-9_-]{40,60}$/.test(addr)) out[name] = addr;
  }
  return out;
}

async function readSetting(key: string): Promise<{ value: string; updatedAt: number } | null> {
  if (!databaseIsConfigured()) return null;
  try {
    const rows = await databaseRequest<{ value: string; updated_at: string }[]>('app_settings', new URLSearchParams({ select: 'value,updated_at', key: `eq.${key}` }), 'GET');
    return rows[0] ? { value: rows[0].value, updatedAt: Date.parse(rows[0].updated_at) } : null;
  } catch { return null; }
}

async function writeSetting(key: string, value: string): Promise<void> {
  if (!databaseIsConfigured()) return;
  try {
    await databaseRequest<unknown[]>('app_settings', new URLSearchParams({ select: 'key', on_conflict: 'key' }), 'POST', { key, value, updated_at: new Date().toISOString() }, 'resolution=merge-duplicates,return=representation');
  } catch { return; }
}

let memoryMap: { map: Record<string, string>; at: number } | null = null;

async function loadCollectionMap(): Promise<Record<string, string>> {
  if (memoryMap && Date.now() - memoryMap.at < MAP_TTL_MS) return memoryMap.map;
  let map: Record<string, string> = {};
  const stored = await readSetting('getgems_collections');
  if (stored) { try { map = JSON.parse(stored.value) as Record<string, string>; } catch { map = {}; } }
  const storedFresh = stored && Date.now() - stored.updatedAt < MAP_TTL_MS && Object.keys(map).length > 0;
  if (!storedFresh && process.env.GETGEMS_API_KEY) {
    try {
      const fetched: Record<string, string> = {};
      let after = '';
      for (let page = 0; page < 20; page++) {
        const data = await ggGet(`/v1/gifts/collections?limit=100${after ? `&after=${encodeURIComponent(after)}` : ''}`, true) as { items?: { address?: string; name?: string }[]; cursor?: string | null };
        for (const item of data.items ?? []) if (item.address && item.name) fetched[normName(item.name)] = item.address;
        if (!data.cursor) break;
        after = data.cursor;
      }
      if (Object.keys(fetched).length) { map = fetched; await writeSetting('getgems_collections', JSON.stringify(fetched)); }
    } catch { }
  }
  const manual = parseOverrides(process.env.GETGEMS_COLLECTIONS);
  const extra = await readSetting('getgems_collection_overrides');
  const merged = { ...map, ...(extra ? parseOverrides(extra.value) : {}), ...manual };
  memoryMap = { map: merged, at: Date.now() };
  return merged;
}

async function fetchGetgemsGram(collection: string): Promise<number | null> {
  const map = await loadCollectionMap();
  const address = map[normName(collection)];
  if (!address) return null;
  const attempts: [string, boolean][] = [];
  if (process.env.GETGEMS_API_KEY) attempts.push([`/v1/collection/stats/${address}`, true]);
  attempts.push([`/v1/collection/basic-info/${address}`, false]);
  for (const [path, auth] of attempts) {
    try {
      const gram = extractFloorGram(await ggGet(path, auth));
      if (gram) return gram;
    } catch { }
  }
  return null;
}

async function marketFloorRub(collection: string): Promise<number | null> {
  if (!databaseIsConfigured()) return null;
  const rows = await databaseRequest<{ collection: string; price_rub: number | string }[]>('market_gifts', new URLSearchParams({ select: 'collection,price_rub', price_rub: 'not.is.null', limit: '5000' }), 'GET');
  const prices = rows.filter(r => r.collection.toLowerCase() === collection.toLowerCase()).map(r => Number(r.price_rub)).filter(n => n > 0);
  return prices.length ? round2(Math.min(...prices)) : null;
}

async function storeFloor(collection: string, gram: number | null, rub: number, source: FloorSource): Promise<Floor> {
  const rows = await databaseRequest<FloorRow[]>('collection_floors', new URLSearchParams({ select: '*', on_conflict: 'collection_key' }), 'POST', {
    collection_key: floorKey(collection), collection, floor_gram: gram, floor_rub: rub, source, updated_at: new Date().toISOString()
  }, 'resolution=merge-duplicates,return=representation');
  return toFloor(rows[0]);
}

export async function readStoredFloors(): Promise<Floor[]> {
  const rows = await databaseRequest<FloorRow[]>('collection_floors', new URLSearchParams({ select: '*', limit: '1000' }), 'GET');
  return rows.map(toFloor);
}

export async function resolveFloor(collection: string, stored?: Floor | null, force = false, gramRub?: number | null): Promise<FloorResult> {
  const key = floorKey(collection);
  let current = stored;
  if (current === undefined) {
    const rows = await databaseRequest<FloorRow[]>('collection_floors', new URLSearchParams({ select: '*', collection_key: `eq.${key}` }), 'GET');
    current = rows[0] ? toFloor(rows[0]) : null;
  }
  const age = current ? Date.now() - current.updatedAt : Infinity;
  if (current && !force && age < FRESH_MS) return { ok: true, floor: current };

  const rate = gramRub === undefined ? (await getRates())?.rates.gram ?? null : gramRub;
  const gram = rate ? await fetchGetgemsGram(collection) : null;
  if (gram && rate) {
    const rub = round2(gram * rate);
    if (rub > 0) return { ok: true, floor: await storeFloor(collection, gram, rub, 'getgems') };
  }
  if (current && current.source === 'getgems' && age < STALE_MAX_MS) return { ok: true, floor: current };
  const own = await marketFloorRub(collection);
  if (own) return { ok: true, floor: await storeFloor(collection, null, own, 'market') };
  return { ok: false, error: process.env.GETGEMS_API_KEY || process.env.GETGEMS_COLLECTIONS ? 'floor_unavailable' : 'no_floor' };
}

export async function refreshAllFloors(collections: string[], budgetMs = 7000): Promise<Floor[]> {
  const stored = new Map((await readStoredFloors()).map(f => [f.key, f]));
  const unique = [...new Map(collections.map(c => [floorKey(c), c])).values()];
  const stale = unique.filter(c => { const f = stored.get(floorKey(c)); return !f || Date.now() - f.updatedAt >= FRESH_MS; });
  const deadline = Date.now() + budgetMs;
  const rate = stale.length ? (await getRates())?.rates.gram ?? null : null;
  let index = 0;
  const worker = async () => {
    while (index < stale.length && Date.now() < deadline) {
      const c = stale[index++];
      try {
        const r = await resolveFloor(c, stored.get(floorKey(c)) ?? null, false, rate);
        if (r.ok) stored.set(r.floor.key, r.floor);
      } catch { }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return unique.map(c => stored.get(floorKey(c))).filter((f): f is Floor => Boolean(f));
}
