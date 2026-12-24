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
npm run dev        # starts apps/web on http://localhost:5173
npm run build      # runs build across workspaces (apps/web -> apps/web/dist/)
npm run lint       # runs oxlint across the repo
npm run typecheck  # runs typecheck across workspaces
npm run format     # formats with Prettier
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
      types.ts
  api/                @oswos/api — placeholder package for future backend
packages/
  shared/             @oswos/shared — placeholder package for shared code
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
