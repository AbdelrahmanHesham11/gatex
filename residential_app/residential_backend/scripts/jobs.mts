// Runs a timed job once on your computer: npm run jobs minute   (or hour, or day)
import { runJob, type Job } from "../lib/jobs.ts";

const job = process.argv[2] as Job;
if (!["minute", "hour", "day"].includes(job)) throw new Error("Say which one: minute, hour or day");
const env = process.env;
await runJob(job, {
  databaseUrl: env.DB_JOBS_URL!, expoToken: env.EXPO_ACCESS_TOKEN || undefined, expoProject: env.EXPO_PROJECT || undefined,
  expoUrl: env.EXPO_PUSH_URL || undefined, rounds: 1,
});
