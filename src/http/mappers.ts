import {
  type VideoJob,
  type Operation,
  type JobStatus,
  type JobResult,
  type JobError,
} from '../domain/types';

/**
 * Normalized response DTOs (§8). The internal `VideoJob` is NEVER serialized
 * directly — in particular the raw `videoUrl` and timestamps-as-internals are
 * deliberately excluded except where the contract lists them.
 */

interface PendingDto {
  jobId: string;
  status: 'pending';
  operation: Operation;
  progress: number;
  createdAt: string;
}

interface ProcessingDto {
  jobId: string;
  status: 'processing';
  operation: Operation;
  progress: number;
  createdAt: string;
  updatedAt: string;
}

interface CompletedDto {
  jobId: string;
  status: 'completed';
  operation: Operation;
  progress: number;
  result: JobResult;
  createdAt: string;
  updatedAt: string;
}

interface FailedDto {
  jobId: string;
  status: 'failed';
  operation: Operation;
  progress: number;
  error: JobError;
  createdAt: string;
  updatedAt: string;
}

export type JobDto = PendingDto | ProcessingDto | CompletedDto | FailedDto;

export interface JobListItemDto {
  jobId: string;
  status: JobStatus;
  operation: Operation;
  progress: number;
  createdAt: string;
}

export interface CreatedJobDto {
  jobId: string;
  status: JobStatus;
  operation: Operation;
  createdAt: string;
}

/**
 * Exhaustiveness helper: the `never` parameter makes the compiler reject the
 * mapper switch if a `JobStatus` is left unhandled.
 */
function assertNever(value: never): never {
  throw new Error(`Unhandled job status: ${String(value)}`);
}

/** Detail DTO for `GET /:jobId`, shaped per status. */
export function toJobDto(job: VideoJob): JobDto {
  switch (job.status) {
    case 'pending':
      return {
        jobId: job.id,
        status: 'pending',
        operation: job.operation,
        progress: job.progress,
        createdAt: job.createdAt,
      };
    case 'processing':
      return {
        jobId: job.id,
        status: 'processing',
        operation: job.operation,
        progress: job.progress,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
      };
    case 'completed':
      return {
        jobId: job.id,
        status: 'completed',
        operation: job.operation,
        progress: 100,
        // A completed job always has a result; fall back defensively without
        // leaking internals if that invariant is ever broken.
        result: job.result ?? { isValid: true, checks: [] },
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
      };
    case 'failed':
      return {
        jobId: job.id,
        status: 'failed',
        operation: job.operation,
        progress: job.progress,
        error: job.error ?? { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
      };
    default:
      return assertNever(job.status);
  }
}

/** Lighter list-item DTO for `GET /api/video-jobs` (§8). */
export function toJobListItemDto(job: VideoJob): JobListItemDto {
  return {
    jobId: job.id,
    status: job.status,
    operation: job.operation,
    progress: job.progress,
    createdAt: job.createdAt,
  };
}

/** Creation DTO for the `201` response (§5.2). */
export function toCreatedJobDto(job: VideoJob): CreatedJobDto {
  return {
    jobId: job.id,
    status: job.status,
    operation: job.operation,
    createdAt: job.createdAt,
  };
}
