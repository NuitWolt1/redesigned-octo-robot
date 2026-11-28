// Бесплатные источники флора NFT-подарков без API-ключа. Цена возвращается в TON/GRAM.
// Fragment — официальный маркетплейс (HTML, фикс-цены), Tonnel — публичный JSON эндпоинт.
// Каждый провайдер возвращает минимальную цену в продаже или null.

export type LiveSource = 'fragment' | 'tonnel';
export type LiveFloor = { gram: number; source: LiveSource };

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const TIMEOUT_MS = 5000;

// "Plush Pepe" -> "plushpepe", "Durov's Cap" -> "durovscap", "B-Day Candle" -> "bdaycandle"
export const slugOf = (collection: string) => collection.toLowerCase().replace(/[^a-z0-9]/g, '');

const num = (v: string) => {
  const n = Number(v.replace(/[\s ,]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

export function parseFragmentPrices(html: string): number[] {
  const out: number[] = [];
  // цена лежит в ячейке с иконкой TON: <div class="table-cell-value tm-value icon-before icon-ton">1 234</div>
  const re = /icon-ton[^"]*">\s*([\d\s .,]+?)\s*</g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) { const n = num(m[1]); if (n) out.push(n); }
  return out;
}

async function fragmentFloor(collection: string): Promise<number | null> {
  const slug = slugOf(collection);
  if (!slug) return null;
  const url = `https://fragment.com/gifts/${slug}?sort=price_asc&filter=sale`;
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html', 'accept-language': 'en-US,en;q=0.9' }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
  if (!r.ok) throw new Error(`fragment_${r.status}`);
  const prices = parseFragmentPrices(await r.text());
  // страница отсортирована по возрастанию, но берём min на случай, если сортировка не применилась
  return prices.length ? Math.min(...prices) : null;
}

async function tonnelFloor(collection: string): Promise<number | null> {
  const r = await fetch('https://gifts2.tonnel.network/api/pageGifts', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': UA, origin: 'https://market.tonnel.network', referer: 'https://market.tonnel.network/', accept: 'application/json' },
    body: JSON.stringify({
      page: 1, limit: 10, ref: 0, price_range: null, user_auth: '',
      sort: JSON.stringify({ price: 1, gift_id: -1 }),
      filter: JSON.stringify({ price: { $exists: true }, buyer: { $exists: false }, gift_name: collection.trim(), asset: 'TON' })
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store'
  });
  if (!r.ok) throw new Error(`tonnel_${r.status}`);
  const data = await r.json() as unknown;
  const list = Array.isArray(data) ? data : (data && typeof data === 'object' && Array.isArray((data as { data?: unknown }).data) ? (data as { data: unknown[] }).data : []);
  const prices = list.map(i => (i && typeof i === 'object' ? Number((i as { price?: unknown }).price) : NaN)).filter(n => Number.isFinite(n) && n > 0);
  return prices.length ? Math.min(...prices) : null;
}

const providers: { source: LiveSource; run: (c: string) => Promise<number | null> }[] = [
  { source: 'fragment', run: fragmentFloor },
  { source: 'tonnel', run: tonnelFloor }
];

// Все источники параллельно. Итог — самая низкая цена, но выброс (мис-листинг в разы ниже второго источника) отбрасывается.
export async function fetchLiveFloor(collection: string): Promise<LiveFloor | null> {
  const settled = await Promise.allSettled(providers.map(async p => ({ source: p.source, gram: await p.run(collection) })));
  const got = settled
    .filter((s): s is PromiseFulfilledResult<{ source: LiveSource; gram: number | null }> => s.status === 'fulfilled')
    .map(s => s.value)
    .filter((v): v is LiveFloor => v.gram !== null)
    .sort((a, b) => a.gram - b.gram);
  if (!got.length) return null;
  if (got.length >= 2 && got[0].gram < got[1].gram * 0.5) return got[1];
  return got[0];
}
