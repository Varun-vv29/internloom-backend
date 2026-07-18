# AI Usage Log — InternLoom Backend

## Overview

This project was developed with AI assistance (Antigravity/Claude) as a pair programming partner during a 4-hour backend hackathon. Below is a transparent log of how AI was used.

## How AI Was Used

### 1. Architecture & Planning
- **What**: AI helped extract requirements from the problem statement, categorize them by module, and propose a technology stack with justifications.
- **Human Decision**: Final tech stack selection (Node.js + Express + SQLite/Prisma) was approved by the developer.

### 2. Database Schema Design
- **What**: AI designed the Prisma schema with all models, relationships, indexes, and constraints.
- **Human Decision**: Schema was reviewed and approved before migration.

### 3. Code Generation
- **What**: AI generated the modular codebase following routes → controller → service → validator architecture.
- **Human Decision**: All code was reviewed, tested, and verified by developer before acceptance.

### 4. Matching Algorithm
- **What**: AI designed the weighted scoring algorithm with the formula, component weights, and explainable score breakdowns.
- **Human Decision**: Weights and scoring logic were discussed and approved.

### 5. Test Suite
- **What**: AI generated 40 integration tests covering all modules, edge cases, and error scenarios.
- **Human Decision**: Tests were run and all 40 passed, confirming correctness.

### 6. Bug Fixing
- **What**: AI identified and fixed 3 test failures:
  - Prisma `select`/`include` conflict in nested queries
  - Express route ordering issue (`/bulk/status` vs `/:id`)
  - Test assertion mismatch for validation-layer rejections
- **Human Verification**: Fixes were applied and re-tested to confirm all 40 tests pass.

### 7. Documentation
- **What**: AI generated README.md, DESIGN.md (with diagrams, state machines, algorithm docs), and this AI usage log.

## Tools Used
- **Antigravity (Claude-based)**: Architecture, code generation, debugging, documentation
- **Prisma CLI**: Database migrations and client generation
- **Jest + Supertest**: Automated test execution

## Human Contributions
- Requirements analysis and prioritization
- Technology stack approval
- Code review and acceptance
- Manual API testing and verification
- Final submission preparation
