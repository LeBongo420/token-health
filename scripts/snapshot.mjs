#!/usr/bin/env node
// Launch-survival cohorts.
//   node scripts/snapshot.mjs capture   -> saves the ~200 newest Solana pools as a new cohort
//   node scripts/snapshot.mjs check     -> records the 1/7/30-day result for cohorts that reached it
// Uses CoinGecko's free onchain API (GeckoTerminal). No key, no wallet, read-only.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeClient } from '../src/api.js';
import { summarize, tokenState, MILESTONES } from '../src/survival.js';
import { ageDays } from '../src/format.js';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'cohorts');
const api = makeClient({ demoKey: process.env.CG_DEMO_API_KEY || null });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function writeIndex() {
  const files = (await readdir(DIR)).filter((f) => f.endsWith('.json') && f !== 'index.json').sort();
  await writeFile(join(DIR, 'index.json'), JSON.stringify({ cohorts: files }, null, 1) + '\n');
}

async function capture(pages = 10) {
  const pools = [];
  const seen = new Set();
  for (let p = 1; p <= pages; p++) {
    const j = await api.newPools(p);
    const dexNames = Object.fromEntries((j?.included || []).filter((x) => x.type === 'dex').map((x) => [x.id, x.attributes.name]));
    const syms = Object.fromEntries((j?.included || []).filter((x) => x.type === 'token').map((x) => [x.attributes.address, x.attributes.symbol]));
    for (const d of j?.data || []) {
      const token = d.relationships.base_token.data.id.replace(/^solana_/, '');
      if (seen.has(token)) continue;
      seen.add(token);
      const dex = d.relationships.dex.data.id;
      pools.push({ pool: d.attributes.address, token, symbol: syms[token] || null, dex, dex_name: dexNames[dex] || dex, created_at: d.attributes.pool_created_at, reserve_usd: Number(d.attributes.reserve_in_usd) || 0 });
    }
    await sleep(2100);
  }
  const at = new Date();
  const id = at.toISOString().slice(0, 16).replace(':', '');
  const cohort = { id, captured_at: at.toISOString(), source: `CoinGecko onchain /networks/solana/new_pools, pages 1-${pages} (newest pools first)`, pools, checks: {} };
  await writeFile(join(DIR, `${id}.json`), JSON.stringify(cohort, null, 1) + '\n');
  await writeIndex();
  console.log(`Captured ${pools.length} new launches as cohort ${id}`);
}

async function check() {
  await writeIndex();
  const { cohorts } = JSON.parse(await readFile(join(DIR, 'index.json'), 'utf8'));
  for (const f of cohorts) {
    const path = join(DIR, f);
    const c = JSON.parse(await readFile(path, 'utf8'));
    const a = ageDays(c.captured_at);
    const due = MILESTONES.filter((m) => a >= m.days && a <= m.upTo && !c.checks?.[m.key]);
    if (!due.length) continue;
    const raw = await api.tokensMulti(c.pools.map((p) => p.token), { pause: 2100 });
    const states = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, tokenState(v)]));
    const summary = summarize(c.pools, states);
    c.checks = c.checks || {};
    // A reading only counts for a milestone while the cohort is near that age (days..upTo).
    // Missed milestones stay empty rather than being back-filled with an older reading.
    const m = due[due.length - 1];
    c.checks[m.key] = { checked_at: new Date().toISOString(), age_days: Number(a.toFixed(2)), summary };
    await writeFile(path, JSON.stringify(c, null, 1) + '\n');
    console.log(`${c.id}: recorded ${m.key} at ${a.toFixed(1)} days, ${summary.total.trading}/${summary.total.n} still trading`);
  }
}

const cmd = process.argv[2];
if (cmd === 'capture') await capture();
else if (cmd === 'check') await check();
else { console.log('Usage: node scripts/snapshot.mjs capture|check'); process.exit(1); }
