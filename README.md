# OSWoS: Open Source Wall of Shame

Enter a GitHub username to get a 0–100 score and a rank: **NPC**, **Tutorial Hell Resident**,
**Professional Slop Master**, **Commit Farmer** or **Actual Developer**. Scores are based on recent
open-source pull requests, with optional AI-assisted judging.

GitHub scanning and the live leaderboard are implemented. GitHub sign-in is currently disabled, and
LinkedIn scoring is a mock demonstration rather than a real integration.

## Stack

- React 19, [Vite](https://vite.dev) and TypeScript
- Tailwind CSS v4 (`@tailwindcss/vite`), 8-bit theme with self-hosted Press Start 2P and VT323 (both SIL OFL)
- React Router (SPA mode)
- Hono API, Better Auth and PostgreSQL
- BullMQ and Redis for background scanning and scoring
- Optional Jev AI judge via a Decisions API provider
- Oxlint and Prettier

## Getting Started

### 1. Prerequisites

Install the following tools:

- [Git](https://git-scm.com/)
- [Node.js](https://nodejs.org/) 22.22.0 or newer, with npm
- [Docker](https://www.docker.com/) with Docker Compose

A GitHub account is required to create a personal access token. An OpenRouter account is optional for AI
judging. Java is not required.

### 2. Clone the repository and install dependencies

```bash
git clone https://github.com/prarxbdha/OSWoS.git
cd OSWoS
npm ci
npm run build --workspace=@oswos/shared
```

If you intend to contribute, fork the repository and clone your own fork instead.

### 3. Start Docker

Start Docker Desktop on Windows or macOS, or Docker Engine on Linux. If you use Colima on macOS, run:

```bash
colima start
docker context use colima
```

Verify that Docker is running:

```bash
docker ps
```

### 4. Set up PostgreSQL and Redis

The Compose file includes Redis only. If you do not already have a PostgreSQL instance, create one
with Docker. Replace `YOUR_LOCAL_PASSWORD` with a local development password (use URL-safe characters,
such as letters and numbers, to make the connection URL straightforward).

```bash
docker run -d --name oswos-postgres -e POSTGRES_USER=oswos -e POSTGRES_PASSWORD=YOUR_LOCAL_PASSWORD -e POSTGRES_DB=oswos -p 127.0.0.1:5432:5432 -v oswos_postgres_data:/var/lib/postgresql/data postgres:16-alpine
```

The single-line command avoids shell-specific line continuations. PostgreSQL 15 is also used in CI. If
you already have PostgreSQL, create an `oswos` database and use your own connection URL instead.

Start Redis and verify both services:

```bash
docker compose up -d redis
docker exec oswos-postgres pg_isready -U oswos -d oswos
docker compose exec redis redis-cli ping
```

The Redis check should return `PONG`. If PostgreSQL is installed natively, verify it through your own
PostgreSQL installation rather than `docker exec`.

### 5. Configure the environment

Copy the example environment file into the repository root (skip this if you already have a `.env`
file you want to keep).

macOS / Linux:

```bash
cp .env.example .env
```

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Fill in the required values in `.env`:

```dotenv
DATABASE_URL=postgres://oswos:YOUR_LOCAL_PASSWORD@localhost:5432/oswos
PORT=3000
NODE_ENV=development

BETTER_AUTH_SECRET=YOUR_GENERATED_SECRET
BETTER_AUTH_URL=http://localhost:3000
GITHUB_CLIENT_ID=replace-with-github-client-id
GITHUB_CLIENT_SECRET=replace-with-github-client-secret
WEB_ORIGIN=http://localhost:5173

REDIS_URL=redis://127.0.0.1:6380
GITHUB_TOKEN=YOUR_GITHUB_TOKEN
SCAN_DAILY_LIMIT=3
SCAN_IP_HOURLY_LIMIT=10
TRUST_PROXY=false

JEV_MODE=off
OPENROUTER_API_KEY=
```

Use the same database password you set in step 4. The OAuth fields can remain non-empty placeholders
for normal username-based scanning because sign-in is disabled in the frontend. See
[GitHub OAuth Setup](#github-oauth-setup-optional) if you are working on authentication.

**Generate an authentication secret:**

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Paste the generated value into `BETTER_AUTH_SECRET`. Preserve the original secret when upgrading an
existing installation, as it is used to encrypt OAuth tokens.

**Generate a GitHub token:**

1. Open [GitHub personal access tokens](https://github.com/settings/personal-access-tokens).
2. Generate a fine-grained token with public repository read-only access. Avoid granting unnecessary permissions.
3. Add the token to `.env` as `GITHUB_TOKEN`. The worker uses it to read public PRs for the scanned username.

Never commit `.env` or share your API keys. The sample values above are placeholders for local development.

### 6. Enable Jev scoring (optional)

The application works with rule-based scoring alone (`JEV_MODE=off`). To use the AI-assisted judge,
create an API key at [OpenRouter](https://openrouter.ai/keys) and update `.env`:

```dotenv
JEV_MODE=on
JEV_MODEL=perplexity/pplx-decider-v1.3:free
OPENROUTER_API_KEY=YOUR_OPENROUTER_API_KEY
```

Use `JEV_MODE=shadow` to compare AI judgments without changing the displayed score. See
[Jev judging](#jev-judging-optional) for details and alternative providers. Model availability and
provider limits can change. Enabling Jev sends selected public PR information to the configured provider.

### 7. Run database migrations

```bash
npm run db:migrate
```

No seed data is required. Profiles, PRs and scores are populated when you scan a GitHub username.
An empty leaderboard on a fresh installation is normal.

### 8. Start the application

Open three separate terminals in the repository root and keep them running.

Terminal 1 — Backend API:

```bash
npm run dev:api
```

Terminal 2 — Scoring worker:

```bash
npm run dev:worker
```

Terminal 3 — Frontend:

```bash
npm run dev
```

| Service    | Local address                       |
| ---------- | ----------------------------------- |
| Frontend   | http://localhost:5173               |
| API        | http://localhost:3000               |
| PostgreSQL | localhost:5432                      |
| Redis      | 127.0.0.1:6380                      |
| Worker     | Background process (no public port) |

Open [http://localhost:5173](http://localhost:5173) in your browser.

### 9. Verify the installation

- Open [http://localhost:3000/health](http://localhost:3000/health). The response should contain `status: "ok"` and `db: "up"`.
- Check that the worker terminal displays `OSWoS worker ready`.
- Submit a GitHub username in the frontend and wait for a score.
- With Jev enabled, check the judge information in the result at `/api/results/github/YOUR_USERNAME` on the API. `result.metrics.judge.judgedPrs` indicates how many PRs received usable judgments. In shadow mode these metrics are stored in the database but not exposed by the public API.

To check the worker's Redis queue connection while it is running:

```bash
npm run smoke:worker
```

The worker should print `Worker completed a job`. This verifies the queue, not the full scoring pipeline.

## Restarting the Application

Stop the frontend, API and worker with `Ctrl+C` in their terminals. To stop Docker services without
removing data:

```bash
docker stop oswos-postgres
docker compose stop redis
```

For later development sessions, start Docker, then run:

```bash
docker start oswos-postgres
docker compose up -d redis
```

If using an existing native PostgreSQL instance, start that instance instead of the named Docker container.
Restart the three application processes. After pulling updates, run `npm ci`, rebuild the shared package
and run `npm run db:migrate` before restarting the application.

## Available Commands

Run these from the repository root (npm workspaces):

```bash
npm ci                                  # install locked dependencies
npm run build --workspace=@oswos/shared  # build the shared package
npm run dev                           # start the frontend (port 5173)
npm run dev:api                       # start the API (port 3000)
npm run dev:worker                    # start the background worker
npm run smoke:worker                  # test the Redis queue
npm run db:migrate                    # apply SQL migrations
npm run db:rescore                    # re-score outdated stored results without API calls
npm run db:rejudge                    # request missing/outdated AI judgments and re-score
npm run jev:eval -- labels.json        # evaluate Jev against hand-labelled PRs
npm run build                         # build all workspaces
npm run lint                          # check code quality
npm run typecheck                     # type-check all workspaces
npm test                              # run tests
npm run format                        # format project files
npm run format:check                  # check formatting
```

Database integration tests require `DATABASE_URL` in the shell environment; `npm test` does not load
`.env` automatically. Use a separate test database for integration tests. Without `DATABASE_URL`, the
integration test groups are skipped. The CI workflow runs on Ubuntu with PostgreSQL 15 and Node.js 22.

## Scoring

The worker scores the 30 most recent PRs a user opened in other people's projects
(`apps/worker/src/scorer*.ts`). It skips repos the user runs themselves (`apps/worker/src/contributions.ts`):
repos owned by their own account, and repos with fewer than 100 stars where GitHub lists them as an owner,
member or collaborator, or where they merged their own PR. Five parts add up to the score:

| Part             | Points | Based on                                                                                                                             |
| ---------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Merge rate       | 35     | PRs merged by someone else, against PRs closed unmerged. Open PRs older than 30 days count as half a rejection.                      |
| Reach & volume   | 20     | Repositories with a merged PR, weighted by stars, and the amount of merged work.                                                     |
| Code substance   | 20     | Lines changed, leaving out lockfiles and generated or vendored files. Small PRs count for less.                                      |
| PR hygiene       | 15     | Description length once template text is removed, linked issues, and titles other than GitHub's defaults such as "Update README.md". |
| Review reception | 10     | Each PR's outcome from human reviewers' final decisions. Bot reviews are ignored.                                                    |

Drafts are not judged, and PRs the author merged themselves don't count toward merge rate or reach. Small
samples are pulled toward a neutral value, so one perfect PR doesn't earn full marks.

Some patterns cap the score at the top of the tier they describe:

- Mostly tiny or docs-only PRs: Commit Farmer, 80.
- Many PRs to many different owners within 48 hours, mostly unmerged: Professional Slop Master, 60.
- Descriptions that credit an AI tool on PRs that were mostly not merged: Professional Slop Master, 60.

A profile is ranked and shown on the Wall once at least 3 of its PRs were merged by someone else, closed,
or left open for over 30 days.

When the rules change, bump `SCORING_VERSION` in `packages/shared/src/index.ts` and run
`npm run db:rescore`. It recomputes each profile's latest score from the PRs already stored, without
calling GitHub.

## Jev judging (optional)

The rules can't read text, so they measure descriptions by length and changes by line count. With
`JEV_MODE` set, the worker also asks Perplexity's [`pplx-decider-v1.3`](https://docs.perplexity.ai/docs/decisions/overview)
(or TypeSafe's Jev) model a few narrow questions about each PR (`apps/worker/src/judge.ts`) and folds the
answers into the score (`apps/worker/src/scorer-judgment.ts`):

| Question             | Changes                                                                                      |
| -------------------- | -------------------------------------------------------------------------------------------- |
| What kind of change  | Substance. Small typo, formatting, dependency or merge-only changes also count as tiny.      |
| Explains the change? | Lowers hygiene for descriptions that say little, whatever their length. Never raises it.     |
| Template only?       | Treats the description as empty.                                                             |
| Unsupported claims?  | Halves hygiene and counts toward the AI-boilerplate flag.                                    |
| Maintainer response  | Review reception for unmerged PRs. Maintainers calling PRs spam or AI-generated adds a flag. |
| Practice repository? | Leaves the PR out of reach and halves its substance.                                         |

Code stays in charge of everything it can check: merges, verdicts, ranking, line counts, stars and caps.
Only confident answers count. An answer may lower a measurement on its own, but raising one needs the
code's data to agree: a small PR counts as a real bug fix only if it links an issue and someone else
merged it. Whatever the answers say, the score moves at most 10 points from the rules-only score, and the
score card lists the evidence with links to the PRs.

- `JEV_MODE=off` (default): rules only. Nothing is sent to the Decisions API.
- `JEV_MODE=shadow`: answers are stored and the hybrid score is recorded in the score's metrics, but
  the rules-only score is shown. Use this to compare before switching on.
- `JEV_MODE=on`: the hybrid score is the score.

Each PR is one request of about 2–4k input tokens, sent 5 at a time before the database transaction opens.
Answers are stored in `pr_judgments`, so a PR is only asked about again when its text changes, and
`db:rescore` never calls Jev. If Jev fails, is slow (20 seconds per scan) or the daily token budget
(`JEV_DAILY_TOKEN_BUDGET`) runs out, the scan finishes and those PRs are scored by the rules. Run
`npm run db:rejudge` later to fill them in.

Before switching to `on`, label a few hundred stored PRs and run `npm run jev:eval -- labels.json` (format in
`apps/worker/src/jev-eval.ts`). It reports each question's accuracy, especially on the confident answers the
scorer uses. Bump `QUESTION_SET` in `judge.ts` whenever a question changes meaning, then run `db:rejudge`.

Turning judging on sends public PR text to the Decisions API (`OPENROUTER_API_KEY` with
`perplexity/pplx-decider-v1.3:free` on OpenRouter, or `PERPLEXITY_API_KEY` with `pplx-decider-v1.3` on
Perplexity): titles, descriptions, file names, repository descriptions and maintainers' comments. Bots'
and the author's own comments are left out.

## GitHub OAuth Setup (Optional)

Sign-in is switched off in the web app. The API still mounts Better Auth and requires non-empty OAuth
configuration values, but real credentials are only needed when developing sign-in functionality.

1. Go to **GitHub → Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Set:
   - **Homepage URL:** `http://localhost:5173` (or your production `WEB_ORIGIN`)
   - **Authorization callback URL:** `http://localhost:3000/api/auth/callback/github` (or `<BETTER_AUTH_URL>/api/auth/callback/github`)
3. Copy the **Client ID** and generate a **Client secret**.
4. Put them in `.env` as `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`, along with a random `BETTER_AUTH_SECRET` (`openssl rand -base64 32`).
5. Run `npm run db:migrate` to create the Better Auth tables (`user`, `session`, `account`, `verification`).

Requested OAuth scopes:

- `read:user` — read-only access to the user's GitHub numeric ID and current username.
- `user:email` — read-only email access so Better Auth can store the required `user.email` column when a user's GitHub email is private.

## Project Structure

```text
apps/
  web/                @oswos/web — Vite + React frontend
    src/
      main.tsx        router
      App.tsx         layout (navbar, outlet, footer)
      pages/          Home, Result, WallOfShame, Tiers, NotFound
      components/     score cards, tier badges and leaderboard
      context/        retained authentication context
      lib/auth.ts     auth API helpers
      lib/scans.ts    scan submission and status polling
      lib/score.ts    real GitHub result API and mock LinkedIn scorer
  api/                @oswos/api — Hono API + PostgreSQL
    src/
      app.ts          API routes and health endpoint
      auth.ts         Better Auth configuration
      db.ts           PostgreSQL pool and health check
      env.ts          environment loader
      index.ts        server entry point
      migrate.ts      SQL migration runner
      scans.ts        scan reservation and dispatch
      results.ts      stored scores
      leaderboard.ts public leaderboard
    migrations/       versioned SQL migrations
  worker/             @oswos/worker — BullMQ worker + Redis
    src/
      index.ts        worker entry point
      github.ts       GitHub PR ingestion
      contributions.ts contribution filtering
      scan-processor.ts scan processing and persistence
      scorer*.ts      rule-based and hybrid scoring
      jev-config.ts   judge configuration
      jev-client.ts   Decisions API client
      judge.ts        questions and answer validation
      judge-store.ts  cached judgments and token budget
      smoke.ts        queue connection smoke test
packages/
  shared/             @oswos/shared — shared types, tiers and scoring constants
.github/workflows/    continuous integration
compose.yaml          Redis configuration
.env.example          environment variable template
package.json          npm workspace scripts
```

## Routes

| Path                          | Page                        |
| ----------------------------- | --------------------------- |
| `/`                           | Hero + GitHub username scan |
| `/result/:platform/:username` | Score card                  |
| `/wall`                       | Leaderboard                 |
| `/tiers`                      | Tier explanations           |

## Worker and Redis

Redis uses host port 6380 to avoid conflicts with other local projects. Queue data persists in the
`oswos_redis_data` Docker volume.

Users can submit a scan without signing in using `POST /api/scans` with a JSON body containing
`username`, and check it with `GET /api/scans/:id`. A successful submission returns `202` and a status
URL in the `Location` header. The API allows one active scan per profile and defaults to three scans
per username per rolling 24 hours (`SCAN_DAILY_LIMIT`) and ten requests per IP per hour
(`SCAN_IP_HOURLY_LIMIT`). Requests that create a scan record count toward the daily limit, including
queue failures. Set `TRUST_PROXY=true` only when the API is behind a trusted reverse proxy.

The worker takes a queued scan from `pending` to `running`, then to `done` or `failed`. It fetches up to
30 of the user's latest eligible PRs and upserts them by profile and GitHub PR ID. The API and worker
share the database and Redis configuration; only the scanning worker needs the GitHub API token.

## Troubleshooting

| Problem                                              | What to do                                                                              |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Docker daemon unavailable                            | Start Docker Desktop, Docker Engine or Colima.                                          |
| Port 3000 or 5173 already in use                     | Stop the conflicting application. The frontend proxy expects the API on port 3000.      |
| Database connection refused or authentication failed | Start PostgreSQL and check `DATABASE_URL` and the password.                             |
| Redis connection refused                             | Run `docker compose up -d redis` and check `REDIS_URL`.                                 |
| Database table missing                               | Run `npm run db:migrate`.                                                               |
| Cannot resolve `@oswos/shared`                       | Run `npm run build --workspace=@oswos/shared`.                                          |
| GitHub API errors                                    | Check the token, public read permissions and API rate limits.                           |
| Jev key missing or predictions unavailable           | Check provider credentials, model availability and token budget, or use `JEV_MODE=off`. |
| Empty leaderboard                                    | Scan a profile with enough qualifying PR verdicts to be ranked.                         |
| Scan limit reached                                   | Check scan limits in `.env` and wait for the applicable rate-limit window.              |
| Unsupported Node.js version                          | Use Node.js 22.22.0 or newer.                                                           |

If the API or worker fails with `EMFILE: too many open files` because of file watching, run the
following from the repository root in separate terminals instead:

```bash
node --env-file=.env --import tsx apps/api/src/index.ts
node --env-file=.env --import tsx apps/worker/src/index.ts
```
