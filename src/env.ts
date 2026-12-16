export interface Env {
  DB: D1Database;
  /** Phase 2: ETF Search's D1 database, read with SELECT only. */
  ETF_DB?: D1Database;
  /** Phase 2: Service Binding to the ETF Search Worker. */
  ETF_SEARCH?: Fetcher;
}
