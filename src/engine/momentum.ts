/**
 * Theme Momentum Score, 0 to 100, computed separately for each channel from theme_period_metrics.
 *
 * Components (weights are a starting proposal, not a calibrated model):
 *   Attention 20   independent contributions in the window, ranked within the channel
 *   Velocity 20    this window versus the window before it, ranked within the channel
 *   Breadth 20     distinct publishers (social, ETF issuers) or distinct authors (institutional), ranked
 *   Persistence 15 share of days in the window with any activity
 *   Novelty 10     1 when first seen in the last 30 days, falling to 0 at one year
 *   Channel 15     social: distinct contributors; institutional: distinct institutions; ETF: weighted
 *                  filings and launches. Ranked within the channel.
 *
 * Sentiment is reported beside the score and never enters it. A theme below the evidence threshold
 * gets no score ("insufficient data"), never a low one.
 */
import type { Channel } from './ingest';
import type { SentimentLabel } from './sentiment';

export interface PeriodRow {
  theme_id: string;
  channel: Channel;
  period_days: number;
  attention: number;
  prior_attention: number;
  publishers: number;
  authors: number;
  active_days: number;
  bullish: number;
  bearish: number;
  neutral: number;
  mixed: number;
  etf_weight: number;
  first_seen_day: string | null;
  last_seen_day: string | null;
  is_sample: number;
}

export type MomentumLabel = 'new' | 'accelerating' | 'steady' | 'cooling' | 'inactive';

export interface ChannelScore {
  themeId: string;
  channel: Channel;
  sufficient: boolean;
  score: number | null;
  components: { attention: number; velocity: number; breadth: number; persistence: number; novelty: number; channel: number } | null;
  attention: number;
  priorAttention: number;
  velocityRatio: number | null;
  breadth: number;
  contributors: number;
  publishers: number;
  activeDays: number;
  etfWeight: number;
  momentum: MomentumLabel;
  sentiment: { label: SentimentLabel; bullish: number; bearish: number; neutral: number; mixed: number; net: number } | null;
  firstSeen: string | null;
  lastSeen: string | null;
  isSample: boolean;
}

export const WEIGHTS = { attention: 20, velocity: 20, breadth: 20, persistence: 15, novelty: 10, channel: 15 } as const;

/** Minimum evidence before a score is shown. */
export const THRESHOLDS: Record<Channel, { attention: number; breadth: number }> = {
  social: { attention: 3, breadth: 2 },
  institutional: { attention: 2, breadth: 2 },
  etf: { attention: 1, breadth: 1 },
};

/** Percentile rank in [0, 1], ties share their average rank. One value ranks 0.5. */
export function percentileRanks(values: number[]): number[] {
  const n = values.length;
  if (n === 0) return [];
  if (n === 1) return [0.5];
  const sorted = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const out = new Array<number>(n);
  let k = 0;
  while (k < n) {
    let j = k;
    while (j + 1 < n && sorted[j + 1].v === sorted[k].v) j++;
    const rank = (k + j) / 2 / (n - 1);
    for (let m = k; m <= j; m++) out[sorted[m].i] = rank;
    k = j + 1;
  }
  return out;
}

const DAY = 86400000;
export function novelty(firstSeen: string | null, today: string): number {
  if (!firstSeen) return 0;
  const age = (Date.parse(today) - Date.parse(firstSeen)) / DAY;
  if (age <= 30) return 1;
  if (age >= 365) return 0;
  return 1 - (age - 30) / 335;
}

export function momentumLabel(attention: number, prior: number): MomentumLabel {
  if (attention === 0 && prior === 0) return 'inactive';
  if (prior === 0) return 'new';
  const r = (attention + 1) / (prior + 1);
  if (r >= 1.5) return 'accelerating';
  if (r <= 0.67) return 'cooling';
  return 'steady';
}

