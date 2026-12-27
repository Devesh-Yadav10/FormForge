# FormForge

[Open FormForge](https://formforge-indol.vercel.app/) to register, save forms in PostgreSQL and collect responses across devices.

[Try the interactive demo](https://devesh-yadav10.github.io/FormForge/) with the sample job application. This browser-only build stores forms and responses on your device. Use sample data. Accounts, collaboration and collecting responses across devices require the hosted app or a self-hosted server. Build the demo separately with `npm run build:demo`.

A form-building platform with its own **graph workflow engine**, **rule
expression engine**, **immutable versioning**, **optimistic-locking
collaboration**, and **idempotent submissions** — built to demonstrate real
backend engineering, not just CRUD.

## Highlights

- **Visual workflow engine** — conditional logic is a directed graph (React
  Flow editor). The backend implements DFS cycle detection (with the cycle
  path), topological sort, unreachable-question and dead-end detection,
  dependency resolution, and answer-driven branch evaluation from scratch.
- **Rule expression engine** — a small language interpreter: tokenizer →
  recursive-descent parser → AST → type checker → short-circuit evaluator
  with a TRUE / FALSE / NOT EVALUATED trace.
  `(age >= 18 AND country == "India") OR (experience > 3)`
- **Immutable versioning** — publishing freezes a snapshot; submissions stay
  attached to their version. Structural diff (added/removed/changed
  questions, rules, validation) and restore-as-draft included.
- **Collaborative editing** — optimistic concurrency control via a revision
  number (stale saves get `409 REVISION_CONFLICT`, never a silent overwrite),
  presence heartbeats, collaborators.
- **Idempotent submission engine** — `Idempotency-Key` header + a database
  `UNIQUE` constraint inside the submission transaction, so client retries
  after a timeout return the original submission instead of duplicating it.
- **Execution simulator** — sample answers run through the real backend
  engines; see which questions appear, which branch was taken, why a
  question is hidden, and the full rule trace.
- **Analytics & events** — completion rate, average completion time,
  per-question drop-off, top answers, submission trends, branch usage.

## Architecture

```mermaid
flowchart LR
  UI[React editor and respondent UI] --> API[Express REST API]
  API --> E[Workflow and rule engines]
  E --> V[Graph, expression and validation logic]
  API --> R[Repository interface]
  R --> P[(PostgreSQL)]
  R --> M[In-memory development store]
```

The shared engine evaluates graph and rule behavior; storage is selected by API configuration. The separate browser-only demo does not use the hosted database.


```
apps/web          React + TypeScript + Vite (React Flow graph editor)
apps/api          Node.js + TypeScript + Express REST API
packages/engine   Custom workflow and rule engines with RE2JS pattern validation
  src/graph.ts        directed graph, cycle detection, topo sort, evaluation
  src/expression.ts   tokenizer, parser, AST, type checker, traced evaluator
  src/validation.ts   data-driven validation (required/length/range/pattern/rules)
  src/versioning.ts   immutable snapshots, structural diff, restore
  src/idempotency.ts  idempotency-key semantics (fingerprint + replay/conflict)
```

The API talks to storage through a repository interface with two
implementations: **PostgreSQL** (when `DATABASE_URL` is set — see
`apps/api/src/db/schema.sql`) and an **in-memory store** for zero-setup local
development. The frontend never re-implements conditional logic: visibility,
simulation and validation are always decided by the backend engines.

## Run locally

Use Node 24 from this directory. Run `npm ci`, `npm run build` and `npm start`. Open [FormForge](http://localhost:4000) and register. Local data disappears on restart unless you set DATABASE_URL. Set JWT_SECRET for stable sessions. The API initializes the database automatically.

For hot reload run `npm run dev` and `npm run dev:web` in separate terminals and open http://localhost:5173. Workspace dev commands read environment variables from the shell or workspace .env files.

## Deployment

1. Back up existing data and review any old demo accounts. Copy .env.example to .env in the project root. Generate two independent 64-character random hex secrets for JWT_SECRET and POSTGRES_PASSWORD. Keep .env private. Existing volumes retain their original database credentials.
2. Set CORS_ORIGIN to the HTTPS origin. Run `docker compose up --build --wait` and `docker compose ps`. Open http://127.0.0.1:5173 on the host. Nginx proxies /api internally. Compose disables demo seeding.
3. Terminate HTTPS at a trusted edge. Configure real client IP forwarding from that edge only. Nginx overwrites incoming forwarding headers so extra proxies can group clients under one rate limit. Counters are per process.
4. Verify registration, publication, submission and backup recovery on staging. Monitor 429s, 5xx responses and database capacity. Schedule backups and define retention for responses.

For single-server hosting build and run `npm start` with NODE_ENV=production, DATABASE_URL, JWT_SECRET and CORS_ORIGIN. Use HTTPS. GET /health checks database availability.

## Verification

Run `npm run lint`, `npm test`, `npm run coverage`, `npm run build` and `npm audit`. Set TEST_DATABASE_URL to a disposable PostgreSQL database to run Supertest against PostgreSQL. Otherwise it runs in memory. CI expects this folder to be the repository root.

For load testing install k6 on PATH or set K6_BIN. Set TEST_DATABASE_URL and run `npm run benchmark` after building. The runner uses port 4198 on loopback and raises rate limits for a single test IP. Each of 500 users opens a two-question form, simulates, submits and retries once. The runner checks the row count and removes the form. Tests leave fixture users in the test database. This short test excludes TLS, proxy and production network latency.

### Local benchmark results

A seven-second k6 run on Windows with Node 24 and local PostgreSQL reached 500 active virtual users. The test staggered requests over five seconds and raised per-IP limits for the single load generator. It measured a short burst on loopback with a two-question fixture. Production performance will depend on the workload and hosting environment.

| Metric | Result |
| --- | ---: |
| HTTP requests | 2,000 |
| HTTP p95 | 7.75 ms |
| Failed requests | 0 |
| Submissions and retries | 500 + 500 |
| Stored responses | 500 |
| Duplicate responses | 0 |

See [the k6 scenario](benchmarks/load.js) and [the PostgreSQL verification script](benchmarks/run.mjs). The [API integration test](tests/api.test.ts) also sends 12 concurrent requests using one key and checks that all receive the same submission ID.

## Upgrade notes

- Publish requires the saved revision. Public simulation and submission require the versionId from the public GET. Submissions require an Idempotency-Key of 8 to 200 characters. Legacy keys with the previous fingerprint format may return a conflict. Upgrade both clients and API together and reload old pages.
- Review existing patterns for RE2 compatibility. Lookaround and backreferences are unsupported.
- The existing nine-table PostgreSQL schema keeps drafts on forms and preserves collaboration and analytics data. CSV and analytics read at most the newest 10,000 responses.

## API overview

Base URL `http://localhost:4000`. Authenticated routes need
`Authorization: Bearer <jwt>` from `/api/auth/login` or `/api/auth/register`.

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/auth/register` · `/api/auth/login` | Accounts (JWT) |
| GET/POST | `/api/forms` | List / create forms |
| GET | `/api/forms/:id` | Form + draft schema |
| PUT | `/api/forms/:id/draft` | Save draft (`revision` required — optimistic locking) |
| POST | `/api/forms/:id/validate-graph` | Cycle / unreachable / dead-end checks |
| POST | `/api/forms/:id/publish` | Freeze an immutable version |
| GET | `/api/forms/:id/versions` | Version history |
| GET | `/api/forms/:id/versions/:fromId/diff/:toId` | Structural version diff |
| POST | `/api/forms/:id/versions/:versionId/restore` | Restore version as draft |
| GET/POST | `/api/forms/:id/collaborators` | Invite / list collaborators |
| GET/POST | `/api/forms/:id/presence` | Presence heartbeat / who is editing |
| POST | `/api/forms/:id/simulate` | Execution simulator (trace + validation) |
| GET | `/api/forms/:id/submissions?limit&offset&version` | Paginated submissions with optional version filter |
| GET | `/api/forms/:id/submissions/export?format=csv` | Export submissions |
| GET | `/api/forms/:id/analytics` | Completion, drop-off, branch usage… |
| POST | `/api/rules/evaluate` | Rules playground (parse, type-check, trace) |
| GET | `/api/public/forms/:id` | Published form schema (respondent view) |
| POST | `/api/public/forms/:id/simulate` | Active questions for current answers |
| POST | `/api/public/forms/:id/submissions` | Submit — send `Idempotency-Key` |
| POST | `/api/public/forms/:id/events` | Analytics events (started/viewed/…) |

## Engineering notes

- **Hidden mandatory questions never block submission.** Validation only
  checks questions the graph engine marked active for those answers, and
  only active answers are persisted.
- **Optimistic locking is one SQL statement:**
  `UPDATE forms SET revision = revision + 1 WHERE id = $1 AND revision = $4`
  — zero rows updated means somebody else saved first.
- **Idempotency is transactional, not an in-memory check.** The submission
  and its key are inserted in one transaction guarded by
  `UNIQUE(idempotency_keys.key)`; a retry replays the original row, and key
  reuse with different answers is a `409`.
- **Short-circuit traces.** `AND`/`OR` evaluation records skipped branches
  as `NOT_EVALUATED`, which is what makes the simulator's "why is this
  hidden?" answer trustworthy.
- **Dependency resolution.** Rule expressions are parsed to extract field
  references, so the engine knows exactly which questions a changed answer
  can affect (`affectedByChange`).

## Environment variables

See `.env.example`: `PORT`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGIN`,
`DATABASE_URL` (empty = in-memory), `SEED_DEMO`, `VITE_API_URL` (web build).

## License

MIT
