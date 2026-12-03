// Turns raw CoinGecko onchain + Solana RPC data into a plain-English report card.
// Pure: no network, no DOM, so it is fully unit-tested.
import { toNum, usd, pct, ageDays } from './format.js';

export const LEVELS = {
  bad: { word: 'Warning', icon: '!', rank: 0 },
  warn: { word: 'Caution', icon: '?', rank: 1 },
  info: { word: 'Note', icon: 'i', rank: 2 },
  good: { word: 'Good sign', icon: '✓', rank: 3 },
};

export const GRADES = [
  { letter: 'A', min: 85, word: 'Healthy' },
  { letter: 'B', min: 70, word: 'Mostly healthy' },
  { letter: 'C', min: 55, word: 'Some risk' },
  { letter: 'D', min: 40, word: 'Risky' },
  { letter: 'F', min: -Infinity, word: 'High risk' },
];

export const THRESHOLDS = {
  thinLiquidity: 10_000,
  lowLiquidity: 50_000,
  deepLiquidity: 250_000,
  deadVolume: 1_000,
  pumpH24: 100,
  riseH24: 40,
  pumpH1: 25,
  crashH24: -50,
  dropH24: -25,
  churnRatio: 30,
};

// Price impact of selling `tradeUsd` into a standard constant-product pool holding
// `reserveUsd` in total (half on each side). Rough: concentrated pools behave differently.
export function sellImpact(reserveUsd, tradeUsd) {
  const r = toNum(reserveUsd);
  if (!r || r <= 0) return null;
  const side = r / 2;
  return (tradeUsd / (side + tradeUsd)) * 100;
}

export function gradeFor(score) {
  return GRADES.find((g) => score >= g.min);
}

// Compare yesterday's volume with the average of the days before it.
// ohlcv: GeckoTerminal ohlcv_list rows [ts, o, h, l, c, volume], newest first; row 0 is today (partial).
export function volumeTrend(ohlcv, pool) {
  if (Array.isArray(ohlcv) && ohlcv.length >= 4) {
    const rows = [...ohlcv].sort((a, b) => b[0] - a[0]);
    const last = toNum(rows[1][5]);
    const prior = rows.slice(2, 8).map((r) => toNum(r[5])).filter((v) => v !== null);
    const avgPrior = prior.reduce((a, b) => a + b, 0) / prior.length;
    if (last !== null && avgPrior > 0) {
      return { source: 'daily', last, avgPrior, ratio: last / avgPrior, days: prior.length };
    }
  }
  const h6 = toNum(pool?.volume_usd?.h6);
  const h24 = toNum(pool?.volume_usd?.h24);
  if (h6 !== null && h24 && h24 > 0) {
    return { source: 'intraday', last: h6, avgPrior: h24, ratio: (h6 / 6) / (h24 / 24) };
  }
  return null;
}

const DANGEROUS_EXT = {
  permanentDelegate: { level: 'bad', title: 'Permanent delegate is set', detail: 'This Token-2022 setting lets one address move or burn tokens from any wallet, including yours.', phrase: 'one address can take tokens from any wallet', cap: true },
  nonTransferable: { level: 'bad', title: 'Tokens cannot be transferred', detail: 'This token is marked non-transferable, so you could not sell it.', phrase: 'the token cannot be transferred', cap: true },
  transferHook: { level: 'warn', title: 'Transfer hook is set', detail: 'Every transfer runs extra code chosen by the creator. It can be harmless, but it can also block sales.', phrase: 'transfers run creator-chosen code' },
};

