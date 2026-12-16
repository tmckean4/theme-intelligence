/**
 * Illustrative sample data. Every item, signal and metric it produces carries is_sample = 1, every
 * publisher name starts with "Sample", and every URL is on the reserved .invalid domain, so nothing here
 * can be mistaken for real market intelligence. The items still go through the real ingestion path
 * (dedup, theme matching, sentiment), so the pages exercise the same code as live data will.
 */
import { ingestItem, type NewItem } from '../src/engine/ingest';
import type { MatchRule } from '../src/engine/matcher';
import { THEMES } from '../src/engine/taxonomy';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poisson(lambda: number, r: () => number): number {
  if (lambda <= 0) return 0;
  const l = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= r();
  } while (p > l);
  return k - 1;
}

type Profile = 'established' | 'accelerating' | 'emerging' | 'cooling' | 'quiet';
const PROFILES: Profile[] = ['established', 'accelerating', 'emerging', 'cooling', 'established', 'quiet', 'accelerating'];

function level(p: Profile, daysAgo: number): number {
  switch (p) {
    case 'established':
      return 0.8;
    case 'accelerating':
      return daysAgo < 30 ? 0.25 + (0.75 * (30 - daysAgo)) / 30 : 0.25;
    case 'emerging':
      return daysAgo > 70 ? 0 : (70 - daysAgo) / 70;
    case 'cooling':
      return daysAgo > 60 ? 0.9 : 0.15 + (0.75 * daysAgo) / 60;
    case 'quiet':
      return 0.08;
  }
}

