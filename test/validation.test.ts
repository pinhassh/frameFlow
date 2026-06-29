import { createJobBody, jobIdParam, listJobsQuery } from '../src/validation/schemas';

describe('validation schemas', () => {
  describe('createJobBody', () => {
    it('strips unknown keys and defaults options to absent', () => {
      const parsed = createJobBody.parse({
        videoUrl: 'https://example.com/v.mp4',
        operation: 'metadata',
        extra: 'nope',
      });
      expect(parsed).toEqual({
        videoUrl: 'https://example.com/v.mp4',
        operation: 'metadata',
      });
      expect(parsed).not.toHaveProperty('extra');
    });

    it('rejects non-http protocols', () => {
      const result = createJobBody.safeParse({
        videoUrl: 'ftp://example.com/v.mp4',
        operation: 'metadata',
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.message).toBe('videoUrl must be a valid http or https URL');
      }
    });

    it('rejects a non-positive thumbnailSecond with the exact message', () => {
      const result = createJobBody.safeParse({
        videoUrl: 'https://example.com/v.mp4',
        operation: 'thumbnail',
        options: { thumbnailSecond: 0 },
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.message).toBe('thumbnailSecond must be a positive number');
      }
    });
  });

  describe('jobIdParam', () => {
    it('accepts a well-formed id', () => {
      expect(jobIdParam.safeParse({ jobId: 'job_a1b2c3' }).success).toBe(true);
    });

    it('rejects a malformed id', () => {
      expect(jobIdParam.safeParse({ jobId: 'abc' }).success).toBe(false);
      expect(jobIdParam.safeParse({ jobId: 'job_ABC' }).success).toBe(false);
    });
  });

  describe('listJobsQuery', () => {
    it('applies defaults when empty', () => {
      expect(listJobsQuery.parse({})).toEqual({ page: 1, perPage: 10 });
    });

    it('coerces string numbers', () => {
      expect(listJobsQuery.parse({ page: '2', perPage: '5' })).toMatchObject({ page: 2, perPage: 5 });
    });

    it('rejects perPage > 50 and page < 1', () => {
      expect(listJobsQuery.safeParse({ perPage: '99' }).success).toBe(false);
      expect(listJobsQuery.safeParse({ page: '0' }).success).toBe(false);
    });
  });
});
