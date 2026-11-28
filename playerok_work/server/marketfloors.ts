import { databaseIsConfigured, databaseRequest } from './supabase.js';
import { getRates } from './rates.js';
import { fetchLiveFloor } from './floorsources.js';

const FRESH_MS = 5 * 60 * 1000;
const STALE_MAX_MS = 60 * 60 * 1000;

export type FloorSource = 'market' | 'fragment' | 'tonnel';
export type Floor = { key: string; collection: string; gram: number | null; rub: number; source: FloorSource; updatedAt: number };
export type FloorResult = { ok: true; floor: Floor } | { ok: false; error: 'no_floor' | 'floor_unavailable' };

type FloorRow = { collection_key: string; collection: string; floor_gram: number | string | null; floor_rub: number | string; source: FloorSource; updated_at: string };

const round2 = (n: number) => Math.round(n * 100) / 100;
export const floorKey = (collection: string) => collection.trim().toLowerCase();
const toFloor = (r: FloorRow): Floor => ({ key: r.collection_key, collection: r.collection, gram: r.floor_gram === null ? null : Number(r.floor_gram), rub: Number(r.floor_rub), source: r.source, updatedAt: Date.parse(r.updated_at) });

async function marketFloorRub(collection: string): Promise<number | null> {
  if (!databaseIsConfigured()) return null;
  const rows = await databaseRequest<{ collection: string; price_rub: number | string }[]>('market_gifts', new URLSearchParams({ select: 'collection,price_rub', price_rub: 'not.is.null', limit: '5000' }), 'GET');
  const prices = rows.filter(r => r.collection.toLowerCase() === collection.toLowerCase()).map(r => Number(r.price_rub)).filter(n => n > 0);
  return prices.length ? round2(Math.min(...prices)) : null;
}

async function storeFloor(collection: string, gram: number | null, rub: number, source: FloorSource): Promise<Floor> {
  const put = (src: FloorSource) => databaseRequest<FloorRow[]>('collection_floors', new URLSearchParams({ select: '*', on_conflict: 'collection_key' }), 'POST', {
    collection_key: floorKey(collection), collection, floor_gram: gram, floor_rub: rub, source: src, updated_at: new Date().toISOString()
  }, 'resolution=merge-duplicates,return=representation');
  try { return toFloor((await put(source))[0]); }
  catch (e) {
    // миграция supabase/migration-live-floor-sources.sql ещё не накачена: старый check знает только getgems|market
    if (source === 'fragment' || source === 'tonnel') return { ...toFloor((await put('getgems' as FloorSource))[0]), source };
    throw e;
  }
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
  let gram: number | null = null;
  let source: FloorSource = 'fragment';
  if (rate) {
    const live = await fetchLiveFloor(collection); // fragment + tonnel, без ключей
    if (live) { gram = live.gram; source = live.source; }
  }
  if (gram && rate) {
    const rub = round2(gram * rate);
    if (rub > 0) return { ok: true, floor: await storeFloor(collection, gram, rub, source) };
  }
  if (current && current.source !== 'market' && age < STALE_MAX_MS) return { ok: true, floor: current };
  const own = await marketFloorRub(collection);
  if (own) return { ok: true, floor: await storeFloor(collection, null, own, 'market') };
  return { ok: false, error: rate ? 'no_floor' : 'floor_unavailable' };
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
