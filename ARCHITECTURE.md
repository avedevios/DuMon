# DuMon Architecture

## Stack
- **Frontend:** Static `index.html` + `styles/app.css` + ES modules in `js/app/` (vanilla HTML/CSS/JS, mobile-first iPhone layout, SVG pie charts, no build step/framework) + `grechka` UI kit (`css/`, `js/ui/kit/`, `kit.html` synced via `scripts/sync-ui.mjs`).
- **Backend:** Vercel Serverless Functions (`api/*.js`, ESM Node.js). Git auto-deploy disabled in `vercel.json` (`deploymentEnabled: false`).
- **Database:** Upstash Redis (`@upstash/redis` via `KV_REST_API_URL`/`KV_REST_API_TOKEN`).
- **Auth:** Profile picker (`api/login.js`, `api/logout.js`, `api/me.js`, session cookie in `api/_auth.js`).
- **Tests:** `node:test` unit & API tests (`tests/unit/*.test.js`, `tests/api/*.test.js`) + Playwright E2E/layout tests (`playwright.config.js`, `tests/e2e/*.spec.js`).

## Deployments
- **Preview:** https://dumon-1av6gz5va-ave-af93.vercel.app
- **Production:** https://dumon-9631sg5wk-ave-af93.vercel.app
- Check latest URLs with `vercel ls`.

## KV Schema
- `transactions`: JSON array of `{ id, type: 'income' | 'expense' | 'advance', user, createdBy, date, amount, category, description, used, documentId, createdAt }`.
- `documents`: JSON array of finalized monthly summary documents (`{ id, date, antonIncome, nastyaIncome, antonAdvances, nastyaAdvances, totalExpenses, splitMode, percentage, antonShare, nastyaShare, antonFinalPay, nastyaFinalPay, incomeByCategory, expenseByCategory, transactionIds }`).
- `categories`: `{ income: string[], expense: string[] }` (defaults: `Salary`/`Other`, `Credit Card`/`Other`).

## Local Dev & Scripts
- Mock DB mode: `MOCK_KV=1 vercel dev --yes --listen 3000` (in-memory mock data in `api/_kv.js`, skips Upstash Redis).
- Background dev server (`scripts/dev-server.mjs`, defaults to `MOCK_KV=1` and `PORT=3000`, PID in `.dev-server.pid`, logs in `dev-server.log`): `npm run dev` (start), `npm run dev:stop`, `npm run dev:restart`, `npm run dev:status`, `npm run dev:logs`.
- `npm run sync:ui` (`scripts/sync-ui.mjs`, also runs on `postinstall`): copies `css/tokens.css`, `css/base.css`, `css/utilities.css`, `css/components`, `js/ui/kit`, `kit.html` from `node_modules/grechka`.
- `npm test`: runs `test:unit`, `test:api`, and `test:e2e`.
- `npm run test:unit` (`node --test tests/unit/*.test.js`): split math & auth unit tests.
- `npm run test:api` (`node --test tests/api/*.test.js`): API handler tests using `MOCK_KV=1`.
- `npm run test:e2e` (`playwright test`): runs `tests/e2e/*.spec.js`.
- `npm run test:layout` (`playwright test tests/e2e/layout.spec.js`): runs layout checks only.

## File Layout
```text
DuMon/
├── index.html            # Mobile-first HTML shell
├── kit.html              # UI kit showcase (synced from grechka)
├── styles/
│   └── app.css           # App-specific styles
├── css/
│   ├── tokens.css        # Design tokens (synced from grechka)
│   ├── base.css          # Base styles (synced from grechka)
│   ├── utilities.css     # Utility classes (synced from grechka)
│   └── components/       # Component styles (synced from grechka)
├── js/
│   ├── app/
│   │   ├── state.js      # Shared state, constants, formatting helpers
│   │   ├── api.js        # Fetch wrapper and client-side split math
│   │   ├── charts.js     # SVG pie chart renderer
│   │   ├── main.js       # App bootstrap, auth, and tab routing
│   │   └── tabs/
│   │       ├── entry.js    # Entry form, edit/delete, unused list
│   │       ├── summary.js  # Summary stats, split modes, finalize
│   │       ├── docs.js     # Monthly docs, trends, detail, rollback
│   │       └── settings.js # Theme switcher, categories, JSON/CSV export
│   └── ui/kit/           # UI kit ES modules (synced from grechka)
├── api/
│   ├── _auth.js          # Session cookie helpers
│   ├── _kv.js            # Redis client + JSON helpers + computeSplit()
│   ├── login.js          # POST /api/login
│   ├── logout.js         # POST /api/logout
│   ├── me.js             # GET /api/me
│   ├── transactions.js   # GET/POST/PUT/DELETE /api/transactions
│   ├── documents.js      # GET/POST/DELETE (rollback last) /api/documents
│   └── categories.js     # GET/PUT /api/categories
├── scripts/
│   ├── dev-server.mjs    # Background local dev server manager (start/stop/restart/status/logs)
│   └── sync-ui.mjs       # Copies grechka UI kit assets into repo
├── tests/
│   ├── unit/
│   │   ├── split.test.js # Server/client split math & parity tests
│   │   └── auth.test.js  # Cookie parsing & session tests
│   ├── api/
│   │   └── handlers.test.js # API handler integration tests (MOCK_KV=1)
│   └── e2e/
│       ├── server.js     # Stateful in-memory test server helper
│       ├── layout.spec.js # Playwright layout & overflow tests
│       └── app.spec.js   # Playwright end-to-end UI flow tests
├── playwright.config.js  # Playwright configuration
├── package.json          # `@upstash/redis`, `grechka`, `@playwright/test`
├── TESTING.md            # Agent testing guide (suites, commands, conventions)
├── vercel.json           # Disables Git auto-deploy
└── .env.local            # Local secrets (gitignored)
```
