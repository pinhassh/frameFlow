import { type Request, type Response, type NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError, ValidationError } from '../domain/errors';
import { logger } from '../logger';

interface ErrorBody {
  error: {
    code: string;
    message: string;
  };
}

/**
 * Central error handler (registered last). Converts every error into the
 * uniform `{ error: { code, message } }` shape and never leaks stack traces,
 * internal paths, or raw exception messages (§9).
 *
 * Express identifies error handlers by their 4-arity signature, so `_next`
 * must be present even though it is unused.
 */
export function errorMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  let appError: AppError;

  if (err instanceof ZodError) {
    const first = err.issues[0];
    appError = new ValidationError(first?.message ?? 'Invalid request');
  } else if (err instanceof AppError) {
    appError = err;
  } else {
    // Unknown/unexpected: log server-side with the correlation id, return a
    // generic 500. The raw error never reaches the client.
    logger.error('request.unhandled_error', {
      requestId: req.requestId,
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    const body: ErrorBody = {
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
    };
    res.status(500).json(body);
    return;
  }

  const body: ErrorBody = {
    error: { code: appError.code, message: appError.message },
  };
  res.status(appError.httpStatus).json(body);
}

/**
 * Fallback for unmatched routes → uniform 404 in the same error shape.
 */
export function notFoundMiddleware(_req: Request, res: Response): void {
  const body: ErrorBody = {
    error: { code: 'NOT_FOUND', message: 'Route not found' },
  };
  res.status(404).json(body);
}
