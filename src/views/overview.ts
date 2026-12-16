import { CHANNELS, type Channel } from '../engine/ingest';
import type { MomentumLabel } from '../engine/momentum';
import { ASSET_CLASSES } from '../engine/taxonomy';
import type { SentimentLabel } from '../engine/sentiment';
import type { Period } from '../engine/rollup';
import type { ThemeSummary } from '../data';
import { esc } from '../http';
import { CHANNEL_LABEL, CHANNEL_PATH, CHANNEL_SHORT, MOMENTUM_TEXT, heatLegend, sampleTag, scoreCell } from './ui';

export interface OverviewFilters {
  period: Period;
  asset: string | null;
  q: string;
  channel: Channel | null;
  momentum: MomentumLabel | null;
  sentiment: SentimentLabel | null;
}

const PERIOD_SET = new Set([7, 30, 90]);
export function parsePeriod(v: string | null): Period {
  const n = Number(v);
  return (PERIOD_SET.has(n) ? n : 30) as Period;
}

export function parseFilters(sp: URLSearchParams): OverviewFilters {
  const asset = sp.get('asset');
  const ch = sp.get('channel') as Channel | null;
  const m = sp.get('momentum') as MomentumLabel | null;
  const s = sp.get('sentiment') as SentimentLabel | null;
  return {
    period: parsePeriod(sp.get('period')),
    asset: asset && (ASSET_CLASSES as readonly string[]).includes(asset) ? asset : null,
    q: (sp.get('q') ?? '').trim().slice(0, 60),
    channel: ch && CHANNELS.includes(ch) ? ch : null,
    momentum: m && ['new', 'accelerating', 'steady', 'cooling', 'inactive'].includes(m) ? m : null,
    sentiment: s && ['bullish', 'bearish', 'neutral', 'mixed'].includes(s) ? s : null,
  };
}

export function applyFilters(rows: ThemeSummary[], f: OverviewFilters): ThemeSummary[] {
  const q = f.q.toLowerCase();
  const chans = f.channel ? [f.channel] : CHANNELS;
  const out = rows.filter((r) => {
    if (f.asset && r.theme.asset_class !== f.asset) return false;
    if (q && !r.theme.name.toLowerCase().includes(q) && !r.theme.id.includes(q)) return false;
    if (f.channel && !r.channels[f.channel]?.sufficient) return false;
    if (f.momentum && !chans.some((c) => r.channels[c]?.sufficient && r.channels[c]?.momentum === f.momentum)) return false;
    if (f.sentiment && !chans.some((c) => r.channels[c]?.sentiment?.label === f.sentiment)) return false;
    return true;
  });
  const key = (r: ThemeSummary) => (f.channel ? r.channels[f.channel]?.score : r.composite.score) ?? -1;
  return out.sort((a, b) => key(b) - key(a) || a.theme.name.localeCompare(b.theme.name));
}

