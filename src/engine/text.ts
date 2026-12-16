/** Text helpers shared by ingestion, matching and deduplication. Pure functions, no I/O. */

/** Lowercase, straighten quotes, turn hyphens and punctuation into spaces, collapse whitespace. */
export function normalize(text: string): string {
  return ` ${text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;
}

const TRACKING = /^(utm_[a-z]+|fbclid|gclid|mc_cid|mc_eid|ref|ref_src|cmpid|guccounter)$/i;

/** Canonical form of a URL for deduplication: https, lowercase host, no tracking parameters or fragment. */
export function canonicalUrl(raw: string): string {
  try {
    const u = new URL(raw);
    if (u.protocol === 'http:') u.protocol = 'https:';
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, '');
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
    u.searchParams.sort();
    if (u.pathname.length > 1 && u.pathname.endsWith('/')) u.pathname = u.pathname.replace(/\/+$/, '');
    return u.toString();
  } catch {
    return raw.trim();
  }
}

const STOP = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'is', 'are', 'at', 'by', 'from', 'as', 'its', 'it', 'this', 'that', 'be', 'how', 'why', 'what']);

/** Fingerprint of a title: significant words in order. Syndicated copies of one story share it. */
export function titleFingerprint(title: string): string {
  return normalize(title)
    .trim()
    .split(' ')
    .filter((w) => w && !STOP.has(w))
    .slice(0, 12)
    .join(' ');
}

/** Hex SHA-256 (Web Crypto, available in Workers and Node). */
export async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const dayOf = (isoTime: string) => isoTime.slice(0, 10);
