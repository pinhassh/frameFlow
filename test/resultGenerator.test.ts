import {
  generateResult,
  extractExtension,
  isSupportedExtension,
} from '../src/service/resultGenerator';
import { toJobDto, toJobListItemDto } from '../src/http/mappers';
import { type VideoJob } from '../src/domain/types';

function baseJob(overrides: Partial<VideoJob> = {}): VideoJob {
  return {
    id: 'job_test123',
    videoUrl: 'https://example.com/clip.mp4',
    operation: 'metadata',
    options: {},
    status: 'pending',
    progress: 0,
    createdAt: '2026-06-29T10:00:00.000Z',
    updatedAt: '2026-06-29T10:00:00.000Z',
    ...overrides,
  };
}

describe('extractExtension', () => {
  it('extracts known extensions, lowercased', () => {
    expect(extractExtension('https://x.com/a/b/c.MP4')).toBe('.mp4');
    expect(extractExtension('https://x.com/v.mov')).toBe('.mov');
  });

  it('returns undefined when there is no extension', () => {
    expect(extractExtension('https://x.com/stream')).toBeUndefined();
    expect(extractExtension('https://x.com/')).toBeUndefined();
  });

  it('recognises supported vs unsupported extensions', () => {
    expect(isSupportedExtension('.mp4')).toBe(true);
    expect(isSupportedExtension('.txt')).toBe(false);
  });
});

describe('resultGenerator shapes', () => {
  it('metadata uses the url extension as format (default mp4)', () => {
    expect(generateResult(baseJob({ operation: 'metadata', videoUrl: 'https://x.com/v.webm' }))).toEqual({
      durationSeconds: 124,
      format: 'webm',
      width: 1920,
      height: 1080,
      estimatedSizeMb: 48,
    });
  });

  it('thumbnail echoes the requested second and defaults to 1', () => {
    expect(generateResult(baseJob({ operation: 'thumbnail', options: { thumbnailSecond: 9 } }))).toEqual({
      thumbnailUrl: 'https://cdn.example.com/thumbnails/job_test123.jpg',
      sourceVideoUrl: 'https://example.com/clip.mp4',
      thumbnailSecond: 9,
    });
    expect(generateResult(baseJob({ operation: 'thumbnail' }))).toMatchObject({ thumbnailSecond: 1 });
  });

  it('validation returns passing checks', () => {
    expect(generateResult(baseJob({ operation: 'validation' }))).toEqual({
      isValid: true,
      checks: [
        { name: 'url_format', status: 'passed' },
        { name: 'extension_supported', status: 'passed' },
      ],
    });
  });

  it('preview returns a preview url and duration', () => {
    expect(generateResult(baseJob({ operation: 'preview' }))).toEqual({
      previewUrl: 'https://cdn.example.com/previews/job_test123.mp4',
      durationSeconds: 10,
    });
  });
});

describe('mappers never leak internals', () => {
  it('detail DTO excludes videoUrl for every status', () => {
    const statuses: VideoJob['status'][] = ['pending', 'processing', 'completed', 'failed'];
    for (const status of statuses) {
      const job = baseJob({
        status,
        progress: status === 'completed' ? 100 : 40,
        ...(status === 'completed' ? { result: generateResult(baseJob()) } : {}),
        ...(status === 'failed' ? { error: { code: 'X', message: 'y' } } : {}),
      });
      const dto = toJobDto(job) as unknown as Record<string, unknown>;
      expect(dto).not.toHaveProperty('videoUrl');
      expect(dto.jobId).toBe('job_test123');
      expect(dto.status).toBe(status);
    }
  });

  it('list item DTO has exactly the light shape', () => {
    expect(toJobListItemDto(baseJob({ status: 'processing', progress: 60 }))).toEqual({
      jobId: 'job_test123',
      status: 'processing',
      operation: 'metadata',
      progress: 60,
      createdAt: '2026-06-29T10:00:00.000Z',
    });
  });
});
