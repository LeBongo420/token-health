// Hand-made fixtures shaped like CoinGecko onchain responses (numbers are invented for tests only).
export const NOW = Date.parse('2026-12-03T12:00:00Z');
export const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();

export function pool({ reserve = 500000, vol24 = 400000, vol6 = 100000, h1 = 0.5, h6 = 1, h24 = 2, buys = 500, sells = 480, created = daysAgo(400), name = 'TKN / SOL', address = 'PoolAddr1111111111111111111111111111111111' } = {}) {
  return {
    dexId: 'raydium',
    dexName: 'Raydium',
    attributes: {
      address, name, pool_created_at: created, reserve_in_usd: String(reserve), base_token_price_usd: '1.5',
      volume_usd: { h1: '1', h6: String(vol6), h24: String(vol24) },
      price_change_percentage: { h1: String(h1), h6: String(h6), h24: String(h24) },
      transactions: { h24: { buys, sells, buyers: 100, sellers: 90 } },
    },
  };
}

export function token({ reserve = 500000, vol24 = 400000, price = 1.5 } = {}) {
  return { name: 'Test Token', symbol: 'TKN', price_usd: String(price), total_reserve_in_usd: String(reserve), volume_usd: { h24: String(vol24) } };
}

export const info = (top10 = 20, extra = {}) => ({ holders: { count: 12000, distribution_percentage: { top_10: String(top10) } }, gt_score: 80, ...extra });
export const mint = (extra = {}) => ({ isMint: true, program: 'SPL Token', mintAuthority: null, freezeAuthority: null, extensions: [], ...extra });

// Steady daily volume, newest first: [ts, o, h, l, c, v]
export const steadyOhlcv = (v = 100000, lastDay = v) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [1800000000 - i * 86400, 1, 1, 1, 1, i === 1 ? lastDay : v]);

export function healthy(over = {}) {
  return { token: token(), info: info(), pools: [pool()], ohlcv: steadyOhlcv(), mint: mint(), now: NOW, ...over };
}
