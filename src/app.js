import { makeClient } from './api.js';
import { analyze } from './analyze.js';
import { isSolanaAddress } from './format.js';
import { renderReport, renderSurvival } from './render.js';
import { summarize, tokenState, milestoneView } from './survival.js';

const $ = (s) => document.querySelector(s);
const KEY = 'th-demo-key';
const client = () => makeClient({ demoKey: localStorage.getItem(KEY) || null });
const loading = (t) => `<div class="loading"><div class="spinner" aria-hidden="true"></div>${t}</div>`;
const notice = (t, b) => `<div class="notice" role="alert"><h2>${t}</h2><p>${b}</p></div>`;

// ---------- Views ----------
function show(view) {
  for (const v of ['check', 'survival']) $(`#view-${v}`).hidden = v !== view;
  document.querySelectorAll('.seg a').forEach((a) => { if (a.dataset.view === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (view === 'survival') loadSurvival();
}
function route() {
  const hash = location.hash.replace('#', '');
  if (hash === 'survival') return show('survival');
  show('check');
  const mint = new URLSearchParams(location.search).get('mint');
  if (mint && $('#mint').value !== mint) { $('#mint').value = mint; check(mint); }
}
window.addEventListener('hashchange', route);
document.querySelectorAll('[data-view]').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  history.pushState(null, '', a.dataset.view === 'survival' ? `${location.pathname}#survival` : location.pathname + location.search);
  show(a.dataset.view);
}));
window.addEventListener('popstate', route);

// ---------- Token check ----------
let seq = 0;
async function check(address) {
  const id = ++seq;
  const out = $('#report');
  address = address.trim();
  if (!isSolanaAddress(address)) {
    out.innerHTML = notice('That does not look like a Solana address', 'Solana token addresses are 32 to 44 letters and numbers. Copy it from the token’s page and paste it here.');
    return;
  }
  out.innerHTML = loading('Reading CoinGecko and the Solana blockchain…');
  try {
    const bundle = await client().tokenBundle(address);
    if (id !== seq) return;
    const r = analyze({ ...bundle, mint: bundle.mint });
    if (!r.found) r.mint = bundle.mintRaw;
    out.innerHTML = renderReport(r, address);
    const url = new URL(location.href);
    url.searchParams.set('mint', address);
    url.hash = '';
    history.replaceState(null, '', url);
    document.documentElement.dataset.ready = '1';
    document.title = r.found ? `${r.symbol || r.name}: grade ${r.grade.letter} — Token Health` : 'Token Health';
  } catch (e) {
    if (id === seq) { out.innerHTML = notice('Could not load data', e.message); document.documentElement.dataset.ready = '1'; }
  }
}
$('#search').addEventListener('submit', (e) => { e.preventDefault(); check($('#mint').value); });
document.querySelectorAll('[data-try]').forEach((b) => b.addEventListener('click', async () => {
  let addr = b.dataset.try;
  if (addr === 'newest') {
    $('#report').innerHTML = loading('Finding a launch from the last few minutes…');
    try {
      const j = await client().newPools(1);
      const traded = (j?.data || []).find((p) => Number(p.attributes.volume_usd?.h24) > 0) || j?.data?.[0];
      addr = traded?.relationships?.base_token?.data?.id?.replace(/^solana_/, '');
    } catch (e) { $('#report').innerHTML = notice('Could not load new launches', e.message); return; }
    if (!addr) { $('#report').innerHTML = notice('No new launches returned', 'CoinGecko returned no new pools just now.'); return; }
  }
  $('#mint').value = addr;
  check(addr);
}));

// ---------- Launch survival ----------
let survivalLoaded = false;
async function loadSurvival() {
  if (survivalLoaded) return;
  survivalLoaded = true;
  const out = $('#survival');
  out.innerHTML = loading('Re-checking saved launches on CoinGecko…');
  const errors = [];
  let cohorts = [];
  try {
    const idx = await (await fetch('cohorts/index.json', { cache: 'no-cache' })).json();
    cohorts = await Promise.all(idx.cohorts.map(async (f) => (await fetch(`cohorts/${f}`, { cache: 'no-cache' })).json()));
  } catch (e) {
    errors.push(`Saved cohorts could not be loaded (${e.message}).`);
  }
  const api = client();
  const live = {};
  for (const c of cohorts) {
    try {
      const raw = await api.tokensMulti(c.pools.map((p) => p.token), { pause: 1500 });
      const states = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, tokenState(v)]));
      live[c.id] = summarize(c.pools, states);
    } catch (e) {
      errors.push(`Live re-check of cohort ${c.id} failed: ${e.message}`);
    }
  }
  const views = milestoneView(cohorts, live);
  out.innerHTML = renderSurvival({ cohorts, views, liveNow: live, errors });
  document.documentElement.dataset.ready = '1';
}

// ---------- Optional Demo key (kept in this browser only) ----------
function keyState() { $('#keystate').textContent = localStorage.getItem(KEY) ? 'Using your Demo key with api.coingecko.com.' : 'Using CoinGecko’s free keyless onchain API.'; }
$('#keyform').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#demokey').value.trim(); if (v) localStorage.setItem(KEY, v); $('#demokey').value = ''; keyState(); });
$('#keyclear').addEventListener('click', () => { localStorage.removeItem(KEY); keyState(); });
keyState();

// ---------- About sheet ----------
function openInfo() { $('#info').hidden = false; $('#info-card').focus(); }
function closeInfo() { if (!$('#info').hidden) { $('#info').hidden = true; $('#info-open').focus(); } }
$('#info-open').addEventListener('click', openInfo);
$('#info-close').addEventListener('click', closeInfo);
$('#info').addEventListener('click', (e) => { if (e.target.id === 'info') closeInfo(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeInfo(); });

route();
