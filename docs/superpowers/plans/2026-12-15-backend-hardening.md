# InternLoom Backend Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the correctness, safety and privacy defects found in the 2026-12-15 code review of the InternLoom API, and add the small features the redesigned frontend needs. Independent reviewer subagents must rate the result 90/100 or higher.

**Architecture:** Keep the existing layering (routes → validate → controller → service → Prisma). Fixes land in the module that owns the behavior. Shared pieces (pagination schema, test DB bootstrap, OpenAPI document) get one small file each.

**Tech Stack:** Node.js, Express 4, Prisma 6 + SQLite, Joi, Jest + Supertest, swagger-ui-express (already a dependency).

**Spec:** The "Findings" section below (from the code review in this session). No separate spec document exists.

## Findings (the spec)

| # | Defect / need | Where |
|---|---|---|
| F1 | `npm test` wipes `prisma/dev.db` (demo accounts gone after every run) | `tests/setup.js` |
| F2 | Missing JWT secrets are not detected at boot; CORS origins hard-coded; health check does not touch the DB | `src/config/env.js`, `src/app.js` |
| F3 | `page`/`limit` query params unvalidated on most list endpoints (`limit=100000` accepted, `page` echoed back as a string) | jobs, students, companies, applications, matching routes |
| F4 | OTP from `Math.random`; no resend endpoint; unlimited guesses; no brute-force limiter on login | `auth.service.js`, `auth.routes.js` |
| F5 | `/auth/me` returns `skills`/`preferences` as JSON strings | `auth.service.js#getMe` |
| F6 | Auto-close on deadline/capacity inside `apply` is rolled back because the transaction then throws | `application.service.js#apply` |
| F7 | Withdrawing reopens a job the company closed by hand (and past-deadline jobs) | `application.service.js#withdraw` |
| F8 | Students can apply to soft-deleted jobs; expired jobs still listed as ACTIVE; no sweep closes them | `application.service.js`, `job.service.js` |
| F9 | Company can lower `maxApplicants` below `currentApplicants` | `job.service.js#update` |
| F10 | Closing a job does not notify its applicants (`JOB_CLOSED` type exists, unused) | `job.service.js#updateStatus` |
| F11 | Soft-delete inconsistent: company delete is a hard delete; deleted students/companies/jobs still appear in lists, by-id lookups and matching | student, company, matching services |
| F12 | Student list with `skills` filter paginates before filtering, so `total` and pages are wrong | `student.service.js#list` |
| F13 | Any student can list and read every other student's profile | `student.routes.js` |
| F14 | Dashboard shows every user platform-wide recent applications with student names; no per-role figures | `dashboard.controller.js` |
| F15 | Malformed JSON body returns a raw parser message; Swagger is installed but never served | `errorHandler.js`, `app.js` |
| F16 | Built frontend is not served by the API, so a single-process deploy is impossible | `app.js` |

## Global Constraints

- Response envelope stays `{ success, message, data, meta? }`; paginated `meta` is `{ page, limit, total, totalPages }` with numeric values.
- Pagination: `page` integer ≥ 1 (default 1), `limit` integer 1–100 (default 20). Out of range → 400 `Validation failed`.
- Job status machine unchanged: DRAFT→ACTIVE→CLOSED. The one system-only exception is CLOSED→ACTIVE when `closedReason === 'CAPACITY'` and the deadline has not passed.
- `closedReason` values: `MANUAL` | `CAPACITY` | `DEADLINE` (null when not closed).
- OTP: 6 digits from `crypto.randomInt(100000, 1000000)`; max 5 wrong attempts, after which the OTP is cleared and the user must request a new one.
- Auth limiter: `AUTH_RATE_LIMIT_MAX` (default 20) requests per `RATE_LIMIT_WINDOW_MS` on `/register`, `/login`, `/verify-otp`, `/resend-otp`. Both limiters are disabled when `NODE_ENV === 'test'`.
- `CORS_ORIGINS`: comma-separated list, default `http://localhost:5173,http://127.0.0.1:5173`.
- Tests run against `prisma/test.db`, never `prisma/dev.db`.
- Do not change existing endpoint paths; only add new ones.

