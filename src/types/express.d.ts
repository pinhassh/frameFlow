/**
 * Augments Express's Request with the per-request correlation id so it can be
 * read with full type-safety (no `any`) anywhere downstream.
 */
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

export {};
