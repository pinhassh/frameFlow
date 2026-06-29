import { z } from 'zod';

/**
 * Zod schemas for the API edge. Each schema strips unknown keys by default
 * (Zod's default object behaviour), satisfying the "strip unknown keys" rule
 * in §6. Custom messages match §7 exactly and surface as the first issue.
 *
 * Enums are written as explicit literals (rather than reusing the domain
 * arrays) so Zod infers the precise union type — keeping `Operation` /
 * `JobStatus` flowing through to controllers with zero casts.
 */

const operationEnum = z.enum(['metadata', 'thumbnail', 'validation', 'preview'], {
  errorMap: () => ({
    message: 'operation must be one of metadata, thumbnail, validation, preview',
  }),
});

const statusEnum = z.enum(['pending', 'processing', 'completed', 'failed'], {
  errorMap: () => ({
    message: 'status must be one of pending, processing, completed, failed',
  }),
});

const qualityEnum = z.enum(['sd', 'hd', 'full_hd'], {
  errorMap: () => ({ message: 'quality must be one of sd, hd, full_hd' }),
});

const optionsSchema = z
  .object({
    thumbnailSecond: z
      .number({ invalid_type_error: 'thumbnailSecond must be a positive number' })
      .positive({ message: 'thumbnailSecond must be a positive number' })
      .optional(),
    quality: qualityEnum.optional(),
  })
  .strip();

export const createJobBody = z.object({
  videoUrl: z
    .string({ required_error: 'videoUrl must be a valid http or https URL' })
    .url({ message: 'videoUrl must be a valid http or https URL' })
    .refine(
      (value) => {
        try {
          const protocol = new URL(value).protocol;
          return protocol === 'http:' || protocol === 'https:';
        } catch {
          return false;
        }
      },
      { message: 'videoUrl must be a valid http or https URL' },
    ),
  operation: operationEnum,
  options: optionsSchema.optional(),
});

export const jobIdParam = z.object({
  jobId: z
    .string()
    .regex(/^job_[a-z0-9]+$/, { message: 'jobId is not a valid job identifier' }),
});

export const listJobsQuery = z.object({
  status: statusEnum.optional(),
  operation: operationEnum.optional(),
  page: z.coerce
    .number({ invalid_type_error: 'page must be an integer >= 1' })
    .int({ message: 'page must be an integer >= 1' })
    .min(1, { message: 'page must be an integer >= 1' })
    .default(1),
  perPage: z.coerce
    .number({ invalid_type_error: 'perPage must be an integer between 1 and 50' })
    .int({ message: 'perPage must be an integer between 1 and 50' })
    .min(1, { message: 'perPage must be an integer between 1 and 50' })
    .max(50, { message: 'perPage must be an integer between 1 and 50' })
    .default(10),
});

export type CreateJobBody = z.infer<typeof createJobBody>;
export type JobIdParam = z.infer<typeof jobIdParam>;
export type ListJobsQuery = z.infer<typeof listJobsQuery>;
