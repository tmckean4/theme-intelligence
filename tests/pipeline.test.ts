import { describe, expect, it } from 'vitest';
import { createD1 } from '../scripts/d1shim';
import { ingestItem, loadRules } from '../src/engine/ingest';
import { runRollup } from '../src/engine/rollup';
import { sourcesSql, themesSql } from '../src/seed';
import { getSummaries } from '../src/data';
import { handle } from '../src/index';

async function setup() {
  const { d1, raw } = createD1();
  for (const s of [...themesSql(), ...sourcesSql()]) raw.exec(s);
  return { d1, raw, rules: await loadRules(d1) };
}
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();

describe('ingestion and rollup', () => {
  it('stores a URL once, marks syndicated copies and excludes them from metrics', async () => {
    const { d1, raw, rules } = await setup();
    const item = { sourceId: 'gdelt-doc', channel: 'social' as const, url: 'https://news.example.com/a?utm_source=x', title: 'Uranium rally has room to run', publisher: 'Outlet A', publishedAt: daysAgo(1), sourceType: 'news' };
    expect((await ingestItem(d1, item, rules)).status).toBe('stored');
    expect((await ingestItem(d1, { ...item, url: 'https://news.example.com/a' }, rules)).status).toBe('exists');
    expect((await ingestItem(d1, { ...item, url: 'https://other.example.org/b', publisher: 'Outlet B' }, rules)).status).toBe('duplicate');
    await runRollup(d1, null);
    const m = raw.prepare("SELECT attention FROM theme_period_metrics WHERE theme_id = 'uranium' AND channel = 'social' AND period_days = 7").get() as { attention: number };
    expect(m.attention).toBe(1);
  });

  it('counts one author once per day however often they post', async () => {
    const { d1, raw, rules } = await setup();
    for (let i = 0; i < 5; i++) await ingestItem(d1, { sourceId: 's', channel: 'social', url: `https://x.example.com/${i}`, title: `Copper supply note ${i} ${'abcde'[i]}`, publisher: 'Blog', author: 'Same Person', publishedAt: daysAgo(2), sourceType: 'news' }, rules);
    await runRollup(d1, null);
    const m = raw.prepare("SELECT attention, authors FROM theme_period_metrics WHERE theme_id = 'copper-electrification' AND channel = 'social' AND period_days = 7").get() as { attention: number; authors: number };
    expect(m).toEqual({ attention: 1, authors: 1 });
  });

  it('keeps channels separate', async () => {
    const { d1, rules } = await setup();
    for (let i = 0; i < 4; i++) {
      await ingestItem(d1, { sourceId: 's', channel: 'institutional', url: `https://inst.example.com/${i}`, title: `Private credit outlook part ${i} ${'wxyz'[i]}`, publisher: `Bank ${i}`, author: `Analyst ${i}`, publishedAt: daysAgo(3), sourceType: 'research' }, rules);
    }
    await runRollup(d1, null);
    const sums = await getSummaries(d1, 30);
    const pc = sums.find((s) => s.theme.id === 'private-credit')!;
    expect(pc.channels.institutional?.attention).toBe(4);
    expect(pc.channels.social).toBeNull();
    expect(pc.isSample).toBe(false);
  });
});

describe('pages', () => {
  it('serves every page with security headers and no inline scripts', async () => {
    const { d1 } = await setup();
    await runRollup(d1, null);
    for (const p of ['/', '/social', '/etf', '/institutional', '/security', '/theme/uranium', '/api/overview', '/api/sources', '/app.css']) {
      const r = await handle(new Request(`https://t.example${p}`), { DB: d1 });
      expect(r.status, p).toBe(200);
      expect(r.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
      const body = await r.text();
      expect(body).not.toMatch(/<script/i);
      expect(body).not.toMatch(/ style="/);
    }
    expect((await handle(new Request('https://t.example/theme/nope'), { DB: d1 })).status).toBe(404);
    expect((await handle(new Request('https://t.example/', { method: 'POST' }), { DB: d1 })).status).toBe(405);
  });

  it('shows the sample banner only when sample data is present', async () => {
    const { d1 } = await setup();
    await runRollup(d1, null);
    const body = await (await handle(new Request('https://t.example/'), { DB: d1 })).text();
    expect(body).not.toContain('Illustrative sample data.');
  });
});

describe('scheduled jobs', () => {
  it('runs the rollup at the top of the hour and logs it', async () => {
    const { d1, raw } = await setup();
    const { runScheduled } = await import('../src/jobs');
    await runScheduled({ DB: d1 }, new Date('2026-12-16T10:00:00Z'));
    await runScheduled({ DB: d1 }, new Date('2026-12-16T10:30:00Z'));
    await runScheduled({ DB: d1 }, new Date('2026-12-16T03:00:00Z'));
    const runs = raw.prepare('SELECT job, status FROM job_runs ORDER BY id').all();
    expect(runs).toEqual([{ job: 'rollup-recent', status: 'ok' }, { job: 'rollup-full', status: 'ok' }]);
  });
});
