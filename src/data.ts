/**
 * Read side: everything the pages and the JSON API show. Reads precomputed tables only; no page view
 * ever fetches an outside source.
 */
import { CHANNELS, type Channel } from './engine/ingest';
import { composite, scoreChannel, stageOf, type ChannelScore, type PeriodRow, type Stage } from './engine/momentum';
import type { Period } from './engine/rollup';

export interface ThemeRow {
  id: string;
  name: string;
  asset_class: string;
  parent_id: string | null;
  definition: string;
  thesis: string;
  status: string;
}

export interface ThemeSummary {
  theme: ThemeRow;
  channels: Record<Channel, ChannelScore | null>;
  composite: { score: number | null; channels: number };
  stage: Stage;
  isSample: boolean;
}

export const today = () => new Date().toISOString().slice(0, 10);

export async function getThemes(db: D1Database): Promise<ThemeRow[]> {
  const r = await db.prepare("SELECT id, name, asset_class, parent_id, definition, thesis, status FROM themes WHERE status = 'active' ORDER BY name").all<ThemeRow>();
  return r.results ?? [];
}

/** Scores for every theme in one period, each channel ranked on its own. */
export async function getSummaries(db: D1Database, period: Period): Promise<ThemeSummary[]> {
  const [themes, rows] = await Promise.all([
    getThemes(db),
    db.prepare('SELECT * FROM theme_period_metrics WHERE period_days IN (?1, 90)').bind(period).all<PeriodRow>(),
  ]);
  const all = rows.results ?? [];
  const d = today();
  const byPeriod = (p: number) => all.filter((r) => r.period_days === p);
  const scores = new Map<string, ChannelScore>();
  const scores90 = new Map<string, ChannelScore>();
  for (const ch of CHANNELS) {
    for (const s of scoreChannel(byPeriod(period), ch, d)) scores.set(`${s.themeId}|${ch}`, s);
    for (const s of scoreChannel(byPeriod(90), ch, d)) scores90.set(`${s.themeId}|${ch}`, s);
  }
  const attention90 = [...scores90.values()].map((s) => s.attention);
  return themes.map((theme) => {
    const channels = Object.fromEntries(CHANNELS.map((c) => [c, scores.get(`${theme.id}|${c}`) ?? null])) as Record<Channel, ChannelScore | null>;
    const s90 = CHANNELS.map((c) => scores90.get(`${theme.id}|${c}`)).filter((x): x is ChannelScore => !!x);
    const present = Object.values(channels).filter((x): x is ChannelScore => !!x);
    return {
      theme,
      channels,
      composite: composite(present),
      stage: s90.length ? stageOf(s90, attention90, d) : 'building',
      isSample: present.some((s) => s.isSample),
    };
  });
}

/** Weekly attention (ETF: status events) for the last `weeks` weeks; index weeks-1 is the most recent week. */
export async function weeklyByTheme(db: D1Database, channel: Channel | null, weeks: number, themeId?: string): Promise<Map<string, number[]>> {
  const r = await db
    .prepare(
      // Social and institutional: independent items. ETF: product status events, as in the ETF score.
      `SELECT theme_id, channel, CAST((julianday(date('now')) - julianday(day)) / 7 AS INTEGER) AS wk, SUM(independent) AS n
       FROM daily_theme_metrics
       WHERE channel != 'etf' AND day > date('now', '-' || ?1 || ' days') AND day <= date('now') AND (?2 IS NULL OR channel = ?2) AND (?3 IS NULL OR theme_id = ?3)
       GROUP BY theme_id, channel, wk
       UNION ALL
       SELECT theme_id, 'etf', CAST((julianday(date('now')) - julianday(event_date)) / 7 AS INTEGER) AS wk, COUNT(*) AS n
       FROM etf_theme_signals
       WHERE event_date > date('now', '-' || ?1 || ' days') AND event_date <= date('now') AND (?2 IS NULL OR ?2 = 'etf') AND (?3 IS NULL OR theme_id = ?3)
       GROUP BY theme_id, wk`,
    )
    .bind(weeks * 7, channel, themeId ?? null)
    .all<{ theme_id: string; channel: string; wk: number; n: number }>();
  const out = new Map<string, number[]>();
  for (const x of r.results ?? []) {
    const key = channel ? x.theme_id : `${x.theme_id}|${x.channel}`;
    const arr = out.get(key) ?? new Array<number>(weeks).fill(0);
    const idx = weeks - 1 - x.wk;
    if (idx >= 0 && idx < weeks) arr[idx] += x.n;
    out.set(key, arr);
  }
  return out;
}

export interface ItemRow {
  id: number;
  channel: Channel;
  url: string;
  title: string;
  summary: string | null;
  publisher: string;
  author: string | null;
  published_at: string;
  source_type: string;
  engagement: number | null;
  is_sample: number;
  themes: string;
  sentiment: string;
}

