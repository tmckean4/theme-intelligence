/**
 * Minimal D1 stand-in over node:sqlite for tests, the seed builder and the local Node server.
 * Implements prepare/bind/first/all/run and batch (one transaction).
 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

type Val = string | number | null;

class Stmt {
  constructor(private db: DatabaseSync, readonly sql: string, readonly params: Val[] = []) {}
  bind(...p: Val[]) {
    return new Stmt(this.db, this.sql, p.map((v) => (v === undefined ? null : v)));
  }
  async all<T>() {
    return { results: this.db.prepare(this.sql).all(...this.params) as T[], success: true, meta: {} };
  }
  async first<T>() {
    return (this.db.prepare(this.sql).get(...this.params) as T) ?? null;
  }
  async run() {
    const r = this.db.prepare(this.sql).run(...this.params);
    return { success: true, meta: { changes: r.changes }, results: [] };
  }
  exec() {
    return /^\s*(SELECT|WITH)/i.test(this.sql) ? { results: this.db.prepare(this.sql).all(...this.params), success: true, meta: {} } : (this.db.prepare(this.sql).run(...this.params), { results: [], success: true, meta: {} });
  }
}

export function createD1(path = ':memory:', migrationsDir = join(process.cwd(), 'migrations')): { d1: D1Database; raw: DatabaseSync } {
  const db = new DatabaseSync(path);
  for (const f of readdirSync(migrationsDir).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(join(migrationsDir, f), 'utf8'));
  const api = {
    prepare: (sql: string) => new Stmt(db, sql),
    async batch(stmts: Stmt[]) {
      db.exec('BEGIN');
      try {
        const out = stmts.map((s) => s.exec());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    async exec(sql: string) {
      db.exec(sql);
      return { count: 0, duration: 0 };
    },
  };
  return { d1: api as unknown as D1Database, raw: db };
}
