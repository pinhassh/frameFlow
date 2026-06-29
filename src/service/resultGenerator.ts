import {
  type VideoJob,
  type JobResult,
  type Operation,
  type MetadataResult,
  type ThumbnailResult,
  type ValidationResult,
  type PreviewResult,
} from '../domain/types';

const SUPPORTED_EXTENSIONS: readonly string[] = [
  '.mp4',
  '.mov',
  '.webm',
  '.mkv',
  '.avi',
  '.m4v',
];

/**
 * Extracts a lowercased file extension (including the dot) from a URL path, or
 * `undefined` when the path has no extension. Pure and exception-safe.
 */
export function extractExtension(videoUrl: string): string | undefined {
  let pathname: string;
  try {
    pathname = new URL(videoUrl).pathname;
  } catch {
    pathname = videoUrl;
  }
  const lastSegment = pathname.split('/').pop() ?? '';
  const dotIndex = lastSegment.lastIndexOf('.');
  if (dotIndex <= 0) {
    return undefined;
  }
  return lastSegment.slice(dotIndex).toLowerCase();
}

export function isSupportedExtension(ext: string): boolean {
  return SUPPORTED_EXTENSIONS.includes(ext);
}

export { SUPPORTED_EXTENSIONS };

function metadata(job: VideoJob): MetadataResult {
  const ext = extractExtension(job.videoUrl);
  const format = ext ? ext.replace(/^\./, '') : 'mp4';
  return {
    durationSeconds: 124,
    format,
    width: 1920,
    height: 1080,
    estimatedSizeMb: 48,
  };
}

function thumbnail(job: VideoJob): ThumbnailResult {
  return {
    thumbnailUrl: `https://cdn.example.com/thumbnails/${job.id}.jpg`,
    sourceVideoUrl: job.videoUrl,
    thumbnailSecond: job.options.thumbnailSecond ?? 1,
  };
}

function validation(_job: VideoJob): ValidationResult {
  return {
    isValid: true,
    checks: [
      { name: 'url_format', status: 'passed' },
      { name: 'extension_supported', status: 'passed' },
    ],
  };
}

function preview(job: VideoJob): PreviewResult {
  return {
    previewUrl: `https://cdn.example.com/previews/${job.id}.mp4`,
    durationSeconds: 10,
  };
}

/**
 * One pure builder per operation. Using a `Record<Operation, ...>` makes the
 * compiler enforce exhaustiveness: adding an `Operation` without a generator
 * here is a type error.
 */
export const resultGenerators: Record<Operation, (job: VideoJob) => JobResult> = {
  metadata,
  thumbnail,
  validation,
  preview,
};

export function generateResult(job: VideoJob): JobResult {
  return resultGenerators[job.operation](job);
}
