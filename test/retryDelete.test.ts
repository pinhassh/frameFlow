import request from 'supertest';
import { buildTestApp, advanceToTerminal } from './helpers';

/**
 * Lifecycle-dependent cases need fake timers to reach a terminal state
 * deterministically. The pure error/HTTP-path cases use real timers — the
 * processor's timers are unref()-ed so they never leak — which sidesteps a
 * known Supertest + fake-timers interaction where HTTP response finalization
 * (driven by setImmediate) can stall under faked timers.
 */
describe('Bonus endpoints — lifecycle (fake timers)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('retry resets a failed job to pending and clears the error', async () => {
    const { app, service } = buildTestApp();
    const created = await request(app)
      .post('/api/video-jobs')
      .send({ videoUrl: 'https://example.com/notes.txt', operation: 'metadata' });
    const jobId = created.body.jobId as string;

    advanceToTerminal();
    expect(service.get(jobId)?.status).toBe('failed');

    const res = await request(app).post(`/api/video-jobs/${jobId}/retry`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ jobId, status: 'pending', progress: 0 });
    expect(res.body).not.toHaveProperty('error');
    expect(res.body).not.toHaveProperty('result');

    const job = service.get(jobId);
    expect(job?.status).toBe('pending');
    expect(job?.progress).toBe(0);
    expect(job?.error).toBeUndefined();
  });

  it('re-runs the job after retry (deterministic failure recurs)', async () => {
    const { app, service } = buildTestApp();
    const created = await request(app)
      .post('/api/video-jobs')
      .send({ videoUrl: 'https://example.com/notes.txt', operation: 'metadata' });
    const jobId = created.body.jobId as string;

    advanceToTerminal();
    await request(app).post(`/api/video-jobs/${jobId}/retry`);

    // The processing simulation runs again and fails for the same reason.
    advanceToTerminal();
    expect(service.get(jobId)?.status).toBe('failed');
    expect(service.get(jobId)?.error?.code).toBe('UNSUPPORTED_FORMAT');
  });
});

describe('Bonus endpoints — error & HTTP paths (real timers)', () => {
  describe('POST /api/video-jobs/:jobId/retry', () => {
    it('rejects retry of a non-failed job with 409 JOB_NOT_RETRYABLE', async () => {
      const { app } = buildTestApp();
      const created = await request(app)
        .post('/api/video-jobs')
        .send({ videoUrl: 'https://example.com/clip.mp4', operation: 'metadata' });
      const jobId = created.body.jobId as string;

      // Still pending — not retryable.
      const res = await request(app).post(`/api/video-jobs/${jobId}/retry`);

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('JOB_NOT_RETRYABLE');
    });

    it('returns 404 retrying an unknown job', async () => {
      const { app } = buildTestApp();
      const res = await request(app).post('/api/video-jobs/job_deadbeef00/retry');

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('JOB_NOT_FOUND');
    });

    it('returns 400 for a malformed id', async () => {
      const { app } = buildTestApp();
      const res = await request(app).post('/api/video-jobs/not-an-id/retry');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('DELETE /api/video-jobs/:jobId', () => {
    it('deletes an existing job and returns 204, then GET is 404', async () => {
      const { app } = buildTestApp();
      const created = await request(app)
        .post('/api/video-jobs')
        .send({ videoUrl: 'https://example.com/clip.mp4', operation: 'preview' });
      const jobId = created.body.jobId as string;

      const del = await request(app).delete(`/api/video-jobs/${jobId}`);
      expect(del.status).toBe(204);
      expect(del.body).toEqual({});

      const get = await request(app).get(`/api/video-jobs/${jobId}`);
      expect(get.status).toBe(404);
      expect(get.body.error.code).toBe('JOB_NOT_FOUND');
    });

    it('returns 404 deleting an unknown job', async () => {
      const { app } = buildTestApp();
      const res = await request(app).delete('/api/video-jobs/job_deadbeef00');

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('JOB_NOT_FOUND');
    });

    it('returns 400 deleting with a malformed id', async () => {
      const { app } = buildTestApp();
      const res = await request(app).delete('/api/video-jobs/nope');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });
});
