import { randomBytes } from 'crypto';
import {
  type VideoJob,
  type Operation,
  type JobOptions,
  type JobStatus,
} from '../domain/types';
import {
  type JobRepository,
  InMemoryJobRepository,
  type ListFilter,
} from '../repository/jobRepository';
import { type Config, config as defaultConfig } from '../config';
import { startProcessing } from './processor';

export interface CreateJobInput {
  videoUrl: string;
  operation: Operation;
  options?: JobOptions;
}

export interface ListJobsInput {
  status?: JobStatus;
  operation?: Operation;
  page: number;
  perPage: number;
}

export interface ListJobsResult {
  jobs: VideoJob[];
  page: number;
  perPage: number;
  totalResults: number;
}

function nowIso(): string {
  return new Date().toISOString();
}

function generateId(): string {
  return `job_${randomBytes(6).toString('hex')}`;
}

/**
 * Orchestrates job creation/retrieval/listing and owns both the repository and
 * the timer-driven processor. Construct with explicit deps for tests, or rely
 * on the in-memory defaults.
 */
export class JobService {
  private readonly repository: JobRepository;
  private readonly config: Config;

  constructor(repository: JobRepository = new InMemoryJobRepository(), config: Config = defaultConfig) {
    this.repository = repository;
    this.config = config;
  }

  create(input: CreateJobInput): VideoJob {
    const timestamp = nowIso();
    const job: VideoJob = {
      id: generateId(),
      videoUrl: input.videoUrl,
      operation: input.operation,
      options: input.options ?? {},
      status: 'pending',
      progress: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    this.repository.save(job);

    // Fire-and-forget: schedule the async simulation. Never awaited (§3.1).
    startProcessing(job.id, this.repository, this.config);

    return job;
  }

  get(id: string): VideoJob | undefined {
    return this.repository.findById(id);
  }

  list(input: ListJobsInput): ListJobsResult {
    const filter: ListFilter = {};
    if (input.status !== undefined) {
      filter.status = input.status;
    }
    if (input.operation !== undefined) {
      filter.operation = input.operation;
    }

    const all = this.repository.findAll(filter);
    const totalResults = all.length;
    const start = (input.page - 1) * input.perPage;
    const jobs = all.slice(start, start + input.perPage);

    return {
      jobs,
      page: input.page,
      perPage: input.perPage,
      totalResults,
    };
  }
}