export function analyze(input) {
  const { token, info, pools = [], ohlcv = null, mint = null, now = Date.now() } = input;
  const gaps = [...(input.gaps || [])];
  const checks = [];
  const add = (c) => checks.push(c);

  if (!token && pools.length === 0) {
    return {
      found: false,
      checks: [],
      grade: null,
      gaps: gaps.length ? gaps : ['CoinGecko has no trading pools for this address. It may not be a token, or it may not have traded yet.'],
      mint,
    };
  }

  const attrs = token || {};
  const poolAttrs = pools.map((p) => ({ ...p.attributes, dexId: p.dexId, dexName: p.dexName }));
  const byDepth = [...poolAttrs].sort((a, b) => (toNum(b.reserve_in_usd) || 0) - (toNum(a.reserve_in_usd) || 0));
  const deepest = byDepth[0] || null;

  const liquidity = toNum(attrs.total_reserve_in_usd) ?? poolAttrs.reduce((s, p) => s + (toNum(p.reserve_in_usd) || 0), 0);
  const volume24h = toNum(attrs.volume_usd?.h24) ?? poolAttrs.reduce((s, p) => s + (toNum(p.volume_usd?.h24) || 0), 0);
  const price = toNum(attrs.price_usd) ?? toNum(deepest?.base_token_price_usd);
  const created = poolAttrs.map((p) => p.pool_created_at).filter(Boolean).sort();
  const oldestPool = created[0] || null;
  const oldestDays = oldestPool ? ageDays(oldestPool, now) : null;
  const change = {
    h1: toNum(deepest?.price_change_percentage?.h1),
    h6: toNum(deepest?.price_change_percentage?.h6),
    h24: toNum(deepest?.price_change_percentage?.h24),
  };
  const sum = (k) => poolAttrs.reduce((s, p) => s + (toNum(p.transactions?.h24?.[k]) || 0), 0);
  const buys24 = sum('buys');
  const sells24 = sum('sells');
  const sellers24 = sum('sellers');
  const deepReserve = toNum(deepest?.reserve_in_usd);
  const impact = { 100: sellImpact(deepReserve, 100), 1000: sellImpact(deepReserve, 1000), 10000: sellImpact(deepReserve, 10000) };
  const volLiq = liquidity > 0 ? volume24h / liquidity : null;
  const trend = volumeTrend(ohlcv, deepest);
  const top10 = toNum(info?.holders?.distribution_percentage?.top_10);
  const holders = toNum(info?.holders?.count);

  // --- Liquidity ---
  if (liquidity < THRESHOLDS.thinLiquidity) {
    add({ id: 'liquidity', level: 'bad', title: 'Thin liquidity', detail: `Only ${usd(liquidity)} sits in its trading pools. Even small sales will move the price a lot, and it can be hard to get out.`, phrase: 'liquidity is very thin' });
  } else if (liquidity < THRESHOLDS.lowLiquidity) {
    add({ id: 'liquidity', level: 'warn', title: 'Low liquidity', detail: `${usd(liquidity)} sits in its pools. Fine for small trades, but bigger sales will push the price down.`, phrase: 'liquidity is on the low side' });
  } else if (liquidity >= THRESHOLDS.deepLiquidity) {
    add({ id: 'liquidity', level: 'good', title: 'Deep liquidity', detail: `${usd(liquidity)} sits in its pools, so normal-sized trades barely move the price.`, phrase: 'deep liquidity' });
  }

  // --- Ease of selling ---
  if (impact[1000] !== null) {
    const i = impact[1000];
    if (i > 10) add({ id: 'sell', level: 'bad', title: 'Hard to sell', detail: `Selling $1,000 would likely knock the price down about ${pct(i, { sign: false })} in its deepest pool.`, phrase: 'selling $1,000 would crash the price' });
    else if (i > 3) add({ id: 'sell', level: 'warn', title: 'Selling moves the price', detail: `Selling $1,000 would likely move the price about ${pct(i, { sign: false })}.`, phrase: 'selling moves the price' });
    else if (i <= 1) add({ id: 'sell', level: 'good', title: 'Easy to sell', detail: `Selling $1,000 would move the price less than 1% in its deepest pool.`, phrase: 'it is easy to sell' });
  }

  // --- Activity ---
  if (volume24h < THRESHOLDS.deadVolume) {
    add({ id: 'volume', level: 'bad', title: 'Hardly anyone is trading', detail: `Only ${usd(volume24h)} traded in the last 24 hours. A token nobody trades is hard to sell at any price.`, phrase: 'hardly anyone is trading it' });
  }
  if (buys24 >= 20 && sells24 === 0) {
    add({ id: 'nosells', level: 'bad', title: 'Nobody has sold in 24 hours', detail: `${buys24} buys and zero sells. That pattern can mean selling is blocked.`, phrase: 'nobody has managed to sell', cap: true });
  }
  if (info?.is_honeypot === 'yes') {
    add({ id: 'honeypot', level: 'bad', title: 'Flagged as a honeypot', detail: 'CoinGecko flags this token as one you can buy but not sell.', phrase: 'it is flagged as a honeypot', cap: true });
  }
  if (volLiq !== null && volLiq > THRESHOLDS.churnRatio && volume24h >= THRESHOLDS.deadVolume) {
    add({ id: 'churn', level: 'warn', title: 'Volume looks inflated', detail: `24h volume is ${Math.round(volLiq)}× the money in its pools. That usually means bots trading back and forth, so the volume overstates real interest.`, phrase: 'volume looks bot-driven' });
  }

  // --- Volume collapse ---
  if (trend && trend.source === 'daily' && trend.avgPrior >= 5_000) {
    if (trend.ratio < 0.25) add({ id: 'collapse', level: 'bad', title: 'Volume collapse', detail: `Yesterday's trading in its deepest pool (${usd(trend.last)}) was ${pct((1 - trend.ratio) * 100, { sign: false, digits: 0 })} below its recent daily average (${usd(trend.avgPrior)}). Interest is fading fast.`, phrase: 'trading volume has collapsed' });
    else if (trend.ratio < 0.5) add({ id: 'collapse', level: 'warn', title: 'Volume is falling', detail: `Yesterday's trading in its deepest pool (${usd(trend.last)}) was about half its recent daily average (${usd(trend.avgPrior)}).`, phrase: 'volume is falling' });
    else if (trend.ratio >= 5) add({ id: 'spike', level: 'warn', title: 'Volume spike', detail: `Yesterday's trading in its deepest pool (${usd(trend.last)}) was ${Math.round(trend.ratio)}× its recent daily average (${usd(trend.avgPrior)}). Sudden attention like this often fades.`, phrase: 'volume suddenly spiked' });
    else if (trend.ratio >= 0.8 && trend.ratio <= 2) add({ id: 'collapse', level: 'good', title: 'Steady trading', detail: `Yesterday's trading in its deepest pool (${usd(trend.last)}) was in line with its recent daily average (${usd(trend.avgPrior)}).`, phrase: 'steady trading' });
  } else if (trend && trend.source === 'intraday' && trend.avgPrior >= 5_000 && trend.ratio < 0.2) {
    add({ id: 'collapse', level: 'warn', title: 'Trading is drying up', detail: `The last 6 hours traded at under a fifth of the 24-hour pace.`, phrase: 'trading is drying up' });
  }

  // --- Price swings ---
  if (change.h24 !== null && change.h24 >= THRESHOLDS.pumpH24) {
    add({ id: 'pump', level: 'bad', title: 'Sudden pump', detail: `Price is up ${pct(change.h24, { digits: 0 })} in 24 hours. Moves this fast often reverse just as fast.`, phrase: `the price jumped ${pct(change.h24, { digits: 0 })} in a day` });
  } else if ((change.h24 !== null && change.h24 >= THRESHOLDS.riseH24) || (change.h1 !== null && change.h1 >= THRESHOLDS.pumpH1)) {
    const big = change.h1 !== null && change.h1 >= THRESHOLDS.pumpH1;
    add({ id: 'pump', level: 'warn', title: 'Sharp rise', detail: big ? `Price is up ${pct(change.h1, { digits: 0 })} in the last hour.` : `Price is up ${pct(change.h24, { digits: 0 })} in 24 hours.`, phrase: 'the price is spiking' });
  }
  if (change.h24 !== null && change.h24 <= THRESHOLDS.crashH24) {
    add({ id: 'drop', level: 'bad', title: 'Price crash', detail: `Price is down ${pct(-change.h24, { sign: false, digits: 0 })} in 24 hours.`, phrase: 'the price has crashed' });
  } else if (change.h24 !== null && change.h24 <= THRESHOLDS.dropH24) {
    add({ id: 'drop', level: 'warn', title: 'Big drop', detail: `Price is down ${pct(-change.h24, { sign: false, digits: 0 })} in 24 hours.`, phrase: 'the price dropped hard today' });
  }

  // --- Age ---
  if (oldestDays !== null) {
    if (oldestDays < 1) add({ id: 'age', level: 'warn', title: 'Brand new', detail: 'Its first pool is less than a day old. Most new tokens stop trading within days.', phrase: 'it is less than a day old' });
    else if (oldestDays < 7) add({ id: 'age', level: 'info', title: 'Under a week old', detail: 'Its first pool is less than a week old, so there is little track record.', phrase: 'it is under a week old' });
    else if (oldestDays >= 90) add({ id: 'age', level: 'good', title: 'Has a track record', detail: `Its first pool opened ${Math.round(oldestDays)} days ago.`, phrase: 'a long track record' });
  }

  // --- Solana on-chain (mint account) ---
  const mintAuth = mint ? (mint.mintAuthority ? 'yes' : 'no') : info?.mint_authority ?? null;
  const freezeAuth = mint ? (mint.freezeAuthority ? 'yes' : 'no') : info?.freeze_authority ?? null;
  const src = mint ? 'Read live from the Solana blockchain.' : 'From CoinGecko (Solana read unavailable).';
  if (mintAuth === 'yes') add({ id: 'mint', level: 'bad', title: 'Creator can print more', detail: `Mint authority is still on, so someone can create new tokens and dilute holders. ${src}`, phrase: 'the creator can still print more tokens' });
  else if (mintAuth === 'no') add({ id: 'mint', level: 'good', title: 'Supply is fixed', detail: `Mint authority is off, so no one can print more. ${src}`, phrase: 'a fixed supply' });
  if (freezeAuth === 'yes') add({ id: 'freeze', level: 'bad', title: 'Creator can freeze wallets', detail: `Freeze authority is still on, so someone can lock your tokens and stop you selling. ${src}`, phrase: 'the creator can freeze wallets', cap: true });
  else if (freezeAuth === 'no') add({ id: 'freeze', level: 'good', title: 'No one can freeze wallets', detail: `Freeze authority is off. ${src}`, phrase: 'no freeze power' });
  if (mintAuth === null && freezeAuth === null) gaps.push('Mint and freeze authority could not be read from Solana or CoinGecko.');

  for (const ext of mint?.extensions || []) {
    const d = DANGEROUS_EXT[ext.extension];
    if (d) add({ id: `ext-${ext.extension}`, ...d });
    if (ext.extension === 'transferFeeConfig') {
      const bps = toNum(ext.state?.newerTransferFee?.transferFeeBasisPoints) ?? toNum(ext.state?.olderTransferFee?.transferFeeBasisPoints);
      if (bps) add({ id: 'ext-fee', level: 'warn', title: 'Transfer tax', detail: `Every transfer pays a ${(bps / 100).toFixed(2)}% fee set by the creator.`, phrase: `every transfer is taxed ${(bps / 100).toFixed(2)}%` });
    }
    if (ext.extension === 'defaultAccountState' && ext.state?.accountState === 'frozen') {
      add({ id: 'ext-frozen', level: 'bad', title: 'New wallets start frozen', detail: 'New holders are frozen by default and need the creator to unlock them.', phrase: 'new holders start frozen', cap: true });
    }
  }

  // --- Holders ---
  if (top10 !== null) {
    const note = ' (This can include exchange and pool wallets.)';
    if (top10 > 80) add({ id: 'holders', level: 'bad', title: 'A few wallets own almost everything', detail: `The top 10 wallets hold ${pct(top10, { sign: false, digits: 0 })} of the supply.${note}`, phrase: `the top 10 wallets hold ${pct(top10, { sign: false, digits: 0 })}` });
    else if (top10 > 50) add({ id: 'holders', level: 'warn', title: 'Concentrated ownership', detail: `The top 10 wallets hold ${pct(top10, { sign: false, digits: 0 })} of the supply. If they sell, the price falls.${note}`, phrase: `the top 10 wallets hold ${pct(top10, { sign: false, digits: 0 })}` });
    else if (top10 < 30) add({ id: 'holders', level: 'good', title: 'Widely held', detail: `The top 10 wallets hold just ${pct(top10, { sign: false, digits: 0 })}.`, phrase: 'wide ownership' });
  } else {
    add({ id: 'holders', level: 'warn', title: 'No holder data', detail: 'CoinGecko has no holder breakdown for this token yet, so we cannot check how concentrated ownership is.', phrase: 'there is no holder breakdown yet' });
  }

  if (!ohlcv) {
    const i = gaps.findIndex((g) => g.startsWith('Daily volume history'));
    if (i >= 0) gaps[i] += ' The volume trend uses the last 6 hours instead.';
    else gaps.push('Daily volume history was unavailable, so the volume trend uses the last 6 hours instead.');
  }

  // --- Grade ---
  const bad = checks.filter((c) => c.level === 'bad');
  const warn = checks.filter((c) => c.level === 'warn');
  let score = 100 - 22 * bad.length - 8 * warn.length;
  if (checks.some((c) => c.cap)) score = Math.min(score, 54);
  score = Math.max(0, score);
  let g = gradeFor(score);
  // A Warning caps the grade at C ("Some risk") or lower. Cautions alone still cap at B.
  // Never call a token "Healthy" while a Caution or Warning is on the card.
  if (bad.length && (g.letter === 'A' || g.letter === 'B')) g = GRADES.find((x) => x.letter === 'C');
  else if (warn.length && g.letter === 'A') g = GRADES.find((x) => x.letter === 'B');
  const issues = [...bad, ...warn].slice(0, 2).map((c) => c.phrase);
  const goods = checks.filter((c) => c.level === 'good').slice(0, 2).map((c) => c.phrase);
  const reason = writeReason(g.letter, issues, goods);

  checks.sort((a, b) => LEVELS[a.level].rank - LEVELS[b.level].rank);

  return {
    found: true,
    name: attrs.name || deepest?.name || 'Unknown token',
    symbol: attrs.symbol || '',
    image: attrs.image_url && !String(attrs.image_url).includes('missing') ? attrs.image_url : null,
    metrics: { price, volume24h, liquidity, poolCount: poolAttrs.length, oldestPool, oldestDays, change, buys24, sells24, sellers24, impact, volLiq, trend, top10, holders, mintAuth, freezeAuth, program: mint?.program || null, gtScore: toNum(info?.gt_score) },
    pools: byDepth,
    checks,
    grade: { ...g, score, reason },
    gaps,
  };
}

function joinAnd(list) {
  return list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function writeReason(letter, issues, goods) {
  if (!issues.length && !goods.length) return 'Not much to go on yet: no red flags found, but little data either.';
  if (!issues.length) return `${cap(joinAnd(goods))}, with no red flags found.`;
  if (letter === 'A' || letter === 'B') return `${cap(goods.length ? joinAnd(goods) : 'mostly fine')}, but ${joinAnd(issues)}.`;
  return `${cap(joinAnd(issues))}.${goods.length ? ` On the plus side: ${joinAnd(goods)}.` : ''}`;
}
