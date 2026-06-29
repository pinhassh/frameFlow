# AI_NOTES

How AI tooling was used while building FrameFlow, and where I had to push back on
or correct it.

## Tools used

- **Claude (Opus 4.8) via Claude Code** — primary pair-programmer for scaffolding
  the layered structure, drafting the Zod schemas / mappers / processor, and
  writing the test suite.
- **TypeScript compiler (`tsc`) + ESLint** — used as the hard ground truth after
  every AI-generated change. Strict mode and `no-explicit-any` caught problems
  the model didn't.
- **Jest + Supertest** — to verify the AI's lifecycle logic actually behaved
  deterministically under fake timers rather than just looking plausible.

## Representative prompts I wrote

1. **Scaffolding prompt (high-level, contract-first):**
   > "Build the FrameFlow Video Processing Jobs API exactly per SPEC.md. Strict
   > TypeScript, zero `any`. Follow the build order in §14: scaffold → domain →
   > validation → repository → service → http → tests → docs. Commit small after
   > each step."
   This kept the work ordered bottom-up so each layer compiled before the next
   depended on it.

2. **Processor prompt (the risky part):**
   > "Implement the timer-driven simulation: pending → processing → completed/
   > failed. It must be race-safe — never mutate a job after a terminal state.
   > Re-read the job from the repository in every timer callback and guard with
   > an `isTerminal` check. Failures are deterministic per §3.1."

3. **Test prompt (determinism):**
   > "Write Jest tests that drive the simulation with fake timers — no real
   > `setTimeout` waits. Assert progress grows over ticks and that a `.txt` URL
   > ends as `failed` with `UNSUPPORTED_FORMAT`."

### How I refined prompt #3

The first version of the lifecycle test held a reference to the job object
returned by the service (`const afterOne = service.get(id)`) and later compared
`afterOne.progress` against the current progress. Because the repository returns
the **live** object, `afterOne.progress` mutated underneath the assertion and the
test failed (`expected > 60, received 60`). I refined the instruction to
"snapshot the numeric progress value, never hold a live reference" — and used
that as a teachable signal in the README about the repository returning live
references.

## Where the AI was wrong / suboptimal, and how I caught it

- **Enum types silently widened to `string`.** The model's first cut of
  `schemas.ts` built the Zod enums from the shared `OPERATIONS` array with
  `z.enum(OPERATIONS as unknown as [string, ...string[]])`. That compiles, but
  Zod then infers the field type as `string`, not the `Operation` union — so the
  precise types would have been lost at the controller boundary and every
  downstream `switch` would have weakened. `tsc` didn't error (the cast hid it);
  I caught it by checking the inferred type of `CreateJobBody` and rewrote the
  enums as explicit string literals so the union flows through with zero casts.

- **Leaked timers in tests.** The integration tests that don't use fake timers
  scheduled real `setInterval`s in the processor, and Jest warned that "a worker
  process failed to exit gracefully." The AI's instinct was to add `afterAll`
  teardown in every test file. I overrode that: the cleaner fix is `.unref()` on
  the simulation timers in the processor itself — that's also the correct
  production behaviour (a background simulation shouldn't keep the process
  alive; the HTTP server does that), so the fix improved the real code, not just
  the tests.

## A suggestion I overrode and why

The model proposed enabling `exactOptionalPropertyTypes` in `tsconfig` "for
maximum strictness." I tried it, but it fights Zod: `.optional()` infers
`T | undefined`, which is not assignable to a domain `field?: T` property under
that flag, forcing a spray of conditional-spread workarounds at every
boundary for no real safety gain. The brief requires *strict mode* and *no
`any`* — both fully satisfied without it — so I dropped the flag and kept the
code readable. Strictness that adds friction without catching real bugs isn't
worth it.
