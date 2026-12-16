/**
 * Investment Theme Intelligence Worker: server-rendered pages and a same-origin JSON API over D1.
 * Every route is fixed; no endpoint fetches a visitor-supplied URL.
 */
import type { Env } from './env';
import type { Channel } from './engine/ingest';
import { etfSignals, getSummaries, lastRollup, recentItems, sourceStatus, themeLinks, themeTimeline, today, weeklyByTheme } from './data';
import { html, json, text } from './http';
import { runScheduled } from './jobs';
import { CSS } from './views/css';
import { channelPage } from './views/channel';
import { overviewPage, parseFilters, parsePeriod } from './views/overview';
import { securityPage } from './views/security';
import { themePage } from './views/theme';
import { layout } from './views/ui';

const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#0e0e0e"/><rect x="6" y="18" width="5" height="8" fill="#9dc8f7"/><rect x="13.5" y="12" width="5" height="14" fill="#338ced"/><rect x="21" y="6" width="5" height="20" fill="#f2f9a9"/></svg>`;

const PAGE_PATHS: Record<string, Channel> = { '/social': 'social', '/etf': 'etf', '/institutional': 'institutional' };

async function render(url: URL, env: Env): Promise<Response> {
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const sp = url.searchParams;
  const d = today();

  if (path === '/app.css') return text(CSS, 'text/css', 3600);
  if (path === '/favicon.svg') return text(FAVICON, 'image/svg+xml', 86400);
  if (path === '/robots.txt') return text('User-agent: *\nAllow: /\nDisallow: /api/\n', 'text/plain');

  if (path.startsWith('/api/')) return api(path, sp, env);

  const refreshed = await lastRollup(env.DB);
  if (path === '/') {
    const f = parseFilters(sp);
    const all = await getSummaries(env.DB, f.period);
    return html(layout({ title: 'Overview', path: '/', body: overviewPage(all, f), sample: all.some((r) => r.isSample), refreshed }), { maxAge: 300 });
  }
  const ch = PAGE_PATHS[path];
  if (ch) {
    const f = parseFilters(sp);
    const [all, weekly, items, signals] = await Promise.all([
      getSummaries(env.DB, f.period),
      weeklyByTheme(env.DB, ch, 13),
      recentItems(env.DB, { channel: ch, limit: 30, days: f.period }),
      ch === 'etf' ? etfSignals(env.DB, { days: f.period }) : Promise.resolve([]),
    ]);
    const sample = all.some((r) => r.channels[ch]?.isSample) || items.some((i) => i.is_sample);
    return html(layout({ title: path.slice(1), path, body: channelPage(ch, all, f, weekly, items, signals, d), sample, refreshed }), { maxAge: 300 });
  }
  const m = path.match(/^\/theme\/([a-z0-9-]{1,60})$/);
  if (m) {
    const period = parsePeriod(sp.get('period'));
    const all = await getSummaries(env.DB, period);
    const sum = all.find((r) => r.theme.id === m[1]);
    if (!sum) return html(layout({ title: 'Not found', path, body: '<h1>Theme not found</h1><p><a href="/">Back to the overview</a></p>', sample: false }), { status: 404 });
    const [weekly, timeline, inst, social, signals, links] = await Promise.all([
      weeklyByTheme(env.DB, null, 26, sum.theme.id),
      themeTimeline(env.DB, sum.theme.id),
      recentItems(env.DB, { channel: 'institutional', themeId: sum.theme.id, limit: 15 }),
      recentItems(env.DB, { channel: 'social', themeId: sum.theme.id, limit: 20 }),
      etfSignals(env.DB, { themeId: sum.theme.id, days: 3650 }),
      themeLinks(env.DB, sum.theme.id),
    ]);
    const body = themePage({ sum, period, weekly, timeline, items: { institutional: inst, social, etf: [] }, signals, links, today: d });
    return html(layout({ title: sum.theme.name, path, body, sample: sum.isSample || social.some((i) => i.is_sample), refreshed }), { maxAge: 300 });
  }
  if (path === '/security') {
    const status = await sourceStatus(env.DB);
    return html(layout({ title: 'Security & IT', path, body: securityPage(url.host, status, refreshed), sample: false, refreshed }), { maxAge: 300 });
  }
  return html(layout({ title: 'Not found', path, body: '<h1>Page not found</h1><p><a href="/">Back to the overview</a></p>', sample: false }), { status: 404 });
}

async function api(path: string, sp: URLSearchParams, env: Env): Promise<Response> {
  const period = parsePeriod(sp.get('period'));
  if (path === '/api/health') return json({ ok: true, lastRollup: await lastRollup(env.DB), time: new Date().toISOString() });
  if (path === '/api/overview') {
    const all = await getSummaries(env.DB, period);
    return json({ period, sample: all.some((r) => r.isSample), themes: all }, { maxAge: 300 });
  }
  const c = path.match(/^\/api\/channel\/(social|etf|institutional)$/);
  if (c) {
    const ch = c[1] as Channel;
    const [all, items] = await Promise.all([getSummaries(env.DB, period), recentItems(env.DB, { channel: ch, limit: 50, days: period })]);
    return json({ period, channel: ch, themes: all.map((r) => ({ theme: r.theme, score: r.channels[ch] })), items }, { maxAge: 300 });
  }
  const t = path.match(/^\/api\/themes\/([a-z0-9-]{1,60})$/);
  if (t) {
    const all = await getSummaries(env.DB, period);
    const sum = all.find((r) => r.theme.id === t[1]);
    if (!sum) return json({ error: 'not_found' }, { status: 404 });
    const [timeline, signals] = await Promise.all([themeTimeline(env.DB, sum.theme.id), etfSignals(env.DB, { themeId: sum.theme.id, days: 3650 })]);
    return json({ period, ...sum, timeline, etf: signals }, { maxAge: 300 });
  }
  if (path === '/api/sources') return json({ sources: await sourceStatus(env.DB), lastRollup: await lastRollup(env.DB) }, { maxAge: 60 });
  return json({ error: 'not_found' }, { status: 404 });
}

export async function handle(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'method_not_allowed' }, { status: 405 });
  try {
    return await render(new URL(request.url), env);
  } catch (e) {
    console.error('Unhandled error', e);
    return html('<!doctype html><title>Error</title><p>Something went wrong. Please try again shortly.</p>', { status: 500 });
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const cache = (globalThis as { caches?: CacheStorage }).caches?.default;
    if (request.method === 'GET' && cache) {
      const hit = await cache.match(request);
      if (hit) return hit;
    }
    const res = await handle(request, env);
    if (request.method === 'GET' && cache && res.status === 200 && res.headers.get('Cache-Control')?.includes('max-age')) ctx.waitUntil(cache.put(request, res.clone()));
    return res;
  },
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runScheduled(env, new Date(controller.scheduledTime)));
  },
} satisfies ExportedHandler<Env>;
