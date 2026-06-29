import request from 'supertest';
import { type Express } from 'express';
import { buildTestApp } from './helpers';

async function seed(app: Express, n: number, operation: string): Promise<void> {
  for (let i = 0; i < n; i += 1) {
    // Distinct path keeps things realistic; all are supported extensions.
    // eslint-disable-next-line no-await-in-loop
    await request(app)
      .post('/api/video-jobs')
      .send({ videoUrl: `https://example.com/clip-${operation}-${i}.mp4`, operation });
  }
}

describe('GET /api/video-jobs', () => {
  it('lists jobs with default pagination', async () => {
    const { app } = buildTestApp();
    await seed(app, 3, 'metadata');

    const res = await request(app).get('/api/video-jobs');

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(3);
    expect(res.body.pagination).toEqual({ page: 1, perPage: 10, totalResults: 3 });
    // List items are the lighter shape and never leak videoUrl.
    expect(res.body.items[0]).toEqual({
      jobId: expect.any(String),
      status: expect.any(String),
      operation: 'metadata',
      progress: expect.any(Number),
      createdAt: expect.any(String),
    });
  });

  it('filters by operation', async () => {
    const { app } = buildTestApp();
    await seed(app, 2, 'metadata');
    await seed(app, 3, 'thumbnail');

    const res = await request(app).get('/api/video-jobs?operation=thumbnail');

    expect(res.status).toBe(200);
    expect(res.body.pagination.totalResults).toBe(3);
    expect(res.body.items.every((i: { operation: string }) => i.operation === 'thumbnail')).toBe(true);
  });

  it('filters by status', async () => {
    const { app } = buildTestApp();
    await seed(app, 2, 'metadata');

    const res = await request(app).get('/api/video-jobs?status=pending');
    expect(res.status).toBe(200);
    expect(res.body.pagination.totalResults).toBe(2);

    const none = await request(app).get('/api/video-jobs?status=completed');
    expect(none.body.pagination.totalResults).toBe(0);
    expect(none.body.items).toHaveLength(0);
  });

  it('paginates correctly with page/perPage', async () => {
    const { app } = buildTestApp();
    await seed(app, 5, 'metadata');

    const page1 = await request(app).get('/api/video-jobs?page=1&perPage=2');
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.pagination).toEqual({ page: 1, perPage: 2, totalResults: 5 });

    const page3 = await request(app).get('/api/video-jobs?page=3&perPage=2');
    expect(page3.body.items).toHaveLength(1); // 5 total -> last page has 1
    expect(page3.body.pagination.totalResults).toBe(5);
  });

  it('rejects perPage above the max with 400', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/video-jobs?perPage=99');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects an invalid status enum with 400', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/video-jobs?status=banana');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