## Review Focus

1. A test run leaves the dev database untouched. Expect the seeded user count before and after `npm test` to be equal. (Task 1)
2. Two students apply to the last open seat of a job. Expect exactly one success, the job CLOSED with `closedReason=CAPACITY`, and the closure to persist. (Task 4)
3. A company closes a job by hand, then an applicant withdraws. Expect the job to stay CLOSED. (Task 4)
4. A soft-deleted company or student logs in or shows up in lists or matches. Expect 401 at login and absence from lists/matches. (Task 5)
5. A student calls `GET /api/students`. Expect 403. (Task 5)

---

### Task 1: Isolated test database + config validation

**Files:**
- Create: `tests/globalSetup.js`, `tests/env.js`
- Modify: `package.json` (jest config), `tests/setup.js`, `src/config/env.js`, `src/app.js`, `.env.example`, `.gitignore`
- Test: `tests/platform.test.js`

**Interfaces:**
- Produces: `env.corsOrigins: string[]`, `env.rateLimit.authMax: number`, `env.isTest: boolean`; `validateEnv(envObj) -> void` (throws `Error` listing missing keys) exported from `src/config/env.js`.

- [ ] Step 1: `tests/env.js` (jest `setupFiles`) sets `NODE_ENV=test`, `DATABASE_URL=file:./test.db`, and test JWT secrets. `tests/globalSetup.js` runs `npx prisma db push --force-reset --skip-generate` with that URL.
- [ ] Step 2: Write `tests/platform.test.js`:
  - `GET /api/health` → 200, `data.database === 'up'`.
  - `validateEnv({ jwt: { secret: undefined, refreshSecret: 'x' } })` throws `/JWT_SECRET/`.
  - Request with `Origin: http://evil.test` gets no `access-control-allow-origin` header; `Origin: http://localhost:5173` gets it echoed.
- [ ] Step 3: Run `npx jest tests/platform.test.js`. Expected: FAIL (no `database` field, no `validateEnv`).
- [ ] Step 4: Implement `validateEnv` (called from `server.js` before listen), `CORS_ORIGINS` parsing, and `/api/health` doing `prisma.$queryRaw\`SELECT 1\`` (503 with `database: 'down'` on failure). Add `prisma/test.db*` to `.gitignore`, new keys to `.env.example`.
- [ ] Step 5: Run `npm test`. Expected: all suites pass. Record the `prisma/dev.db` user count before and after; they must be equal.

### Task 2: Shared pagination validation

**Files:**
- Create: `src/utils/pagination.js`
- Modify: routes of job, student, company, application, matching; `src/utils/ApiResponse.js`
- Test: `tests/platform.test.js`

**Interfaces:**
- Produces: `paginationQuery` (Joi keys object `{ page, limit }`), `listQuery(extraKeys) -> Joi.ObjectSchema` (pagination + extra keys, unknown keys stripped).

- [ ] Step 1: Tests:
  - `GET /api/jobs?limit=1000` → 400.
  - `GET /api/jobs?page=abc` → 400.
  - `GET /api/jobs?page=1&limit=5` → `meta` equals `{ page: 1, limit: 5, total: <n>, totalPages: <ceil> }` with numeric values.
  - `GET /api/matching/jobs?limit=0` (student) → 400.
- [ ] Step 2: Run them. Expected: FAIL.
- [ ] Step 3: Add `validate(listQuery({...}), 'query')` to every list route. Job list extras: `status`, `location`, `isRemote` (boolean), `experienceLevel`, `minStipend` (number ≥0), `search` (≤100 chars). Student list extras: `skills`, `location`, `minCgpa`, `college`, `branch`. Company list extras: `industry`, `location`, `size`. Application lists extras: `status`. Services read numbers directly; drop `parseInt` calls. Job `search` matches title OR description.
- [ ] Step 4: Run `npm test`. Expected: PASS.

