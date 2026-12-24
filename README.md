# OSWoS: Open Source Wall of Shame

Paste a GitHub or LinkedIn profile and get a 0–100 score and a rank: **NPC**, **Tutorial Hell Resident**, **Professional Slop Master**, **Commit Farmer** or **Actual Developer**.

> Status: frontend skeleton. Scores are **mocked** (a stable hash of the username) until the real scorer exists.

## Stack

- [Vite](https://vite.dev) + React 19 + TypeScript
- Tailwind CSS v4 (`@tailwindcss/vite`)
- React Router (SPA mode)
- oxlint + Prettier

## Run

Run all commands from the repository root (npm workspaces):

```bash
npm install
cp .env.example .env   # set DATABASE_URL and PORT
npm run db:migrate     # apply SQL migrations in apps/api/migrations/
npm run dev            # starts apps/web on http://localhost:5173
npm run dev:api        # starts apps/api on http://localhost:3000
npm run build          # builds @oswos/shared, @oswos/api, and @oswos/web
npm run lint           # runs oxlint across the repo
npm run typecheck      # builds @oswos/shared and typechecks all workspaces
npm test               # runs tests across workspaces
npm run format         # formats with Prettier
```

## Layout

```
apps/
  web/                @oswos/web — Vite + React frontend
    src/
      main.tsx        router
      App.tsx         layout (navbar, outlet, footer)
      pages/          Home, Result, WallOfShame, Tiers, NotFound
      components/     ProfileInput, ScoreCard, TierBadge, LeaderboardTable, Navbar, Footer
      lib/tiers.ts    tier names, score ranges, colors
      lib/parseProfile.ts  profile URL -> { platform, username }
      lib/score.ts    getScore(profile): MOCK, swap for a real API call
      data/           mock leaderboard
      types.ts        re-exports shared types
  api/                @oswos/api — Hono API + Postgres
    src/
      app.ts          Hono app factory (GET /health)
      db.ts           pg Pool + health check
      env.ts          env loader
      index.ts        server entry point
      migrate.ts      SQL migration runner
    migrations/       versioned SQL migrations (0001_init.sql, ...)
packages/
  shared/             @oswos/shared — shared TypeScript types
tsconfig.base.json    shared TypeScript compiler options
.oxlintrc.json        shared oxlint config
.prettierrc           shared Prettier config
```

## Routes

| Path                          | Page                 |
| ----------------------------- | -------------------- |
| `/`                           | Hero + profile input |
| `/result/:platform/:username` | Score card           |
| `/wall`                       | Leaderboard          |
| `/tiers`                      | Tier explanations    |
