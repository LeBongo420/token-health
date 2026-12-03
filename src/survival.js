// "Launch survival": what share of newly launched Solana tokens are still alive
// some days later, grouped by the launchpad/DEX they launched on. Pure functions.
import { toNum, ageDays } from './format.js';

export const ALIVE = {
  minVolume24h: 1_000, // "still trading": at least $1,000 traded in the last 24 hours
  minLiquidity: 10_000, // "real liquidity": at least $10,000 in its pools
};
export const MILESTONES = [
  { key: '1d', days: 1, upTo: 2, label: '24 hours' },
  { key: '7d', days: 7, upTo: 10, label: '7 days' },
  { key: '30d', days: 30, upTo: 45, label: '30 days' },
];
export const MIN_SAMPLE = 10; // below this we say "too few to say"

// Normalise a GeckoTerminal token (tokens/multi item attributes) into the few numbers we need.
export function tokenState(attrs) {
  if (!attrs) return null;
  return {
    reserve: toNum(attrs.total_reserve_in_usd) ?? 0,
    volume24h: toNum(attrs.volume_usd?.h24) ?? 0,
    graduated: attrs.launchpad_details ? Boolean(attrs.launchpad_details.completed) : null,
  };
}

export function summarize(pools, states) {
  const groups = new Map();
  const total = blank('all', 'All launches');
  for (const p of pools) {
    if (!groups.has(p.dex)) groups.set(p.dex, blank(p.dex, p.dex_name || p.dex));
    const s = states[p.token];
    for (const g of [groups.get(p.dex), total]) {
      g.n += 1;
      if (!s) { g.missing += 1; continue; }
      if (s.volume24h >= ALIVE.minVolume24h) g.trading += 1;
      if (s.reserve >= ALIVE.minLiquidity) g.liquid += 1;
      if (s.graduated !== null) { g.gradKnown += 1; if (s.graduated) g.graduated += 1; }
    }
  }
  const byLaunchpad = [...groups.values()].sort((a, b) => b.n - a.n);
  return { total, byLaunchpad };
}

function blank(dex, name) {
  return { dex, name, n: 0, trading: 0, liquid: 0, graduated: 0, gradKnown: 0, missing: 0 };
}

export function share(part, n) {
  return n > 0 ? (part / n) * 100 : null;
}

export function merge(summaries) {
  const total = blank('all', 'All launches');
  const groups = new Map();
  const addInto = (target, g) => { for (const k of ['n', 'trading', 'liquid', 'graduated', 'gradKnown', 'missing']) target[k] += g[k]; };
  for (const s of summaries) {
    addInto(total, s.total);
    for (const g of s.byLaunchpad) {
      if (!groups.has(g.dex)) groups.set(g.dex, blank(g.dex, g.name));
      addInto(groups.get(g.dex), g);
    }
  }
  return { total, byLaunchpad: [...groups.values()].sort((a, b) => b.n - a.n) };
}

// For each milestone, combine every cohort old enough to have reached it.
// Uses the result recorded at the milestone when there is one; otherwise the live
// check, but only while the cohort is still close to that age (days..upTo), so a
// much later reading is never passed off as a 24-hour one.
export function milestoneView(cohorts, live, now = Date.now()) {
  return MILESTONES.map((m) => {
    const parts = [];
    const measuredAt = [];
    let nextDue = null;
    for (const c of cohorts) {
      const a = ageDays(c.captured_at, now);
      if (a === null) continue;
      if (a < m.days) {
        const due = Date.parse(c.captured_at) + m.days * 86400000;
        nextDue = nextDue === null ? due : Math.min(nextDue, due);
        continue;
      }
      const rec = c.checks?.[m.key];
      if (rec?.summary) { parts.push(rec.summary); measuredAt.push(rec.age_days); }
      else if (live[c.id] && a <= m.upTo) { parts.push(live[c.id]); measuredAt.push(a); }
    }
    return { ...m, reached: parts.length > 0, summary: parts.length ? merge(parts) : null, measuredAt, cohorts: parts.length, nextDue };
  });
}

// Plain-English headline for one milestone.
export function headline(view) {
  if (!view.reached) return null;
  const t = view.summary.total;
  const s = share(t.trading, t.n);
  const dead = t.n - t.trading;
  return `${Math.round(s)}% of ${t.n} new launches were still trading after ${view.label}. The other ${dead} had less than $${ALIVE.minVolume24h.toLocaleString('en-US')} of trades in a day, or had vanished.`;
}
