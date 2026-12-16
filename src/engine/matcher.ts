/**
 * Deterministic theme matcher: a theme matches when any of its keyword phrases appears in the
 * normalized text at word boundaries, and none of its exclusion phrases does.
 */
import { normalize } from './text';

export interface MatchRule {
  themeId: string;
  terms: { term: string; weight: number }[];
  exclude: string[];
}

export interface ThemeMatch {
  themeId: string;
  terms: string[];
  score: number;
}

export function buildRules(rows: { theme_id: string; term: string; kind: string; weight: number }[]): MatchRule[] {
  const by = new Map<string, MatchRule>();
  for (const r of rows) {
    const rule = by.get(r.theme_id) ?? { themeId: r.theme_id, terms: [], exclude: [] };
    const term = normalize(r.term).trim();
    if (!term) continue;
    if (r.kind === 'exclude') rule.exclude.push(term);
    else rule.terms.push({ term, weight: r.weight });
    by.set(r.theme_id, rule);
  }
  return [...by.values()];
}

export function matchThemes(text: string, rules: MatchRule[], minScore = 1): ThemeMatch[] {
  const t = normalize(text);
  const out: ThemeMatch[] = [];
  for (const rule of rules) {
    if (rule.exclude.some((x) => t.includes(` ${x} `))) continue;
    const hit = rule.terms.filter((x) => t.includes(` ${x.term} `));
    const score = hit.reduce((s, x) => s + x.weight, 0);
    if (score >= minScore) out.push({ themeId: rule.themeId, terms: hit.map((x) => x.term), score });
  }
  return out.sort((a, b) => b.score - a.score);
}
