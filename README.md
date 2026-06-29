# FrameFlow — Video Processing Jobs API

A small, production-shaped backend that accepts video-processing job requests
(`metadata`, `thumbnail`, `validation`, `preview`), simulates asynchronous
processing with a timer-driven state machine, and exposes the job lifecycle over
a REST API.

Built with **Node.js + TypeScript (strict)**, **Express**, **Zod**, **Jest**,
and **Supertest**. State lives in an in-memory `Map` behind a repository
interface — no database, no real I/O.

---

## Quick start

```bash
npm install        # install dependencies
npm run dev        # start with hot reload (tsx) on http://localhost:3000
```

Then open the interactive API docs in your browser:

**→ http://localhost:3000/docs** (Swagger UI — try every endpoint from the page)

The raw OpenAPI spec is at **http://localhost:3000/openapi.json**.

Other scripts:

```bash
npm run build      # compile TypeScript -> dist/ (strict, zero errors)
npm start          # run the compiled server (dist/index.js)
npm test           # run the Jest + Supertest suite
npm run typecheck  # type-check src + test without emitting
npm run lint       # eslint (no-explicit-any enforced)
```

### Configuration (env vars)

All optional — sensible defaults are baked in (`src/config.ts`).

| Variable           | Default | Purpose                                            |
| ------------------ | ------- | -------------------------------------------------- |
| `PORT`             | `3000`  | HTTP port                                          |
| `PENDING_DELAY_MS` | `300`   | Delay before a `pending` job starts `processing`   |
| `STEP_INTERVAL_MS` | `700`   | Interval between progress ticks                    |
| `PROGRESS_STEPS`   | `5`     | Number of ticks to reach 100% (~3.5s total)        |
| `FAILURE_RATE`     | `0`     | % chance (0–100) of deterministic random failure   |

Tip for a fast manual demo:

```bash
PENDING_DELAY_MS=100 STEP_INTERVAL_MS=150 PROGRESS_STEPS=4 npm start
```

---

## Endpoints

Base URL: `http://localhost:3000`

### `GET /health`

```bash
curl -s localhost:3000/health
# {"status":"ok"}
```

### `POST /api/video-jobs` — create a job

```bash
curl -s -X POST localhost:3000/api/video-jobs \
  -H 'content-type: application/json' \
  -d '{
    "videoUrl": "https://example.com/videos/sample.mp4",
    "operation": "thumbnail",
    "options": { "thumbnailSecond": 5, "quality": "hd" }
  }'
```

```json
{
  "jobId": "job_a1b2c3d4e5f6",
  "status": "pending",
  "operation": "thumbnail",
  "createdAt": "2026-06-29T10:00:00.000Z"
}
```

Returns `201`. Validation failures return `400` with `VALIDATION_ERROR`.

> Note: an **unsupported file extension** (e.g. `.txt`) is *accepted* at
> creation and then **fails during processing** with `UNSUPPORTED_FORMAT` — it is
> a processing failure, not a request-validation error. Append `cause-failure`
> anywhere in the URL to force a `PROCESSING_FAILED` outcome (testing hook).

### `GET /api/video-jobs/:jobId` — poll a job

```bash
curl -s localhost:3000/api/video-jobs/job_a1b2c3d4e5f6
```

The response shape depends on status:

```jsonc
// processing
{ "jobId":"...", "status":"processing", "operation":"thumbnail",
  "progress":40, "createdAt":"...", "updatedAt":"..." }

// completed
{ "jobId":"...", "status":"completed", "operation":"thumbnail", "progress":100,
  "result": { "thumbnailUrl":"...", "sourceVideoUrl":"...", "thumbnailSecond":5 },
  "createdAt":"...", "updatedAt":"..." }

// failed (HTTP 200 — the resource exists)
{ "jobId":"...", "status":"failed", "operation":"metadata", "progress":100,
  "error": { "code":"UNSUPPORTED_FORMAT", "message":"Video format is not supported" },
  "createdAt":"...", "updatedAt":"..." }
```

Unknown id → `404 JOB_NOT_FOUND`. Malformed id → `400 VALIDATION_ERROR`.

### `GET /api/video-jobs` — list jobs

Query params (all optional): `status`, `operation`, `page` (≥1, default 1),
`perPage` (1–50, default 10). Results are sorted by `createdAt` descending.

```bash
curl -s 'localhost:3000/api/video-jobs?status=completed&operation=thumbnail&page=1&perPage=10'
```

