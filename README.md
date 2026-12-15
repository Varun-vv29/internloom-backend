# InternLoom Backend API

A production-quality RESTful API for a tech-hiring platform connecting companies with students for internships, featuring a weighted matching engine, lifecycle-managed job listings, and concurrency-safe applications.

## 🚀 Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Set up environment variables
cp .env.example .env

# 3. Run database migration
npx prisma migrate dev --name init

# 4. Seed the database with demo data
node prisma/seed.js

# 5. Start the development server
npm run dev
```

The API will be available at `http://localhost:3000`, with interactive docs at `http://localhost:3000/api/docs` (raw OpenAPI 3 at `/api/docs.json`).

Run the frontend alongside it with `npm run dev:frontend` (http://localhost:5173). In production one process serves both: see [Deploying](#-deploying).

### Test Accounts (password: `Password123`)

| Role | Email | Name |
|------|-------|------|
| Student | alice@student.com | Alice Johnson |
| Student | bob@student.com | Bob Smith |
| Student | carol@student.com | Carol Davis |
| Company | hr@techcorp.com | TechCorp Solutions |
| Company | hr@finova.com | Finova Analytics |

## 📋 API Endpoints

### Authentication
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/register` | ❌ | Register new user (student/company) |
| POST | `/api/auth/login` | ❌ | Login, returns JWT tokens |
| POST | `/api/auth/verify-otp` | ❌ | Verify email with OTP (5 wrong tries clear the code) |
| POST | `/api/auth/resend-otp` | ❌ | Issue a new OTP |
| POST | `/api/auth/refresh-token` | ❌ | Refresh access token |
| POST | `/api/auth/logout` | ✅ | Invalidate refresh token |
| GET | `/api/auth/me` | ✅ | Get current user profile |

### Students
| Method | Endpoint | Auth | Role | Description |
|--------|----------|------|------|-------------|
| GET | `/api/students/me` | ✅ | Student | Get own profile |
| PUT | `/api/students/me` | ✅ | Student | Update own profile |
| DELETE | `/api/students/me` | ✅ | Student | Delete profile |
| GET | `/api/students` | ✅ | Company, Admin | List students (filter by skills, location, CGPA) |
| GET | `/api/students/:id` | ✅ | Any (students: own only) | Get student by ID |

### Companies
| Method | Endpoint | Auth | Role | Description |
|--------|----------|------|------|-------------|
| GET | `/api/companies/me` | ✅ | Company | Get own profile |
| PUT | `/api/companies/me` | ✅ | Company | Update own profile |
| DELETE | `/api/companies/me` | ✅ | Company | Delete profile |
| GET | `/api/companies` | ✅ | Any | List companies |
| GET | `/api/companies/:id` | ✅ | Any | Get company by ID |

### Jobs
| Method | Endpoint | Auth | Role | Description |
|--------|----------|------|------|-------------|
| POST | `/api/jobs` | ✅ | Company | Create job listing |
| GET | `/api/jobs` | ✅ | Any | List active jobs |
| GET | `/api/jobs/:id` | ✅ | Any | Get job details |
| GET | `/api/jobs/my-jobs` | ✅ | Company | List own jobs (all statuses) |
| PUT | `/api/jobs/:id` | ✅ | Company | Update job details |
| PATCH | `/api/jobs/:id/status` | ✅ | Company | Update job status (state machine) |
| DELETE | `/api/jobs/:id` | ✅ | Company | Delete job (draft only) |

### Matching Engine
| Method | Endpoint | Auth | Role | Description |
|--------|----------|------|------|-------------|
| GET | `/api/matching/jobs` | ✅ | Student | Get matched jobs with scores |
| GET | `/api/matching/candidates/:jobId` | ✅ | Company | Get matched candidates for a job |

### Applications
| Method | Endpoint | Auth | Role | Description |
|--------|----------|------|------|-------------|
| POST | `/api/applications/jobs/:jobId/apply` | ✅ | Student | Apply to a job |
| GET | `/api/applications/my-applications` | ✅ | Student | List own applications |
| PATCH | `/api/applications/:id/withdraw` | ✅ | Student | Withdraw application |
| GET | `/api/applications/jobs/:jobId` | ✅ | Company | List applications for a job |
| PATCH | `/api/applications/:id/status` | ✅ | Company | Update application status |
| PATCH | `/api/applications/bulk/status` | ✅ | Company | Bulk update statuses |
| GET | `/api/applications/:id` | ✅ | Any | Get application details |

### Notifications
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/notifications` | ✅ | List notifications (filter, paginate) |
| PATCH | `/api/notifications/:id/read` | ✅ | Mark as read |
| PATCH | `/api/notifications/bulk/read` | ✅ | Bulk mark as read |
| PATCH | `/api/notifications/read-all` | ✅ | Mark all as read |

### Dashboard (Bonus)
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/dashboard/stats` | ✅ | Platform overview plus figures for the caller (`me`) |

### Health Check
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/health` | ❌ | API health status |

## 🏗️ Architecture

```
src/
├── config/          # Database, environment config
├── middleware/       # Auth, validation, rate limit, error handling, audit
├── modules/         # Feature modules (routes → controller → service)
│   ├── auth/
│   ├── student/
│   ├── company/
│   ├── job/
│   ├── matching/
│   ├── application/
│   ├── notification/
│   └── dashboard/
└── utils/           # ApiError, ApiResponse, constants, logger
```

## 🧪 Testing

```bash
# Run all tests
npm test

# Run with verbose output
npm run test:verbose
```

Tests run against a separate database, `prisma/test.db` (migrated automatically), so `npm test` never touches your dev data.

They cover authentication and OTP lockout, authorization and privacy, the job lifecycle state machine (including capacity/deadline/manual closure rules), application workflows, matching, notifications, the role-aware dashboard, pagination validation and error handling.

### Lifecycle rules worth knowing
- A job closes itself when its last seat is taken (`closedReason: CAPACITY`) or its deadline passes (`DEADLINE`, swept hourly and on apply). A company close is `MANUAL`.
- Only a `CAPACITY` closure reopens, when an applicant withdraws before the deadline.
- Closing a job notifies every applicant still in the running.
- Deleting a student or company is a soft delete: the account can no longer sign in, and its tokens stop working immediately. A deleted student's open applications are withdrawn (freeing their seats); a deleted company's live roles close and applicants are notified.
- Verification codes are emailed when `SMTP_URL` is set. Without it, codes are returned in the API response while `EXPOSE_OTP` is on (the default outside production when no `SMTP_URL` is set; the server logs a warning at boot).
- Accounts must verify their email before signing in (`403`, `code: EMAIL_NOT_VERIFIED`). Five wrong codes clear the current one, counted atomically.
- Draft roles are visible only to the company that owns them. Malformed ids return `400`.

## 🚢 Deploying

One container serves the API and the built frontend on the same origin, so no CORS setup is needed. SQLite lives on a volume at `/data`.

```bash
docker build -t internloom .
docker run -d -p 3000:3000 -v internloom-data:/data \
  -e JWT_SECRET=$(openssl rand -hex 32) \
  -e JWT_REFRESH_SECRET=$(openssl rand -hex 32) \
  -e SMTP_URL='smtps://USER:PASSWORD@smtp.example.com:465' \
  -e MAIL_FROM='InternLoom <you@example.com>' \
  -e TRUST_PROXY=1 \
  internloom
```

On boot the container applies pending migrations, then starts the server. Docker's health check calls `/api/health`, which also checks the database.

**Render:** the repo has a Blueprint (`render.yaml`). Open https://dashboard.render.com/blueprint/new, pick this repo and apply. It builds the Dockerfile and generates the JWT secrets. The free plan has no disk, so data resets on each restart and the demo accounts are reloaded.

**Without Docker** (Railway, a VM): build with `npm install && npm run build`, start with `npm start` (it runs `prisma migrate deploy` first), and point `DATABASE_URL` at a file on a persistent disk, e.g. `file:/data/internloom.db`. Node 20 or newer.

### Production settings

| Variable | Required | Notes |
|---|---|---|
| `NODE_ENV` | yes | `production` (set by the Dockerfile) |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | yes | Two different random strings, 32+ characters each. The server refuses to start with short or placeholder secrets. |
| `SMTP_URL` | yes, unless demo | Where verification codes are emailed from. Gmail: `smtps://you%40gmail.com:APP_PASSWORD@smtp.gmail.com:465` (needs an app password). Resend: `smtps://resend:API_KEY@smtp.resend.com:465`. SendGrid: `smtps://apikey:API_KEY@smtp.sendgrid.net:465`. |
| `MAIL_FROM` | with SMTP | A sender your provider accepts, e.g. your Gmail address or a verified domain. |
| `DATABASE_URL` | yes | Defaults to `file:/data/internloom.db` in the image. Must be on persistent storage, or data is lost on redeploy. |
| `TRUST_PROXY` | behind a proxy | `1` on Railway, Render, Fly or behind nginx, so rate limits see real client IPs. |
| `CORS_ORIGINS` | only if split | Needed only when the frontend is hosted on a different origin (build it with `VITE_API_URL`). |
| `EXPOSE_OTP` | demo only | `true` shows codes on screen instead of emailing them. Anyone can then verify any email. |
| `SEED_DEMO` | demo only | `true` loads the demo accounts above when the database has no users. It never touches a database that has users. |

The server refuses to start in production if codes could be neither emailed nor shown, since nobody could finish signing up.

**Hackathon demo without email:** set `EXPOSE_OTP=true` and `SEED_DEMO=true` instead of `SMTP_URL`. Judges can sign in with the demo accounts or register and see their code on the verify page.

## 🔧 Tech Stack

- **Runtime**: Node.js
- **Framework**: Express.js
- **Database**: SQLite (via Prisma ORM — zero setup)
- **Email**: Nodemailer over SMTP
- **Auth**: JWT + bcrypt
- **Validation**: Joi
- **Testing**: Jest + Supertest
- **Logging**: Winston + Morgan
- **Security**: Helmet, CORS, Rate Limiting

## 📝 License

MIT
