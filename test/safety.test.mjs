// Guards for things that must never ship: keys, IP addresses, signing code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const SKIP = new Set(['.git', 'node_modules', 'screenshots']);
function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    if (SKIP.has(f)) return [];
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}
const text = files(ROOT).filter((f) => /\.(js|mjs|html|css|md|json)$/.test(f)).map((f) => [f, readFileSync(f, 'utf8')]);

test('no API keys or secrets in the source', () => {
  for (const [f, t] of text) {
    assert.ok(!/CG-[A-Za-z0-9]{16,}/.test(t), `CoinGecko-style key in ${f}`);
    assert.ok(!/api[-_]?key=[A-Za-z0-9]{8,}/i.test(t), `key in URL in ${f}`);
    assert.ok(!/helius-rpc\.com\/\?api-key/i.test(t), `Helius URL in ${f}`);
    assert.ok(!/BEGIN [A-Z ]*PRIVATE KEY/.test(t), `private key in ${f}`);
  }
});

test('no IPv4 addresses anywhere', () => {
  for (const [f, t] of text) {
    const m = t.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/);
    assert.equal(m, null, `IP-like string ${m?.[0]} in ${f}`);
  }
});

test('read-only: no signing, sending or wallet code', () => {
  for (const [f, t] of text.filter(([f]) => /\/src\//.test(f))) {
    assert.ok(!/sendTransaction|signTransaction|requestAirdrop|window\.solana|phantom/i.test(t), `write/wallet code in ${f}`);
  }
});

test('only cohorts saved from 3 Dec 2026 onwards are shipped', () => {
  const dir = join(ROOT, 'cohorts');
  const idx = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
  const names = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json');
  assert.deepEqual(idx.cohorts.slice().sort(), names.slice().sort());
  for (const f of names) {
    assert.match(f, /^2026-12-/);
    const c = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    assert.ok(Date.parse(c.captured_at) >= Date.parse('2026-12-01T00:00:00Z'), c.captured_at);
  }
});
