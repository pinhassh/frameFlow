# FrameFlow — Video Processing Jobs API · Implementation Spec

> Build-ready specification. Hand this to an implementation agent and it can build the whole
> thing without further decisions. Every ambiguous point below has already been decided.
> Stack: **Node.js + TypeScript (strict) + Express + Zod + Jest + Supertest**.

---

## Execution model (read first) — one agent, sequential, token-efficient

**Don't use a 6-agent team for this.** A thin in-memory API is small enough that fan-out costs more
than it saves: every extra agent re-reads the shared context and the cross-branch merges, so a
"team of 6 on 6 branches" multiplies token usage for near-zero parallelism gain. The efficient plan:

1. **One implementation agent** builds the whole thing in a single branch, following the
   **Build order (§14)** top to bottom. Types → validation → repo → service → http → tests → docs.
   Because the contracts are fully fixed in this spec, there are no design decisions to coordinate.
2. **One review pass at the end** (same agent, fresh focus, or a second agent only if you want an
   independent check): run the **Acceptance checklist (§15)** and cross-reference §5/§7/§8/§9 against
   the original assignment PDF. Fix gaps. Commit.

If you _do_ want parallelism, the only split that pays off here is **implementation agent** +
**test-writer agent** working from the same fixed contracts — and even that is optional. Skip the
per-agent model assignments, the 6 feature branches, and the merge-conflict choreography; they're
ceremony that doesn't move the grade (orchestration is 0% of the rubric — the code is 100%).

> Commits: keep Conventional Commits (`feat:`/`fix:`/`test:`/`docs:`), single branch, frequent small
> commits per §14 step. That gives a clean history without the branch overhead.

---

## 0. Golden rules (non-negotiable)

1. **`tsconfig` strict mode on.** No `any`, no `as any`, no `@ts-ignore`. If a type is unknown, use `unknown` + a narrowing guard.
2. **Every response is a normalized DTO.** Never serialize an internal job object directly — always pass it through a mapper.
3. **Uniform error shape everywhere:** `{ "error": { "code": string, "message": string } }`. Never leak stack traces, internal paths, or raw exception messages to the client.
4. **Validate body, route params, AND query params** with Zod, at the edge (middleware), before any controller logic runs.
5. **In-memory only.** A single `Map<string, VideoJob>` behind a repository interface. No DB, no real I/O.
6. **The simulation must be safe** for the in-memory model: a timer drives progress, and a job is never mutated after it reaches a terminal state (`completed` / `failed`).

---

## 1. Project structure (layered — maps to the bonus "clear separation")

```
src/
  index.ts                 # entry point: build app via createApp(), app.listen(PORT) — bootstrap only
  app.ts                   # createApp(): wires middleware + routes, returns express app (NO listen — imported by tests)
  config.ts                # env-driven config (durations, page sizes) with defaults
  domain/
    types.ts               # core domain types: VideoJob, JobStatus, Operation, results
    errors.ts              # AppError + typed subclasses (ValidationError, NotFoundError...)
  validation/
    schemas.ts             # Zod schemas: createJobBody, jobIdParam, listJobsQuery
    validate.ts            # generic validate(schema, 'body'|'params'|'query') middleware
  repository/
    jobRepository.ts       # JobRepository interface + InMemoryJobRepository (Map)
  service/
    jobService.ts          # create/get/list orchestration, owns the repository
    processor.ts           # async simulation: progress ticks + result generation + failures
    resultGenerator.ts     # per-operation normalized result builders
  http/
    routes.ts              # wires endpoints -> controllers
    controllers.ts         # thin: parse validated input -> call service -> map -> respond
    mappers.ts             # VideoJob -> response DTOs (per status)
    errorMiddleware.ts     # central error handler -> uniform error shape + status code
test/
  health.test.ts
  createJob.test.ts
  getJob.test.ts
  listJobs.test.ts
  lifecycle.test.ts        # pending->processing->completed and ->failed over time
  validation.test.ts
  resultGenerator.test.ts
```

---

## 2. Domain model (`domain/types.ts`)

