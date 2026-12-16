/**
 * Rollup: rebuilds daily_theme_metrics and theme_period_metrics from observations, in SQL so the work
 * runs in D1 rather than in the Worker's CPU budget. Duplicates (syndicated copies) never count.
 *
 * Attention counts independent contributions: one author (or publisher, when no author is known) counts
 * once per theme per day, however many times they post.
 */

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];

/** ETF status weights for the product-validation signal. Launched counts most. */
export const ETF_WEIGHTS = { launched: 2, upcoming: 1.5, filed: 1, announced: 1 } as const;

/**
 * SQL statements for one rollup. daysBack limits the daily rebuild to recent days (cheap, hourly);
 * null rebuilds everything (daily, and after seeding).
 */
export function rollupStatements(daysBack: number | null): string[] {
  const dayFilter = daysBack === null ? '' : `AND o.observed_day >= date('now', '-${Math.floor(daysBack)} days')`;
  const del = daysBack === null ? 'DELETE FROM daily_theme_metrics' : `DELETE FROM daily_theme_metrics WHERE day >= date('now', '-${Math.floor(daysBack)} days')`;
  return [
    del,
    `INSERT INTO daily_theme_metrics (day, theme_id, channel, items, independent, publishers, bullish, bearish, neutral, mixed)
     SELECT o.observed_day, o.theme_id, o.channel,
       COUNT(*),
       COUNT(DISTINCT COALESCE(i.author, i.publisher)),
       COUNT(DISTINCT i.publisher),
       SUM(o.sentiment_label = 'bullish'), SUM(o.sentiment_label = 'bearish'), SUM(o.sentiment_label = 'neutral'), SUM(o.sentiment_label = 'mixed')
     FROM theme_observations o JOIN source_items i ON i.id = o.item_id
     WHERE i.duplicate_of IS NULL ${dayFilter}
     GROUP BY o.observed_day, o.theme_id, o.channel`,
    'DELETE FROM theme_period_metrics',
    `INSERT INTO theme_period_metrics (theme_id, channel, period_days, attention, prior_attention, publishers, authors, active_days, bullish, bearish, neutral, mixed, etf_weight, first_seen_day, last_seen_day, is_sample, computed_at)
     WITH periods(p) AS (VALUES ${PERIODS.map((p) => `(${p})`).join(', ')}),
     obs AS (
       SELECT o.theme_id, o.channel, o.observed_day AS d, o.sentiment_label AS s, i.publisher AS pub, COALESCE(i.author, i.publisher) AS au, i.is_sample AS smp
       FROM theme_observations o JOIN source_items i ON i.id = o.item_id
       WHERE i.duplicate_of IS NULL AND o.observed_day <= date('now')
     ),
     w AS (
       SELECT obs.*, p,
         (d > date('now', '-' || p || ' days')) AS cur,
         (d > date('now', '-' || (2 * p) || ' days') AND d <= date('now', '-' || p || ' days')) AS prev
       FROM obs CROSS JOIN periods
     )
     SELECT theme_id, channel, p,
       COUNT(DISTINCT CASE WHEN cur THEN au || '|' || d END),
       COUNT(DISTINCT CASE WHEN prev THEN au || '|' || d END),
       COUNT(DISTINCT CASE WHEN cur THEN pub END),
       COUNT(DISTINCT CASE WHEN cur THEN au END),
       COUNT(DISTINCT CASE WHEN cur THEN d END),
       SUM(cur AND s = 'bullish'), SUM(cur AND s = 'bearish'), SUM(cur AND s = 'neutral'), SUM(cur AND s = 'mixed'),
       0,
       MIN(d), MAX(d), MAX(smp), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
     FROM w GROUP BY theme_id, channel, p`,
    // ETF channel: attention counts product status events (filed, announced, upcoming, launched) from
    // etf_theme_signals, breadth counts distinct issuers, and etf_weight weights launches above filings.
    `UPDATE theme_period_metrics SET
       attention = (SELECT COUNT(DISTINCT s.etf_key || '|' || s.status) FROM etf_theme_signals s WHERE s.theme_id = theme_period_metrics.theme_id
         AND s.event_date > date('now', '-' || theme_period_metrics.period_days || ' days') AND s.event_date <= date('now')),
       prior_attention = (SELECT COUNT(DISTINCT s.etf_key || '|' || s.status) FROM etf_theme_signals s WHERE s.theme_id = theme_period_metrics.theme_id
         AND s.event_date > date('now', '-' || (2 * theme_period_metrics.period_days) || ' days') AND s.event_date <= date('now', '-' || theme_period_metrics.period_days || ' days')),
       publishers = (SELECT COUNT(DISTINCT s.issuer) FROM etf_theme_signals s WHERE s.theme_id = theme_period_metrics.theme_id
         AND s.event_date > date('now', '-' || theme_period_metrics.period_days || ' days') AND s.event_date <= date('now')),
       active_days = (SELECT COUNT(DISTINCT s.event_date) FROM etf_theme_signals s WHERE s.theme_id = theme_period_metrics.theme_id
         AND s.event_date > date('now', '-' || theme_period_metrics.period_days || ' days') AND s.event_date <= date('now')),
       etf_weight = COALESCE((
         SELECT SUM(CASE s.status WHEN 'launched' THEN ${ETF_WEIGHTS.launched} WHEN 'upcoming' THEN ${ETF_WEIGHTS.upcoming} WHEN 'filed' THEN ${ETF_WEIGHTS.filed} ELSE ${ETF_WEIGHTS.announced} END)
         FROM etf_theme_signals s
         WHERE s.theme_id = theme_period_metrics.theme_id AND s.event_date > date('now', '-' || theme_period_metrics.period_days || ' days') AND s.event_date <= date('now')
       ), 0)
     WHERE channel = 'etf'`,
  ];
}

export async function runRollup(db: D1Database, daysBack: number | null): Promise<void> {
  await db.batch(rollupStatements(daysBack).map((s) => db.prepare(s)));
}
