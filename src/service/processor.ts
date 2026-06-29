import { type VideoJob, type JobError } from '../domain/types';
import { type JobRepository } from '../repository/jobRepository';
import { type Config } from '../config';
import { generateResult, extractExtension, isSupportedExtension } from './resultGenerator';

function nowIso(): string {
  return new Date().toISOString();
}

function isTerminal(job: VideoJob): boolean {
  return job.status === 'completed' || job.status === 'failed';
}

/**
 * Decides up-front whether a job should fail, and why. Returning `undefined`
 * means the job is healthy and should complete. Check order matches §3.1.
 */
export function determineFailure(job: VideoJob, config: Config): JobError | undefined {
  // 1. Unsupported extension (URLs without an extension are allowed).
  const ext = extractExtension(job.videoUrl);
  if (ext !== undefined && !isSupportedExtension(ext)) {
    return { code: 'UNSUPPORTED_FORMAT', message: 'Video format is not supported' };
  }

  // 2. Magic failure token (testing hook).
  if (job.videoUrl.includes('cause-failure')) {
    return { code: 'PROCESSING_FAILED', message: 'Simulated processing failure' };
  }

  // 3. Optional deterministic random failure. Disabled by default
  //    (FAILURE_RATE = 0). Uses a stable hash of the id rather than
  //    Math.random() so behaviour is reproducible in tests.
  if (config.failureRate > 0) {
    let hash = 0;
    for (const ch of job.id) {
      hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    }
    if (hash % 100 < config.failureRate) {
      return { code: 'PROCESSING_FAILED', message: 'Simulated processing failure' };
    }
  }

  return undefined;
}

/**
 * Drives the asynchronous, timer-based lifecycle for a single job:
 *
 *   pending --(PENDING_DELAY_MS)--> processing --(STEP_INTERVAL_MS * N)-->
 *   completed | failed
 *
 * Every timer callback is guarded so a job is never mutated after it reaches a
 * terminal state (§0.6, §3.4). The repository is the single source of truth; we
 * re-read the job each tick rather than closing over a stale snapshot.
 */
export function startProcessing(
  jobId: string,
  repository: JobRepository,
  config: Config,
): void {
  const increment = 100 / config.progressSteps;

  const pendingTimer = setTimeout(() => {
    const job = repository.findById(jobId);
    if (!job || isTerminal(job)) {
      return;
    }

    job.status = 'processing';
    job.updatedAt = nowIso();
    repository.save(job);

    const interval = setInterval(() => {
      const current = repository.findById(jobId);
      if (!current || isTerminal(current)) {
        clearInterval(interval);
        return;
      }

      const next = Math.min(100, Math.round(current.progress + increment));
      current.progress = next;
      current.updatedAt = nowIso();

      if (next >= 100) {
        clearInterval(interval);
        finalize(current, config);
      }

      repository.save(current);
    }, config.stepIntervalMs);

    // Don't let the simulation timer keep the process alive on its own; the
    // HTTP server is what keeps `npm run dev`/`start` running.
    interval.unref?.();
  }, config.pendingDelayMs);

  pendingTimer.unref?.();
}

/**
 * Resolves a job that has reached 100% progress into its terminal state,
 * attaching either a normalized result or a uniform error.
 */
function finalize(job: VideoJob, config: Config): void {
  const failure = determineFailure(job, config);
  if (failure) {
    job.status = 'failed';
    job.error = failure;
    // progress keeps the value it had at failure (§3.5).
  } else {
    job.status = 'completed';
    job.progress = 100;
    job.result = generateResult(job);
  }
  job.updatedAt = nowIso();
}
