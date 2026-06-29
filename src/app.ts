import express, { type Express, type Request, type Response } from 'express';

/**
 * Builds and wires the Express application.
 * NOTE: this function never calls `listen()` — that lives in `index.ts` so the
 * app can be imported directly by Supertest in integration tests.
 */
export function createApp(): Express {
  const app = express();

  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  return app;
}
