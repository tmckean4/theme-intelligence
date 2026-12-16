/** SQL for the theme taxonomy and the source registry. Used by scripts/build-seed.ts and the tests. */
import { THEMES } from './engine/taxonomy';
import { SOURCES } from './sources';

export const q = (v: string | number | null | undefined): string => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${v.replace(/'/g, "''")}'`);

export function themesSql(): string[] {
  const out: string[] = [];
  for (const t of THEMES) {
    out.push(
      `INSERT INTO themes (id, name, asset_class, parent_id, definition, thesis, status) VALUES (${q(t.id)}, ${q(t.name)}, ${q(t.assetClass)}, ${q(t.parent ?? null)}, ${q(t.definition)}, ${q(t.thesis)}, 'active')
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, asset_class = excluded.asset_class, parent_id = excluded.parent_id, definition = excluded.definition, thesis = excluded.thesis;`,
    );
    out.push(`DELETE FROM theme_keywords WHERE theme_id = ${q(t.id)};`);
    for (const k of t.keywords) out.push(`INSERT INTO theme_keywords (theme_id, term, kind, weight) VALUES (${q(t.id)}, ${q(k)}, 'keyword', 1);`);
    for (const k of t.exclude ?? []) out.push(`INSERT INTO theme_keywords (theme_id, term, kind, weight) VALUES (${q(t.id)}, ${q(k)}, 'exclude', 0);`);
  }
  return out;
}

export function sourcesSql(): string[] {
  return SOURCES.map(
    (s) =>
      `INSERT INTO source_registry (id, name, channel, source_type, url, access_terms, access_note, refresh_minutes, enabled, is_sample) VALUES (${q(s.id)}, ${q(s.name)}, ${q(s.channel)}, ${q(s.sourceType)}, ${q(s.url)}, ${q(s.access)}, ${q(s.note)}, ${q(s.refreshMinutes)}, ${s.sample ? 1 : 0}, ${s.sample ? 1 : 0})
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, channel = excluded.channel, source_type = excluded.source_type, url = excluded.url, access_terms = excluded.access_terms, access_note = excluded.access_note, refresh_minutes = excluded.refresh_minutes;`,
  );
}
