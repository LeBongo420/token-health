import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, tokenState, milestoneView, merge, headline, share } from '../src/survival.js';

const NOW = Date.parse('2026-12-03T12:00:00Z');
const iso = (d) => new Date(NOW - d * 86400000).toISOString();
const pools = [
  { token: 'a', dex: 'pump-fun', dex_name: 'Pump.fun' },
  { token: 'b', dex: 'pump-fun', dex_name: 'Pump.fun' },
  { token: 'c', dex: 'pump-fun', dex_name: 'Pump.fun' },
  { token: 'd', dex: 'meteora-dbc', dex_name: 'Meteora DBC' },
];
const states = {
  a: tokenState({ total_reserve_in_usd: '50000', volume_usd: { h24: '20000' }, launchpad_details: { completed: true } }),
  b: tokenState({ total_reserve_in_usd: '2300', volume_usd: { h24: '0.0' }, launchpad_details: { completed: false } }),
  d: tokenState({ total_reserve_in_usd: '4000', volume_usd: { h24: '1500' } }),
};

test('tokenState reads liquidity, volume and graduation', () => {
  assert.deepEqual(states.a, { reserve: 50000, volume24h: 20000, graduated: true });
  assert.equal(states.d.graduated, null);
  assert.equal(tokenState(null), null);
});

test('summarize counts trading, liquid, graduated and vanished per launchpad', () => {
  const s = summarize(pools, states);
  assert.deepEqual(s.total, { dex: 'all', name: 'All launches', n: 4, trading: 2, liquid: 1, graduated: 1, gradKnown: 2, missing: 1 });
  assert.equal(s.byLaunchpad[0].name, 'Pump.fun');
  assert.equal(s.byLaunchpad[0].n, 3);
  assert.equal(s.byLaunchpad[0].missing, 1);
  assert.equal(s.byLaunchpad[1].trading, 1);
});

test('merge adds cohorts together', () => {
  const s = summarize(pools, states);
  const m = merge([s, s]);
  assert.equal(m.total.n, 8);
  assert.equal(m.byLaunchpad.find((g) => g.dex === 'pump-fun').trading, 2);
});

test('milestones: pending ones show a due date, reached ones prefer the recorded check', () => {
  const recorded = summarize(pools, states);
  const cohorts = [
    { id: 'old', captured_at: iso(40), pools, checks: { '30d': { age_days: 30.1, summary: recorded } } },
    { id: 'new', captured_at: iso(0.1), pools, checks: {} },
  ];
  const live = { old: summarize(pools, {}), new: summarize(pools, states) };
  const v = milestoneView(cohorts, live, NOW);
  const [d1, d7, d30] = v;
  assert.equal(d30.reached, true);
  assert.equal(d30.summary.total.trading, 2); // recorded, not the all-dead live one
  assert.deepEqual(d30.measuredAt, [30.1]);
  assert.equal(d7.reached, false); // a 40-day-old live reading must not stand in for day 7
  assert.equal(d7.nextDue, Date.parse(iso(0.1)) + 7 * 86400000);
  assert.equal(d1.reached, false);
  assert.equal(d1.nextDue, Date.parse(iso(0.1)) + 86400000);
});

test('a live reading counts for a milestone while the cohort is near that age', () => {
  const cohorts = [{ id: 'w', captured_at: iso(8), pools, checks: {} }];
  const v = milestoneView(cohorts, { w: summarize(pools, states) }, NOW);
  assert.equal(v[1].reached, true);
  assert.equal(Math.round(v[1].measuredAt[0]), 8);
  assert.equal(v[0].reached, false);
});

test('milestone with no old-enough cohort is not reached', () => {
  const v = milestoneView([{ id: 'n', captured_at: iso(2), pools }], {}, NOW);
  assert.equal(v[2].reached, false);
  assert.equal(v[2].nextDue, Date.parse(iso(2)) + 30 * 86400000);
  assert.equal(headline(v[2]), null);
});

test('headline explains the number in plain words', () => {
  const s = summarize(pools, states);
  const h = headline({ reached: true, label: '7 days', summary: s });
  assert.equal(h, '50% of 4 new launches were still trading after 7 days. The other 2 had less than $1,000 of trades in a day, or had vanished.');
  assert.equal(share(1, 0), null);
});