### Task 3: Auth hardening

**Files:**
- Modify: `src/modules/auth/{auth.service,auth.routes,auth.controller,auth.validator}.js`, `src/middleware/rateLimiter.js`, `prisma/schema.prisma` (+ migration `add_otp_attempts_closed_reason` shared with Task 4)
- Test: `tests/auth.test.js`

**Interfaces:**
- Produces: `POST /api/auth/resend-otp { email }` → 200 `{ data: { otp } }` (dev/test only echo, same as register); `authLimiter` export from `rateLimiter.js`; `User.otpAttempts Int @default(0)`.

- [ ] Step 1: Tests:
  - resend-otp for an unverified user returns a 6-digit `otp` different from the old one, and the old one is rejected.
  - resend-otp for a verified user → 400 `Email is already verified`.
  - 5 wrong OTPs, then the right one → 400 `/request a new one/`.
  - `GET /api/auth/me` (student) → `Array.isArray(data.student.skills)` and `typeof data.student.preferences === 'object'`.
  - Login for a soft-deleted user → 401.
- [ ] Step 2: Run. Expected: FAIL.
- [ ] Step 3: Implement. `generateOtp` uses `crypto.randomInt`. `verifyOtp` increments `otpAttempts` on a miss and clears the OTP at 5. The OTP is returned in the response only when `!env.isProduction`. `getMe` parses JSON fields. `authLimiter` is applied to the four public auth routes.
- [ ] Step 4: Run `npm test`. Expected: PASS.

### Task 4: Job lifecycle correctness

**Files:**
- Modify: `prisma/schema.prisma` (`Job.closedReason String?`), `src/modules/job/job.service.js`, `src/modules/application/application.service.js`, `src/server.js`, `src/utils/constants.js`
- Test: `tests/lifecycle.test.js`

**Interfaces:**
- Produces: `CLOSED_REASON = { MANUAL, CAPACITY, DEADLINE }` in constants; `jobService.closeExpiredJobs() -> Promise<number>` (count closed); `notifyApplicantsJobClosed(job)` internal.

- [ ] Step 1: Tests (seed via prisma directly):
  - Job with `maxApplicants: 1`: first apply → 201; job is CLOSED with `closedReason 'CAPACITY'`. A second student's apply → 400 and the job is still CLOSED.
  - Job whose `deadline` is in the past and status ACTIVE: apply → 400 `/expired/`, and afterwards the DB shows CLOSED with `closedReason 'DEADLINE'` (F6).
  - Company closes job manually (`closedReason 'MANUAL'`), applicant withdraws → job stays CLOSED (F7).
  - CAPACITY-closed job, applicant withdraws → job ACTIVE and `closedReason` null.
  - Apply to soft-deleted job → 404 (F8).
  - `GET /api/jobs` does not return an ACTIVE job whose deadline passed; `closeExpiredJobs()` returns ≥1 and the job becomes CLOSED/DEADLINE.
  - PUT job with `maxApplicants` below `currentApplicants` → 400 (F9).
  - Manual close → each non-withdrawn applicant gets a `JOB_CLOSED` notification (F10).
- [ ] Step 2: Run `npx jest tests/lifecycle.test.js`. Expected: FAIL.
- [ ] Step 3: Implement. In `apply`, decide closure inside the transaction but return a `{ rejected: reason }` result instead of throwing. Commit the close, then throw outside. Both the server interval and boot call `closeExpiredJobs`.
- [ ] Step 4: Run `npm test`. Expected: PASS.

### Task 5: Soft-delete consistency and privacy

