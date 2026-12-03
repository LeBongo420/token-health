import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/analyze.js';
import { renderReport, renderSurvival } from '../src/render.js';
import { summarize, milestoneView } from '../src/survival.js';
import { NOW, healthy, pool, token, mint } from './helpers.mjs';

const ADDR = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';

test('report shows the grade as a letter and a word, not colour alone', () => {
  const html = renderReport(analyze(healthy()), ADDR, NOW);
  assert.match(html, /<div class="letter">A<\/div>/);
  assert.match(html, /Grade A: Healthy/);
  assert.match(html, /class="tag">Good sign</);
});

test('warnings carry the word "Warning" and an icon', () => {
  const r = analyze(healthy({ mint: mint({ freezeAuthority: 'F'.repeat(32) }) }));
  const html = renderReport(r, ADDR, NOW);
  assert.match(html, /class="ico bad" aria-hidden="true">!<\/span><div><div class="tag">Warning</);
  assert.match(html, /Yes — freeze authority on/);
  assert.match(html, /class="grade low"/); // D/F also get a different border shape
});

test('token names from the API are escaped', () => {
  const r = analyze(healthy({ token: { ...token(), name: '<script>x</script>' } }));
  const html = renderReport(r, ADDR, NOW);
  assert.ok(!html.includes('<script>x'));
  assert.ok(html.includes('&lt;script&gt;x'));
});

test('missing data is listed, never hidden', () => {
  const r = analyze(healthy({ info: null, ohlcv: null, gaps: ['Token info: CoinGecko returned 500 for /x'] }));
  const html = renderReport(r, ADDR, NOW);
  assert.match(html, /What we could not check/);
  assert.match(html, /CoinGecko returned 500/);
  assert.match(html, /no holder breakdown/);
});

test('not-found report explains why', () => {
  const r = analyze({ token: null, pools: [], now: NOW });
  r.mint = { exists: true, isMint: false };
  const html = renderReport(r, ADDR, NOW);
  assert.match(html, /No trading data found/);
  assert.match(html, /not a token mint/);
});

test('survival page: small groups say "too few to say", pending milestones show a due date', () => {
  const pools = Array.from({ length: 12 }, (_, i) => ({ token: `t${i}`, dex: i < 11 ? 'pump-fun' : 'bags', dex_name: i < 11 ? 'Pump.fun' : 'Bags.fm' }));
  const states = Object.fromEntries(pools.map((p, i) => [p.token, { reserve: 100, volume24h: i < 3 ? 5000 : 0, graduated: false }]));
  const cohorts = [{ id: 'c1', captured_at: new Date(NOW - 3 * 3600e3).toISOString(), pools, checks: {} }];
  const live = { c1: summarize(pools, states) };
  const html = renderSurvival({ cohorts, views: milestoneView(cohorts, live, NOW), liveNow: live, now: NOW });
  assert.match(html, /Too few to say \(0\/1\)/);
  assert.match(html, /Due 4 Dec 2026/);
  assert.match(html, /Due 10 Dec 2026/);
  assert.match(html, /Due 2 Jan 2027/);
  assert.match(html, /The first 30-day reading is due later, after the 15 Dec 2026 entry deadline, so it cannot be shown before then/);
  assert.ok(!/Due later, after the 15 Dec 2026 entry deadline/.test(html.split('After 24 hours')[1].split('After 30 days')[0]), '24h and 7d cards must not use the after-deadline wording');
  assert.match(html, /25% still trading/);
  assert.match(html, /3 hours after launch, 25%/);
  assert.ok(!/Most never get past their first few buyers/.test(html));
  assert.ok(!/assume it will probably stop trading soon/.test(html));
  assert.match(html, /not a 24-hour or 7-day survival reading/);
  assert.ok(!/pilot|23 Oct/.test(html));
});

test('a real 7-day reading can support a survival conclusion', () => {
  const pools = Array.from({ length: 20 }, (_, i) => ({ token: `t${i}`, dex: 'pump-fun', dex_name: 'Pump.fun' }));
  const states = Object.fromEntries(pools.map((p, i) => [p.token, { reserve: 100, volume24h: i < 2 ? 5000 : 0, graduated: false }]));
  const summary = summarize(pools, states);
  const cohorts = [{ id: 'old', captured_at: new Date(NOW - 8 * 86400000).toISOString(), pools, checks: { '7d': { age_days: 7, summary } } }];
  const html = renderSurvival({ cohorts, views: milestoneView(cohorts, { old: summary }, NOW), liveNow: { old: summary }, now: NOW });
  assert.match(html, /Most never get past their first few buyers/);
  assert.match(html, /assume it will probably stop trading soon/);
});

test('a strong 7-day result does not say launches will stop trading soon', () => {
  const pools = Array.from({ length: 20 }, (_, i) => ({ token: `t${i}`, dex: 'pump-fun', dex_name: 'Pump.fun' }));
  const states = Object.fromEntries(pools.map((p, i) => [p.token, { reserve: 20000, volume24h: i < 18 ? 5000 : 0, graduated: false }]));
  const summary = summarize(pools, states);
  const cohorts = [{ id: 'old', captured_at: new Date(NOW - 8 * 86400000).toISOString(), pools, checks: { '7d': { age_days: 7, summary } } }];
  const html = renderSurvival({ cohorts, views: milestoneView(cohorts, { old: summary }, NOW), liveNow: { old: summary }, now: NOW });
  assert.equal(summary.total.trading, 18);
  assert.match(html, /90% of 20 new launches were still trading after 7 days/);
  assert.ok(!/assume it will probably stop trading soon/.test(html));
  assert.ok(!/Most never get past their first few buyers/.test(html));
  assert.match(html, /After 7 days, 90% of the saved launches were still trading/);
});

test('survival page with no cohorts says how to make one', () => {
  assert.match(renderSurvival({ cohorts: [], views: [], liveNow: {} }), /No launch cohorts saved yet/);
});

test('report lists pools by depth with their DEX', () => {
  const r = analyze(healthy({ pools: [pool({ reserve: 900, address: 'a', name: 'SMALL / SOL' }), pool({ reserve: 900000, address: 'b', name: 'DEEP / SOL' })] }));
  const html = renderReport(r, ADDR, NOW);
  assert.ok(html.indexOf('DEEP / SOL') < html.indexOf('SMALL / SOL'));
  assert.match(html, /Raydium · DEEP/);
});
