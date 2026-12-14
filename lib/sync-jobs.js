const { randomUUID } = require('crypto');
const { syncLicenses } = require('../services/sync');
const logger = require('./logger');
const { safeErrorDetails } = require('./safe-errors');
const jobs = new Map();
let running = null;
const RETENTION = 30 * 60 * 1000;

function startOrJoin() {
  if (running) return running;
  for (const [id, job] of jobs) {
    if (job.finishedAt && Date.now() - job.finishedAt > RETENTION) jobs.delete(id);
  }
  // Bound memory even if the service receives many requests.
  while (jobs.size >= 100) jobs.delete(jobs.keys().next().value);
  const job = { id: randomUUID(), state: 'running', phase: 'bookings', startedAt: Date.now(), finishedAt: null };
  jobs.set(job.id, job);
  running = job;
  job.promise = Promise.resolve().then(() => syncLicenses((phase) => {
    job.phase = phase;
  })).then(() => {
    job.state = 'success';
    job.phase = 'complete';
  }).catch((error) => {
    job.state = 'failed';
    logger.error('Manual sync failed.', safeErrorDetails(error));
  }).finally(() => {
    job.finishedAt = Date.now();
    if (running === job) running = null;
  });
  return job;
}
function getJob(id) { return jobs.get(id); }
function publicStatus(job) {
  return { state: job.state, phase: job.phase, startedAt: job.startedAt, finishedAt: job.finishedAt };
}
module.exports = { startOrJoin, getJob, publicStatus };
