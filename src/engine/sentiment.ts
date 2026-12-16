/**
 * Rules-based sentiment: a small finance lexicon with negation handling. Low confidence by design:
 * it reads headlines and short summaries, so it labels tone, not conviction.
 */
import { normalize } from './text';

export type SentimentLabel = 'bullish' | 'bearish' | 'neutral' | 'mixed';

const BULLISH = [
  'surge', 'surges', 'surging', 'rally', 'rallies', 'rallying', 'soar', 'soars', 'soaring', 'boom', 'booming', 'record high', 'record highs',
  'outperform', 'outperforms', 'outperformance', 'upside', 'upgrade', 'upgrades', 'opportunity', 'opportunities', 'tailwind', 'tailwinds',
  'accelerate', 'accelerates', 'accelerating', 'strong demand', 'breakout', 'bullish', 'gains', 'beats', 'inflows', 'attractive', 'undervalued',
  'momentum', 'winners', 'winner', 'resilient', 'recovery', 'rebound', 'rebounds', 'expansion', 'growing demand', 'boost', 'boosts',
];
const BEARISH = [
  'crash', 'crashes', 'plunge', 'plunges', 'slump', 'slumps', 'selloff', 'sell off', 'bubble', 'downgrade', 'downgrades', 'headwind', 'headwinds',
  'warning', 'warns', 'fears', 'fear', 'decline', 'declines', 'declining', 'weak', 'weakness', 'bearish', 'losses', 'outflows', 'default', 'defaults',
  'stress', 'overvalued', 'slowdown', 'recession', 'risks', 'risky', 'cracks', 'turmoil', 'collapse', 'losers', 'overcrowded', 'crowded', 'unwind', 'fragile',
];

const NEGATORS = new Set(['not', 'no', 'never', 'without', 'isnt', 'arent', 'wasnt', 'dont', 'doesnt', 'hardly', 'despite']);

function count(text: string, lexicon: string[]): { hits: number; negated: number } {
  let hits = 0;
  let negated = 0;
  for (const term of lexicon) {
    let from = 0;
    const needle = ` ${term} `;
    for (;;) {
      const at = text.indexOf(needle, from);
      if (at < 0) break;
      const before = text.slice(0, at).trim().split(' ').slice(-3);
      if (before.some((w) => NEGATORS.has(w))) negated++;
      else hits++;
      from = at + needle.length - 1;
    }
  }
  return { hits, negated };
}

export function scoreSentiment(raw: string): { label: SentimentLabel; score: number } {
  const text = normalize(raw);
  const b = count(text, BULLISH);
  const r = count(text, BEARISH);
  // A negated bullish word reads bearish and vice versa ("not a bubble").
  const bull = b.hits + r.negated;
  const bear = r.hits + b.negated;
  if (bull === 0 && bear === 0) return { label: 'neutral', score: 0 };
  const score = (bull - bear) / (bull + bear);
  if (bull > 0 && bear > 0 && Math.min(bull, bear) / Math.max(bull, bear) >= 0.5) return { label: 'mixed', score };
  return { label: bull > bear ? 'bullish' : 'bearish', score };
}