```json
{
  "items": [
    { "jobId":"...", "status":"completed", "operation":"thumbnail",
      "progress":100, "createdAt":"..." }
  ],
  "pagination": { "page": 1, "perPage": 10, "totalResults": 1 }
}
```

Invalid query params (e.g. `perPage=99`) → `400 VALIDATION_ERROR`.

### `POST /api/video-jobs/:jobId/retry` — retry a failed job (bonus, §13)

Re-runs a job that ended in `failed`: resets it to `pending`, clears the prior
`error`/`result`, and re-schedules processing. Returns `200` with the (now
pending) job DTO.

```bash
curl -s -X POST localhost:3000/api/video-jobs/job_a1b2c3d4e5f6/retry
```

- `404 JOB_NOT_FOUND` if the id is unknown.
- `409 JOB_NOT_RETRYABLE` if the job is not in a `failed` state.

> Failures here are deterministic, so retrying a job that failed for a permanent
> reason (e.g. an unsupported extension) will fail again the same way — exactly
> what you'd want surfaced.

### `DELETE /api/video-jobs/:jobId` — delete a job (bonus, §13)

```bash
curl -s -X DELETE localhost:3000/api/video-jobs/job_a1b2c3d4e5f6
```

- `204 No Content` on success.
- `404 JOB_NOT_FOUND` if the id is unknown.

Deleting a job that is still processing is safe: any in-flight timer becomes a
no-op because the processor re-reads the job from the repository each tick.

### Uniform error shape

Every error — validation, not-found, or unexpected — is returned as:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "human readable message" } }
```

Stack traces and internal details are never sent to the client.

### API documentation (bonus, §13)

- **Swagger UI:** `GET /docs` — a browsable, interactive page for all six
  endpoints (click *Try it out* to send real requests).
- **OpenAPI spec:** `GET /openapi.json` — the raw OpenAPI 3.0 document.

### Observability: correlation id + structured logs (bonus, §13)

Every request is assigned a correlation id: an inbound `x-request-id` header is
honoured (so ids propagate across services), otherwise a UUID is generated. The
id is echoed back on the `x-request-id` response header and included in logs.

```bash
curl -i localhost:3000/health        # response carries: x-request-id: <uuid>
curl -i -H 'x-request-id: trace-123' localhost:3000/health   # echoes trace-123
```

The server emits one structured JSON log line per completed request:

```json
{"level":"info","time":"2026-06-29T20:10:09.628Z","message":"request.completed",
 "requestId":"bc02...","method":"GET","path":"/health","status":200,"durationMs":5.88}
```

Unexpected (500) errors are logged server-side with the same `requestId` and the
real stack — which is never sent to the client. Logging stays silent under tests
(`NODE_ENV=test`); set `LOG_LEVEL` to override.

---

## Architecture

The code is organised in layers, each depending only on the layer beneath it.
This is the "clear separation of concerns" the brief asks for and makes each
piece independently testable.

```
src/
  index.ts        # bootstrap: createApp().listen()
  app.ts          # createApp(): wires middleware + routes (no listen — imported by tests)
  config.ts       # env-driven config with defaults
  logger.ts       # minimal structured (JSON) logger (silent under tests)
  types/
    express.d.ts  # augments Request with a typed `requestId`
  domain/
    types.ts      # VideoJob, JobStatus, Operation, per-operation result types
    errors.ts     # AppError base + ValidationError / NotFoundError / InternalError
  validation/
    schemas.ts    # Zod schemas (createJobBody, jobIdParam, listJobsQuery)
    validate.ts   # generic validate(schema, 'body'|'params'|'query') middleware
  repository/
    jobRepository.ts  # JobRepository interface + InMemoryJobRepository (Map)
  service/
    resultGenerator.ts # one pure builder per operation (exhaustive Record)
    processor.ts       # timer-driven async simulation + failure injection
    jobService.ts      # create/get/list orchestration; owns repo + processor
  http/
    mappers.ts         # VideoJob -> normalized status-specific DTOs
    controllers.ts     # thin: validated input -> service -> mapper -> respond
    routes.ts          # endpoint wiring
    errorMiddleware.ts # central handler -> uniform error shape
    requestContext.ts  # correlation id (x-request-id) + structured request logging
    openapi.ts         # OpenAPI 3.0 document (served at /openapi.json and /docs)
