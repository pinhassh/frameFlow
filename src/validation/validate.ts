import { type Request, type Response, type NextFunction } from 'express';
import { ZodError, type ZodTypeAny } from 'zod';
import { ValidationError } from '../domain/errors';

export type ValidationSource = 'body' | 'params' | 'query';

/**
 * Generic edge-validation middleware. Parses `req[source]` with the given Zod
 * schema and, on success, replaces it with the parsed (typed, coerced,
 * stripped) value so controllers receive trusted input. On failure it raises a
 * `ValidationError` carrying the first Zod issue message (§7).
 *
 * `req.query` is a read-only getter in Express 5+/some setups, so we assign via
 * `Object.defineProperty` to remain robust; for `body`/`params` direct
 * assignment is fine.
 */
export function validate(schema: ZodTypeAny, source: ValidationSource) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const parsed: unknown = schema.parse(req[source]);
      Object.defineProperty(req, source, {
        value: parsed,
        writable: true,
        enumerable: true,
        configurable: true,
      });
      next();
    } catch (err: unknown) {
      if (err instanceof ZodError) {
        const first = err.issues[0];
        next(new ValidationError(first?.message ?? 'Invalid request'));
        return;
      }
      next(err);
    }
  };
}