```ts
export type Operation = "metadata" | "thumbnail" | "validation" | "preview";
export const OPERATIONS: readonly Operation[] = [
  "metadata",
  "thumbnail",
  "validation",
  "preview",
];

export type JobStatus = "pending" | "processing" | "completed" | "failed";

export type Quality = "sd" | "hd" | "full_hd";

export interface JobOptions {
  thumbnailSecond?: number; // positive, used by 'thumbnail'
  quality?: Quality; // used by 'thumbnail'
  // unknown keys are ignored, never rejected (see §6)
}

// --- per-operation normalized results (discriminated by operation) ---
export interface MetadataResult {
  durationSeconds: number;
  format: string;
  width: number;
  height: number;
  estimatedSizeMb: number;
}
export interface ThumbnailResult {
  thumbnailUrl: string;
  sourceVideoUrl: string;
  thumbnailSecond: number;
}
export interface ValidationResult {
  isValid: boolean;
  checks: Array<{ name: string; status: "passed" | "failed" }>;
}
export interface PreviewResult {
  previewUrl: string;
  durationSeconds: number;
}
export type JobResult =
  | MetadataResult
  | ThumbnailResult
  | ValidationResult
  | PreviewResult;

export interface JobError {
  code: string;
  message: string;
}

// --- internal job entity (NEVER returned directly) ---
export interface VideoJob {
  id: string; // "job_xxxxxxxxxxxx"
  videoUrl: string;
  operation: Operation;
  options: JobOptions;
  status: JobStatus;
  progress: number; // 0..100
  result?: JobResult; // set only when completed
  error?: JobError; // set only when failed
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
}
```

---

## 3. The async simulation (`service/processor.ts`) — **this is the core, 16% of the grade**

Deterministic, timer-driven, and safe. Config values come from `config.ts` (env override + defaults):

| Config                                 | Env var            | Default             |
| -------------------------------------- | ------------------ | ------------------- |
| Step interval                          | `STEP_INTERVAL_MS` | `700`               |
| Steps to completion                    | `PROGRESS_STEPS`   | `5` (→ ~3.5s total) |
| Pending delay before processing starts | `PENDING_DELAY_MS` | `300`               |

**Lifecycle, step by step:**

1. `createJob()` stores the job as `pending`, `progress: 0`, then returns immediately (HTTP responds with `pending`). It schedules processing via `setTimeout(PENDING_DELAY_MS)` — **do not** `await` it.
2. When processing starts: set `status: 'processing'`, then a `setInterval(STEP_INTERVAL_MS)` advances `progress` by `100 / PROGRESS_STEPS` each tick. Round to an integer; clamp at 100.
3. On the tick that reaches 100: clear the interval, run failure check (§3.1). If it passes → `status: 'completed'`, attach `result` from the generator. If it fails → `status: 'failed'`, attach `error`.
4. Every mutation updates `updatedAt`. **Once terminal, the job is frozen** — guard every timer callback with `if (job.status === 'completed' || job.status === 'failed') return;` to avoid races.
5. On `completed`/`failed`, `progress` keeps the value it had: `100` for completed, the progress-at-failure for failed.

### 3.1 Deterministic failure injection (so tests are reliable)

A job fails **for a reason**, decided up-front and re-checked at completion. Order of checks:

1. **Unsupported extension** — if the URL path ends with an extension and it is **not** in
   `['.mp4', '.mov', '.webm', '.mkv', '.avi', '.m4v']` → fail with
   `{ code: 'UNSUPPORTED_FORMAT', message: 'Video format is not supported' }`.
   (URLs with no file extension are allowed — they pass.)
2. **Magic failure token (for testing)** — if the URL contains the substring `cause-failure` →
   fail with `{ code: 'PROCESSING_FAILED', message: 'Simulated processing failure' }`.
3. **Optional random failure** — only if `FAILURE_RATE` env > 0 (default `0`, so tests are stable).
   When enabled, use a seeded/index-based check, never `Math.random()` in a way that breaks test determinism.

> Note: unsupported extension is a **processing-time failure**, NOT a request-validation error.
> Creation still returns `201 pending`; the job then transitions to `failed`. This demonstrates the
> full `failed` lifecycle and is the intended "deliberately messy" handling.

---

## 4. Result generators (`service/resultGenerator.ts`)

One pure function per operation. Values are simulated but internally consistent (e.g. thumbnail echoes the requested second).

```ts
metadata  -> { durationSeconds: 124, format: <ext or 'mp4'>, width: 1920, height: 1080, estimatedSizeMb: 48 }
thumbnail -> { thumbnailUrl: `https://cdn.example.com/thumbnails/${jobId}.jpg`,
               sourceVideoUrl: videoUrl,
               thumbnailSecond: options.thumbnailSecond ?? 1 }
validation-> { isValid: true, checks: [{ name: 'url_format', status: 'passed' },
                                       { name: 'extension_supported', status: 'passed' }] }
