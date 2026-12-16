import type { SourceStatus } from '../data';
import { esc, SECURITY_HEADERS } from '../http';
import { ACCESS_LABEL, SOURCES, type AccessTerms } from '../sources';
import { CHANNEL_LABEL, fmtTime, sampleTag } from './ui';

function refreshText(m: number | null): string {
  if (!m) return 'n/a';
  if (m < 60) return `every ${m} min`;
  if (m < 1440) return `every ${m / 60} h`;
  return 'daily';
}

export function securityPage(host: string, status: SourceStatus[], lastRollup: string | null): string {
  const def = new Map(SOURCES.map((s) => [s.id, s]));
  const rows = status
    .map((s) => {
      const d = def.get(s.id);
      const state = s.enabled ? (s.last_error ? 'Error' : s.last_success_at ? 'OK' : 'Waiting for first run') : d?.phase ? `Planned, Phase ${d.phase}` : 'Not built';
      return `<tr><td>${esc(s.name)}${sampleTag(s.is_sample)}</td><td class="small">${esc(CHANNEL_LABEL[s.channel])}</td><td>${esc(ACCESS_LABEL[s.access_terms as AccessTerms] ?? s.access_terms)}</td><td class="small">${esc(refreshText(s.refresh_minutes))}</td><td>${esc(state)}</td><td class="small">${s.last_success_at ? esc(fmtTime(s.last_success_at)) : '–'}</td><td class="num">${s.items_collected}</td><td class="small muted">${esc(s.access_note ?? '')}${s.last_error ? ` Last error: ${esc(s.last_error)}` : ''}</td></tr>`;
    })
    .join('');
  const headers = Object.entries(SECURITY_HEADERS)
    .map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td class="small"><code>${esc(v)}</code></td></tr>`)
    .join('');
  return `<h1>Security &amp; IT</h1>
<p class="lead">Everything an IT or security team needs to review this tool: what the browser loads, what the server contacts, what is stored and for how long.</p>

<h2>Checklist for an allowlist request</h2>
<dl class="facts">
<dt>Address</dt><dd><code>https://${esc(host)}</code> on port 443 only</dd>
<dt>Hosts the browser contacts</dt><dd>Only <code>${esc(host)}</code>. No CDNs, web fonts, analytics, advertising or tracking scripts.</dd>
<dt>Client-side code</dt><dd>None. Pages are server-rendered HTML and one same-origin stylesheet. The site works with JavaScript turned off.</dd>
<dt>Cookies and storage</dt><dd>None. No cookies, local storage or session storage.</dd>
<dt>Accounts</dt><dd>None. No registration or sign-in; nothing to authenticate.</dd>
<dt>Outbound links</dt><dd>Links to original sources open in a new tab with <code>rel="noopener noreferrer nofollow"</code>. Only http and https links are rendered.</dd>
<dt>Browser extensions</dt><dd>Not needed.</dd>
</dl>

<h2>Hosting architecture</h2>
<ul>
<li><strong>Cloudflare Workers</strong> serves every page and the JSON API over HTTPS, with TLS by Cloudflare. Same Cloudflare account and hosting model as ETF Search.</li>
<li><strong>Cloudflare D1</strong> (SQLite) stores source metadata, theme matches and computed metrics.</li>
<li><strong>One Cron Trigger</strong> every 15 minutes runs whatever ingestion and rollup work is due. Page views never trigger outside requests.</li>
<li><strong>ETF data</strong> comes from ETF Search through a read-only D1 binding and a Cloudflare Service Binding (Phase 2), not over the public internet. ETF Search itself is unchanged.</li>
<li>Free plan limits apply: 100,000 requests a day, 10 ms CPU per invocation, 5 million D1 rows read and 100,000 written a day.</li>
</ul>

<h2>Data sources and refresh status</h2>
<p class="muted small">Metrics last computed: ${lastRollup ? esc(fmtTime(lastRollup)) : 'not yet'}. If a source becomes unavailable, previously collected data is kept and its last successful refresh stays visible here.</p>
<div class="tablewrap"><table><thead><tr><th>Source</th><th>Channel</th><th>Access</th><th>Refresh</th><th>Status</th><th>Last success</th><th class="num">Items</th><th>Terms and notes</th></tr></thead><tbody>${rows}</tbody></table></div>

<h2>API access</h2>
<p>Read-only JSON, same origin, no key: <code>/api/overview?period=30</code>, <code>/api/channel/social</code>, <code>/api/channel/etf</code>, <code>/api/channel/institutional</code>, <code>/api/themes/{id}</code>, <code>/api/sources</code>, <code>/api/health</code>. Only GET and HEAD are accepted. No endpoint fetches a URL supplied by a visitor.</p>

<h2>Authentication requirements</h2>
<p>Visitors need none. Sources that need a key (for example a YouTube Data API key in Phase 4) use Cloudflare Worker secrets, which are never sent to the browser or written to logs. Sources that are paid or need written permission (X, Reddit, LinkedIn, Nasdaq Trader, Cboe) are documented above and not connected.</p>

<h2>Data collection methods</h2>
<ul>
<li>Official APIs and public RSS feeds only. No scraping of sites that prohibit it, no bypassing of access controls.</li>
<li>Each document is fetched once: a hash of its canonical URL blocks refetching and double counting.</li>
<li>Syndicated copies of the same story are kept for provenance but excluded from every metric. One author counts once per theme per day.</li>
<li>Theme matching and sentiment use fixed keyword and lexicon rules. No paid AI service is used.</li>
</ul>

<h2>Rate limits</h2>
<p>Each source is read no more often than its refresh interval above, with small batches per run. The site's own pages are cached for up to 5 minutes.</p>

<h2>Data retention</h2>
<p>Stored per item: title, short summary (600 characters at most), publisher, author where given, publication and collection times, URL and matched themes. Full copyrighted text is never stored. Daily and period metrics are kept indefinitely so trends can be measured.</p>

<h2>Privacy</h2>
<p>The app stores no visitor data: no search history, no cookies, no accounts. Cloudflare keeps standard request logs (time, address requested) for troubleshooting. Public authors' names are stored only as they appear on the source.</p>

<h2>Security controls</h2>
<p>Every response carries these headers:</p>
<div class="tablewrap"><table><thead><tr><th>Header</th><th>Value</th></tr></thead><tbody>${headers}</tbody></table></div>

<h2>External dependencies</h2>
<p>At run time: Cloudflare Workers and D1 only. At build time: TypeScript and Wrangler (development tools; nothing is bundled into the page). No third-party runtime libraries.</p>`;
}
