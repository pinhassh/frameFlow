import { randomUUID } from 'crypto';
import { type Request, type Response, type NextFunction } from 'express';
import { logger } from '../logger';

const REQUEST_ID_HEADER = 'x-request-id';

/**
 * Assigns a correlation id to every request: honours an inbound
 * `x-request-id` (so ids propagate across services) or generates a UUID.
 * The id is attached to `req.requestId` and echoed back on the response so
 * clients and downstream systems can correlate logs.
 */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header(REQUEST_ID_HEADER);
  const id = typeof incoming === 'string' && incoming.trim() !== '' ? incoming.trim() : randomUUID();
  req.requestId = id;
  res.setHeader(REQUEST_ID_HEADER, id);
  next();
}

/**
 * Emits one structured log line per completed request, including the
 * correlation id, method, path, status code, and duration.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    logger.info('request.completed', {
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
    });
  });
  next();
}
