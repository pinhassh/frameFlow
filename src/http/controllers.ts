import { type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { type JobService } from '../service/jobService';
import { NotFoundError } from '../domain/errors';
import { type CreateJobBody, type JobIdParam, type ListJobsQuery } from '../validation/schemas';
import { toCreatedJobDto, toJobDto, toJobListItemDto } from './mappers';

/**
 * Wraps an async handler so any rejected promise is forwarded to the central
 * error middleware instead of crashing the process (§9).
 */
function asyncHandler(handler: RequestHandler): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

/**
 * Controllers are intentionally thin: input is already validated and typed by
 * the `validate()` middleware, so they only call the service, map the result to
 * a DTO, and respond.
 */
export function createControllers(service: JobService) {
  const create: RequestHandler = (req, res) => {
    // Body has been validated & stripped by middleware.
    const body = req.body as CreateJobBody;
    const job = service.create({
      videoUrl: body.videoUrl,
      operation: body.operation,
      ...(body.options !== undefined ? { options: body.options } : {}),
    });
    res.status(201).json(toCreatedJobDto(job));
  };

  const getById: RequestHandler = (req, res) => {
    const { jobId } = req.params as unknown as JobIdParam;
    const job = service.get(jobId);
    if (!job) {
      throw new NotFoundError(`Job ${jobId} was not found`);
    }
    res.status(200).json(toJobDto(job));
  };

  const retry: RequestHandler = (req, res) => {
    const { jobId } = req.params as unknown as JobIdParam;
    const job = service.retry(jobId);
    res.status(200).json(toJobDto(job));
  };

  const remove: RequestHandler = (req, res) => {
    const { jobId } = req.params as unknown as JobIdParam;
    service.delete(jobId);
    res.status(204).send();
  };

  const list: RequestHandler = (req, res) => {
    const query = req.query as unknown as ListJobsQuery;
    const result = service.list({
      ...(query.status !== undefined ? { status: query.status } : {}),
      ...(query.operation !== undefined ? { operation: query.operation } : {}),
      page: query.page,
      perPage: query.perPage,
    });

    res.status(200).json({
      items: result.jobs.map(toJobListItemDto),
      pagination: {
        page: result.page,
        perPage: result.perPage,
        totalResults: result.totalResults,
      },
    });
  };

  return {
    create: asyncHandler(create),
    getById: asyncHandler(getById),
    retry: asyncHandler(retry),
    remove: asyncHandler(remove),
    list: asyncHandler(list),
  };
}
