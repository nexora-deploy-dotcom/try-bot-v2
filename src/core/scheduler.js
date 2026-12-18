import { log } from './logger.js';

const jobs = [];
const timers = [];

export function registerJob({ name, everyMs, run, runOnStart = false }) {
  jobs.push({ name, everyMs, run });
  if (runOnStart) {
    setTimeout(() => safeRun({ name, run }), 5000).unref?.();
  }
}

async function safeRun(job) {
  const started = Date.now();
  try {
    await job.run();
  } catch (err) {
    log.error(`job ${job.name} failed`, err.message);
  } finally {
    const ms = Date.now() - started;
    if (ms > 5000) log.warn(`job ${job.name} took ${ms}ms`);
  }
}

export function startJobs() {
  for (const job of jobs) {
    const timer = setInterval(() => safeRun(job), job.everyMs);
    timer.unref?.();
    timers.push(timer);
    log.debug(`job ${job.name} every ${Math.round(job.everyMs / 1000)}s`);
  }
  log.info(`scheduler started with ${jobs.length} job(s)`);
}

export function stopJobs() {
  for (const t of timers) clearInterval(t);
}
