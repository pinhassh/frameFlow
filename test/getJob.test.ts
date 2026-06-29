import request from 'supertest';
import { buildTestApp } from './helpers';

describe('GET /api/video-jobs/:jobId', () => {
  it('returns 200 with a pending DTO right after creation', async () => {
    const { app } = buildTestApp();
    const created = await request(app)
      .post('/api/video-jobs')
      .send({ videoUrl: 'https://example.com/v.mp4', operation: 'metadata' });
    const jobId = created.body.jobId as string;

    const res = await request(app).get(`/api/video-jobs/${jobId}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      jobId,
      status: 'pending',
      operation: 'metadata',
      progress: 0,
      createdAt: expect.any(String),
    });
    expect(res.body).not.toHaveProperty('videoUrl');
  });

  it('returns 404 JOB_NOT_FOUND for an unknown but well-formed id', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/video-jobs/job_deadbeef00');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('JOB_NOT_FOUND');
  });

  it('returns 400 VALIDATION_ERROR for a malformed id', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/video-jobs/not-a-job-id');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
