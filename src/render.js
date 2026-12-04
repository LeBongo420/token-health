// HTML builders. Pure (string in, string out) so they can be tested without a browser.
import { usd, pct, age, shortAddr, escapeHtml as h, ukDate } from './format.js';

// Long Tail closes 15 Dec 2026, 23:59 UK (UTC+0 in December).
export const HACKATHON_DEADLINE = Date.parse('2026-12-15T23:59:00+00:00');

function readingName(label) {
  return ({ '24 hours': '24-hour', '7 days': '7-day', '30 days': '30-day' })[label] || label;
}
import { LEVELS } from './analyze.js';
import { ALIVE, MIN_SAMPLE, share, headline } from './survival.js';

const icon = (level) => `<span class="ico ${level}" aria-hidden="true">${LEVELS[level].icon}</span>`;

function explainer(...paras) {
  return paras.filter((x) => x != null && x !== '').map((x) => String(x).trim().startsWith('<') ? x : `<p>${x}</p>`).join('');
}
function cardHead(title, ...paras) {
  const body = explainer(...paras);
  if (!body) return `<h2>${title}</h2>`;
  return `<details class="disclose"><summary><h2>${title}</h2><span class="icon-btn" aria-hidden="true">i</span></summary><div class="tip-body">${body}</div></details>`;
}


