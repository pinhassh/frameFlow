/**
 * Hand-written OpenAPI 3.0 document describing every endpoint. Served as raw
 * JSON at `/openapi.json` and rendered interactively via Swagger UI at `/docs`.
 */
export const openapiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'FrameFlow — Video Processing Jobs API',
    version: '1.0.0',
    description:
      'Submit video-processing jobs and poll their lifecycle (pending → processing → completed | failed). In-memory, timer-driven simulation.',
  },
  servers: [{ url: '/', description: 'Current host' }],
  tags: [
    { name: 'Health' },
    { name: 'Jobs' },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Liveness check',
        responses: {
          '200': {
            description: 'Service is up',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Health' },
              },
            },
          },
        },
      },
    },
    '/api/video-jobs': {
      post: {
        tags: ['Jobs'],
        summary: 'Create a video-processing job',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateJobBody' },
              examples: {
                thumbnail: {
                  summary: 'Thumbnail at second 5',
                  value: {
                    videoUrl: 'https://example.com/videos/sample.mp4',
                    operation: 'thumbnail',
                    options: { thumbnailSecond: 5, quality: 'hd' },
                  },
                },
                willFail: {
                  summary: 'Unsupported extension (fails during processing)',
                  value: { videoUrl: 'https://example.com/notes.txt', operation: 'metadata' },
                },
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Job created (pending)',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/CreatedJob' } },
            },
          },
          '400': {
            description: 'Validation error',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        },
      },
      get: {
        tags: ['Jobs'],
        summary: 'List jobs (filter + paginate)',
        parameters: [
          {
            name: 'status',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['pending', 'processing', 'completed', 'failed'] },
          },
          {
            name: 'operation',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['metadata', 'thumbnail', 'validation', 'preview'] },
          },
          {
            name: 'page',
            in: 'query',
            required: false,
            schema: { type: 'integer', minimum: 1, default: 1 },
          },
          {
            name: 'perPage',
            in: 'query',
            required: false,
            schema: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
          },
        ],
        responses: {
          '200': {
            description: 'Paginated list',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/JobList' } } },
          },
          '400': {
            description: 'Invalid query params',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        },
      },
    },
    '/api/video-jobs/{jobId}': {
      get: {
        tags: ['Jobs'],
        summary: 'Get a job by id (shape depends on status)',
        parameters: [{ $ref: '#/components/parameters/JobId' }],
        responses: {
          '200': {
            description: 'Job detail (pending | processing | completed | failed)',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/JobDetail' } } },
          },
          '404': {
            description: 'Unknown job',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        },
      },
      delete: {
        tags: ['Jobs'],
        summary: 'Delete a job',
        parameters: [{ $ref: '#/components/parameters/JobId' }],
        responses: {
          '204': { description: 'Deleted' },
          '404': {
            description: 'Unknown job',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        },
      },
    },
    '/api/video-jobs/{jobId}/retry': {
      post: {
        tags: ['Jobs'],
        summary: 'Retry a failed job',
        parameters: [{ $ref: '#/components/parameters/JobId' }],
        responses: {
          '200': {
            description: 'Job reset to pending and re-queued',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/JobDetail' } } },
          },
          '404': {
            description: 'Unknown job',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
          '409': {
            description: 'Job is not in a failed state',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        },
      },
    },
  },
  components: {
    parameters: {
      JobId: {
        name: 'jobId',
        in: 'path',
        required: true,
        schema: { type: 'string', pattern: '^job_[a-z0-9]+$' },
        example: 'job_a1b2c3d4e5f6',
      },
    },
    schemas: {
      Health: {
        type: 'object',
        properties: { status: { type: 'string', example: 'ok' } },
      },
      CreateJobBody: {
        type: 'object',
        required: ['videoUrl', 'operation'],
        properties: {
          videoUrl: { type: 'string', format: 'uri', example: 'https://example.com/v.mp4' },
          operation: {
            type: 'string',
            enum: ['metadata', 'thumbnail', 'validation', 'preview'],
          },
          options: {
            type: 'object',
            properties: {
              thumbnailSecond: { type: 'number', exclusiveMinimum: 0 },
              quality: { type: 'string', enum: ['sd', 'hd', 'full_hd'] },
            },
          },
        },
      },
      CreatedJob: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
          status: { type: 'string', example: 'pending' },
          operation: { type: 'string' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      JobDetail: {
        type: 'object',
        description: 'Fields present depend on status (result only when completed, error only when failed).',
        properties: {
          jobId: { type: 'string' },
          status: { type: 'string', enum: ['pending', 'processing', 'completed', 'failed'] },
          operation: { type: 'string' },
          progress: { type: 'integer', minimum: 0, maximum: 100 },
          result: { type: 'object' },
          error: { $ref: '#/components/schemas/JobError' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      JobListItem: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
          status: { type: 'string' },
          operation: { type: 'string' },
          progress: { type: 'integer' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      JobList: {
        type: 'object',
        properties: {
          items: { type: 'array', items: { $ref: '#/components/schemas/JobListItem' } },
          pagination: {
            type: 'object',
            properties: {
              page: { type: 'integer' },
              perPage: { type: 'integer' },
              totalResults: { type: 'integer' },
            },
          },
        },
      },
      JobError: {
        type: 'object',
        properties: {
          code: { type: 'string', example: 'UNSUPPORTED_FORMAT' },
          message: { type: 'string' },
        },
      },
      Error: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string' },
            },
          },
        },
      },
    },
  },
};
