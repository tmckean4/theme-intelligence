/**
 * Writes seed/themes.sql (taxonomy + source registry), seed/sample.sql (illustrative sample data) and
 * seed/rollup.sql (a full metrics rebuild). Run: npm run seed:build
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { createD1 } from './d1shim';
import { loadRules } from '../src/engine/ingest';
import { rollupStatements } from '../src/engine/rollup';
import { q, sourcesSql, themesSql } from '../src/seed';
import { generateSample } from './sample';

const { d1, raw } = createD1();
const base = [...themesSql(), ...sourcesSql()];
for (const s of base) raw.exec(s);
const stats = await generateSample(d1, await loadRules(d1), new Date());

function dump(table: string, where = ''): string[] {
  const rows = raw.prepare(`SELECT * FROM ${table} ${where}`).all() as Record<string, string | number | null>[];
  return rows.map((r) => `INSERT OR IGNORE INTO ${table} (${Object.keys(r).join(', ')}) VALUES (${Object.values(r).map((v) => q(v)).join(', ')});`);
}

mkdirSync('seed', { recursive: true });
writeFileSync('seed/themes.sql', `-- Theme taxonomy and source registry. Safe to re-run.\n${base.join('\n')}\n`);
const sample = [
  '-- Illustrative sample data. Every row has is_sample = 1. Remove with seed/remove-sample.sql.',
  "UPDATE source_registry SET items_collected = 0 WHERE is_sample = 1;",
  ...dump('source_items'),
  ...dump('theme_observations'),
  ...dump('etf_theme_signals'),
  ...dump('source_registry', 'WHERE is_sample = 1').map((s) => s.replace('INSERT OR IGNORE', 'INSERT OR REPLACE')),
];
writeFileSync('seed/sample.sql', `${sample.join('\n')}\n`);
writeFileSync('seed/rollup.sql', `-- Full rebuild of daily and period metrics.\n${rollupStatements(null).map((s) => `${s};`).join('\n')}\n`);
writeFileSync(
  'seed/remove-sample.sql',
  `-- Removes all illustrative sample data, then rebuilds metrics.
DELETE FROM theme_observations WHERE item_id IN (SELECT id FROM source_items WHERE is_sample = 1);
DELETE FROM etf_theme_signals WHERE is_sample = 1;
DELETE FROM source_items WHERE is_sample = 1;
DELETE FROM source_registry WHERE is_sample = 1;
${rollupStatements(null).map((s) => `${s};`).join('\n')}
`,
);
console.log(`Sample: ${stats.items} items (${stats.duplicates} syndicated duplicates), ${stats.signals} ETF status events.`);