function select(name: string, label: string, value: string | null, options: [string, string][]): string {
  return `<label>${esc(label)}<select name="${name}"><option value="">All</option>${options.map(([v, t]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
}

export function filterForm(f: OverviewFilters, action = '/'): string {
  return `<form class="filters" method="get" action="${action}">
${select('asset', 'Asset class', f.asset, ASSET_CLASSES.map((a) => [a, a]))}
<label>Time period<select name="period">${[7, 30, 90].map((p) => `<option value="${p}"${p === f.period ? ' selected' : ''}>${p} days</option>`).join('')}</select></label>
<label>Theme<input type="search" name="q" value="${esc(f.q)}" placeholder="Search themes"></label>
${select('channel', 'Channel', f.channel, CHANNELS.map((c) => [c, CHANNEL_LABEL[c]]))}
${select('momentum', 'Momentum', f.momentum, Object.entries(MOMENTUM_TEXT))}
${select('sentiment', 'Sentiment', f.sentiment, [['bullish', 'Bullish'], ['bearish', 'Bearish'], ['neutral', 'Neutral'], ['mixed', 'Mixed']])}
<button type="submit">Apply</button> <a href="${action}">Reset</a>
</form>`;
}

const themeLink = (r: ThemeSummary, period: number) => `<a href="/theme/${esc(r.theme.id)}?period=${period}">${esc(r.theme.name)}</a>`;

function panel(title: string, note: string, rows: string[]): string {
  return `<section class="card panel"><h3>${esc(title)}</h3><p class="muted small">${esc(note)}</p>${rows.length ? `<ol>${rows.map((x) => `<li>${x}</li>`).join('')}</ol>` : '<p class="muted small">Nothing meets the evidence threshold in this window.</p>'}</section>`;
}

export function panels(all: ThemeSummary[], period: number): string {
  const p = period;
  const scored = (r: ThemeSummary) => CHANNELS.map((c) => r.channels[c]).filter((s) => s?.sufficient);
  const active = all
    .map((r) => ({ r, v: scored(r).reduce((a, s) => a + (s!.components!.attention), 0) / Math.max(1, scored(r).length), n: scored(r).length }))
    .filter((x) => x.n)
    .sort((a, b) => b.v - a.v || b.n - a.n)
    .slice(0, 5)
    .map((x) => `${themeLink(x.r, p)} <span class="muted small">${CHANNELS.filter((c) => x.r.channels[c]?.sufficient).map((c) => `${CHANNEL_SHORT[c]} ${x.r.channels[c]!.attention}`).join(' · ')}</span>`);
  const growing = all
    .flatMap((r) => CHANNELS.map((c) => ({ r, c, s: r.channels[c] })))
    .filter((x) => x.s?.sufficient && x.s.priorAttention >= 2 && x.s.velocityRatio !== null)
    .sort((a, b) => b.s!.velocityRatio! - a.s!.velocityRatio!)
    .filter((x, i, arr) => arr.findIndex((y) => y.r === x.r) === i)
    .slice(0, 5)
    .map((x) => `${themeLink(x.r, p)} <span class="muted small">${x.s!.velocityRatio!.toFixed(1)}x in ${CHANNEL_SHORT[x.c]} (${x.s!.priorAttention} to ${x.s!.attention})</span>`);
  const emerging = all
    .filter((r) => r.stage === 'emerging')
    .sort((a, b) => (b.composite.score ?? -1) - (a.composite.score ?? -1))
    .slice(0, 5)
    .map((r) => `${themeLink(r, p)} <span class="muted small">first seen ${esc(CHANNELS.map((c) => r.channels[c]?.firstSeen).filter(Boolean).sort()[0] ?? 'n/a')}</span>`);
  const inst = all
    .filter((r) => r.channels.institutional?.sufficient && ['new', 'accelerating'].includes(r.channels.institutional.momentum))
    .sort((a, b) => b.channels.institutional!.score! - a.channels.institutional!.score!)
    .slice(0, 5)
    .map((r) => `${themeLink(r, p)} <span class="muted small">${r.channels.institutional!.breadth} analysts, ${r.channels.institutional!.attention} items</span>`);
  const etf = all
    .filter((r) => (r.channels.etf?.etfWeight ?? 0) > 0)
    .sort((a, b) => b.channels.etf!.etfWeight - a.channels.etf!.etfWeight)
    .slice(0, 5)
    .map((r) => `${themeLink(r, p)} <span class="muted small">${r.channels.etf!.attention} status events, ${r.channels.etf!.breadth} issuers</span>`);
  const diverge = all
    .map((r) => {
      const s = r.channels.social?.score ?? null;
      const i = r.channels.institutional?.score ?? null;
      if (s !== null && i !== null && Math.abs(s - i) >= 30) return { r, gap: Math.abs(s - i), text: s > i ? `Social ${s}, institutional ${i}` : `Institutional ${i}, social ${s}` };
      if (s !== null && s >= 50 && i === null) return { r, gap: s, text: `Social ${s}, institutional insufficient` };
      if (i !== null && i >= 50 && s === null) return { r, gap: i, text: `Institutional ${i}, social insufficient` };
      return null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => b.gap - a.gap)
    .slice(0, 5)
    .map((x) => `${themeLink(x.r, p)} <span class="muted small">${esc(x.text)}</span>`);
  return `<div class="grid g3">
${panel('Most active', 'Highest attention rank, averaged over the channels with enough evidence.', active)}
${panel('Fastest growing', 'Largest rise against the previous window of equal length, in any one channel.', growing)}
${panel('Newly emerging', 'First seen within 90 days, or accelerating from a low base.', emerging)}
${panel('Gaining institutional attention', 'Institutional channel, new or accelerating.', inst)}
${panel('Attracting ETF product activity', 'Filings, announcements, upcoming listings and launches, weighted toward launches.', etf)}
${panel('Social and institutional divergence', 'Channels disagree by 30 points or more.', diverge)}
</div>`;
}

export function heatmap(rows: ThemeSummary[], period: number, highlight: Channel | null): string {
  if (!rows.length) return '<p class="muted">No themes match these filters.</p>';
  const head = CHANNELS.map((c) => `<th class="num"${highlight === c ? ' aria-sort="descending"' : ''}><a href="${CHANNEL_PATH[c]}?period=${period}">${esc(CHANNEL_LABEL[c])}</a></th>`).join('');
  const body = rows
    .map(
      (r) => `<tr><td><a href="/theme/${esc(r.theme.id)}?period=${period}">${esc(r.theme.name)}</a>${sampleTag(r.isSample)}${r.stage === 'emerging' ? ' <span class="tag tag-stage">Emerging</span>' : ''}</td><td class="muted small">${esc(r.theme.asset_class)}</td>
${CHANNELS.map((c) => scoreCell(r.channels[c], CHANNEL_LABEL[c])).join('')}
<td class="num" title="Mean of the channel scores with enough evidence">${r.composite.score ?? '–'} <span class="muted small">${r.composite.channels ? `(${r.composite.channels} of 3)` : ''}</span></td></tr>`,
    )
    .join('');
  return `${heatLegend()}<div class="tablewrap"><table class="heat"><thead><tr><th>Theme</th><th>Asset class</th>${head}<th class="num">Composite</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

export function overviewPage(all: ThemeSummary[], f: OverviewFilters): string {
  const rows = applyFilters(all, f);
  return `<h1>Investment theme heat map</h1>
<p class="lead">Which investment themes are forming before they are broadly discussed or adopted? Each column is measured on its own: social and new media, ETF filings and launches, and institutional research. Scores run from 0 to 100 and rank themes within each channel over the last ${f.period} days.</p>
${filterForm(f)}
${panels(all, f.period)}
<h2>Themes by channel</h2>
${heatmap(rows, f.period, f.channel)}
<p class="muted small">${rows.length} of ${all.length} themes shown. Hover a cell for its counts. Composite is a simple average for sorting; open a theme to see each channel's metrics.</p>`;
}
