import { type Express } from 'express';
import { createApp } from '../src/app';
import { JobService } from '../src/service/jobService';
import { InMemoryJobRepository } from '../src/repository/jobRepository';
import { type Config } from '../src/config';

/** Fast, deterministic config for tests: 5 steps of 20%, short delays. */
export const testConfig: Config = {
  port: 0,
  stepIntervalMs: 100,
  progressSteps: 5,
  pendingDelayMs: 50,
  failureRate: 0,
  defaultPerPage: 10,
  maxPerPage: 50,
};

export interface TestContext {
  app: Express;
  service: JobService;
}

/** Builds a fresh app + service backed by an isolated in-memory repository. */
export function buildTestApp(config: Config = testConfig): TestContext {
  const service = new JobService(new InMemoryJobRepository(), config);
  const app = createApp(service);
  return { app, service };
}

/**
 * Drives the processor to completion under fake timers: the pending delay plus
 * all progress steps, with a small margin.
 */
export function advanceToTerminal(config: Config = testConfig): void {
  jest.advanceTimersByTime(config.pendingDelayMs + config.stepIntervalMs * (config.progressSteps + 1));
}
