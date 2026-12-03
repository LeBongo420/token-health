import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, sellImpact, gradeFor, volumeTrend, writeReason } from '../src/analyze.js';
import { NOW, daysAgo, pool, token, info, mint, steadyOhlcv, healthy } from './helpers.mjs';

const ids = (r, level) => r.checks.filter((c) => !level || c.level === level).map((c) => c.id);

test('no token and no pools means not found, with a reason', () => {
  const r = analyze({ token: null, info: null, pools: [], now: NOW });
  assert.equal(r.found, false);
  assert.equal(r.grade, null);
  assert.match(r.gaps[0], /no trading pools/);
});

test('a deep, old, fixed-supply token gets an A with a written reason', () => {
  const r = analyze(healthy());
  assert.equal(r.grade.letter, 'A');
  assert.equal(r.grade.word, 'Healthy');
  assert.deepEqual(ids(r, 'bad'), []);
  assert.ok(ids(r, 'good').includes('mint') && ids(r, 'good').includes('freeze'));
  assert.match(r.grade.reason, /^Deep liquidity/);
  assert.match(r.grade.reason, /no red flags/);
});

test('thin liquidity is a warning and makes selling hard', () => {
  const r = analyze(healthy({ token: token({ reserve: 1400, vol24: 14 }), pools: [pool({ reserve: 1400, vol24: 14, vol6: 0 })] }));
  assert.ok(ids(r, 'bad').includes('liquidity'));
  assert.ok(ids(r, 'bad').includes('sell'));
  assert.ok(ids(r, 'bad').includes('volume'));
  assert.equal(r.grade.letter, 'F');
  assert.match(r.grade.reason, /^Liquidity is very thin/);
});

test('freeze authority caps the grade at D even when everything else is fine', () => {
  const r = analyze(healthy({ mint: mint({ freezeAuthority: 'Frz1111111111111111111111111111111111111111' }) }));
  assert.ok(ids(r, 'bad').includes('freeze'));
  assert.equal(r.grade.letter, 'D');
  assert.ok(r.grade.score <= 54);
});

test('mint authority falls back to CoinGecko when the Solana read fails', () => {
  const r = analyze(healthy({ mint: null, info: info(20, { mint_authority: 'yes', freeze_authority: 'no' }) }));
  const c = r.checks.find((x) => x.id === 'mint');
  assert.equal(c.level, 'bad');
  assert.match(c.detail, /From CoinGecko/);
});

test('unknown authorities are reported as a data gap', () => {
  const r = analyze(healthy({ mint: null, info: info(20) }));
  assert.ok(r.gaps.some((g) => /Mint and freeze authority could not be read/.test(g)));
});

test('sudden pump and crash are flagged in words', () => {
  const up = analyze(healthy({ pools: [pool({ h24: 250 })] }));
  assert.equal(up.checks.find((c) => c.id === 'pump').level, 'bad');
  assert.equal(up.checks.find((c) => c.id === 'pump').title, 'Sudden pump');
  const hour = analyze(healthy({ pools: [pool({ h1: 30, h24: 10 })] }));
  assert.equal(hour.checks.find((c) => c.id === 'pump').level, 'warn');
  const down = analyze(healthy({ pools: [pool({ h24: -60 })] }));
  assert.equal(down.checks.find((c) => c.id === 'drop').title, 'Price crash');
});

test('volume collapse uses yesterday versus the recent daily average', () => {
  const r = analyze(healthy({ ohlcv: steadyOhlcv(100000, 10000) }));
  const c = r.checks.find((x) => x.id === 'collapse');
  assert.equal(c.level, 'bad');
  assert.equal(c.title, 'Volume collapse');
  assert.match(c.detail, /90% below/);
  const half = analyze(healthy({ ohlcv: steadyOhlcv(100000, 40000) }));
  assert.equal(half.checks.find((x) => x.id === 'collapse').level, 'warn');
});

