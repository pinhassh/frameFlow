import { Router } from 'express';
import { type JobService } from '../service/jobService';
import { createControllers } from './controllers';
import { validate } from '../validation/validate';
import { createJobBody, jobIdParam, listJobsQuery } from '../validation/schemas';

/**
 * Wires the `/api/video-jobs` routes to validated controllers. Validation runs
 * at the edge (body/params/query) before any controller logic.
 */
export function createJobRoutes(service: JobService): Router {
  const router = Router();
  const controllers = createControllers(service);

  router.post('/api/video-jobs', validate(createJobBody, 'body'), controllers.create);

  router.get('/api/video-jobs', validate(listJobsQuery, 'query'), controllers.list);

  router.get(
    '/api/video-jobs/:jobId',
    validate(jobIdParam, 'params'),
    controllers.getById,
  );

  return router;
}
