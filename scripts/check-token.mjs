#!/usr/bin/env node
// Command-line version of the token check: node scripts/check-token.mjs <mint>
import { makeClient } from '../src/api.js';
import { analyze, LEVELS } from '../src/analyze.js';
import { usd } from '../src/format.js';

const mint = process.argv[2];
if (!mint) { console.log('Usage: node scripts/check-token.mjs <solana token mint>'); process.exit(1); }
const b = await makeClient({ demoKey: process.env.CG_DEMO_API_KEY || null }).tokenBundle(mint);
const r = analyze(b);
if (!r.found) { console.log('Not found:', r.gaps.join(' ')); process.exit(0); }
console.log(`${r.name} (${r.symbol})  Grade ${r.grade.letter} · ${r.grade.word} [score ${r.grade.score}]`);
console.log(r.grade.reason);
console.log(`Liquidity ${usd(r.metrics.liquidity)} · 24h vol ${usd(r.metrics.volume24h)} · pools ${r.metrics.poolCount} · program ${r.metrics.program}`);
for (const c of r.checks) console.log(`  [${LEVELS[c.level].word}] ${c.title}: ${c.detail}`);
for (const g of r.gaps) console.log(`  [Gap] ${g}`);
