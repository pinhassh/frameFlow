import request from 'supertest';
import { buildTestApp, testConfig, advanceToTerminal } from './helpers';

describe('Job lifecycle (fake timers)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('transitions pending -> processing -> completed with growing progress', async () => {
    const { app, service } = buildTestApp();

    const created = await request(app)
      .post('/api/video-jobs')
      .send({ videoUrl: 'https://example.com/clip.mp4', operation: 'metadata' });
    const jobId = created.body.jobId as string;

    // Initially pending at 0.
    expect(service.get(jobId)?.status).toBe('pending');
    expect(service.get(jobId)?.progress).toBe(0);

    // After the pending delay, processing begins.
    jest.advanceTimersByTime(testConfig.pendingDelayMs);
    expect(service.get(jobId)?.status).toBe('processing');

    // One step advances progress. Snapshot the numeric value — the repository
    // returns the live job object, so we must not hold a reference and compare.
    jest.advanceTimersByTime(testConfig.stepIntervalMs);
    const progressAfterOne = service.get(jobId)?.progress ?? 0;
    expect(service.get(jobId)?.status).toBe('processing');
    expect(progressAfterOne).toBeGreaterThan(0);
    expect(progressAfterOne).toBeLessThan(100);

    // Two more steps, progress keeps growing.
    jest.advanceTimersByTime(testConfig.stepIntervalMs * 2);
    expect(service.get(jobId)?.progress).toBeGreaterThan(progressAfterOne);

    // Drive to completion.
    advanceToTerminal();
    const done = service.get(jobId);
    expect(done?.status).toBe('completed');
    expect(done?.progress).toBe(100);
    expect(done?.result).toMatchObject({
      durationSeconds: 124,
      format: 'mp4',
      width: 1920,
      height: 1080,
    });
  });

  it('produces a completed thumbnail result echoing the requested second', async () => {
    const { app, service } = buildTestApp();
    const created = await request(app)
      .post('/api/video-jobs')
      .send({
        videoUrl: 'https://example.com/clip.mov',
        operation: 'thumbnail',
        options: { thumbnailSecond: 7 },
      });
    const jobId = created.body.jobId as string;

    advanceToTerminal();

    const done = service.get(jobId);
    expect(done?.status).toBe('completed');
    expect(done?.result).toEqual({
      thumbnailUrl: `https://cdn.example.com/thumbnails/${jobId}.jpg`,
      sourceVideoUrl: 'https://example.com/clip.mov',
      thumbnailSecond: 7,
    });
  });

  it('fails a .txt url -> failed + UNSUPPORTED_FORMAT (full DTO via HTTP)', async () => {
    const { app, service } = buildTestApp();
    const created = await request(app)
      .post('/api/video-jobs')
      .send({ videoUrl: 'https://example.com/notes.txt', operation: 'metadata' });
    const jobId = created.body.jobId as string;

    advanceToTerminal();

    const job = service.get(jobId);
    expect(job?.status).toBe('failed');
    expect(job?.error).toEqual({
      code: 'UNSUPPORTED_FORMAT',
      message: 'Video format is not supported',
    });

    const res = await request(app).get(`/api/video-jobs/${jobId}`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('failed');
    expect(res.body.error.code).toBe('UNSUPPORTED_FORMAT');
    expect(res.body).not.toHaveProperty('result');
  });

  it('fails a url containing cause-failure -> PROCESSING_FAILED', async () => {
    const { app, service } = buildTestApp();
    const created = await request(app)
      .post('/api/video-jobs')
      .send({ videoUrl: 'https://example.com/cause-failure/clip.mp4', operation: 'preview' });
    const jobId = created.body.jobId as string;

    advanceToTerminal();

    const job = service.get(jobId);
    expect(job?.status).toBe('failed');
    expect(job?.error?.code).toBe('PROCESSING_FAILED');
  });

  it('freezes a job after it reaches a terminal state (race-safe)', async () => {
    const { app, service } = buildTestApp();
    const created = await request(app)
      .post('/api/video-jobs')
      .send({ videoUrl: 'https://example.com/clip.mp4', operation: 'preview' });
    const jobId = created.body.jobId as string;

    advanceToTerminal();
    const snapshot = { ...service.get(jobId) };

    // Advancing further must not mutate a terminal job.
    jest.advanceTimersByTime(testConfig.stepIntervalMs * 10);
    expect(service.get(jobId)).toMatchObject({
      status: snapshot.status,
      progress: snapshot.progress,
      updatedAt: snapshot.updatedAt,
    });
  });
});
