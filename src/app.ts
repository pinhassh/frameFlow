import express, { type Express, type Request, type Response } from 'express';
import { JobService } from './service/jobService';
import { createJobRoutes } from './http/routes';
import { errorMiddleware, notFoundMiddleware } from './http/errorMiddleware';

/**
 * Builds and wires the Express application.
 * NOTE: this function never calls `listen()` — that lives in `index.ts` so the
 * app can be imported directly by Supertest in integration tests.
 *
 * A `JobService` may be injected (handy for tests with a custom config/repo);
 * otherwise a default in-memory instance is created.
 */
export function createApp(service: JobService = new JobService()): Express {
  const app = express();

  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use(createJobRoutes(service));

  // 404 for unmatched routes, then the central error handler (registered last).
  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