const ACRONYMS = new Set(['ai', 'gpu', 'gpus', 'etf', 'clo', 'clos', 'smr', 'smrs', 'boj', 'vix', 'rwa', 'em', 'btc', 'xrp', 'bdc', 'bdcs', 'glp', 'glp1', 'tips', 'nato', 'u3o8', '0dte']);
const cap = (s: string) =>
  s
    .split(' ')
    .map((w, i) => (ACRONYMS.has(w) ? w.toUpperCase() : i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
const ANGLES = ['', '', '', ' in 2027', ' after earnings season', ': three charts', ' for income investors', ' and what comes next', ': a reader question', ' this quarter', ', revisited', ' in five minutes'];
const pick = <T>(xs: T[], r: () => number): T => xs[Math.floor(r() * xs.length)];
const pad = (n: number, w = 2) => String(n).padStart(w, '0');

const SOCIAL = {
  bullish: ['Why {kw} could be the next big trade', '{KW} rally has room to run', 'The bull case for {kw}', '{KW}: strong demand and growing tailwinds'],
  bearish: ['{KW} bubble fears grow', 'Is the {kw} trade overcrowded?', 'Risks are building in {kw}', '{KW} selloff: what went wrong'],
  neutral: ['Explaining {kw} in ten minutes', 'A conversation about {kw}', '{KW} explained for investors', 'What we are watching in {kw}'],
};
const INSTITUTIONAL = {
  bullish: ['{KW}: an underappreciated opportunity', 'Positioning for {kw}: the upside case', '{KW} and the case for accelerating allocations'],
  bearish: ['{KW}: risks investors may be underpricing', 'Headwinds for {kw} in the year ahead'],
  neutral: ['{KW}: our framework', 'Portfolio construction and {kw}', 'Outlook note: {kw}', 'Questions clients ask about {kw}'],
};

function tone(p: Profile, r: () => number): 'bullish' | 'bearish' | 'neutral' {
  const x = r();
  const bear = p === 'cooling' ? 0.45 : p === 'established' ? 0.25 : 0.15;
  const bull = p === 'accelerating' || p === 'emerging' ? 0.5 : 0.3;
  return x < bear ? 'bearish' : x < bear + bull ? 'bullish' : 'neutral';
}

const fill = (tpl: string, kw: string, angle = '') => `${tpl.replace('{kw}', kw.split(' ').map((w) => (ACRONYMS.has(w) ? w.toUpperCase() : w)).join(' ')).replace('{KW}', cap(kw))}${angle}`;

export interface SampleStats {
  items: number;
  duplicates: number;
  signals: number;
}

export async function generateSample(db: D1Database, rules: MatchRule[], today: Date, days = 180): Promise<SampleStats> {
  const r = rng(20261216);
  const stats: SampleStats = { items: 0, duplicates: 0, signals: 0 };
  const outlets = Array.from({ length: 40 }, (_, i) => ({ name: `Sample Outlet ${pad(i + 1)}`, type: ['news', 'podcast', 'youtube'][i % 3] }));
  let n = 0;
  const at = (daysAgo: number) => new Date(today.getTime() - daysAgo * 86400000 - Math.floor(r() * 12) * 3600000).toISOString();
  const add = async (item: NewItem) => {
    const res = await ingestItem(db, { ...item, isSample: true }, rules, today);
    if (res.status === 'duplicate') stats.duplicates++;
    if (res.status !== 'exists') stats.items++;
    return res;
  };

  for (const [ti, theme] of THEMES.entries()) {
    const profile = PROFILES[ti % PROFILES.length];
    const kws = theme.keywords.slice(0, 4);
    const instShift = 20;
    const instMute = profile === 'emerging' && ti % 3 === 0; // social without institutional attention
    const instOnly = profile === 'quiet' && ti % 2 === 0; // institutional attention without social
    for (let d = days - 1; d >= 0; d--) {
      // Social & New Media
      const ns = poisson(1.3 * level(profile, d), r);
      for (let k = 0; k < ns; k++) {
        const o = pick(outlets, r);
        const t = tone(profile, r);
        const title = fill(pick(SOCIAL[t], r), pick(kws, r), pick(ANGLES, r));
        const published = at(d);
        await add({
          sourceId: 'sample-social',
          channel: 'social',
          url: `https://sample.invalid/social/${++n}`,
          title,
          publisher: o.name,
          author: o.type === 'news' ? `Sample Contributor ${pad(1 + Math.floor(r() * 400), 3)}` : null,
          publishedAt: published,
          sourceType: o.type,
          engagement: o.type === 'youtube' ? Math.floor(50 + r() * 20000) : null,
        });
        if (r() < 0.06) {
          // A syndicated copy of the same story on another outlet: stored, but never counted.
          await add({ sourceId: 'sample-social', channel: 'social', url: `https://sample.invalid/social/${++n}`, title, publisher: pick(outlets, r).name, author: null, publishedAt: published, sourceType: 'news' });
        }
      }
      // Institutional Intelligence (lags social; some themes diverge on purpose)
      const lam = instMute ? 0 : instOnly ? 0.3 : 0.35 * level(profile, Math.min(days - 1, d + instShift));
      const ni = poisson(lam, r);
      for (let k = 0; k < ni; k++) {
        const t = tone(profile, r);
        const inst = 1 + Math.floor(r() * 25);
        await add({
          sourceId: 'sample-institutional',
          channel: 'institutional',
          url: `https://sample.invalid/institutional/${++n}`,
          title: fill(pick(INSTITUTIONAL[t], r), pick(kws, r), pick(ANGLES, r)),
          summary: 'Illustrative sample text. No real report exists behind this entry.',
          publisher: `Sample Institution ${String.fromCharCode(64 + inst)}`,
          author: `Sample Analyst ${pad(1 + Math.floor(r() * 60))}`,
          publishedAt: at(d),
          sourceType: 'research',
        });
      }
    }
    // ETF Filings & Launches
    const products = profile === 'quiet' ? (r() < 0.3 ? 1 : 0) : profile === 'emerging' ? Math.floor(r() * 3) : 1 + Math.floor(r() * 5);
    for (let p = 0; p < products; p++) {
      const filedAgo = 5 + Math.floor(r() * (days - 10));
      const issuer = `Sample Issuer ${pad(1 + Math.floor(r() * 20))}`;
      const fund = `Sample ${cap(kws[0])} ETF ${p + 1}`;
      const res = await add({ sourceId: 'sample-etf', channel: 'etf', url: `https://sample.invalid/etf/${++n}`, title: fund, publisher: issuer, author: null, publishedAt: at(filedAgo), sourceType: 'etf_filing' });
      if (!res.itemId) continue;
      const key = `sample:${n}`;
      const events: { status: string; ago: number; form: string }[] = [{ status: 'filed', ago: filedAgo, form: '485APOS' }];
      const upAgo = filedAgo - 75;
      if (upAgo >= 0 && r() < 0.65) {
        if (r() < 0.5) events.push({ status: 'announced', ago: Math.max(0, upAgo + 2), form: 'Press release' });
        events.push({ status: 'upcoming', ago: upAgo, form: 'CERT' });
        if (upAgo - 4 >= 0 && r() < 0.8) events.push({ status: 'launched', ago: upAgo - 4, form: 'Exchange listing' });
      }
      for (const e of events) {
        const day = new Date(today.getTime() - e.ago * 86400000).toISOString().slice(0, 10);
        await db
          .prepare('INSERT OR IGNORE INTO etf_theme_signals (item_id, etf_key, fund_name, issuer, status, form_type, event_date, filing_url, theme_id, is_sample) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL, ?8, 1)')
          .bind(res.itemId, key, fund, issuer, e.status, e.form, day, theme.id)
          .run();
        stats.signals++;
      }
    }
  }
  await db.prepare("UPDATE source_registry SET last_success_at = ?1, last_attempt_at = ?1, items_collected = (SELECT COUNT(*) FROM source_items WHERE source_id = source_registry.id) WHERE is_sample = 1").bind(today.toISOString()).run();
  return stats;
}
