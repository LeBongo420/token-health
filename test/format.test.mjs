import test from 'node:test';
import assert from 'node:assert/strict';
import { usd, pct, age, isSolanaAddress, escapeHtml, toNum, shortAddr } from '../src/format.js';

test('usd formats big, small and missing values', () => {
  assert.equal(usd(3_220_000), '$3.22M');
  assert.equal(usd(1_500_000_000), '$1.5B');
  assert.equal(usd(45_300), '$45.3K');
  assert.equal(usd(1418.83), '$1,418.83');
  assert.equal(usd(0.2101), '$0.2101');
  assert.equal(usd(0.0000017946), '$0.00000179');
  assert.equal(usd(null), '—');
  assert.equal(usd(0), '$0');
  assert.equal(usd(10000, { compact: false }), '$10,000');
});

test('pct adds a plus sign only to rises', () => {
  assert.equal(pct(12.34), '+12.3%');
  assert.equal(pct(-5), '-5.0%');
  assert.equal(pct(65, { sign: false, digits: 0 }), '65%');
  assert.equal(pct(undefined), '—');
});

test('age reads naturally', () => {
  const now = Date.parse('2026-12-03T12:00:00Z');
  assert.equal(age('2026-12-03T11:30:00Z', now), '30 min');
  assert.equal(age('2026-12-02T12:00:00Z', now), '24 hours');
  assert.equal(age('2026-11-23T12:00:00Z', now), '10 days');
  assert.equal(age('2024-03-19T03:11:43Z', now), '2.7 years');
  assert.equal(age('2026-06-03T12:00:00Z', now), '6 months');
  assert.equal(age('nope', now), '—');
});

test('Solana address check accepts base58 mints and rejects junk', () => {
  assert.ok(isSolanaAddress('JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'));
  assert.ok(isSolanaAddress('  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 '));
  assert.ok(!isSolanaAddress('0x6b175474e89094c44da98b954eedeac495271d0f'));
  assert.ok(!isSolanaAddress('hello'));
  assert.ok(!isSolanaAddress('JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvC0')); // 0 is not base58
});

test('escapeHtml neutralises markup from token names', () => {
  assert.equal(escapeHtml('<img src=x onerror="a">'), '&lt;img src=x onerror=&quot;a&quot;&gt;');
});

test('toNum and shortAddr', () => {
  assert.equal(toNum('1.5'), 1.5);
  assert.equal(toNum('abc'), null);
  assert.equal(shortAddr('JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'), 'JUPy…DvCN');
});
