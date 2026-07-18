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

The API will be available at `http://localhost:3000`.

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
| POST | `/api/auth/verify-otp` | ❌ | Verify email with OTP |
| POST | `/api/auth/refresh-token` | ❌ | Refresh access token |
| POST | `/api/auth/logout` | ✅ | Invalidate refresh token |
| GET | `/api/auth/me` | ✅ | Get current user profile |

### Students
| Method | Endpoint | Auth | Role | Description |
|--------|----------|------|------|-------------|
| GET | `/api/students/me` | ✅ | Student | Get own profile |
| PUT | `/api/students/me` | ✅ | Student | Update own profile |
| DELETE | `/api/students/me` | ✅ | Student | Delete profile |
| GET | `/api/students` | ✅ | Any | List students (filter by skills, location, CGPA) |
| GET | `/api/students/:id` | ✅ | Any | Get student by ID |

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
| GET | `/api/dashboard/stats` | ✅ | Aggregate platform statistics |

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

**40 tests** covering authentication, authorization, job lifecycle state machine, application workflows, matching engine, notifications, and error handling.

## 🔧 Tech Stack

- **Runtime**: Node.js
- **Framework**: Express.js
- **Database**: SQLite (via Prisma ORM — zero setup)
- **Auth**: JWT + bcrypt
- **Validation**: Joi
- **Testing**: Jest + Supertest
- **Logging**: Winston + Morgan
- **Security**: Helmet, CORS, Rate Limiting

## 📝 License

MIT