export function renderReport(r, address, now = Date.now()) {
  if (!r.found) {
    return `<div class="notice" role="status"><h2>No trading data found</h2>${r.gaps.map((g) => `<p>${h(g)}</p>`).join('')}
      ${r.mint ? `<p>${r.mint.exists === false ? 'Solana also has no account at this address.' : r.mint.isMint === false ? 'Solana says this address is not a token mint. It may be a wallet or a program.' : ''}</p>` : ''}</div>`;
  }
  const m = r.metrics;
  const g = r.grade;
  const low = g.letter === 'D' || g.letter === 'F';
  const issues = r.checks.filter((c) => c.level === 'bad' || c.level === 'warn').length;
  return `<div class="cards">
  <article class="card wide summary" aria-label="Overall grade">
    <div class="grade${low ? ' low' : ''}" role="img" aria-label="Grade ${g.letter}: ${h(g.word)}"><div><div class="letter">${g.letter}</div><div class="gw">${h(g.word)}</div></div></div>
    <div>
      <div class="tokenline">${r.image ? `<img src="${h(r.image)}" alt="" loading="lazy">` : ''}<span class="name">${h(r.name)}</span><span class="sym">${h(r.symbol)}</span></div>
      <div class="addr" title="${h(address)}">${h(address)}</div>
      <p class="verdict">${h(g.reason)}</p>
      <p class="sub" style="margin-top:10px">${issues === 0 ? 'No warning signs found.' : `${issues} thing${issues === 1 ? '' : 's'} to watch. Details below.`}</p>
    </div>
  </article>

  <article class="card wide" aria-label="Key numbers">
    <div class="stats">
      ${stat('Price', usd(m.price), '')}
      ${stat('Liquidity', usd(m.liquidity), `across ${m.poolCount} pool${m.poolCount === 1 ? '' : 's'}`)}
      ${stat('24h volume', usd(m.volume24h), m.volLiq !== null ? `${m.volLiq < 10 ? m.volLiq.toFixed(1) : Math.round(m.volLiq)}× its liquidity` : '')}
      ${stat('Age', m.oldestPool ? age(m.oldestPool, now) : '—', 'since first pool')}
      ${stat('Holders', m.holders !== null ? m.holders.toLocaleString('en-US') : '—', m.top10 !== null ? `top 10 own ${pct(m.top10, { sign: false, digits: 0 })}` : 'no breakdown')}
    </div>
  </article>

  <article class="card wide" aria-label="Signs">
    ${cardHead('What we found', 'Each sign is labelled in words: Warning, Caution, Note or Good sign.')}
    <ul class="checks">${r.checks.map((c) => `<li>${icon(c.level)}<div><div class="tag">${LEVELS[c.level].word}</div><div class="t">${h(c.title)}</div><div class="d">${h(c.detail)}</div></div></li>`).join('')}</ul>
  </article>

  <article class="card" aria-label="Ease of selling">
    ${cardHead('How easy is it to sell?', 'Estimated price drop if you sold this much at once, in its deepest pool.', 'Rough estimate that treats the pool as a standard 50/50 pool. Under 1% is easy. Over 10% means you would lose a big slice of your money just by selling.')}
    <div class="rows">${[100, 1000, 10000].map((x) => `<div class="row"><span>Sell ${usd(x, { compact: false })}</span><span class="r">${m.impact[x] === null ? '—' : `price falls ~${impactText(m.impact[x])}`}</span></div>`).join('')}</div>
  </article>

  <article class="card" aria-label="Price swings">
    ${cardHead('Price swings', 'Change in its deepest pool.')}
    <div class="rows">${[['Last hour', m.change.h1], ['Last 6 hours', m.change.h6], ['Last 24 hours', m.change.h24]].map(([k, v]) => `<div class="row"><span>${k}</span><span class="r">${arrow(v)} ${pct(v)}</span></div>`).join('')}
      <div class="row"><span>Trades in 24h</span><span class="r">${m.buys24.toLocaleString('en-US')} buys · ${m.sells24.toLocaleString('en-US')} sells</span></div>
      ${m.trend ? `<div class="row"><span>${m.trend.source === 'daily' ? 'Yesterday vs recent days' : 'Last 6h pace vs 24h'}</span><span class="r">${trendText(m.trend)}</span></div>` : ''}
    </div>
  </article>

  <article class="card" aria-label="Solana on-chain checks">
    ${cardHead('On the Solana blockchain', m.program ? 'Read live from the token’s mint account.' : 'Solana read unavailable, so these come from CoinGecko.', 'If either answer is yes, the creator still has power over your tokens. Safer tokens switch both off.')}
    <div class="rows">
      <div class="row"><span>Token type</span><span class="r">${h(m.program || '—')}</span></div>
      <div class="row"><span>Can anyone print more?</span><span class="r">${yesNo(m.mintAuth, 'Yes — mint authority on', 'No — mint authority off')}</span></div>
      <div class="row"><span>Can anyone freeze wallets?</span><span class="r">${yesNo(m.freezeAuth, 'Yes — freeze authority on', 'No — freeze authority off')}</span></div>
    </div>
  </article>

  <article class="card" aria-label="Pools">
    ${cardHead('Where it trades', 'Largest pools by liquidity.')}
    <div class="rows">${r.pools.slice(0, 5).map((p) => `<div class="row"><span>${h(p.dexName || 'Unknown DEX')} · ${h(p.name)}<br><span class="few">${p.pool_created_at ? `opened ${age(p.pool_created_at, now)} ago` : ''}</span></span><span class="r">${usd(p.reserve_in_usd)}<br><span class="few">${usd(p.volume_usd?.h24)} 24h</span></span></div>`).join('') || '<p>No pools listed.</p>'}</div>
    ${r.pools.length > 5 ? `<p class="explain">And ${r.pools.length - 5} more.</p>` : ''}
  </article>

  ${r.gaps.length ? `<article class="card wide" aria-label="Missing data"><h2>What we could not check</h2><div class="rows">${r.gaps.map((x) => `<div class="row"><span>${h(x)}</span></div>`).join('')}</div></article>` : ''}
  </div>`;
}

const stat = (k, v, n) => `<div class="stat"><div class="k">${k}</div><div class="v">${v}</div><div class="n">${h(n)}</div></div>`;
const arrow = (v) => (v === null ? '' : v > 0 ? '<span aria-hidden="true">▲</span>' : v < 0 ? '<span aria-hidden="true">▼</span>' : '');
const yesNo = (v, y, n) => (v === 'yes' ? `<span aria-hidden="true">!</span> ${y}` : v === 'no' ? `<span aria-hidden="true">✓</span> ${n}` : 'Unknown');
function impactText(i) { return i < 0.1 ? 'under 0.1%' : `${i < 10 ? i.toFixed(1) : Math.round(i)}%`; }
function trendText(t) {
  const r = t.ratio;
  if (r >= 1.2) return `up ${pct((r - 1) * 100, { sign: false, digits: 0 })}`;
  if (r <= 0.8) return `down ${pct((1 - r) * 100, { sign: false, digits: 0 })}`;
  return 'about the same';
}