**Files:**
- Modify: `src/modules/student/{student.service,student.routes}.js`, `src/modules/company/company.service.js`, `src/modules/matching/{matching.service,matching.routes}.js`, `src/modules/auth/auth.service.js`
- Test: `tests/privacy.test.js`

**Interfaces:**
- Consumes: `listQuery` (Task 2).

- [ ] Step 1: Tests:
  - Student `GET /api/students` → 403; company → 200.
  - Student `GET /api/students/:otherId` → 403; `GET /api/students/:ownId` → 200.
  - Company `DELETE /api/companies/me` → 200, after which the user row still exists with `deletedAt` set, login → 401, and `GET /api/companies` excludes it.
  - Soft-deleted student is absent from `GET /api/matching/candidates/:jobId`.
  - `GET /api/students?skills=python&limit=1` → `meta.total` equals the number of matching students, not the page size (F12).
- [ ] Step 2: Run. Expected: FAIL.
- [ ] Step 3: Implement. Add `deletedAt: null` filters everywhere a profile or job is read. Company remove soft-deletes the user, the company and its DRAFT/ACTIVE jobs (setting ACTIVE ones to CLOSED/MANUAL). Matching considers only `deletedAt: null` students and ACTIVE, non-expired, non-deleted jobs. Student list filters by skills before slicing.
- [ ] Step 4: Run `npm test`. Expected: PASS.

### Task 6: Role-aware dashboard

**Files:**
- Create: `src/modules/dashboard/dashboard.service.js`
- Modify: `src/modules/dashboard/dashboard.controller.js`
- Test: `tests/privacy.test.js`

**Interfaces:**
- Produces: `GET /api/dashboard/stats` → `data.overview` (platform counts, unchanged) plus `data.me`:
  - Student: `{ profileCompleteness, applications: { total, byStatus }, strongMatches, unreadNotifications }`, where `strongMatches` is the count of ACTIVE jobs scoring ≥ `env.matching.scoreThreshold`.
  - Company: `{ jobs: { DRAFT, ACTIVE, CLOSED }, applications: { total, byStatus }, recentApplications }`, with recent applications scoped to own jobs (max 10).
  - `data.recentApplications` is removed from the platform section.

- [ ] Step 1: Tests: as a student, `data.me.applications.total` is a number, `data.recentApplications` is undefined, and nothing in the payload contains another student's name. As a company, `data.me.recentApplications` contains only own-job applications.
- [ ] Step 2: Run. Expected: FAIL.
- [ ] Step 3: Implement the service (reuse `computeMatchScore`, `computeCompleteness`).
- [ ] Step 4: Run `npm test`. Expected: PASS.

### Task 7: Errors, API docs, single-process serving

**Files:**
- Create: `src/docs/openapi.js`
- Modify: `src/middleware/errorHandler.js`, `src/app.js`, `README.md`, `docs/DESIGN.md`
- Test: `tests/platform.test.js`

**Interfaces:**
- Produces: `GET /api/docs` (Swagger UI), `GET /api/docs.json` (OpenAPI 3.0 object). Express serves `frontend/dist` with SPA fallback for non-`/api` GETs when that folder exists.

- [ ] Step 1: Tests:
  - POST `/api/auth/login` with body `{bad json` and JSON content type → 400 `message === 'Malformed JSON in request body'`.
  - `GET /api/docs.json` → 200, `openapi` starts with `3.`, and `Object.keys(paths).length >= 30`.
  - `GET /api/nope` → 404 JSON (the SPA fallback does not swallow `/api`).
- [ ] Step 2: Run. Expected: FAIL.
- [ ] Step 3: Implement. In the error handler, `err.type === 'entity.parse.failed'` → 400. `openapi.js` is a hand-written object covering every route, with bearer auth and the shared envelope schemas. Helmet's CSP is relaxed only for `/api/docs`. Update the README endpoint tables (new endpoints, test DB note, docs URL).
- [ ] Step 4: Run `npm test`. Expected: PASS, and `node src/server.js` boots cleanly.
