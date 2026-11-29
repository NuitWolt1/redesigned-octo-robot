import { databaseIsConfigured, databaseRequest } from './supabase.js';

// GRAM — новое название Toncoin (TON). Курс берём у CoinGecko; USD→RUB считаем из пары любой монеты (USDT приравниваем к USD).
const COIN_IDS = ['the-open-network', 'gram'];
export type Rates = { usd: number; gram: number };

export async function getRates(): Promise<{ rates: Rates; stale: boolean; updatedAt: string } | null> {
  let rates: Rates | null = null;
  try {
    const response = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${COIN_IDS.join(',')}&vs_currencies=usd,rub`, { signal: AbortSignal.timeout(6000), headers: { Accept: 'application/json' } });
    const data = await response.json() as Record<string, { usd?: number; rub?: number }>;
    const coin = COIN_IDS.map(id => data[id]).find(c => c && Number(c.usd) > 0 && Number(c.rub) > 0);
    if (coin) rates = { usd: Number(coin.rub) / Number(coin.usd), gram: Number(coin.rub) };
  } catch { /* берём последний сохранённый курс */ }
  try {
    if (databaseIsConfigured()) {
      if (rates) await databaseRequest<unknown[]>('app_settings', new URLSearchParams({ select: 'key', on_conflict: 'key' }), 'POST', { key: 'rates', value: JSON.stringify(rates), updated_at: new Date().toISOString() }, 'resolution=merge-duplicates,return=representation');
      else {
        const rows = await databaseRequest<{ value: string; updated_at: string }[]>('app_settings', new URLSearchParams({ select: 'value,updated_at', key: 'eq.rates' }), 'GET');
        if (rows[0]) return { rates: JSON.parse(rows[0].value) as Rates, stale: true, updatedAt: rows[0].updated_at };
      }
    }
  } catch { /* ignore */ }
  return rates ? { rates, stale: false, updatedAt: new Date().toISOString() } : null;
}
