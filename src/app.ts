import express, { type Express, type Request, type Response } from 'express';
import swaggerUi from 'swagger-ui-express';
import { JobService } from './service/jobService';
import { createJobRoutes } from './http/routes';
import { errorMiddleware, notFoundMiddleware } from './http/errorMiddleware';
import { requestId, requestLogger } from './http/requestContext';
import { openapiDocument } from './http/openapi';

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

  // Correlation id + structured request logging run first so every request
  // (including docs and errors) is traceable.
  app.use(requestId);
  app.use(requestLogger);

  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  // API docs: interactive Swagger UI at /docs, raw spec at /openapi.json.
  app.get('/openapi.json', (_req: Request, res: Response) => {
    res.status(200).json(openapiDocument);
  });
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapiDocument));

  app.use(createJobRoutes(service));

  // 404 for unmatched routes, then the central error handler (registered last).
  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