test('a sudden volume spike is a caution, not "steady"', () => {
  const r = analyze(healthy({ ohlcv: steadyOhlcv(100000, 900000) }));
  assert.equal(r.checks.find((x) => x.id === 'spike').level, 'warn');
  assert.ok(!r.checks.some((x) => x.id === 'collapse'));
});

test('without daily history the trend falls back to the 6h pace and says so', () => {
  const r = analyze(healthy({ ohlcv: null, pools: [pool({ vol24: 400000, vol6: 5000 })] }));
  assert.equal(r.checks.find((x) => x.id === 'collapse').title, 'Trading is drying up');
  assert.ok(r.gaps.some((g) => /Daily volume history/.test(g)));
});

test('many buys and zero sells is a possible sell block and caps the grade', () => {
  const r = analyze(healthy({ pools: [pool({ buys: 80, sells: 0 })] }));
  assert.ok(ids(r, 'bad').includes('nosells'));
  assert.ok(r.grade.score <= 54);
});

test('honeypot flag from CoinGecko is a warning', () => {
  const r = analyze(healthy({ info: info(20, { is_honeypot: 'yes' }) }));
  assert.ok(ids(r, 'bad').includes('honeypot'));
});

test('Token-2022 permanent delegate and transfer fee are flagged', () => {
  const r = analyze(healthy({ mint: mint({ program: 'Token-2022', extensions: [
    { extension: 'permanentDelegate', state: { delegate: 'x' } },
    { extension: 'transferFeeConfig', state: { newerTransferFee: { transferFeeBasisPoints: 250 } } },
    { extension: 'tokenMetadata', state: {} },
  ] }) }));
  assert.ok(ids(r, 'bad').includes('ext-permanentDelegate'));
  const fee = r.checks.find((c) => c.id === 'ext-fee');
  assert.equal(fee.level, 'warn');
  assert.match(fee.detail, /2\.50%/);
  assert.ok(r.grade.score <= 54);
});

test('holder concentration bands', () => {
  assert.equal(analyze(healthy({ info: info(90) })).checks.find((c) => c.id === 'holders').level, 'bad');
  assert.equal(analyze(healthy({ info: info(65) })).checks.find((c) => c.id === 'holders').level, 'warn');
  assert.equal(analyze(healthy({ info: info(12) })).checks.find((c) => c.id === 'holders').level, 'good');
});

test('missing holder data is a Caution and the grade is not Healthy', () => {
  const r = analyze(healthy({ info: null }));
  const c = r.checks.find((x) => x.id === 'holders');
  assert.equal(c.level, 'warn');
  assert.equal(c.title, 'No holder data');
  assert.match(c.detail, /no holder breakdown/);
  assert.ok(!r.gaps.some((g) => /holder breakdown/.test(g)), 'missing holders is a Caution, not only a gap');
  assert.notEqual(r.grade.word, 'Healthy');
  assert.equal(r.grade.letter, 'B');
  assert.equal(r.grade.word, 'Mostly healthy');
});

test('top-10 wallets holding 65% is a Caution and the grade is not Healthy', () => {
  const r = analyze(healthy({ info: info(65) }));
  assert.equal(r.checks.find((c) => c.id === 'holders').level, 'warn');
  assert.notEqual(r.grade.word, 'Healthy');
  assert.equal(r.grade.letter, 'B');
  assert.equal(r.grade.word, 'Mostly healthy');
  assert.match(r.grade.reason, /top 10 wallets hold 65%/);
});

test('a single Warning caps the grade at C or lower', () => {
  const r = analyze(healthy({ mint: mint({ mintAuthority: 'Mint11111111111111111111111111111111111111' }) }));
  assert.equal(r.checks.find((c) => c.id === 'mint').level, 'bad');
  assert.deepEqual(r.checks.filter((c) => c.level === 'warn').map((c) => c.id), []);
  assert.ok(['C', 'D', 'F'].includes(r.grade.letter), r.grade.letter);
  assert.notEqual(r.grade.word, 'Healthy');
  assert.notEqual(r.grade.word, 'Mostly healthy');
  assert.equal(r.grade.letter, 'C');
  assert.equal(r.grade.word, 'Some risk');
});

