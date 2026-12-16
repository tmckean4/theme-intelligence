import type { Channel } from '../engine/ingest';
import type { EtfSignal, ItemRow, ThemeSummary } from '../data';
import { esc } from '../http';
import { SOURCES, ACCESS_LABEL } from '../sources';
import { applyFilters, filterForm, type OverviewFilters } from './overview';
import { CHANNEL_LABEL, CHANNEL_PATH, heatLegend, momentumTag, rampClass, sampleTag, scoreCell, sentimentTag, sourceLink, sparkline, weekEnds } from './ui';
import { themeById } from '../engine/taxonomy';

const INTRO: Record<Channel, string> = {
  social:
    'Narratives from investors, traders, analysts, commentators and online communities: news, podcasts and video. Engagement is shown where a source reports it and never counts as conviction. A research report that someone summarizes on social media belongs to Institutional Intelligence, not here.',
  etf: 'What asset managers are beginning to commercialize: new ETF filings, announcements, upcoming listings and launches, read from ETF Search. Only products classified as ETFs count. Sentiment does not apply to this channel.',
  institutional:
    'Themes researched by asset managers, banks, consultancies, independent research providers, think tanks and industry bodies. Original publications only, linked to the source, with short summaries rather than reproduced text.',
};

const BREADTH_LABEL: Record<Channel, string> = { social: 'Publishers', etf: 'Issuers', institutional: 'Authors' };
const SIGNAL_LABEL: Record<Channel, string> = { social: 'Contributors', etf: 'ETF weight', institutional: 'Institutions' };