export function sentimentOf(r: Pick<PeriodRow, 'bullish' | 'bearish' | 'neutral' | 'mixed'>): ChannelScore['sentiment'] {
  const total = r.bullish + r.bearish + r.neutral + r.mixed;
  if (!total) return null;
  const net = (r.bullish - r.bearish) / total;
  const toned = r.bullish + r.bearish;
  let label: SentimentLabel = 'neutral';
  if (toned >= Math.max(2, total * 0.2)) {
    if (r.bullish && r.bearish && Math.min(r.bullish, r.bearish) / Math.max(r.bullish, r.bearish) >= 0.6) label = 'mixed';
    else if (net >= 0.15) label = 'bullish';
    else if (net <= -0.15) label = 'bearish';
    else label = 'neutral';
  }
  return { label, bullish: r.bullish, bearish: r.bearish, neutral: r.neutral, mixed: r.mixed, net };
}

/** Scores every theme in one channel and period. Ranks are taken among themes with sufficient evidence. */
export function scoreChannel(rows: PeriodRow[], channel: Channel, today: string): ChannelScore[] {
  const th = THRESHOLDS[channel];
  const breadthOf = (r: PeriodRow) => (channel === 'institutional' ? r.authors : r.publishers);
  const signalOf = (r: PeriodRow) => (channel === 'etf' ? r.etf_weight : channel === 'institutional' ? r.publishers : r.authors);
  const mine = rows.filter((r) => r.channel === channel);
  const ok = mine.filter((r) => r.attention >= th.attention && breadthOf(r) >= th.breadth);
  const pa = percentileRanks(ok.map((r) => r.attention));
  const pv = percentileRanks(ok.map((r) => (r.attention + 1) / (r.prior_attention + 1)));
  const pb = percentileRanks(ok.map(breadthOf));
  const ps = percentileRanks(ok.map(signalOf));
  const scored = new Map<string, ChannelScore['components']>();
  ok.forEach((r, i) => {
    scored.set(r.theme_id, {
      attention: pa[i],
      velocity: pv[i],
      breadth: pb[i],
      persistence: Math.min(1, r.active_days / r.period_days),
      novelty: novelty(r.first_seen_day, today),
      channel: ps[i],
    });
  });
  return mine.map((r) => {
    const c = scored.get(r.theme_id) ?? null;
    const score = c
      ? Math.round(c.attention * WEIGHTS.attention + c.velocity * WEIGHTS.velocity + c.breadth * WEIGHTS.breadth + c.persistence * WEIGHTS.persistence + c.novelty * WEIGHTS.novelty + c.channel * WEIGHTS.channel)
      : null;
    return {
      themeId: r.theme_id,
      channel,
      sufficient: !!c,
      score,
      components: c,
      attention: r.attention,
      priorAttention: r.prior_attention,
      velocityRatio: r.prior_attention ? r.attention / r.prior_attention : null,
      breadth: breadthOf(r),
      contributors: r.authors,
      publishers: r.publishers,
      activeDays: r.active_days,
      etfWeight: r.etf_weight,
      momentum: momentumLabel(r.attention, r.prior_attention),
      sentiment: channel === 'etf' ? null : sentimentOf(r),
      firstSeen: r.first_seen_day,
      lastSeen: r.last_seen_day,
      isSample: r.is_sample === 1,
    };
  });
}

export type Stage = 'emerging' | 'building' | 'established';

/**
 * Emerging: first seen in any channel within 90 days, or accelerating from a low base.
 * Established: active on most days over 90 days in at least one channel with top-third attention.
 */
export function stageOf(scores90: ChannelScore[], allAttention90: number[], today: string): Stage {
  const first = scores90.map((s) => s.firstSeen).filter(Boolean).sort()[0] as string | undefined;
  if (first && (Date.parse(today) - Date.parse(first)) / DAY <= 90) return 'emerging';
  const sorted = [...allAttention90].sort((a, b) => a - b);
  const top = sorted[Math.floor(sorted.length * (2 / 3))] ?? Infinity;
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  if (scores90.some((s) => s.activeDays / 90 >= 0.6 && s.attention >= top)) return 'established';
  if (scores90.some((s) => s.priorAttention <= median && s.velocityRatio !== null && s.velocityRatio >= 2)) return 'emerging';
  return 'building';
}

/** Overview composite: mean of the channel scores that have sufficient evidence. */
export function composite(scores: ChannelScore[]): { score: number | null; channels: number } {
  const ok = scores.filter((s) => s.score !== null);
  if (!ok.length) return { score: null, channels: 0 };
  return { score: Math.round(ok.reduce((a, s) => a + (s.score as number), 0) / ok.length), channels: ok.length };
}
