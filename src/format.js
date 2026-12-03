// Small, pure formatting helpers. No network, no DOM.

export function toNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export function usd(v, { compact = true } = {}) {
  const n = toNum(v);
  if (n === null) return '—';
  if (n === 0) return '$0';
  const abs = Math.abs(n);
  if (compact && abs >= 1e9) return `$${trim(n / 1e9)}B`;
  if (compact && abs >= 1e6) return `$${trim(n / 1e6)}M`;
  if (compact && abs >= 1e4) return `$${trim(n / 1e3)}K`;
  if (abs >= 1) return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (abs >= 0.01) return `$${n.toFixed(4)}`;
  // Tiny prices: show significant digits rather than a wall of zeros.
  return `$${n.toPrecision(3)}`;
}

function trim(n) {
  return n.toFixed(n >= 100 ? 0 : n >= 10 ? 1 : 2).replace(/\.0+$|(\.\d*[1-9])0+$/, '$1');
}

export function pct(v, { sign = true, digits = 1 } = {}) {
  const n = toNum(v);
  if (n === null) return '—';
  const s = Math.abs(n) >= 1000 ? Math.round(n).toLocaleString('en-US') : n.toFixed(digits);
  return `${sign && n > 0 ? '+' : ''}${s}%`;
}

export function age(fromIso, now = Date.now()) {
  const t = Date.parse(fromIso);
  if (!Number.isFinite(t)) return '—';
  const mins = Math.max(0, (now - t) / 60000);
  if (mins < 60) return `${Math.round(mins)} min`;
  const hours = mins / 60;
  if (hours < 48) return `${Math.round(hours)} hours`;
  const days = hours / 24;
  if (days < 60) return `${Math.round(days)} days`;
  const months = days / 30.44;
  if (months < 24) return `${Math.round(months)} months`;
  return `${(days / 365.25).toFixed(1)} years`;
}

export function ageDays(fromIso, now = Date.now()) {
  const t = Date.parse(fromIso);
  return Number.isFinite(t) ? (now - t) / 86400000 : null;
}

// UK-style date, e.g. "10 Dec 2026".
export function ukDate(ms) {
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });
}

export function shortAddr(a) {
  return a && a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a || '';
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export function isSolanaAddress(s) {
  return typeof s === 'string' && BASE58.test(s.trim());
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