test('a Warning plus a Caution still caps the grade at C or lower', () => {
  const r = analyze(healthy({
    mint: mint({ mintAuthority: 'Mint11111111111111111111111111111111111111' }),
    info: info(65),
  }));
  assert.equal(r.checks.find((c) => c.id === 'mint').level, 'bad');
  assert.equal(r.checks.find((c) => c.id === 'holders').level, 'warn');
  assert.ok(['C', 'D', 'F'].includes(r.grade.letter), r.grade.letter);
  assert.notEqual(r.grade.word, 'Healthy');
  assert.notEqual(r.grade.word, 'Mostly healthy');
  assert.equal(r.grade.letter, 'C');
  assert.equal(r.grade.word, 'Some risk');
});

test('brand-new pools get a caution', () => {
  const r = analyze(healthy({ pools: [pool({ created: daysAgo(0.2) })] }));
  assert.equal(r.checks.find((c) => c.id === 'age').title, 'Brand new');
});

test('bot-like volume far above liquidity is a caution', () => {
  const r = analyze(healthy({ token: token({ reserve: 60000, vol24: 3_000_000 }), pools: [pool({ reserve: 60000, vol24: 3_000_000, vol6: 750000 })] }));
  assert.equal(r.checks.find((c) => c.id === 'churn').level, 'warn');
});

test('checks are ordered Warning, Caution, Note, Good sign', () => {
  const r = analyze(healthy({ info: info(65), pools: [pool({ h24: 250, created: daysAgo(3) })] }));
  const order = { bad: 0, warn: 1, info: 2, good: 3 };
  const ranks = r.checks.map((c) => order[c.level]);
  assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b));
});

test('deepest pool drives price swings and sell estimate; liquidity uses the token total', () => {
  const r = analyze(healthy({ pools: [pool({ reserve: 2000, h24: -10, address: 'small' }), pool({ reserve: 800000, h24: 3, address: 'deep' })] }));
  assert.equal(r.pools[0].address, 'deep');
  assert.equal(r.metrics.change.h24, 3);
  assert.equal(r.metrics.liquidity, 500000);
  assert.equal(r.metrics.poolCount, 2);
});

test('sellImpact follows constant-product maths', () => {
  assert.equal(sellImpact(null, 1000), null);
  assert.ok(Math.abs(sellImpact(2000, 1000) - 50) < 1e-9);
  assert.ok(sellImpact(2_000_000, 1000) < 0.1);
});

test('grade bands and reasons', () => {
  assert.equal(gradeFor(100).letter, 'A');
  assert.equal(gradeFor(70).letter, 'B');
  assert.equal(gradeFor(55).letter, 'C');
  assert.equal(gradeFor(55).word, 'Some risk');
  assert.equal(gradeFor(40).letter, 'D');
  assert.equal(gradeFor(0).letter, 'F');
  assert.equal(writeReason('B', ['the top 10 wallets hold 65%'], ['deep liquidity']), 'Deep liquidity, but the top 10 wallets hold 65%.');
  assert.equal(writeReason('F', ['liquidity is very thin', 'hardly anyone is trading it'], []), 'Liquidity is very thin and hardly anyone is trading it.');
});

test('volumeTrend returns null with no data', () => {
  assert.equal(volumeTrend(null, null), null);
});

test('a failed daily-history request is reported once, with the fallback explained', () => {
  const r = analyze(healthy({ ohlcv: null, gaps: ['Daily volume history: could not reach CoinGecko'] }));
  const g = r.gaps.filter((x) => x.startsWith('Daily volume history'));
  assert.equal(g.length, 1);
  assert.match(g[0], /uses the last 6 hours instead/);
});
