import type { VercelRequest, VercelResponse } from '@vercel/node';

const GIFT = /^[a-z0-9]{2,60}-\d{1,9}$/;
const FORMATS: Record<string, { suffix: string; type: string }> = {
  webp: { suffix: '.webp', type: 'image/webp' },
  small: { suffix: '.small.jpg', type: 'image/jpeg' },
  medium: { suffix: '.medium.jpg', type: 'image/jpeg' },
  large: { suffix: '.large.jpg', type: 'image/jpeg' }
};
const MAX_BYTES = 3 * 1024 * 1024;
const first = (v: unknown) => String(Array.isArray(v) ? v[0] : v ?? '');

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); return res.status(405).end(); }
  const gift = first(req.query.g).toLowerCase();
  const format = FORMATS[first(req.query.f) || 'webp'];
  if (!GIFT.test(gift) || !format) return res.status(400).end();
  try {
    const upstream = await fetch(`https://nft.fragment.com/gift/${gift}${format.suffix}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'image/webp,image/jpeg,image/*;q=0.8'
      },
      signal: AbortSignal.timeout(8000)
    });
    const type = upstream.headers.get('content-type') || '';
    if (!upstream.ok || !type.startsWith('image/')) {
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60');
      return res.status(404).end();
    }
    const body = Buffer.from(await upstream.arrayBuffer());
    if (!body.length || body.length > MAX_BYTES) {
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60');
      return res.status(404).end();
    }
    res.setHeader('Content-Type', format.type);
    res.setHeader('Content-Length', String(body.length));
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400');
    return res.status(200).send(body);
  } catch {
    res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=30');
    return res.status(502).end();
  }
}
