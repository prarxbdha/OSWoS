# OSWoS: Open Source Wall of Shame

Paste a GitHub or LinkedIn profile and get a 0–100 score and a rank: **NPC**, **Tutorial Hell Resident**, **Professional Slop Master**, **Commit Farmer** or **Actual Developer**.

> Status: Type a GitHub username to queue a scan; PR scoring is implemented. GitHub sign-in is switched off but its code is kept. The Wall of Shame uses live data from `/api/wall` and shows each GitHub user's latest completed score.

## Stack

- [Vite](https://vite.dev) + React 19 + TypeScript
- Tailwind CSS v4 (`@tailwindcss/vite`), 8-bit theme with self-hosted Press Start 2P and VT323 (both SIL OFL)
- React Router (SPA mode)
- oxlint + Prettier

## Run

Run all commands from the repository root (npm workspaces):

```bash
npm install
cp .env.example .env   # set DATABASE_URL, GITHUB_TOKEN, Better Auth, and GitHub OAuth vars
npm run db:migrate     # apply SQL migrations in apps/api/migrations/
npm run dev            # starts apps/web on http://localhost:5173
npm run dev:api        # starts apps/api on http://localhost:3000
npm run build          # builds @oswos/shared, @oswos/api, @oswos/worker, and @oswos/web
npm run lint           # runs oxlint across the repo
npm run typecheck      # builds @oswos/shared and typechecks all workspaces
npm test               # runs tests across workspaces
npm run format         # formats with Prettier
```

## GitHub token for scans

Scans read public pull requests for whichever username is typed in, using one server-side token.

1. Go to **GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens**.
2. Create a token with **Public repositories (read-only)** access and no extra permissions.
3. Put it in `.env` as `GITHUB_TOKEN`. Only the worker reads it.

One username can be scanned `SCAN_DAILY_LIMIT` times per 24 hours, and one IP address can request
`SCAN_IP_HOURLY_LIMIT` scans per hour. Set `TRUST_PROXY=true` when the API sits behind a reverse proxy.

## GitHub OAuth Setup

Sign-in is switched off in the web app, but the API still mounts Better Auth, so these values are still required.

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

## Layout

```
apps/
  web/                @oswos/web — Vite + React frontend
    src/
      main.tsx        router
      App.tsx         layout (navbar, outlet, footer)
      pages/          Home, Result, WallOfShame, Tiers, NotFound
      components/     ScoreCard, TierBadge, LeaderboardTable, Navbar, Footer
      context/        AuthContext, useAuth
      lib/auth.ts     auth API helpers (sign in, session, logout)
      lib/scans.ts    scan submission and status polling
      lib/tiers.ts    tier names, score ranges, colors
      lib/score.ts    getScore(profile): MOCK, swap for a real API call
      types.ts        re-exports shared types
  api/                @oswos/api — Hono API + Postgres
    src/
      app.ts          Hono app factory (GET /health)
      db.ts           pg Pool + health check
      env.ts          env loader
      index.ts        server entry point
      migrate.ts      SQL migration runner
    migrations/       versioned SQL migrations (0001_init.sql, ...)
  worker/             @oswos/worker — BullMQ worker + Redis
    src/
      env.ts          Redis environment configuration
      index.ts        worker entry point
      smoke.ts        queue connection smoke test
packages/
  shared/             @oswos/shared — shared TypeScript types
tsconfig.base.json    shared TypeScript compiler options
.oxlintrc.json        shared oxlint config
.prettierrc           shared Prettier config
```

## Routes

| Path                          | Page                        |
| ----------------------------- | --------------------------- |
| `/`                           | Hero + GitHub username scan |
| `/result/:platform/:username` | Score card                  |
| `/wall`                       | Leaderboard                 |
| `/tiers`                      | Tier explanations           |

## Worker and Redis

Start Redis from the repository root:

```bash
docker compose up -d redis
```

Set this in your local `.env`:

```env
REDIS_URL=redis://127.0.0.1:6380
```

Redis uses host port 6380 to avoid conflicts with other local projects.
Queue data persists in the `oswos_redis_data` Docker volume.

In a separate terminal, start the worker:

```bash
npm run dev:worker
```

To verify the queue connection while the worker is running:

```bash
npm run smoke:worker
```

The worker should print `Worker completed a job`.

Signed-in users can submit a scan with `POST /api/scans` and check it with
`GET /api/scans/:id`. A successful submission returns `202` and a status URL
in the `Location` header. The API allows one active scan per user and defaults
to three requests per rolling 24 hours (`SCAN_DAILY_LIMIT`). Requests that
create a scan record count toward the limit, including queue failures.

The worker takes a queued scan from `pending` to `running`, then to `done` or
`failed`. It fetches up to 30 of the user's latest PRs in repositories they
do not own and upserts them by user and GitHub PR ID.

Before restarting the API and worker after upgrading, run `npm run db:migrate`
with the existing `BETTER_AUTH_SECRET`. The migration encrypts previously
stored GitHub access and refresh tokens. The API and worker use the same
database, Better Auth secret, and GitHub OAuth credentials from `.env`.

To stop Redis while preserving its data:

```bash
docker compose stop redis
```
