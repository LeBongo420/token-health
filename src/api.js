// Network layer. Read-only GET requests to CoinGecko's onchain data (GeckoTerminal)
// and read-only JSON-RPC calls to a public Solana node. Nothing here signs or sends anything.

export const GT_BASE = 'https://api.geckoterminal.com/api/v2'; // CoinGecko onchain, no key needed
export const CG_DEMO_BASE = 'https://api.coingecko.com/api/v3/onchain'; // same data, with a free Demo key
// The Solana Foundation's api.mainnet-beta.solana.com refuses requests from web pages (403),
// so the browser uses PublicNode's free public endpoint first.
export const SOLANA_RPCS = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function makeClient({ fetchImpl = globalThis.fetch, demoKey = null, retryDelay = 2500 } = {}) {
  const base = demoKey ? CG_DEMO_BASE : GT_BASE;
  const headers = { Accept: 'application/json' };
  if (demoKey) headers['x-cg-demo-api-key'] = demoKey;

  async function get(path, { tries = 4 } = {}) {
    for (let i = 0; i < tries; i++) {
      let res;
      try {
        res = await fetchImpl(`${base}${path}`, { headers });
      } catch (e) {
        // Browsers report a rate-limited reply without CORS headers as a network error, so treat it like a 429.
        if (i < tries - 1) { await sleep(retryDelay * 2 ** i); continue; }
        throw new Error(`could not reach CoinGecko (${e.message}). The free API allows about 30 requests a minute; wait a moment and try again.`);
      }
      if (res.status === 429 && i < tries - 1) { await sleep(retryDelay * 2 ** i); continue; }
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`CoinGecko returned ${res.status} for ${path.split('?')[0]}`);
      return res.json();
    }
    throw new Error('CoinGecko rate limit: please wait a minute and try again.');
  }

  async function rpc(method, params) {
    let lastErr;
    for (const url of SOLANA_RPCS) {
      try {
        const res = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
        if (!res.ok) throw new Error(`${res.status}`);
        const j = await res.json();
        if (j.error) throw new Error(j.error.message || 'RPC error');
        return j.result;
      } catch (e) { lastErr = e; }
    }
    throw new Error(`Solana RPC unavailable (${lastErr?.message || 'unknown'})`);
  }

  async function readMint(address) {
    const r = await rpc('getAccountInfo', [address, { encoding: 'jsonParsed' }]);
    const v = r?.value;
    if (!v) return { exists: false };
    const parsed = v.data?.parsed;
    if (!parsed || parsed.type !== 'mint') return { exists: true, isMint: false, owner: v.owner };
    const i = parsed.info;
    return {
      exists: true,
      isMint: true,
      program: v.data.program === 'spl-token-2022' ? 'Token-2022' : 'SPL Token',
      mintAuthority: i.mintAuthority || null,
      freezeAuthority: i.freezeAuthority || null,
      supply: i.supply,
      decimals: i.decimals,
      extensions: i.extensions || [],
    };
  }

  async function tokenBundle(address) {
    const gaps = [];
    const soft = (p, label) => p.catch((e) => { gaps.push(`${label}: ${e.message}`); return null; });
    const [tok, info, pools, mint] = await Promise.all([
      soft(get(`/networks/solana/tokens/${address}`), 'Token data'),
      soft(get(`/networks/solana/tokens/${address}/info`), 'Token info'),
      soft(get(`/networks/solana/tokens/${address}/pools?page=1&include=dex`), 'Pools'),
      soft(readMint(address), 'Solana on-chain read'),
    ]);
    const dexNames = Object.fromEntries((pools?.included || []).filter((x) => x.type === 'dex').map((x) => [x.id, x.attributes?.name]));
    const poolList = (pools?.data || []).map((p) => {
      const dexId = p.relationships?.dex?.data?.id || null;
      return { attributes: p.attributes, dexId, dexName: dexNames[dexId] || dexId };
    });
    let ohlcv = null;
    const deepest = [...poolList].sort((a, b) => Number(b.attributes.reserve_in_usd || 0) - Number(a.attributes.reserve_in_usd || 0))[0];
    if (deepest) {
      const o = await soft(get(`/networks/solana/pools/${deepest.attributes.address}/ohlcv/day?limit=8&currency=usd`), 'Daily volume history');
      ohlcv = o?.data?.attributes?.ohlcv_list || null;
    }
    return { token: tok?.data?.attributes || null, info: info?.data?.attributes || null, pools: poolList, ohlcv, mint: mint && mint.isMint ? mint : null, mintRaw: mint, gaps };
  }

  // Up to 30 addresses per call.
  async function tokensMulti(addresses, { pause = 0 } = {}) {
    const out = {};
    for (let i = 0; i < addresses.length; i += 30) {
      const chunk = addresses.slice(i, i + 30);
      const j = await get(`/networks/solana/tokens/multi/${chunk.join(',')}`);
      for (const t of j?.data || []) out[t.attributes.address] = t.attributes;
      if (pause && i + 30 < addresses.length) await sleep(pause);
    }
    return out;
  }

  async function newPools(page = 1) {
    return get(`/networks/solana/new_pools?page=${page}&include=dex,base_token`);
  }

  return { get, rpc, readMint, tokenBundle, tokensMulti, newPools };
}
