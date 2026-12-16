/** Shared page chrome and small components. Server-rendered HTML, no client JavaScript. */
import { esc, safeUrl } from '../http';
import type { Channel } from '../engine/ingest';
import type { ChannelScore, MomentumLabel } from '../engine/momentum';
import type { SentimentLabel } from '../engine/sentiment';

export const CHANNEL_LABEL: Record<Channel, string> = {
  social: 'Social & New Media',
  etf: 'ETF Filings & Launches',
  institutional: 'Institutional Intelligence',
};
export const CHANNEL_PATH: Record<Channel, string> = { social: '/social', etf: '/etf', institutional: '/institutional' };
export const CHANNEL_SHORT: Record<Channel, string> = { social: 'Social', etf: 'ETF', institutional: 'Institutional' };

const NAV: [string, string][] = [
  ['/', 'Overview'],
  ['/social', 'Social & New Media'],
  ['/etf', 'ETF Filings & Launches'],
  ['/institutional', 'Institutional Intelligence'],
  ['/security', 'Security & IT'],
];

export function layout(opts: { title: string; path: string; body: string; sample: boolean; refreshed?: string | null }): string {
  const nav = NAV.map(([href, label]) => `<a href="${href}"${opts.path === href ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(opts.title)} · Theme Intelligence</title>
<meta name="description" content="Emerging investment themes across social and new media, ETF filings and launches, and institutional research.">
<link rel="stylesheet" href="/app.css">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
</head>
<body>
<header class="top">
  <div class="wrap top-row">
    <a class="brand" href="/">Theme Intelligence</a>
    <nav aria-label="Main">${nav}</nav>
  </div>
</header>
${opts.sample ? `<div class="sample-banner" role="note"><div class="wrap"><strong>Illustrative sample data.</strong> The figures, sources and names on this page are generated to demonstrate the dashboard. They are not market intelligence. Live sources arrive in Phase 2.</div></div>` : ''}
<main class="wrap">
${opts.body}
</main>
<footer class="wrap foot">
  <p>Research tool. Not investment advice. Scores and sentiment are computed by fixed rules from public sources; each channel is measured on its own.${opts.refreshed ? ` Metrics computed ${esc(fmtTime(opts.refreshed))}.` : ''}</p>
  <p><a href="/security">Security &amp; IT</a> · <a href="/api/overview">JSON API</a> · <a href="https://etf-search.etfsearch.workers.dev/">ETF Search</a></p>
</footer>
</body>
</html>`;
}

export function fmtTime(t: string): string {
  return `${t.slice(0, 10)} ${t.slice(11, 16)} UTC`;
}

/** Sequential blue ramp (light to dark) for magnitude. */
const RAMP = ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'];
export const RAMP_COLORS = RAMP;
/** CSS class for a 0-1 magnitude: r0 (lightest) to r6 (darkest). Classes, not inline styles, keep the CSP strict. */
export function rampClass(v01: number): string {
  const i = Math.max(0, Math.min(RAMP.length - 1, Math.floor(v01 * RAMP.length)));
  return `r${i}`;
}

export const MOMENTUM_TEXT: Record<MomentumLabel, string> = { new: 'New', accelerating: 'Accelerating', steady: 'Steady', cooling: 'Cooling', inactive: 'No activity' };
const MOMENTUM_GLYPH: Record<MomentumLabel, string> = { new: '✦', accelerating: '▲', steady: '▸', cooling: '▼', inactive: '·' };

export function scoreCell(s: ChannelScore | null, label: string): string {
  if (!s || s.score === null) {
    const why = s ? `${s.attention} independent items, ${s.breadth} sources: below the evidence threshold` : 'No activity in this window';
    return `<td class="hc hc-none" title="${esc(`${label}: insufficient data. ${why}.`)}"><span class="sr">Insufficient data</span>–</td>`;
  }

  const tip = `${label}: score ${s.score}. ${MOMENTUM_TEXT[s.momentum]}. ${s.attention} independent items (prior window ${s.priorAttention}), ${s.breadth} sources.${s.sentiment ? ` Tone ${s.sentiment.label}.` : ''}`;
  return `<td class="hc ${rampClass(s.score / 100)}" title="${esc(tip)}">${s.score} <span class="glyph" aria-label="${MOMENTUM_TEXT[s.momentum]}">${MOMENTUM_GLYPH[s.momentum]}</span></td>`;
}

export function momentumTag(m: MomentumLabel): string {
  return `<span class="tag tag-${m}">${MOMENTUM_GLYPH[m]} ${MOMENTUM_TEXT[m]}</span>`;
}

export function sentimentTag(s: { label: SentimentLabel } | null | undefined): string {
  if (!s) return '<span class="muted">n/a</span>';
  return `<span class="sent sent-${s.label}">${esc(s.label)}</span>`;
}

export function sampleTag(isSample: boolean | number): string {
  return isSample ? ' <span class="tag tag-sample" title="Illustrative sample data">Sample</span>' : '';
}

export function sourceLink(url: string, title: string, isSample: number | boolean): string {
  const u = safeUrl(url);
  if (u) return `<a href="${esc(u)}" rel="noopener noreferrer nofollow" target="_blank">${esc(title)}</a>`;
  return `${esc(title)}${isSample ? ' <span class="muted">(sample, no source link)</span>' : ''}`;
}

/** A 2px line sparkline with an accessible label. */
export function sparkline(values: number[], label: string, w = 120, h = 28): string {
  if (!values.some((v) => v > 0)) return '<span class="muted small">none</span>';
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? (w - 4) / (values.length - 1) : 0;
  const pts = values.map((v, i) => `${(2 + i * step).toFixed(1)},${(h - 3 - (v / max) * (h - 6)).toFixed(1)}`).join(' ');
  const last = values.length ? pts.split(' ').pop()!.split(',') : ['0', '0'];
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title><polyline points="${pts}" fill="none" stroke="#257de0" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${last[0]}" cy="${last[1]}" r="2.5" fill="#257de0"/></svg>`;
}

/** Weekly trend chart: one series, one axis, with per-point hover titles. */
export function trendChart(values: number[], weekEnds: string[], label: string): string {
  const w = 320;
  const h = 120;
  const pl = 28;
  const pb = 18;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? (w - pl - 6) / (values.length - 1) : 0;
  const y = (v: number) => 6 + (h - pb - 6) * (1 - v / max);
  const pts = values.map((v, i) => [pl + i * step, y(v)] as const);
  const line = pts.map(([x, yy]) => `${x.toFixed(1)},${yy.toFixed(1)}`).join(' ');
  const dots = pts
    .map(([x, yy], i) => `<g><circle cx="${x.toFixed(1)}" cy="${yy.toFixed(1)}" r="6" fill="transparent"/><circle cx="${x.toFixed(1)}" cy="${yy.toFixed(1)}" r="2" fill="#257de0"/><title>Week ending ${esc(weekEnds[i])}: ${values[i]}</title></g>`)
    .join('');
  return `<svg class="trend" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
<line x1="${pl}" y1="${h - pb}" x2="${w - 4}" y2="${h - pb}" stroke="#d0d1ca"/>
<line x1="${pl}" y1="${y(max)}" x2="${w - 4}" y2="${y(max)}" stroke="#eeefe9"/>
<text x="${pl - 4}" y="${y(max) + 4}" text-anchor="end" class="ax">${max}</text>
<text x="${pl - 4}" y="${h - pb + 4}" text-anchor="end" class="ax">0</text>
<text x="${pl}" y="${h - 4}" class="ax">${esc(weekEnds[0] ?? '')}</text>
<text x="${w - 4}" y="${h - 4}" text-anchor="end" class="ax">${esc(weekEnds[weekEnds.length - 1] ?? '')}</text>
<polyline points="${line}" fill="none" stroke="#257de0" stroke-width="2" stroke-linejoin="round"/>
${dots}
</svg>`;
}

/** Week-ending dates (UTC) for `weeks` weekly buckets, oldest first. */
export function weekEnds(weeks: number, today: string): string[] {
  const t = Date.parse(today);
  return Array.from({ length: weeks }, (_, i) => new Date(t - (weeks - 1 - i) * 7 * 86400000).toISOString().slice(0, 10));
}

export function heatLegend(): string {
  const stops = RAMP.map((_, i) => `<span class="r${i}" title="${Math.round((i / RAMP.length) * 100)} to ${Math.round(((i + 1) / RAMP.length) * 100)}"></span>`).join('');
  return `<div class="legend"><span class="muted">Momentum score</span> 0 <span class="ramp">${stops}</span> 100 <span class="legend-gap"></span><span class="hc-none-key">–</span> insufficient data <span class="legend-gap"></span>✦ new ▲ accelerating ▸ steady ▼ cooling</div>`;
}

export function periodTabs(base: string, period: number, extra: Record<string, string> = {}): string {
  return `<div class="tabs" role="group" aria-label="Time period">${[7, 30, 90]
    .map((p) => {
      const qs = new URLSearchParams({ ...extra, period: String(p) }).toString();
      return `<a href="${base}?${esc(qs)}"${p === period ? ' aria-current="true"' : ''}>${p} days</a>`;
    })
    .join('')}</div>`;
}
