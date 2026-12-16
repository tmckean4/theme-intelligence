import { describe, expect, it } from 'vitest';
import { buildRules, matchThemes } from '../src/engine/matcher';
import { scoreSentiment } from '../src/engine/sentiment';
import { canonicalUrl, titleFingerprint } from '../src/engine/text';
import { momentumLabel, novelty, percentileRanks, scoreChannel, sentimentOf, type PeriodRow } from '../src/engine/momentum';
import { THEMES } from '../src/engine/taxonomy';

const rules = buildRules(THEMES.flatMap((t) => t.keywords.map((k) => ({ theme_id: t.id, term: k, kind: 'keyword', weight: 1 }))));

describe('matcher', () => {
  it('matches phrases at word boundaries, hyphens included', () => {
    expect(matchThemes('The GLP-1 boom reshapes food demand', rules).map((m) => m.themeId)).toContain('glp1-obesity');
    expect(matchThemes('Small modular reactors win utility orders', rules).map((m) => m.themeId)).toContain('nuclear-revival');
  });
  it('does not match inside other words', () => {
    expect(matchThemes('Whether rates fall is unclear', rules).map((m) => m.themeId)).not.toContain('crypto-etps');
    expect(matchThemes('Coppery tones in fashion', rules)).toEqual([]);
  });
  it('honours exclusions', () => {
    const r = buildRules([
      { theme_id: 'x', term: 'gold', kind: 'keyword', weight: 1 },
      { theme_id: 'x', term: 'gold medal', kind: 'exclude', weight: 0 },
    ]);
    expect(matchThemes('Gold medal for the team', r)).toEqual([]);
    expect(matchThemes('Gold hits a record', r)).toHaveLength(1);
  });
});

describe('sentiment', () => {
  it('labels bullish, bearish and neutral headlines', () => {
    expect(scoreSentiment('Uranium rally has room to run').label).toBe('bullish');
    expect(scoreSentiment('Private credit stress and defaults rise').label).toBe('bearish');
    expect(scoreSentiment('A conversation about copper').label).toBe('neutral');
  });
  it('handles negation', () => {
    expect(scoreSentiment('AI stocks are not a bubble').label).toBe('bullish');
  });
  it('labels balanced text as mixed', () => {
    expect(scoreSentiment('Rally meets recession fears').label).toBe('mixed');
  });
});

describe('dedup helpers', () => {
  it('canonicalizes URLs', () => {
    expect(canonicalUrl('http://www.Example.com/a/?utm_source=x&b=2#top')).toBe('https://example.com/a?b=2');
  });
  it('gives syndicated titles the same fingerprint', () => {
    expect(titleFingerprint('Why Copper Could Be the Next Big Trade')).toBe(titleFingerprint('why copper could be the next big trade!'));
  });
});

describe('momentum', () => {
  it('ranks with ties', () => {
    expect(percentileRanks([1, 2, 2, 3])).toEqual([0, 0.5, 0.5, 1]);
    expect(percentileRanks([5])).toEqual([0.5]);
  });
  it('labels momentum', () => {
    expect(momentumLabel(0, 0)).toBe('inactive');
    expect(momentumLabel(4, 0)).toBe('new');
    expect(momentumLabel(10, 4)).toBe('accelerating');
    expect(momentumLabel(4, 10)).toBe('cooling');
    expect(momentumLabel(10, 9)).toBe('steady');
  });
  it('scores novelty from first appearance', () => {
    expect(novelty('2026-12-01', '2026-12-16')).toBe(1);
    expect(novelty('2025-01-01', '2026-12-16')).toBe(0);
  });
  it('gives no score below the evidence threshold, and never mixes channels', () => {
    const base = { period_days: 30, bullish: 0, bearish: 0, neutral: 0, mixed: 0, etf_weight: 0, first_seen_day: '2026-10-01', last_seen_day: '2026-12-15', is_sample: 0 };
    const rows: PeriodRow[] = [
      { ...base, theme_id: 'a', channel: 'social', attention: 20, prior_attention: 5, publishers: 10, authors: 12, active_days: 20 },
      { ...base, theme_id: 'b', channel: 'social', attention: 2, prior_attention: 0, publishers: 1, authors: 1, active_days: 2 },
      { ...base, theme_id: 'c', channel: 'social', attention: 8, prior_attention: 8, publishers: 4, authors: 4, active_days: 8 },
      { ...base, theme_id: 'a', channel: 'institutional', attention: 50, prior_attention: 1, publishers: 30, authors: 30, active_days: 30 },
    ];
    const s = scoreChannel(rows, 'social', '2026-12-16');
    expect(s).toHaveLength(3);
    expect(s.find((x) => x.themeId === 'b')!.score).toBeNull();
    const a = s.find((x) => x.themeId === 'a')!.score!;
    const c = s.find((x) => x.themeId === 'c')!.score!;
    expect(a).toBeGreaterThan(c);
    expect(a).toBeLessThanOrEqual(100);
  });
  it('summarizes tone without inventing it', () => {
    expect(sentimentOf({ bullish: 0, bearish: 0, neutral: 0, mixed: 0 })).toBeNull();
    expect(sentimentOf({ bullish: 6, bearish: 1, neutral: 3, mixed: 0 })!.label).toBe('bullish');
    expect(sentimentOf({ bullish: 5, bearish: 5, neutral: 0, mixed: 0 })!.label).toBe('mixed');
  });
});
