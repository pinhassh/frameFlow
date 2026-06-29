export type Operation = 'metadata' | 'thumbnail' | 'validation' | 'preview';

export const OPERATIONS: readonly Operation[] = [
  'metadata',
  'thumbnail',
  'validation',
  'preview',
];

export type JobStatus = 'pending' | 'processing' | 'completed' | 'failed';

export const JOB_STATUSES: readonly JobStatus[] = [
  'pending',
  'processing',
  'completed',
  'failed',
];

export type Quality = 'sd' | 'hd' | 'full_hd';

export interface JobOptions {
  thumbnailSecond?: number; // positive, used by 'thumbnail'
  quality?: Quality; // used by 'thumbnail'
  // unknown keys are ignored, never rejected (see §6)
}

// --- per-operation normalized results (discriminated by operation) ---
export interface MetadataResult {
  durationSeconds: number;
  format: string;
  width: number;
  height: number;
  estimatedSizeMb: number;
}

export interface ThumbnailResult {
  thumbnailUrl: string;
  sourceVideoUrl: string;
  thumbnailSecond: number;
}

export interface ValidationResult {
  isValid: boolean;
  checks: Array<{ name: string; status: 'passed' | 'failed' }>;
}

export interface PreviewResult {
  previewUrl: string;
  durationSeconds: number;
}

export type JobResult =
  | MetadataResult
  | ThumbnailResult
  | ValidationResult
  | PreviewResult;

export interface JobError {
  code: string;
  message: string;
}

// --- internal job entity (NEVER returned directly) ---
export interface VideoJob {
  id: string; // "job_xxxxxxxxxxxx"
  videoUrl: string;
  operation: Operation;
  options: JobOptions;
  status: JobStatus;
  progress: number; // 0..100
  result?: JobResult; // set only when completed
  error?: JobError; // set only when failed
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
}
