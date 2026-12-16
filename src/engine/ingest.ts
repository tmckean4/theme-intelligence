/**
 * Ingestion: store one collected item with provenance, deduplicate it, match it to themes and score
 * its tone. Used by the scheduled source jobs and by the sample-data builder alike.
 *
 * Deduplication, in order:
 * 1. Same canonical URL: never stored twice (url_hash is UNIQUE).
 * 2. Same title fingerprint in the same channel within 3 days: stored for provenance, marked as a
 *    duplicate of the first copy, and left out of every metric (syndicated or reposted stories).
 */
import { buildRules, matchThemes, type MatchRule } from './matcher';
import { scoreSentiment } from './sentiment';
import { canonicalUrl, dayOf, sha256, titleFingerprint } from './text';

export type Channel = 'social' | 'etf' | 'institutional';
export const CHANNELS: Channel[] = ['social', 'etf', 'institutional'];

export interface NewItem {
  sourceId: string;
  channel: Channel;
  url: string;
  title: string;
  summary?: string | null;
  publisher: string;
  author?: string | null;
  publishedAt: string;
  sourceType: string;
  engagement?: number | null;
  isSample?: boolean;
}

export interface IngestResult {
  status: 'stored' | 'duplicate' | 'exists';
  itemId: number | null;
  themes: string[];
}

const DUP_WINDOW_DAYS = 3;

export async function ingestItem(db: D1Database, input: NewItem, rules: MatchRule[], now = new Date()): Promise<IngestResult> {
  // A publication time in the future (bad feed clocks) is clamped to the collection time.
  const item = Date.parse(input.publishedAt) > now.getTime() || Number.isNaN(Date.parse(input.publishedAt)) ? { ...input, publishedAt: now.toISOString() } : input;
  const urlHash = await sha256(canonicalUrl(item.url));
  const existing = await db.prepare('SELECT id FROM source_items WHERE url_hash = ?1').bind(urlHash).first<{ id: number }>();
  if (existing) return { status: 'exists', itemId: existing.id, themes: [] };

  const fp = titleFingerprint(item.title);
  const t = Date.parse(item.publishedAt);
  const lo = new Date(t - DUP_WINDOW_DAYS * 86400000).toISOString();
  const hi = new Date(t + DUP_WINDOW_DAYS * 86400000).toISOString();
  const original = fp
    ? await db
        .prepare('SELECT id FROM source_items WHERE channel = ?1 AND title_fp = ?2 AND duplicate_of IS NULL AND published_at BETWEEN ?3 AND ?4 ORDER BY published_at LIMIT 1')
        .bind(item.channel, fp, lo, hi)
        .first<{ id: number }>()
    : null;

  const text = `${item.title} ${item.summary ?? ''}`;
  const matches = original ? [] : matchThemes(text, rules);
  const status = original ? 'duplicate' : matches.length ? 'matched' : 'unmatched';

  const ins = await db
    .prepare(
      `INSERT INTO source_items (source_id, channel, url, url_hash, title, title_fp, summary, publisher, author, published_at, collected_at, source_type, engagement, extraction_status, duplicate_of, is_sample)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16) RETURNING id`,
    )
    .bind(item.sourceId, item.channel, item.url, urlHash, item.title.slice(0, 500), fp, item.summary?.slice(0, 600) ?? null, item.publisher, item.author ?? null, item.publishedAt, now.toISOString(), item.sourceType, item.engagement ?? null, status, original?.id ?? null, item.isSample ? 1 : 0)
    .first<{ id: number }>();
  const itemId = ins!.id;
  if (original) return { status: 'duplicate', itemId, themes: [] };

  if (matches.length) {
    const tone = item.channel === 'etf' ? { label: 'neutral', score: 0 } : scoreSentiment(text);
    await db.batch(
      matches.map((m) =>
        db
          .prepare('INSERT OR IGNORE INTO theme_observations (item_id, theme_id, channel, matched_terms, sentiment_label, sentiment_score, observed_day) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
          .bind(itemId, m.themeId, item.channel, m.terms.join(', '), tone.label, tone.score, dayOf(item.publishedAt)),
      ),
    );
  }
  return { status: 'stored', itemId, themes: matches.map((m) => m.themeId) };
}

export async function loadRules(db: D1Database): Promise<MatchRule[]> {
  const r = await db.prepare('SELECT theme_id, term, kind, weight FROM theme_keywords').all<{ theme_id: string; term: string; kind: string; weight: number }>();
  return buildRules(r.results ?? []);
}