preview   -> { previewUrl: `https://cdn.example.com/previews/${jobId}.mp4`, durationSeconds: 10 }
```

Use a `Record<Operation, (job: VideoJob) => JobResult>` map so adding an operation is one entry and the compiler enforces exhaustiveness.

---

## 5. Endpoints (exact contracts)

### 5.1 `GET /health`

- **200** → `{ "status": "ok" }`

### 5.2 `POST /api/video-jobs`

Request body:

```json
{
  "videoUrl": "https://example.com/videos/sample.mp4",
  "operation": "thumbnail",
  "options": { "thumbnailSecond": 5, "quality": "hd" }
}
```

- **201 Created** →

```json
{
  "jobId": "job_abc123def456",
  "status": "pending",
  "operation": "thumbnail",
  "createdAt": "2026-06-29T10:00:00.000Z"
}
```

- **400** on validation failure (see §7).

### 5.3 `GET /api/video-jobs/:jobId`

- **200** — shape depends on status (see §8 DTOs).
- **404** if the id is unknown → `JOB_NOT_FOUND`.
- A **failed** job returns **200** (the resource exists) with `status: "failed"` and an `error` field — it is NOT a 404 and NOT a 500.

### 5.4 `GET /api/video-jobs`

Query: `?status=&operation=&page=&perPage=` (all optional).

- Filter by `status` and/or `operation` if provided.
- Sort by `createdAt` descending (newest first) for stable output.
- **200** →

```json
{
  "items": [
    {
      "jobId": "...",
      "status": "completed",
      "operation": "thumbnail",
      "progress": 100,
      "createdAt": "..."
    }
  ],
  "pagination": { "page": 1, "perPage": 10, "totalResults": 1 }
}
```

- **400** on invalid query params.

---

## 6. Defensive data handling (8% — handle each explicitly)

| Case                                                                       | Behavior                                                                |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `options` missing entirely                                                 | Treat as `{}`. Never throw.                                             |
| Options irrelevant to the operation (e.g. `thumbnailSecond` on `metadata`) | **Ignore** them, don't reject.                                          |
| `videoUrl` not http/https                                                  | Reject at validation → `VALIDATION_ERROR`.                              |
| Unsupported extension (`.txt`, `.exe`...)                                  | Accept request; job **fails during processing** → `UNSUPPORTED_FORMAT`. |
| Unknown `jobId`                                                            | `404 JOB_NOT_FOUND`.                                                    |
| Polling a `failed` job                                                     | `200` with `status: "failed"` + `error`. Never expose stack.            |
| Polling mid-processing                                                     | `200` with `progress` 0–100, no `result` yet.                           |
| Unknown query/body keys                                                    | Strip them (Zod `.strip()` default) — don't reject, don't store.        |
| Result accessed before completion                                          | `result` is simply absent from the DTO until `completed`.               |

---

## 7. Validation rules (`validation/schemas.ts`)

All via Zod. Each failure → `400 VALIDATION_ERROR` with a human message (use the first Zod issue).

**Create body:**
| Field | Rule | On fail message |
|---|---|---|
| `videoUrl` | required, valid URL, protocol `http`/`https` only | `videoUrl must be a valid http or https URL` |
| `operation` | required, enum `metadata\|thumbnail\|validation\|preview` | `operation must be one of metadata, thumbnail, validation, preview` |
| `options` | optional object | — |
| `options.thumbnailSecond` | optional, number, `> 0` | `thumbnailSecond must be a positive number` |
| `options.quality` | optional, enum `sd\|hd\|full_hd` | `quality must be one of sd, hd, full_hd` |

**Route param:** `jobId` — non-empty string, matches `/^job_[a-z0-9]+$/`.

**List query** (coerce strings → numbers with `z.coerce.number()`):
| Field | Rule | Default |
|---|---|---|
| `status` | optional, enum of `JobStatus` | — |
| `operation` | optional, enum of `Operation` | — |
| `page` | optional, integer `>= 1` | `1` |
| `perPage` | optional, integer `1..50` | `10` |

> Implement validation as a generic middleware `validate(schema, source)` that replaces
> `req[source]` with the parsed value, so controllers receive already-typed, trusted input.

---

## 8. Response DTOs & mapping (`http/mappers.ts`) — 10% normalization

The mapper takes a `VideoJob` and returns a status-specific object. **Never** include `videoUrl` (raw), internal timers, or anything not listed.

**pending:**

```json
{ "jobId", "status": "pending", "operation", "progress": 0, "createdAt" }
```

**processing:**

```json
{ "jobId", "status": "processing", "operation", "progress", "createdAt", "updatedAt" }
```

**completed:**

```json
{ "jobId", "status": "completed", "operation", "progress": 100, "result", "createdAt", "updatedAt" }
```

**failed:**

```json
{ "jobId", "status": "failed", "operation", "progress", "error": { "code", "message" },
  "createdAt", "updatedAt" }
