import test from 'node:test';
import assert from 'node:assert/strict';
import { makeClient, GT_BASE, CG_DEMO_BASE, SOLANA_RPCS } from '../src/api.js';

const json = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('keyless mode uses CoinGecko onchain (GeckoTerminal) with no key header', async () => {
  const calls = [];
  const c = makeClient({ fetchImpl: async (url, opts) => { calls.push({ url, opts }); return json({ data: [] }); } });
  await c.get('/networks/solana/new_pools?page=1');
  assert.equal(calls[0].url, `${GT_BASE}/networks/solana/new_pools?page=1`);
  assert.equal(calls[0].opts.headers['x-cg-demo-api-key'], undefined);
});

test('demo-key mode uses api.coingecko.com and sends the key only as a header', async () => {
  const calls = [];
  const c = makeClient({ demoKey: 'CG-test', fetchImpl: async (url, opts) => { calls.push({ url, opts }); return json({}); } });
  await c.get('/networks/solana/tokens/x');
  assert.ok(calls[0].url.startsWith(CG_DEMO_BASE));
  assert.ok(!calls[0].url.includes('CG-test'));
  assert.equal(calls[0].opts.headers['x-cg-demo-api-key'], 'CG-test');
});

test('404 becomes null, 429 is retried, other errors throw', async () => {
  let n = 0;
  const c = makeClient({ retryDelay: 1, fetchImpl: async (url) => (url.includes('missing') ? json({}, 404) : url.includes('boom') ? json({}, 500) : ++n < 2 ? json({}, 429) : json({ ok: 1 })) });
  assert.equal(await c.get('/missing'), null);
  assert.deepEqual(await c.get('/limited'), { ok: 1 });
  await assert.rejects(c.get('/boom'), /CoinGecko returned 500/);
});

test('Solana RPC falls back to the next public endpoint and only uses read methods', async () => {
  const seen = [];
  const c = makeClient({ fetchImpl: async (url, opts) => {
    seen.push({ url, method: JSON.parse(opts.body).method });
    if (url === SOLANA_RPCS[0]) return json({}, 403);
    return json({ result: { value: { owner: 'TokenzQd', data: { program: 'spl-token-2022', parsed: { type: 'mint', info: { mintAuthority: null, freezeAuthority: 'F1', supply: '10', decimals: 6, extensions: [{ extension: 'transferHook' }] } } } } } });
  } });
  const m = await c.readMint('M1');
  assert.equal(seen.length, 2);
  assert.ok(seen.every((s) => s.method === 'getAccountInfo'));
  assert.deepEqual({ program: m.program, mintAuthority: m.mintAuthority, freezeAuthority: m.freezeAuthority, ext: m.extensions.length }, { program: 'Token-2022', mintAuthority: null, freezeAuthority: 'F1', ext: 1 });
});

test('a non-mint account is recognised', async () => {
  const c = makeClient({ fetchImpl: async () => json({ result: { value: { owner: '11111111111111111111111111111111', data: ['', 'base64'] } } }) });
  assert.deepEqual(await c.readMint('W'), { exists: true, isMint: false, owner: '11111111111111111111111111111111' });
});

test('tokensMulti asks for at most 30 addresses per call', async () => {
  const sizes = [];
  const c = makeClient({ fetchImpl: async (url) => { const list = url.split('/multi/')[1].split(','); sizes.push(list.length); return json({ data: list.map((a) => ({ attributes: { address: a } })) }); } });
  const out = await c.tokensMulti(Array.from({ length: 65 }, (_, i) => `t${i}`));
  assert.deepEqual(sizes, [30, 30, 5]);
  assert.equal(Object.keys(out).length, 65);
});

test('tokenBundle survives a failing source and records the gap', async () => {
  const c = makeClient({ retryDelay: 1, fetchImpl: async (url) => {
    if (url.includes('/info')) return json({}, 500);
    if (url.includes('/pools?')) return json({ data: [{ attributes: { address: 'P1', reserve_in_usd: '10' }, relationships: { dex: { data: { id: 'pump-fun' } } } }], included: [{ id: 'pump-fun', type: 'dex', attributes: { name: 'Pump.fun' } }] });
    if (url.includes('ohlcv')) return json({ data: { attributes: { ohlcv_list: [[1, 1, 1, 1, 1, 5]] } } });
    if (url.startsWith('https://solana')) return json({ result: { value: null } });
    return json({ data: { attributes: { name: 'X' } } });
  } });
  const b = await c.tokenBundle('M');
  assert.equal(b.info, null);
  assert.ok(b.gaps.some((g) => g.startsWith('Token info')));
  assert.equal(b.pools[0].dexName, 'Pump.fun');
  assert.deepEqual(b.ohlcv, [[1, 1, 1, 1, 1, 5]]);
  assert.equal(b.mint, null);
});

test('a network error (how browsers see a rate limit) is retried, then explained', async () => {
  let n = 0;
  const c = makeClient({ retryDelay: 1, fetchImpl: async () => { if (++n < 3) throw new TypeError('Failed to fetch'); return json({ ok: 1 }); } });
  assert.deepEqual(await c.get('/x'), { ok: 1 });
  const dead = makeClient({ retryDelay: 1, fetchImpl: async () => { throw new TypeError('Failed to fetch'); } });
  await assert.rejects(dead.get('/x'), /could not reach CoinGecko/);
});
