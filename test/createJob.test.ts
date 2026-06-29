import request from 'supertest';
import { buildTestApp } from './helpers';

describe('POST /api/video-jobs', () => {
  it('creates a job and returns 201 with status pending', async () => {
    const { app } = buildTestApp();
    const res = await request(app)
      .post('/api/video-jobs')
      .send({
        videoUrl: 'https://example.com/videos/sample.mp4',
        operation: 'thumbnail',
        options: { thumbnailSecond: 5, quality: 'hd' },
      });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      status: 'pending',
      operation: 'thumbnail',
    });
    expect(res.body.jobId).toMatch(/^job_[a-z0-9]+$/);
    expect(typeof res.body.createdAt).toBe('string');
    // Never leak the raw videoUrl on creation.
    expect(res.body).not.toHaveProperty('videoUrl');
  });

  it('accepts a request with no options (treated as {})', async () => {
    const { app } = buildTestApp();
    const res = await request(app)
      .post('/api/video-jobs')
      .send({ videoUrl: 'https://example.com/v.mp4', operation: 'metadata' });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('pending');
  });

  it('strips unknown body keys instead of rejecting', async () => {
    const { app } = buildTestApp();
    const res = await request(app)
      .post('/api/video-jobs')
      .send({
        videoUrl: 'https://example.com/v.mp4',
        operation: 'metadata',
        surprise: 'ignored',
      });

    expect(res.status).toBe(201);
  });

  it('rejects a missing videoUrl with 400 VALIDATION_ERROR', async () => {
    const { app } = buildTestApp();
    const res = await request(app)
      .post('/api/video-jobs')
      .send({ operation: 'metadata' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toContain('videoUrl');
  });

  it('rejects a non-http(s) URL with 400', async () => {
    const { app } = buildTestApp();
    const res = await request(app)
      .post('/api/video-jobs')
      .send({ videoUrl: 'ftp://example.com/v.mp4', operation: 'metadata' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a bad operation with 400', async () => {
    const { app } = buildTestApp();
    const res = await request(app)
      .post('/api/video-jobs')
      .send({ videoUrl: 'https://example.com/v.mp4', operation: 'transcode' });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('operation');
  });

  it('rejects thumbnailSecond <= 0 with 400', async () => {
    const { app } = buildTestApp();
    const res = await request(app)
      .post('/api/video-jobs')
      .send({
        videoUrl: 'https://example.com/v.mp4',
        operation: 'thumbnail',
        options: { thumbnailSecond: -1 },
      });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('thumbnailSecond');
  });

  it('rejects a bad quality enum with 400', async () => {
    const { app } = buildTestApp();
    const res = await request(app)
      .post('/api/video-jobs')
      .send({
        videoUrl: 'https://example.com/v.mp4',
        operation: 'thumbnail',
        options: { quality: '4k' },
      });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('quality');
  });

  it('always returns the uniform error shape', async () => {
    const { app } = buildTestApp();
    const res = await request(app).post('/api/video-jobs').send({});

    expect(res.body).toHaveProperty('error.code');
    expect(res.body).toHaveProperty('error.message');
  });
});