```

**list item (lighter):**

```json
{ "jobId", "status", "operation", "progress", "createdAt" }
```

Implement with a `switch (job.status)` that is exhaustive (compiler-checked via a `never` default).

---

## 9. Error handling (`domain/errors.ts` + `http/errorMiddleware.ts`) — 12%

Define an `AppError` base with `code: string`, `httpStatus: number`, `message: string`. Subclasses:

| Class                      | code               | HTTP |
| -------------------------- | ------------------ | ---- |
| `ValidationError`          | `VALIDATION_ERROR` | 400  |
| `NotFoundError`            | `JOB_NOT_FOUND`    | 404  |
| `InternalError` (fallback) | `INTERNAL_ERROR`   | 500  |

Central error middleware (registered last):

1. If `err instanceof ZodError` → convert to `ValidationError` (first issue message).
2. If `err instanceof AppError` → respond `err.httpStatus` with `{ error: { code, message } }`.
3. Otherwise → log the real error server-side, respond **500** `{ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' } }`. **Never** send `err.message`/`err.stack`.

Controllers are wrapped in an async error catcher so rejected promises reach the middleware.

---

## 10. Job ID & timestamps

- ID: `'job_' + crypto.randomBytes(6).toString('hex')` → e.g. `job_a1b2c3d4e5f6`.
- All timestamps: `new Date().toISOString()`.

---

## 11. Tests (Jest + Supertest) — every endpoint ≥ 1 integration test

Use **fake timers** (`jest.useFakeTimers()`) to advance the simulation deterministically — do NOT rely on real `setTimeout` waits.

Required cases:

- `health` → 200 `{status:'ok'}`.
- create: valid → 201 pending; missing `videoUrl` → 400; non-http URL → 400; bad `operation` → 400; `thumbnailSecond: -1` → 400; bad `quality` → 400.
- lifecycle: create → advance timers → assert `processing` with growing progress → advance → `completed` with correct `result` shape per operation.
- failure: `videoUrl` with `.txt` → advance → `failed` + `UNSUPPORTED_FORMAT`; URL with `cause-failure` → `failed` + `PROCESSING_FAILED`.
- get: unknown id → 404 `JOB_NOT_FOUND`.
- list: filter by `status` + `operation`; pagination (`page`/`perPage`) and `totalResults` correct; invalid `perPage: 99` → 400.
- mapper/resultGenerator: unit tests asserting exact normalized shapes and that `videoUrl` is never leaked.

---

## 12. Deliverables

- **Runnable repo:** `npm install` then `npm run dev` (ts-node-dev / tsx). Also `npm run build`, `npm start`, `npm test`, `npm run lint`.
- **README.md:** setup, all 4 endpoints with curl examples, architecture & layer decisions, tradeoffs, and a **Production notes** section covering: replace Map → Postgres + Redis; simulation → BullMQ worker pool; object storage → S3; plus **observability** (structured logs + correlation id), **retries**, and **cleanup policy** for old jobs.
- **AI_NOTES.md:** tools used; 2–3 actual prompts you wrote + how you refined one; one time the AI was wrong/insecure/suboptimal and how you caught it; one suggestion you overrode and why.

## 13. Optional bonus (do only if time remains, in this order)

1. `POST /api/video-jobs/:jobId/retry` — re-runs a `failed` job (resets to pending, clears error).
2. `DELETE /api/video-jobs/:jobId` — `204`, or `404` if unknown.
3. Structured logging + per-request correlation id (`x-request-id`).
4. Dockerfile + rate limiting + OpenAPI.

---

## 14. Build order (give the agent these tasks in sequence)

1. Scaffold: `package.json`, `tsconfig` (strict), eslint, jest config, folder skeleton, `app.ts`/`index.ts`, `GET /health`.
2. `domain/types.ts` + `domain/errors.ts` + `config.ts`.
3. `validation/schemas.ts` + `validate.ts` middleware.
4. `repository/jobRepository.ts` (interface + in-memory Map).
5. `service/resultGenerator.ts` → `service/processor.ts` → `service/jobService.ts`.
6. `http/mappers.ts` → `controllers.ts` → `routes.ts` → `errorMiddleware.ts`; wire into `app.ts`.
7. Tests for every file in §11; make the suite green (`npm test`) and lint clean.
8. README.md + AI_NOTES.md.

---

## 15. Acceptance checklist (definition of done)

- [ ] `npm install && npm run dev` boots; all 4 endpoints respond per §5.
- [ ] `npm run build` compiles with **zero** TS errors in strict mode; no `any`.
- [ ] A job visibly transitions pending → processing → completed over time.
- [ ] At least one path produces a `failed` job with the uniform error shape.
- [ ] Every error response matches `{ error: { code, message } }`; no stack traces leak.
- [ ] List filtering + pagination return correct `totalResults`.
- [ ] `npm test` green; every endpoint has an integration test.
- [ ] README + AI_NOTES present and complete.
