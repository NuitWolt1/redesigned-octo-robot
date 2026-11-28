const [, , address, mode = 'basic-info'] = process.argv;
const key = process.env.GETGEMS_API_KEY;
if (!address) { console.error('Usage: node scripts/getgems-probe.mjs <collectionAddress> [basic-info|stats|on-sale|gifts]'); process.exit(1); }
const paths = { 'basic-info': `/v1/collection/basic-info/${address}`, stats: `/v1/collection/stats/${address}`, 'on-sale': `/v1/nfts/on-sale/${address}?limit=5`, gifts: '/v1/gifts/collections?limit=5' };
const headers = { accept: 'application/json', ...(key && mode !== 'basic-info' ? { Authorization: key } : {}) };
const response = await fetch(`https://api.getgems.io/public-api${paths[mode]}`, { headers });
console.log(response.status);
console.log(JSON.stringify(await response.json().catch(() => response.text()), null, 2));
