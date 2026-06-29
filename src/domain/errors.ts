/**
 * Application error hierarchy. Every error that should reach the client in a
 * controlled way extends `AppError`, carrying a stable machine `code` and the
 * HTTP status to respond with. The central error middleware (§9) is the only
 * place that turns these into the uniform `{ error: { code, message } }` shape.
 */
export abstract class AppError extends Error {
  public abstract readonly code: string;
  public abstract readonly httpStatus: number;

  protected constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  public readonly code = 'VALIDATION_ERROR';
  public readonly httpStatus = 400;

  constructor(message: string) {
    super(message);
  }
}

export class NotFoundError extends AppError {
  public readonly code = 'JOB_NOT_FOUND';
  public readonly httpStatus = 404;

  constructor(message = 'Job not found') {
    super(message);
  }
}

export class ConflictError extends AppError {
  public readonly code: string;
  public readonly httpStatus = 409;

  constructor(message: string, code = 'CONFLICT') {
    super(message);
    this.code = code;
  }
}

export class InternalError extends AppError {
  public readonly code = 'INTERNAL_ERROR';
  public readonly httpStatus = 500;

  constructor(message = 'An unexpected error occurred') {
    super(message);
  }
}
