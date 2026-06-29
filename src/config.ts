/**
 * Environment-driven configuration with safe defaults.
 * All simulation timings and pagination bounds are centralised here so the
 * behaviour can be tuned (and tightened for tests) without touching logic.
 */

function intFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export interface Config {
  port: number;
  stepIntervalMs: number;
  progressSteps: number;
  pendingDelayMs: number;
  failureRate: number;
  defaultPerPage: number;
  maxPerPage: number;
}

export const config: Config = {
  port: intFromEnv('PORT', 3000),
  stepIntervalMs: intFromEnv('STEP_INTERVAL_MS', 700),
  progressSteps: intFromEnv('PROGRESS_STEPS', 5),
  pendingDelayMs: intFromEnv('PENDING_DELAY_MS', 300),
  failureRate: intFromEnv('FAILURE_RATE', 0),
  defaultPerPage: 10,
  maxPerPage: 50,
};
