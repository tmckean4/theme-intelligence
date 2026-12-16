/**
 * Source registry: every source this app uses or has assessed, with its access terms. Seeded into
 * source_registry and shown on the Security & IT page. Phase 1 enables none of the live sources.
 * Access terms were checked on 2026-12-16; recheck before enabling a source.
 */
import type { Channel } from './engine/ingest';

export type AccessTerms = 'free' | 'registration' | 'paid' | 'permission' | 'not_permitted';

export interface SourceDef {
  id: string;
  name: string;
  channel: Channel;
  sourceType: string;
  url: string | null;
  access: AccessTerms;
  note: string;
  refreshMinutes: number | null;
  phase: number | null;
  sample?: boolean;
}

export const SOURCES: SourceDef[] = [
  // Social & New Media
  { id: 'gdelt-doc', name: 'GDELT DOC 2.0 API (global news)', channel: 'social', sourceType: 'news', url: 'https://api.gdeltproject.org/api/v2/doc/doc', access: 'free', note: 'No key. Article lists, volume and tone timelines over a rolling 3-month window.', refreshMinutes: 60, phase: 2 },
  { id: 'podcast-rss', name: 'Finance podcast RSS feeds (curated list)', channel: 'social', sourceType: 'podcast', url: null, access: 'free', note: 'Public RSS. Transcripts only where the publisher supplies a Podcasting 2.0 transcript tag.', refreshMinutes: 60, phase: 2 },
  { id: 'youtube-rss', name: 'YouTube channel RSS feeds (curated list)', channel: 'social', sourceType: 'youtube', url: 'https://www.youtube.com/feeds/videos.xml', access: 'free', note: 'Public per-channel feeds: title, description, date, link. No transcripts.', refreshMinutes: 60, phase: 2 },
  { id: 'youtube-api', name: 'YouTube Data API v3', channel: 'social', sourceType: 'youtube', url: 'https://developers.google.com/youtube/v3', access: 'registration', note: 'Free Google API key; default quota 10,000 units a day (search costs 100 units, playlist reads 1). Key kept as a Worker secret.', refreshMinutes: 180, phase: 4 },
  { id: 'bluesky', name: 'Bluesky public API', channel: 'social', sourceType: 'social', url: 'https://docs.bsky.app/', access: 'free', note: 'Public, no payment. Terms to be reviewed before use.', refreshMinutes: 60, phase: 4 },
  { id: 'x-api', name: 'X API', channel: 'social', sourceType: 'social', url: 'https://docs.x.com/x-api/getting-started/pricing', access: 'paid', note: 'No free read access. Pay-per-use at $0.005 per post read (checked 2026-12-16). Not built.', refreshMinutes: null, phase: null },
  { id: 'reddit-api', name: 'Reddit Data API', channel: 'social', sourceType: 'social', url: null, access: 'permission', note: 'Free only for approved non-commercial use; commercial use needs a contract. Not built.', refreshMinutes: null, phase: null },
  { id: 'linkedin', name: 'LinkedIn', channel: 'social', sourceType: 'social', url: null, access: 'not_permitted', note: 'No permitted access for this use. Not scraped, not built.', refreshMinutes: null, phase: null },
  // ETF Filings & Launches
  { id: 'etf-search-launches', name: 'ETF Search launch feed (shared D1, read only)', channel: 'etf', sourceType: 'etf_launch', url: 'https://etf-search.etfsearch.workers.dev/launches', access: 'free', note: 'Own app. Statuses filed, announced, upcoming, launched; non-ETFs excluded.', refreshMinutes: 15, phase: 2 },
  { id: 'etf-search-filings', name: 'ETF Search new filings (Service Binding to /api/feed)', channel: 'etf', sourceType: 'etf_filing', url: 'https://etf-search.etfsearch.workers.dev/new', access: 'free', note: 'Own app, reading SEC EDGAR 485APOS, S-1 and N-1A. No direct SEC requests from this app.', refreshMinutes: 60, phase: 2 },
  { id: 'exchange-listings', name: 'Nasdaq Trader and Cboe listing data', channel: 'etf', sourceType: 'exchange', url: null, access: 'permission', note: 'Terms forbid storing or redistributing without written consent. Off, as in ETF Search.', refreshMinutes: null, phase: null },
  // Institutional Intelligence
  { id: 'institutional-rss', name: 'Institutional research feeds (curated list)', channel: 'institutional', sourceType: 'research', url: null, access: 'free', note: 'Public RSS and research index pages of asset managers, banks, consultancies and think tanks. Each checked for terms before it is added. Title, date, author and a short summary only.', refreshMinutes: 1440, phase: 2 },
  { id: 'official-sector', name: 'Central bank and international organization papers', channel: 'institutional', sourceType: 'research', url: null, access: 'free', note: 'Public working papers and bulletins. Feeds to be verified in Phase 2.', refreshMinutes: 1440, phase: 2 },
  // Illustrative sample data (Phase 1 only)
  { id: 'sample-social', name: 'Illustrative sample: social and new media', channel: 'social', sourceType: 'sample', url: null, access: 'free', note: 'Generated sample data. Not market intelligence.', refreshMinutes: null, phase: 1, sample: true },
  { id: 'sample-etf', name: 'Illustrative sample: ETF filings and launches', channel: 'etf', sourceType: 'sample', url: null, access: 'free', note: 'Generated sample data. Not market intelligence.', refreshMinutes: null, phase: 1, sample: true },
  { id: 'sample-institutional', name: 'Illustrative sample: institutional research', channel: 'institutional', sourceType: 'sample', url: null, access: 'free', note: 'Generated sample data. Not market intelligence.', refreshMinutes: null, phase: 1, sample: true },
];

export const ACCESS_LABEL: Record<AccessTerms, string> = {
  free: 'Free',
  registration: 'Free with registration',
  paid: 'Paid',
  permission: 'Needs permission',
  not_permitted: 'Not permitted',
};
