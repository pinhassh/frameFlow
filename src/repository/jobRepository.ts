import { type VideoJob, type JobStatus, type Operation } from '../domain/types';

export interface ListFilter {
  status?: JobStatus;
  operation?: Operation;
}

/**
 * Persistence boundary. The rest of the app depends only on this interface, so
 * the in-memory Map can later be swapped for Postgres/Redis (see README
 * production notes) without touching the service layer.
 */
export interface JobRepository {
  save(job: VideoJob): void;
  findById(id: string): VideoJob | undefined;
  findAll(filter?: ListFilter): VideoJob[];
  /** Removes a job; returns true if it existed. */
  delete(id: string): boolean;
}

export class InMemoryJobRepository implements JobRepository {
  private readonly jobs = new Map<string, VideoJob>();

  save(job: VideoJob): void {
    this.jobs.set(job.id, job);
  }

  findById(id: string): VideoJob | undefined {
    return this.jobs.get(id);
  }

  delete(id: string): boolean {
    return this.jobs.delete(id);
  }

  findAll(filter?: ListFilter): VideoJob[] {
    const all = Array.from(this.jobs.values());
    const filtered = all.filter((job) => {
      if (filter?.status !== undefined && job.status !== filter.status) {
        return false;
      }
      if (filter?.operation !== undefined && job.operation !== filter.operation) {
        return false;
      }
      return true;
    });

    // Sort by createdAt descending (newest first) for stable output (§5.4).
    // ISO 8601 strings sort lexicographically in chronological order.
    return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}
