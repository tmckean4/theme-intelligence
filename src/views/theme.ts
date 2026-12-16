import { CHANNELS, type Channel } from '../engine/ingest';
import { WEIGHTS, type ChannelScore } from '../engine/momentum';
import { THEMES, themeById } from '../engine/taxonomy';
import type { EtfSignal, ItemRow, ThemeSummary, TimelineEvent } from '../data';
import { esc } from '../http';
import { itemsList } from './channel';
import { CHANNEL_LABEL, MOMENTUM_TEXT, momentumTag, periodTabs, sampleTag, sentimentTag, sourceLink, trendChart, weekEnds } from './ui';

const COMPONENT_LABEL: Record<keyof typeof WEIGHTS, string> = {
  attention: 'Attention',
  velocity: 'Velocity',
  breadth: 'Breadth',
  persistence: 'Persistence',
  novelty: 'Novelty',
  channel: 'Channel signal',
};

function scoreCard(ch: Channel, s: ChannelScore | null, period: number): string {
  if (!s) return `<section class="card"><h3>${esc(CHANNEL_LABEL[ch])}</h3><p class="muted">No activity in the last ${period} days.</p></section>`;
  const comps = s.components
    ? `<div class="bars">${(Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[])
        .map((k) => {
          const v = s.components![k];
          const pct = Math.round((v * 100) / 5) * 5;
          return `<span>${COMPONENT_LABEL[k]} <span class="muted">(${WEIGHTS[k]})</span></span><span class="bar"><i class="w${pct}"></i></span><span class="num">${Math.round(v * 100)}</span>`;
        })
        .join('')}</div>`
    : `<p class="muted small">Insufficient data: below the evidence threshold for a score.</p>`;
  return `<section class="card"><h3>${esc(CHANNEL_LABEL[ch])}${sampleTag(s.isSample)}</h3>
<div class="kpi"><div><b>${s.score ?? '–'}</b><span>Score</span></div><div><b>${s.attention}</b><span>${ch === 'etf' ? 'Status events' : 'Items'} (prior ${s.priorAttention})</span></div><div><b>${s.breadth}</b><span>${ch === 'institutional' ? 'Authors' : ch === 'etf' ? 'Issuers' : 'Publishers'}</span></div>${ch === 'institutional' ? `<div><b>${s.publishers}</b><span>Institutions</span></div>` : ''}</div>
<p>${momentumTag(s.momentum)} ${ch === 'etf' ? '' : `Tone: ${sentimentTag(s.sentiment)}${s.sentiment ? ` <span class="muted small">(${s.sentiment.bullish} bullish, ${s.sentiment.bearish} bearish, ${s.sentiment.neutral + s.sentiment.mixed} neutral or mixed)</span>` : ''}`}</p>
${comps}</section>`;
}

/** Plain-language reasons, built only from measured numbers. */
function whyNow(sum: ThemeSummary, period: number): string[] {
  const out: string[] = [];
  const name: Record<Channel, string> = { social: 'Social and new media', etf: 'ETF', institutional: 'Institutional' };
  for (const c of CHANNELS) {
    const s = sum.channels[c];
    if (!s || !s.attention) continue;
    const unit = c === 'etf' ? 'status events' : 'items';
    if (s.momentum === 'new') out.push(`${name[c]} activity is new: ${s.attention} ${unit} in the last ${period} days and none in the ${period} days before.`);
    else if (s.momentum === 'accelerating') out.push(`${name[c]} activity rose from ${s.priorAttention} to ${s.attention} ${unit} against the previous ${period} days (${(s.attention / Math.max(1, s.priorAttention)).toFixed(1)}x).`);
    else if (s.momentum === 'cooling') out.push(`${name[c]} activity fell from ${s.priorAttention} to ${s.attention} ${unit} against the previous ${period} days.`);
  }
  const inst = sum.channels.institutional;
  if (inst && inst.publishers >= 2) out.push(`${inst.publishers} distinct institutions published on it in the last ${period} days.`);
  const etf = sum.channels.etf;
  if (etf && etf.attention) out.push(`${etf.attention} ETF status events (filings, announcements, listings, launches) from ${etf.breadth} issuers in the last ${period} days.`);
  return out;
}

function timeline(ev: TimelineEvent[]): string {
  if (!ev.length) return '<p class="muted">No appearances recorded yet.</p>';
  return `<ol class="timeline">${ev
    .map((e) => `<li class="ch-${e.channel}"><span class="day">${esc(e.day)}</span><span class="tag">${esc(CHANNEL_LABEL[e.channel])}</span> ${e.url ? sourceLink(e.url, e.text, e.isSample) : esc(e.text)}${sampleTag(e.isSample)}</li>`)
    .join('')}</ol>`;
}

