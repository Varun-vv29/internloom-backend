# InternLoom — Design Document

## 1. Architecture Overview

InternLoom follows a **layered modular architecture** with clear separation of concerns:

```
Request → Routes → Middleware → Controller → Service → Prisma ORM → Database
```

### Layer Responsibilities

| Layer | Responsibility |
|-------|---------------|
| **Routes** | HTTP method + path mapping, middleware chaining |
| **Middleware** | Auth, validation, rate limiting, error handling |
| **Controller** | Request/response handling, delegates to service |
| **Service** | Business logic, state machines, transactions |
| **Prisma ORM** | Database queries, migrations, type safety |
| **Utils** | Shared utilities (ApiError, ApiResponse, constants) |

### Why This Architecture?
- **Testability**: Services can be unit-tested independently of HTTP
- **Maintainability**: Each module is self-contained with its own routes/controller/service/validator
- **Scalability**: Add new modules without touching existing code

---

## 2. Database Design

### Entity-Relationship Diagram

```mermaid
erDiagram
    User ||--o| Student : has
    User ||--o| Company : has
    User ||--o{ Notification : receives
    User ||--o{ AuditLog : generates
    Company ||--o{ Job : posts
    Student ||--o{ Application : submits
    Job ||--o{ Application : receives

    User {
        uuid id PK
        string email UK
        string password
        enum role
        boolean isVerified
        string otpCode
        datetime otpExpiresAt
        string refreshToken
    }

    Student {
        uuid id PK
        uuid userId FK UK
        string name
        string college
        string branch
        int graduationYear
        float cgpa
        json skills
        string resumeUrl
        string bio
        string location
        json preferences
    }

    Company {
        uuid id PK
        uuid userId FK UK
        string name
        string industry
        string website
        string location
        string description
        enum size
    }

    Job {
        uuid id PK
        uuid companyId FK
        string title
        string description
        json skillsRequired
        enum experienceLevel
        string location
        boolean isRemote
        float stipend
        datetime deadline
        int maxApplicants
        int currentApplicants
        enum status
    }

    Application {
        uuid id PK
        uuid studentId FK
        uuid jobId FK
        enum status
        string coverLetter
        datetime appliedAt
    }

    Notification {
        uuid id PK
        uuid userId FK
        enum type
        string title
        string message
        json metadata
        boolean isRead
    }

    AuditLog {
        uuid id PK
        uuid userId FK
        enum action
        string entity
        string entityId
        json before
        json after
        string ipAddress
    }
```

### Design Decisions

1. **UUIDs as primary keys**: Prevents enumeration attacks, safe for distributed systems
2. **JSON fields for skills/preferences**: Flexible schema for arrays without join tables (SQLite-compatible)
3. **Unique constraint [studentId, jobId]**: Database-enforced duplicate application prevention
4. **currentApplicants counter**: Denormalized for performance (avoid COUNT queries on every applicant check)
5. **Audit log**: Immutable append-only table for compliance tracking

### Indexes

- `User.email` — Login lookups
- `Job.status` — Filter active jobs (most common query)
- `Job.companyId` — Company's job list
- `Application.[studentId, jobId]` — Unique constraint + fast lookups
- `Notification.[userId, isRead, createdAt]` — Filtered notification queries

---

## 3. Job Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> DRAFT : Create
    DRAFT --> ACTIVE : Publish
    ACTIVE --> CLOSED : Close / Auto-close
    DRAFT --> CLOSED : ❌ BLOCKED
    CLOSED --> ACTIVE : ❌ BLOCKED
    CLOSED --> DRAFT : ❌ BLOCKED
```

**Auto-close triggers:**
- Deadline expires (checked at application time)
- Max applicants reached (atomic check in transaction)

---

## 4. Application Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> SUBMITTED : Student applies
    SUBMITTED --> UNDER_REVIEW : Company reviews
    SUBMITTED --> REJECTED : Company rejects
    UNDER_REVIEW --> SHORTLISTED : Company shortlists
    UNDER_REVIEW --> REJECTED : Company rejects
    SHORTLISTED --> ACCEPTED : Company accepts
    SHORTLISTED --> REJECTED : Company rejects
    SUBMITTED --> WITHDRAWN : Student withdraws
    UNDER_REVIEW --> WITHDRAWN : Student withdraws
    SHORTLISTED --> WITHDRAWN : Student withdraws
```

**Withdrawal side effects:**
- `currentApplicants` decremented atomically (transaction)
- If job was closed due to max applicants → automatically reopened

---

## 5. Matching Algorithm

### Formula

```
Score = (0.40 × S_skills) + (0.15 × S_location) + (0.15 × S_experience)
      + (0.15 × S_preferences) + (0.15 × S_cgpa)
```

### Component Scoring

| Component | Weight | Method |
|-----------|--------|--------|
| **Skills** | 40% | Recall: `|matched| / |required|` (Jaccard-like) |
| **Location** | 15% | Exact match = 1.0, remote = 1.0, preferred = 0.8 |
| **Experience** | 15% | Graduation year vs. expected range for level |
| **Preferences** | 15% | Stipend threshold + remote preference match |
| **CGPA** | 15% | Normalized: `min(cgpa/10, 1.0)` |

### Why These Weights?
- **Skills at 40%**: The problem statement says skills are the "core matching field"
- **Location/Experience/Preferences equally weighted at 15%**: Important but secondary
- **CGPA at 15%**: Relevant but shouldn't dominate (some great developers have lower GPAs)

### Explainability
Every match result includes a `scoreBreakdown` with per-component scores, matched skills, and missing skills.

---

## 6. Concurrency Safety

### Problem
Multiple students applying simultaneously could corrupt `currentApplicants` count.

### Solution
All applicant count modifications use **Prisma transactions** with atomic `increment`/`decrement` operations:

```javascript
await prisma.$transaction(async (tx) => {
  // Check, create application, and increment — all atomic
  const updatedJob = await tx.job.update({
    where: { id: jobId },
    data: { currentApplicants: { increment: 1 } }
  });
});
```

---

## 7. Security Measures

- **bcrypt** (12 rounds) for password hashing
- **JWT** access tokens (15min) + refresh tokens (7 days)
- **Helmet** for security headers
- **Rate limiting**: 100 requests/minute per IP
- **Input validation** on every endpoint (Joi)
- **Role-based authorization** middleware
- **No password/token leaks** in API responses

---

## 8. Bonus Features Implemented

| Feature | Points | Implementation |
|---------|--------|----------------|
| Rate Limiting | +10 | `express-rate-limit`, 100 req/min per IP, 429 response |
| Audit Trail | +7 | Every CRUD logged with who/what/when/before/after |
| Dashboard | +10 | Aggregate stats endpoint with counts by status |

---

## 9. Testing Strategy

**40 automated tests** covering:
- Authentication (register, login, OTP, token refresh, logout)
- Authorization (role checks, ownership validation)
- Job lifecycle (state machine transitions, blocked transitions)
- Applications (apply, withdraw, duplicate prevention, bulk updates)
- Matching engine (scoring, ranking, explainability)
- Notifications (list, mark read)
- Error handling (404, 401, validation errors)