// ---------- Survival ----------
export function renderSurvival({ cohorts, views, liveNow, errors = [], now = Date.now() }) {
  if (!cohorts.length) {
    return `<div class="notice"><h2>No launch cohorts saved yet</h2><p>Run <code>node scripts/snapshot.mjs capture</code> to save the newest Solana launches. This page then re-checks them live.</p></div>`;
  }
  const reached = views.filter((v) => v.reached);
  const best = reached[reached.length - 1];
  const youngest = [...cohorts].sort((a, b) => Date.parse(b.captured_at) - Date.parse(a.captured_at))[0];
  const nowSummary = liveNow[youngest.id];
  const total = cohorts.reduce((s, c) => s + c.pools.length, 0);

  return `<div class="cards">
  ${views.map((v) => milestoneCard(v)).join('')}

  ${nowSummary ? `<article class="card wide" aria-label="Newest cohort"><h2>Right now</h2>
    <p class="sub">${nowSummary.total.n} tokens that launched ${age(youngest.captured_at, now)} ago.</p>
    <div class="big">${Math.round(share(nowSummary.total.trading, nowSummary.total.n))}% still trading</div>
    <p class="explain">${Math.round(share(nowSummary.total.liquid, nowSummary.total.n))}% have at least ${usd(ALIVE.minLiquidity)} of liquidity${nowSummary.total.gradKnown ? `, and ${Math.round(share(nowSummary.total.graduated, nowSummary.total.gradKnown))}% have graduated from their launchpad's starter curve` : ''}.</p>
  </article>` : ''}

  ${best ? breakdown(`By launchpad after ${best.label}`, best.summary, `Measured at ${best.measuredAt.map((d) => `${Math.round(d)} days`).join(', ')}.`) : ''}
  ${nowSummary ? breakdown('By launchpad right now', nowSummary, `Launched ${age(youngest.captured_at, now)} ago.`) : ''}

  <article class="card wide" aria-label="What this means"><h2>What this means</h2>
    ${meaning(views, nowSummary, age(youngest.captured_at, now))}
  </article>

  <article class="card wide" aria-label="How we measure"><details class="disclose">
    <summary><h2>How we measure</h2><span class="icon-btn" aria-hidden="true">i</span></summary>
    <div class="rows">
      <div class="row"><span><b>Still trading</b> means at least ${usd(ALIVE.minVolume24h, { compact: false })} traded in the last 24 hours, across all its pools.</span></div>
      <div class="row"><span><b>Real liquidity</b> means at least ${usd(ALIVE.minLiquidity, { compact: false })} sitting in its pools. Abandoned starter curves often still show about $2,000, so we set the bar higher.</span></div>
      <div class="row"><span><b>Launchpad</b> is the DEX where the token's first pool opened, as CoinGecko labels it. Groups under ${MIN_SAMPLE} tokens show "too few to say".</span></div>
      <div class="row"><span>${cohorts.length} saved cohort${cohorts.length === 1 ? '' : 's'}, ${total} launches in total. ${cohorts.map((c) => `${h(c.id)}: ${c.pools.length} launches, saved ${ukDate(Date.parse(c.captured_at))}${c.note ? ` (${h(c.note)})` : ''}`).join(' · ')}</span></div>
      <div class="row"><span>CoinGecko's free API only lists the newest few hundred pools, so a 7- or 30-day reading needs a cohort saved 7 or 30 days earlier. The 24-hour and 7-day readings fill in as the first saved cohort ages. ${deadlineNote(views)}</span></div>
    </div>
  </details></article>
  ${errors.length ? `<article class="card wide"><h2>What we could not check</h2>${errors.map((e) => `<p>${h(e)}</p>`).join('')}</article>` : ''}
  </div>`;
}

function afterDeadline(v) {
  return Boolean(v.nextDue && v.nextDue > HACKATHON_DEADLINE);
}

function deadlineNote(views) {
  const late = views.filter((v) => !v.reached && afterDeadline(v));
  if (!late.length) return '';
  return late.map((v) => `The first ${readingName(v.label)} reading is due ${ukDate(v.nextDue)}, after the 15 Dec 2026 entry deadline, so it cannot be shown before then.`).join(' ');
}

