export const SERIAL = /^([A-Za-z0-9_-]+)-(\d{1,9})$/;

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&').replace(/&#0?39;|&apos;|&#x27;/gi, "'")
    .replace(/&quot;/gi, '"').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&nbsp;|&#160;/gi, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function clean(html: string): string {
  return decodeEntities(html.replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export type Parsed = {
  collection: string;
  model: string;
  modelRarity: string;
  backdrop: string;
  backdropRarity: string;
  symbol: string;
  symbolRarity: string;
};

function rarityFrom(html: string): string {
  const match = html.match(/<(?:mark|span|div)[^>]*(?:class|data-testid)=["'][^"']*(?:rarity|percentage|percent)[^"']*["'][^>]*>([\s\S]*?)<\/(?:mark|span|div)>/i)
    || html.match(/<mark\b[^>]*>([\s\S]*?)<\/mark>/i)
    || html.match(/(\d+(?:\.\d+)?\s*%)/);
  return match ? clean(match[1]) : '—';
}

function valueFromCell(html: string): { value: string; rarity: string } {
  const rarity = rarityFrom(html);
  const withoutRarity = html
    .replace(/<(?:mark|span|div)[^>]*(?:class|data-testid)=["'][^"']*(?:rarity|percentage|percent)[^"']*["'][^>]*>[\s\S]*?<\/(?:mark|span|div)>/gi, ' ')
    .replace(/<mark\b[^>]*>[\s\S]*?<\/mark>/gi, ' ')
    .replace(/\d+(?:\.\d+)?\s*%/g, ' ');
  return { value: clean(withoutRarity), rarity };
}

function getMeta(html: string, key: string): string {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const name = tag.match(/\b(?:property|name)=["']([^"']+)["']/i)?.[1]?.toLowerCase();
    if (name !== key.toLowerCase()) continue;
    return decodeEntities(tag.match(/\bcontent=["']([^"']*)["']/i)?.[1] || '');
  }
  return '';
}

/**
 * Telegram's public gift page markup has changed several times. Parse semantic
 * table rows first, then common div/list and embedded JSON representations.
 * Never manufacture trait values: all three traits must be present.
 */
export function parsePage(html: string): Parsed | null {
  const out: Record<string, string> = {};

  // Table markup: accept th/td or div-based cells and arbitrary attributes.
  for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)];
    if (cells.length < 2) continue;
    const label = clean(cells[0][2]).replace(/:$/, '').toLowerCase();
    const data = valueFromCell(cells.slice(1).map(c => c[2]).join(' '));
    if (label === 'model') { out.model = data.value; out.modelRarity = data.rarity; }
    else if (label === 'backdrop') { out.backdrop = data.value; out.backdropRarity = data.rarity; }
    else if (label === 'symbol' || label === 'pattern') { out.symbol = data.value; out.symbolRarity = data.rarity; }
  }

  // Some Telegram responses render trait labels as definition-list or div pairs.
  if (!out.model || !out.backdrop || !out.symbol) {
    const labels = ['model', 'backdrop', 'symbol'];
    for (const label of labels) {
      if (out[label]) continue;
      const escaped = label;
      const patterns = [
        new RegExp(`<(?:dt|div|span|p)[^>]*>\\s*${escaped}\\s*:?\\s*<\\/(?:dt|div|span|p)>\\s*<(?:dd|div|span|p)[^>]*>([\\s\\S]*?)<\\/(?:dd|div|span|p)>`, 'i'),
        new RegExp(`<[^>]+(?:data-(?:trait|type|label)=["']${escaped}["']|aria-label=["']${escaped}["'])[^>]*>([\\s\\S]*?)<\\/[^>]+>`, 'i')
      ];
      for (const pattern of patterns) {
        const match = html.match(pattern);
        if (match) {
          const data = valueFromCell(match[1]);
          out[label] = data.value;
          out[`${label}Rarity`] = data.rarity;
          break;
        }
      }
    }
  }

  // Last structured-data fallback. Handles JSON embedded in the page without
  // relying on one specific property nesting convention.
  if (!out.model || !out.backdrop || !out.symbol) {
    const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
    for (const script of scripts) {
      const normalized = script.replace(/\\"/g, '"').replace(/\\u0025/g, '%');
      for (const key of ['model', 'backdrop', 'symbol']) {
        if (out[key]) continue;
        const match = normalized.match(new RegExp(`["']${key}["']\\s*:\\s*(?:\\{[^}]*?["'](?:name|value|title)["']\\s*:\\s*)?["']([^"'{}]+)["']`, 'i'));
        if (match) out[key] = clean(match[1]);
      }
    }
  }

  if (!out.model || !out.backdrop || !out.symbol) return null;

  const title = getMeta(html, 'og:title') || getMeta(html, 'twitter:title');
  const named = clean(title).match(/^(.*?)\s*#\d+/);
  return {
    collection: named?.[1] || '',
    model: out.model, modelRarity: out.modelRarity || '—',
    backdrop: out.backdrop, backdropRarity: out.backdropRarity || '—',
    symbol: out.symbol, symbolRarity: out.symbolRarity || '—'
  };
}

export async function lookupGift(serial: string) {
  if (!SERIAL.test(serial)) return { serial, ok: false as const, error: 'Invalid gift link.' };
  const urls = [`https://t.me/nft/${serial}`, `https://t.me/nft/${serial}?embed=1`];
  let lastError = 'Gift details not found on the page.';
  for (const url of urls) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9'
        },
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) {
        lastError = `HTTP ${response.status}`;
        continue;
      }
      const html = await response.text();
      const parsed = parsePage(html);
      if (parsed) return { serial, ok: true as const, ...parsed };
      lastError = 'Gift traits were not present in Telegram page HTML.';
    } catch (error) {
      lastError = error instanceof Error && error.name === 'TimeoutError'
        ? 'Telegram page request timed out.'
        : 'Could not load the gift page.';
    }
  }
  return { serial, ok: false as const, error: lastError };
}

export const titleFromSlug = (slug: string) => slug.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim();

// Строка таблицы market_gifts по найденным данным подарка.
export function giftRow(serial: string, data: Parsed, price?: number) {
  const m = serial.match(SERIAL)!;
  const slugId = m[1].toLowerCase().replace(/[^a-z0-9]/g, '');
  return {
    ...(price !== undefined ? { price_rub: price } : {}),
    id: serial.toLowerCase().replace(/[^a-z0-9_-]/g, ''), collection: data.collection || titleFromSlug(m[1]), gift_number: Number(m[2]),
    model: data.model, model_rarity: data.modelRarity, backdrop: data.backdrop, backdrop_rarity: data.backdropRarity,
    symbol: data.symbol, symbol_rarity: data.symbolRarity, image: `https://nft.fragment.com/gift/${slugId}-${m[2]}.webp`,
    source: `https://t.me/nft/${serial}`, serial
  };
}