function etfTable(signals: EtfSignal[]): string {
  if (!signals.length) return '<p class="muted">No ETF filings or launches linked to this theme yet.</p>';
  return `<div class="tablewrap"><table><thead><tr><th class="num">Date</th><th>Product</th><th>Issuer</th><th>Status</th><th>Evidence</th></tr></thead><tbody>${signals
    .map((s) => `<tr><td class="num">${esc(s.event_date)}</td><td>${s.filing_url ? sourceLink(s.filing_url, s.fund_name, s.is_sample) : esc(s.fund_name)}${sampleTag(s.is_sample)}</td><td>${esc(s.issuer)}</td><td>${esc(s.status)}</td><td class="small">${esc(s.form_type ?? '')}</td></tr>`)
    .join('')}</tbody></table></div>`;
}

export function themePage(opts: {
  sum: ThemeSummary;
  period: number;
  weekly: Map<string, number[]>;
  timeline: TimelineEvent[];
  items: Record<Channel, ItemRow[]>;
  signals: EtfSignal[];
  links: { link_type: string; name: string; identifier: string | null; url: string | null }[];
  today: string;
}): string {
  const { sum, period } = opts;
  const t = sum.theme;
  const parent = t.parent_id ? themeById.get(t.parent_id) : null;
  const children = THEMES.filter((x) => x.parent === t.id);
  const ends = weekEnds(26, opts.today);
  const why = whyNow(sum, period);
  const trends = CHANNELS.map((c) => {
    const w = opts.weekly.get(`${t.id}|${c}`) ?? new Array(26).fill(0);
    return `<section class="card"><h3>${esc(CHANNEL_LABEL[c])}</h3>${trendChart(w, ends, `${t.name}, ${CHANNEL_LABEL[c]}: ${c === 'etf' ? 'product status events' : 'independent items'} per week, last 26 weeks`)}
<details><summary>Table view</summary><table><thead><tr><th>Week ending</th><th class="num">Items</th></tr></thead><tbody>${w.map((v, i) => `<tr><td>${ends[i]}</td><td class="num">${v}</td></tr>`).join('')}</tbody></table></details></section>`;
  }).join('');
  const links = opts.links.length
    ? `<ul>${opts.links.map((l) => `<li>${l.url ? sourceLink(l.url, l.name, false) : esc(l.name)} <span class="muted small">${esc(l.link_type)}${l.identifier ? ` · ${esc(l.identifier)}` : ''}</span></li>`).join('')}</ul>`
    : '<p class="muted">None identified yet. Companies and securities are added only when a source names them.</p>';
  return `<p class="small"><a href="/?period=${period}">Overview</a> / ${esc(t.asset_class)}</p>
<h1>${esc(t.name)}${sampleTag(sum.isSample)}</h1>
<div class="toolbar"><span class="tag tag-stage">${esc(sum.stage[0].toUpperCase() + sum.stage.slice(1))}</span><span class="muted">Composite ${sum.composite.score ?? '–'} from ${sum.composite.channels} of 3 channels</span>${periodTabs(`/theme/${t.id}`, period)}</div>
<div class="grid g2">
<section class="card"><h3>Definition</h3><p>${esc(t.definition)}</p><h3>Investment thesis</h3><p>${esc(t.thesis)}</p><p class="muted small">Editorial summary of the common argument. Not a recommendation.</p></section>
<section class="card"><h3>Why it is gaining attention</h3>${why.length ? `<ul>${why.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">No measurable change in this window.</p>'}
<h3>Related themes</h3>${parent ? `<p>Part of <a href="/theme/${esc(parent.id)}">${esc(parent.name)}</a></p>` : ''}${children.length ? `<p>Subthemes: ${children.map((c) => `<a href="/theme/${esc(c.id)}">${esc(c.name)}</a>`).join(', ')}</p>` : parent ? '' : '<p class="muted">None</p>'}
<h3>Companies and securities</h3>${links}</section>
</div>
<h2>Channel scores, last ${period} days</h2>
<p class="muted small">Each channel is scored on its own against all other themes in that channel. Bars show each component's rank from 0 to 100; weights in brackets. Momentum: ${Object.values(MOMENTUM_TEXT).join(', ')}.</p>
<div class="grid g3">${CHANNELS.map((c) => scoreCard(c, sum.channels[c], period)).join('')}</div>
<h2>Historical momentum</h2>
<div class="grid g3">${trends}</div>
<h2>Timeline across channels</h2>
${timeline(opts.timeline)}
<h2>Institutional research</h2>
${itemsList(opts.items.institutional)}
<h2>ETF filings and launches</h2>
${etfTable(opts.signals)}
<h2>Social and new media</h2>
${itemsList(opts.items.social)}`;
}
