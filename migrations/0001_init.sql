-- Investment Theme Intelligence: core schema.
-- Every collected row carries its channel. The three channels never share a metric or sentiment column.
-- Rows with is_sample = 1 are illustrative sample data and are labelled as such everywhere they appear.

-- Every source, its access terms and its health.
CREATE TABLE IF NOT EXISTS source_registry (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('social', 'etf', 'institutional')),
  source_type TEXT NOT NULL,           -- news, podcast, youtube, rss, research, etf_filing, ...
  url TEXT,
  access_terms TEXT NOT NULL,          -- free | registration | paid | permission | not_permitted
  access_note TEXT,
  refresh_minutes INTEGER,
  enabled INTEGER NOT NULL DEFAULT 0,
  is_sample INTEGER NOT NULL DEFAULT 0,
  last_attempt_at TEXT,
  last_success_at TEXT,
  last_error TEXT,
  items_collected INTEGER NOT NULL DEFAULT 0
);

-- One row per collected document, post, episode or product. Metadata and a short summary only.
CREATE TABLE IF NOT EXISTS source_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('social', 'etf', 'institutional')),
  url TEXT NOT NULL,
  url_hash TEXT NOT NULL UNIQUE,       -- hash of the canonical URL: the same document is never stored twice
  title TEXT NOT NULL,
  title_fp TEXT NOT NULL,              -- normalized title fingerprint, for syndicated copies
  summary TEXT,
  publisher TEXT NOT NULL,
  author TEXT,
  published_at TEXT NOT NULL,
  collected_at TEXT NOT NULL,
  source_type TEXT NOT NULL,
  engagement INTEGER,                  -- shown where available; never used as conviction
  extraction_status TEXT NOT NULL,     -- matched | unmatched | duplicate
  duplicate_of INTEGER,                -- syndicated copy of this item id; excluded from metrics
  is_sample INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS source_items_fp ON source_items (channel, title_fp);
CREATE INDEX IF NOT EXISTS source_items_published ON source_items (channel, published_at);

-- Theme catalog. Definitions and theses are editorial descriptions, not data.
CREATE TABLE IF NOT EXISTS themes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  asset_class TEXT NOT NULL,
  parent_id TEXT,
  definition TEXT NOT NULL,
  thesis TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' -- candidate | active | retired
);

CREATE TABLE IF NOT EXISTS theme_keywords (
  theme_id TEXT NOT NULL,
  term TEXT NOT NULL,
  kind TEXT NOT NULL,                  -- keyword | synonym | entity | ticker | exclude
  weight REAL NOT NULL DEFAULT 1,
  PRIMARY KEY (theme_id, term)
);

-- Each match of an item to a theme.
CREATE TABLE IF NOT EXISTS theme_observations (
  item_id INTEGER NOT NULL,
  theme_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  matched_terms TEXT NOT NULL,
  sentiment_label TEXT NOT NULL,       -- bullish | bearish | neutral | mixed
  sentiment_score REAL NOT NULL,
  observed_day TEXT NOT NULL,          -- publication day (UTC), YYYY-MM-DD
  PRIMARY KEY (item_id, theme_id)
);
CREATE INDEX IF NOT EXISTS theme_observations_theme ON theme_observations (theme_id, channel, observed_day);

-- Companies, securities and institutions tied to a theme, each with its evidence.
CREATE TABLE IF NOT EXISTS theme_source_links (
  theme_id TEXT NOT NULL,
  link_type TEXT NOT NULL,             -- company | ticker | institution
  name TEXT NOT NULL,
  identifier TEXT,
  url TEXT,
  evidence_item_id INTEGER,
  PRIMARY KEY (theme_id, link_type, name)
);

-- ETF products mapped to themes. Status follows ETF Search: filed | announced | upcoming | launched.
CREATE TABLE IF NOT EXISTS etf_theme_signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER,
  etf_key TEXT NOT NULL,               -- ETF Search launch id, or CIK:series id, or accession number
  fund_name TEXT NOT NULL,
  issuer TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('filed', 'announced', 'upcoming', 'launched')),
  form_type TEXT,
  event_date TEXT NOT NULL,
  filing_url TEXT,
  theme_id TEXT NOT NULL,
  is_sample INTEGER NOT NULL DEFAULT 0,
  UNIQUE (etf_key, theme_id, status)
);
CREATE INDEX IF NOT EXISTS etf_theme_signals_theme ON etf_theme_signals (theme_id, event_date);

-- Daily rollup per theme and channel. Rebuilt by the scheduled job from observations.
-- independent = distinct (author or publisher) for the day, so repeat posts by one author count once.
CREATE TABLE IF NOT EXISTS daily_theme_metrics (
  day TEXT NOT NULL,
  theme_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  items INTEGER NOT NULL,
  independent INTEGER NOT NULL,
  publishers INTEGER NOT NULL,
  bullish INTEGER NOT NULL,
  bearish INTEGER NOT NULL,
  neutral INTEGER NOT NULL,
  mixed INTEGER NOT NULL,
  PRIMARY KEY (day, theme_id, channel)
);

-- Window totals per theme, channel and period (7, 30, 90 days), plus the window before it.
-- Scores are computed from these rows at request time, ranked within each channel.
CREATE TABLE IF NOT EXISTS theme_period_metrics (
  theme_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  period_days INTEGER NOT NULL,
  attention INTEGER NOT NULL,
  prior_attention INTEGER NOT NULL,
  publishers INTEGER NOT NULL,
  authors INTEGER NOT NULL,
  active_days INTEGER NOT NULL,
  bullish INTEGER NOT NULL,
  bearish INTEGER NOT NULL,
  neutral INTEGER NOT NULL,
  mixed INTEGER NOT NULL,
  etf_weight REAL NOT NULL DEFAULT 0,
  first_seen_day TEXT,
  last_seen_day TEXT,
  is_sample INTEGER NOT NULL DEFAULT 0,
  computed_at TEXT NOT NULL,
  PRIMARY KEY (theme_id, channel, period_days)
);

-- One row per job attempt.
CREATE TABLE IF NOT EXISTS job_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  status TEXT NOT NULL,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS job_runs_job ON job_runs (job, started_at);
