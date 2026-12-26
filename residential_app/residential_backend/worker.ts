// What Cloudflare runs: the API made by Next.js, plus the clock for the timed jobs.
// @ts-ignore: made by `opennextjs-cloudflare build`
import api from "./.open-next/worker.js";
import { runJob, type Job } from "./lib/jobs";

/** The same times as in wrangler.jsonc. They are in UTC: 22:10 is 00:10 in Cairo, or 01:10 in summer. */
const jobs: Record<string, Job> = { "* * * * *": "minute", "5 * * * *": "hour", "10 22 * * *": "day" };

interface Env {
  DB_JOBS: { connectionString: string };
  EXPO_ACCESS_TOKEN?: string;
  EXPO_PROJECT?: string;
  EXPO_PUSH_URL?: string;
  PUSH_ROUNDS?: string;
}

export default {
  fetch: api.fetch,
  async scheduled(event: { cron: string }, env: Env) {
    const job = jobs[event.cron];
    if (!job) throw new Error(`No job for ${event.cron}`);
    await runJob(job, {
      databaseUrl: env.DB_JOBS.connectionString, expoToken: env.EXPO_ACCESS_TOKEN, expoProject: env.EXPO_PROJECT,
      expoUrl: env.EXPO_PUSH_URL, rounds: env.PUSH_ROUNDS ? Number(env.PUSH_ROUNDS) : undefined,
    });
  },
};