export async function recentItems(db: D1Database, opts: { channel?: Channel; themeId?: string; limit: number; days?: number }): Promise<ItemRow[]> {
  const r = await db
    .prepare(
      `SELECT i.id, i.channel, i.url, i.title, i.summary, i.publisher, i.author, i.published_at, i.source_type, i.engagement, i.is_sample,
         GROUP_CONCAT(o.theme_id) AS themes, MAX(o.sentiment_label) AS sentiment
       FROM source_items i JOIN theme_observations o ON o.item_id = i.id
       WHERE i.duplicate_of IS NULL AND (?1 IS NULL OR i.channel = ?1) AND (?2 IS NULL OR o.theme_id = ?2)
         AND i.published_at > date('now', '-' || ?4 || ' days')
       GROUP BY i.id ORDER BY i.published_at DESC LIMIT ?3`,
    )
    .bind(opts.channel ?? null, opts.themeId ?? null, opts.limit, opts.days ?? 3650)
    .all<ItemRow>();
  return r.results ?? [];
}

export interface EtfSignal {
  etf_key: string;
  fund_name: string;
  issuer: string;
  status: 'filed' | 'announced' | 'upcoming' | 'launched';
  form_type: string | null;
  event_date: string;
  filing_url: string | null;
  theme_id: string;
  is_sample: number;
}

export async function etfSignals(db: D1Database, opts: { themeId?: string; days: number }): Promise<EtfSignal[]> {
  const r = await db
    .prepare(
      `SELECT etf_key, fund_name, issuer, status, form_type, event_date, filing_url, theme_id, is_sample FROM etf_theme_signals
       WHERE (?1 IS NULL OR theme_id = ?1) AND event_date > date('now', '-' || ?2 || ' days') AND event_date <= date('now')
       ORDER BY event_date DESC LIMIT 300`,
    )
    .bind(opts.themeId ?? null, opts.days)
    .all<EtfSignal>();
  return r.results ?? [];
}

export interface TimelineEvent {
  day: string;
  channel: Channel;
  kind: string;
  text: string;
  url: string | null;
  isSample: boolean;
}

/** When the theme first appeared in each channel, plus its ETF milestones and first institutional reports. */
export async function themeTimeline(db: D1Database, themeId: string): Promise<TimelineEvent[]> {
  const [firsts, inst, etf] = await Promise.all([
    db
      .prepare(
        `SELECT o.channel, MIN(o.observed_day) AS day, MAX(i.is_sample) AS smp FROM theme_observations o JOIN source_items i ON i.id = o.item_id
         WHERE o.theme_id = ?1 AND i.duplicate_of IS NULL GROUP BY o.channel`,
      )
      .bind(themeId)
      .all<{ channel: Channel; day: string; smp: number }>(),
    db
      .prepare(
        `SELECT i.title, i.publisher, i.url, i.published_at, i.is_sample FROM source_items i JOIN theme_observations o ON o.item_id = i.id
         WHERE o.theme_id = ?1 AND i.channel = 'institutional' AND i.duplicate_of IS NULL ORDER BY i.published_at LIMIT 3`,
      )
      .bind(themeId)
      .all<{ title: string; publisher: string; url: string; published_at: string; is_sample: number }>(),
    db
      .prepare(`SELECT fund_name, issuer, status, event_date, filing_url, is_sample FROM etf_theme_signals WHERE theme_id = ?1 ORDER BY event_date LIMIT 30`)
      .bind(themeId)
      .all<{ fund_name: string; issuer: string; status: string; event_date: string; filing_url: string | null; is_sample: number }>(),
  ]);
  const label: Record<Channel, string> = { social: 'Social & New Media', etf: 'ETF Filings & Launches', institutional: 'Institutional Intelligence' };
  const ev: TimelineEvent[] = [];
  for (const f of firsts.results ?? []) ev.push({ day: f.day, channel: f.channel, kind: 'first', text: `First appearance in ${label[f.channel]}`, url: null, isSample: f.smp === 1 });
  for (const r of inst.results ?? []) ev.push({ day: r.published_at.slice(0, 10), channel: 'institutional', kind: 'report', text: `${r.publisher}: ${r.title}`, url: r.url, isSample: r.is_sample === 1 });
  for (const s of etf.results ?? []) ev.push({ day: s.event_date, channel: 'etf', kind: s.status, text: `${s.fund_name} (${s.issuer}): ${s.status}`, url: s.filing_url, isSample: s.is_sample === 1 });
  return ev.sort((a, b) => a.day.localeCompare(b.day) || (a.kind === 'first' ? -1 : 1));
}

export interface SourceStatus {
  id: string;
  name: string;
  channel: Channel;
  source_type: string;
  url: string | null;
  access_terms: string;
  access_note: string | null;
  refresh_minutes: number | null;
  enabled: number;
  is_sample: number;
  last_attempt_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  items_collected: number;
}

export async function sourceStatus(db: D1Database): Promise<SourceStatus[]> {
  const r = await db.prepare('SELECT * FROM source_registry ORDER BY channel, enabled DESC, name').all<SourceStatus>();
  return r.results ?? [];
}

export async function lastRollup(db: D1Database): Promise<string | null> {
  const r = await db.prepare('SELECT MAX(computed_at) AS t FROM theme_period_metrics').first<{ t: string | null }>();
  return r?.t ?? null;
}

export async function themeLinks(db: D1Database, themeId: string) {
  const r = await db.prepare('SELECT link_type, name, identifier, url FROM theme_source_links WHERE theme_id = ?1 ORDER BY link_type, name').bind(themeId).all<{ link_type: string; name: string; identifier: string | null; url: string | null }>();
  return r.results ?? [];
}