```

### Key design decisions

- **Every response goes through a mapper.** The internal `VideoJob` (which holds
  the raw `videoUrl`) is never serialized directly. The detail mapper is a
  `switch` over status with a compiler-checked `never` default, so adding a
  status forces you to handle it.
- **Validation at the edge.** A single generic `validate(schema, source)`
  middleware parses `body` / `params` / `query`, strips unknown keys, coerces
  query strings to numbers, and replaces `req[source]` with the typed value.
  Controllers therefore receive already-trusted, fully-typed input.
- **Repository interface over a Map.** The service depends on `JobRepository`,
  not the concrete store, so swapping in Postgres/Redis is a single new class.
- **Timer-driven, race-safe simulation.** `createJob` returns immediately
  (`pending`); a `setTimeout` flips it to `processing`, then a `setInterval`
  advances progress. Every timer callback re-reads the job from the repository
  and bails out if the job is already terminal (`if (completed || failed)
  return`), so a job is **frozen** once finished. The simulation timers are
  `unref()`-ed so they never keep the process alive on their own.
- **Deterministic failures.** Failures are decided by explicit rules
  (unsupported extension → magic `cause-failure` token → optional seeded random)
  rather than `Math.random()`, which keeps tests reliable. `FAILURE_RATE`
  defaults to `0`.
- **Strict TypeScript, zero `any`.** `tsconfig` strict plus `noUnusedLocals`,
  `noImplicitReturns`, `noFallthroughCasesInSwitch`; eslint enforces
  `no-explicit-any`. Unknowns are handled with `unknown` + narrowing guards.

### Tradeoffs (given the time box)

- **In-memory state** means everything is lost on restart and the API is
  single-instance only — intentional per the brief.
- **The processor mutates the job object in place** and the repository returns
  live references. That's fine here because responses are mapped to DTOs
  immediately; a real datastore would return copies/rows instead.
- **No auth, rate limiting, or request-id propagation** — listed as bonuses;
  see production notes below for where they'd slot in.
- **Failure timing:** the failure check runs on the tick that reaches 100%, so a
  failed job reports `progress: 100`. This keeps the lifecycle simple and
  matches the spec; a real worker would fail at the step where the error occurs.

---

## Production notes

What would change to run this for real:

- **Storage: `Map` → Postgres + Redis.** Persist jobs in Postgres (durable
  source of truth, queryable for the list endpoint with proper indexes on
  `status`, `operation`, `created_at`). Use Redis for hot-path reads/locks and
  as the queue backend. The `JobRepository` interface is the only seam that
  changes.
- **Processing: in-process timers → BullMQ worker pool.** Replace the
  `setTimeout`/`setInterval` simulation with a real job queue (BullMQ on Redis).
  Producers enqueue on create; a horizontally-scalable pool of workers performs
  the actual ffmpeg/transcode work and reports progress back. This survives
  restarts and scales beyond one node.
- **Object storage: S3.** Thumbnails/previews are written to S3 (or a CDN-backed
  bucket); the API stores and returns signed URLs instead of the
  `cdn.example.com` placeholders.
- **Observability.** Structured JSON logging with a **correlation id** per
  request (`x-request-id`, generated if absent) is already implemented here; for
  production, swap the tiny in-house logger for pino, propagate the id to the
  queue/workers, and add metrics (job throughput, queue depth, failure rate,
  processing latency) and distributed traces across the API → queue → worker
  boundary.
- **Retries.** Transient processing failures should retry with exponential
  backoff and a capped attempt count (BullMQ supports this natively), then land
  in a dead-letter queue for inspection. Validation/format failures are terminal
  and must not retry. The `POST /:jobId/retry` endpoint (implemented as a bonus)
  covers manual re-runs.
- **Cleanup policy.** Old terminal jobs should expire: a TTL / scheduled sweep
  (or Redis key expiry) removes `completed`/`failed` jobs and their artifacts
  after a retention window (e.g. 7–30 days), with S3 lifecycle rules deleting
  the underlying files.
- **Hardening.** Auth (API keys / JWT), per-client rate limiting, request body
  size limits, an OpenAPI spec, and a Dockerfile for reproducible deploys.

---

## Tests

```bash
npm test
```

The suite uses **Jest fake timers** to drive the simulation deterministically
(no real waiting) and **Supertest** for HTTP-level integration tests. Coverage
includes: health; create (happy path + every validation failure); the full
`pending → processing → completed` lifecycle with growing progress; both failure
paths (`UNSUPPORTED_FORMAT`, `PROCESSING_FAILED`); terminal-state freezing;
get (404 / malformed id); list filtering + pagination + `totalResults`; the
retry (`200` reset / `409` non-failed / `404`) and delete (`204` / `404`) bonus
endpoints; and unit tests asserting exact result shapes and that `videoUrl` is
never leaked.