function rankedTable(rows: ThemeSummary[], ch: Channel, weekly: Map<string, number[]>, period: number): string {
  const scored = rows.filter((r) => r.channels[ch]);
  if (!scored.length) return '<p class="muted">No themes have activity in this channel and window.</p>';
  const body = scored
    .map((r, i) => {
      const s = r.channels[ch]!;
      const w = weekly.get(r.theme.id) ?? [];
      const signal = ch === 'etf' ? s.etfWeight : ch === 'institutional' ? s.publishers : s.contributors;
      return `<tr><td class="num">${s.score === null ? '' : i + 1}</td><td><a href="/theme/${esc(r.theme.id)}?period=${period}">${esc(r.theme.name)}</a>${sampleTag(s.isSample)}</td><td class="muted small">${esc(r.theme.asset_class)}</td>
${scoreCell(s, CHANNEL_LABEL[ch])}<td>${momentumTag(s.momentum)}</td>
<td class="num">${s.attention} <span class="muted small">/ ${s.priorAttention}</span></td><td class="num">${s.breadth}</td><td class="num">${signal}</td>
${ch === 'etf' ? '' : `<td>${sentimentTag(s.sentiment)}</td>`}<td>${sparkline(w, `${r.theme.name}: weekly ${ch === 'etf' ? 'status events' : 'items'}, last 13 weeks`)}</td></tr>`;
    })
    .join('');
  return `<div class="tablewrap"><table class="heat"><thead><tr><th class="num">#</th><th>Theme</th><th>Asset class</th><th class="num">Score</th><th>Momentum</th><th class="num" title="${ch === 'etf' ? 'Product status events' : 'Independent items'} in this window / previous window">${ch === 'etf' ? 'Events' : 'Items'} / prior</th><th class="num">${BREADTH_LABEL[ch]}</th><th class="num">${SIGNAL_LABEL[ch]}</th>${ch === 'etf' ? '' : '<th>Tone</th>'}<th>13-week trend</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

function weeklyHeat(rows: ThemeSummary[], ch: Channel, weekly: Map<string, number[]>, today: string): string {
  const top = rows.filter((r) => r.channels[ch]?.sufficient).slice(0, 25);
  if (!top.length) return '';
  const ends = weekEnds(13, today);
  const max = Math.max(1, ...top.flatMap((r) => weekly.get(r.theme.id) ?? []));
  const head = ends.map((d, i) => `<th class="wkh">${i % 4 === 0 ? esc(d.slice(5)) : ''}</th>`).join('');
  const body = top
    .map((r) => {
      const w = weekly.get(r.theme.id) ?? new Array(13).fill(0);
      return `<tr><td><a href="/theme/${esc(r.theme.id)}">${esc(r.theme.name)}</a></td>${w.map((v, i) => `<td class="wk ${v ? rampClass(v / max) : 'wk0'}" title="${esc(`${r.theme.name}, week ending ${ends[i]}: ${v} items`)}"></td>`).join('')}</tr>`;
    })
    .join('');
  return `<h2>Weekly heat map</h2><p class="muted small">${ch === 'etf' ? 'Product status events' : 'Independent items'} per week for the top ${top.length} themes, shaded against the busiest theme-week (${max}).</p><div class="tablewrap"><table class="heat"><thead><tr><th>Theme</th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export function itemsList(items: ItemRow[], showChannel = false): string {
  if (!items.length) return '<p class="muted">No source material in this window.</p>';
  return `<ul class="items">${items
    .map((it) => {
      const themes = (it.themes ?? '').split(',').filter(Boolean).map((t) => `<a class="tag" href="/theme/${esc(t)}">${esc(themeById.get(t)?.name ?? t)}</a>`).join(' ');
      const who = [it.publisher, it.author].filter(Boolean).map((x) => esc(x)).join(' · ');
      return `<li>${sourceLink(it.url, it.title, it.is_sample)}${sampleTag(it.is_sample)}<div class="meta">${esc(it.published_at.slice(0, 10))} · ${who} · ${esc(it.source_type)}${showChannel ? ` · ${esc(CHANNEL_LABEL[it.channel])}` : ''}${it.engagement !== null ? ` · ${it.engagement.toLocaleString('en-US')} views` : ''}${it.channel === 'etf' ? '' : ` · ${sentimentTag({ label: it.sentiment as never })}`} · ${themes}</div></li>`;
    })
    .join('')}</ul>`;
}

const STATUS_ORDER = ['filed', 'announced', 'upcoming', 'launched'] as const;
const STATUS_HELP: Record<string, string> = {
  filed: 'An SEC registration or listing filing. Not evidence of trading.',
  announced: 'The issuer announced the product in a press release.',
  upcoming: 'An exchange has certified the listing; no first trading day yet.',
  launched: 'An exchange source confirms the first trading day.',
};

function etfSections(signals: EtfSignal[]): string {
  const counts = STATUS_ORDER.map((s) => `<div><b>${signals.filter((x) => x.status === s).length}</b><span title="${esc(STATUS_HELP[s])}">${s[0].toUpperCase() + s.slice(1)}</span></div>`).join('');
  const groups = new Map<string, { issuer: string; theme: string; week: string; products: Set<string>; statuses: Set<string>; sample: boolean }>();
  for (const s of signals) {
    const d = new Date(`${s.event_date}T00:00:00Z`);
    const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
    const key = `${s.issuer}|${s.theme_id}|${monday}`;
    const g = groups.get(key) ?? { issuer: s.issuer, theme: s.theme_id, week: monday, products: new Set(), statuses: new Set(), sample: s.is_sample === 1 };
    g.products.add(s.fund_name);
    g.statuses.add(s.status);
    groups.set(key, g);
  }
  const rows = [...groups.values()]
    .sort((a, b) => b.week.localeCompare(a.week) || b.products.size - a.products.size)
    .slice(0, 40)
    .map(
      (g) =>
        `<tr><td class="num">${esc(g.week)}</td><td>${esc(g.issuer)}${sampleTag(g.sample)}</td><td><a href="/theme/${esc(g.theme)}">${esc(themeById.get(g.theme)?.name ?? g.theme)}</a></td><td class="num">${g.products.size}</td><td>${STATUS_ORDER.filter((s) => g.statuses.has(s)).join(', ')}</td></tr>`,
    )
    .join('');
  const list = signals
    .slice(0, 40)
    .map(
      (s) =>
        `<tr><td class="num">${esc(s.event_date)}</td><td>${s.filing_url ? sourceLink(s.filing_url, s.fund_name, s.is_sample) : esc(s.fund_name)}${sampleTag(s.is_sample)}</td><td>${esc(s.issuer)}</td><td><span class="tag" title="${esc(STATUS_HELP[s.status])}">${esc(s.status)}</span></td><td class="small">${esc(s.form_type ?? '')}</td><td><a href="/theme/${esc(s.theme_id)}">${esc(themeById.get(s.theme_id)?.name ?? s.theme_id)}</a></td></tr>`,
    )
    .join('');
  return `<h2>Product pipeline in this window</h2><div class="kpi">${counts}</div>
<p class="muted small">Filed, announced, upcoming and launched follow ETF Search's definitions. A product can appear under more than one status as it moves through them.</p>
<h3>Grouped by issuer, theme and week</h3><div class="tablewrap"><table><thead><tr><th class="num">Week of</th><th>Issuer</th><th>Theme</th><th class="num">Products</th><th>Statuses</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="muted">None</td></tr>'}</tbody></table></div>
<h3>Status events</h3><div class="tablewrap"><table><thead><tr><th class="num">Date</th><th>Product</th><th>Issuer</th><th>Status</th><th>Evidence</th><th>Theme</th></tr></thead><tbody>${list || '<tr><td colspan="6" class="muted">None</td></tr>'}</tbody></table></div>`;
}

export function channelPage(ch: Channel, all: ThemeSummary[], f: OverviewFilters, weekly: Map<string, number[]>, items: ItemRow[], signals: EtfSignal[], today: string): string {
  const rows = applyFilters(all, { ...f, channel: null }).sort((a, b) => (b.channels[ch]?.score ?? -1) - (a.channels[ch]?.score ?? -1) || (b.channels[ch]?.attention ?? 0) - (a.channels[ch]?.attention ?? 0));
  const sources = SOURCES.filter((s) => s.channel === ch && !s.sample)
    .map((s) => `<li>${esc(s.name)}: <span class="muted">${esc(ACCESS_LABEL[s.access])}${s.phase ? `, Phase ${s.phase}` : ', not planned'}</span></li>`)
    .join('');
  return `<h1>${esc(CHANNEL_LABEL[ch])}</h1>
<p class="lead">${esc(INTRO[ch])}</p>
${filterForm({ ...f, channel: null }, CHANNEL_PATH[ch])}
<h2>Ranked themes, last ${f.period} days</h2>
${heatLegend()}
${rankedTable(rows, ch, weekly, f.period)}
${weeklyHeat(rows, ch, weekly, today)}
${ch === 'etf' ? etfSections(signals) : ''}
<h2>Recent source material</h2>
${itemsList(items)}
<details><summary>Sources for this channel</summary><ul>${sources}</ul></details>`;
}
