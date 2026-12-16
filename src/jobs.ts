/**
 * Scheduled work. One Cron Trigger fires every 15 minutes; each run does only what is due.
 * Phase 1: metric rollups. Phase 2 adds source ingestion here, each source on its own interval
 * from source_registry.refresh_minutes.
 */
import type { Env } from './env';
import { runRollup } from './engine/rollup';

export interface Job {
  name: string;
  due: (now: Date) => boolean;
  run: (env: Env, now: Date) => Promise<string>;
}

export const JOBS: Job[] = [
  {
    name: 'rollup-recent',
    due: (now) => now.getUTCMinutes() < 15 && now.getUTCHours() !== 3,
    run: async (env) => {
      await runRollup(env.DB, 7);
      return 'Rebuilt the last 7 days of daily metrics and all period metrics';
    },
  },
  {
    name: 'rollup-full',
    due: (now) => now.getUTCMinutes() < 15 && now.getUTCHours() === 3,
    run: async (env) => {
      await runRollup(env.DB, null);
      return 'Rebuilt all daily and period metrics';
    },
  },
];

export async function runScheduled(env: Env, now: Date, jobs = JOBS): Promise<void> {
  for (const job of jobs.filter((j) => j.due(now))) {
    const started = new Date().toISOString();
    let status = 'ok';
    let detail = '';
    try {
      detail = await job.run(env, now);
    } catch (e) {
      status = 'error';
      detail = e instanceof Error ? e.message.slice(0, 300) : 'error';
    }
    await env.DB.prepare('INSERT INTO job_runs (job, started_at, finished_at, status, detail) VALUES (?1, ?2, ?3, ?4, ?5)').bind(job.name, started, new Date().toISOString(), status, detail).run();
  }
}