function milestoneCard(v) {
  if (!v.reached) {
    const late = afterDeadline(v);
    const due = v.nextDue ? `Due ${ukDate(v.nextDue)}` : 'No cohort yet';
    const sub = late
      ? `The first ${readingName(v.label)} reading is due later, after the 15 Dec 2026 entry deadline, so it cannot be shown before then.`
      : (v.nextDue ? 'Not reached yet. The page fills this in when the first saved cohort is old enough.' : '');
    return `<article class="card third milestone" aria-label="After ${v.label}"><details class="disclose">
      <summary><div><div class="lab">After ${v.label}</div><div class="pending">${due}</div></div><span class="icon-btn" aria-hidden="true">i</span></summary>
      ${sub ? `<div class="tip-body"><p>${sub}</p></div>` : ''}
    </details></article>`;
  }
  const t = v.summary.total;
  const s = share(t.trading, t.n);
  return `<article class="card third milestone" aria-label="After ${v.label}"><div class="lab">After ${v.label}</div>
    <div class="pctbig">${Math.round(s)}%</div>
    <p class="sub">still trading. ${t.trading} of ${t.n} launches${t.n < MIN_SAMPLE * 3 ? ' (small sample)' : ''}. Measured at ${v.measuredAt.map((d) => `day ${Math.round(d)}`).join(', ')}.</p></article>`;
}

function meter(part, n) {
  if (n < MIN_SAMPLE) return `<span class="few">Too few to say (${part}/${n})</span>`;
  const s = share(part, n);
  return `<div class="meter"><div class="track" aria-hidden="true"><div class="fill" style="width:${s.toFixed(1)}%"></div></div><b>${Math.round(s)}%</b></div>`;
}

function breakdown(title, summary, note) {
  const rows = [...summary.byLaunchpad, summary.total];
  return `<article class="card wide" aria-label="${h(title)}"><h2>${h(title)}</h2><p class="sub">${h(note)}</p>
  <div class="scroll"><table>
    <thead><tr><th>Launchpad</th><th class="num">Launches</th><th>Still trading</th><th class="hide-sm">Real liquidity</th><th class="hide-sm">Graduated</th></tr></thead>
    <tbody>${rows.map((g) => `<tr${g.dex === 'all' ? ' style="font-weight:700"' : ''}><td>${h(g.name)}</td><td class="num">${g.n}</td><td>${meter(g.trading, g.n)}</td><td class="hide-sm">${meter(g.liquid, g.n)}</td><td class="hide-sm">${g.gradKnown ? meter(g.graduated, g.gradKnown) : '<span class="few">Not tracked</span>'}</td></tr>`).join('')}</tbody>
  </table></div></article>`;
}

function longestMatured(views) {
  const matured = views.filter((v) => v.reached && (v.key === '1d' || v.key === '7d'));
  return matured.length ? matured[matured.length - 1] : null;
}

function meaning(views, nowSummary, ageText) {
  const lines = views.filter((v) => v.reached).map((v) => `<p>${h(headline(v))}</p>`);
  const matured = longestMatured(views);
  const maturedShare = matured ? share(matured.summary.total.trading, matured.summary.total.n) : null;
  const badSurvival = maturedShare !== null && maturedShare < 50;
  if (nowSummary) {
    const t = nowSummary.total;
    const pctAlive = Math.round(share(t.trading, t.n));
    lines.unshift(`<p>Just ${ageText} after launch, ${pctAlive}% of the newest launches are still trading.</p>`);
  }
  for (const v of views.filter((v) => !v.reached && afterDeadline(v))) {
    lines.push(`<p>The first ${readingName(v.label)} reading is due ${ukDate(v.nextDue)}, after the 15 Dec 2026 entry deadline, so it cannot be shown before then.</p>`);
  }
  const check = 'Use the token check to see if a token has deep liquidity, fixed supply and no freeze power before trusting it.';
  if (badSurvival) {
    lines.push(`<p>Most never get past their first few buyers. So when you look at a brand-new token, assume it will probably stop trading soon. ${check}</p>`);
  } else if (matured) {
    lines.push(`<p>After ${matured.label}, ${Math.round(maturedShare)}% of the saved launches were still trading. ${check}</p>`);
  } else {
    lines.push(`<p>This is how the newest launches look right now, not a 24-hour or 7-day survival reading. Those fill in as the saved launches age. ${check}</p>`);
  }
  return lines.join('');
}
