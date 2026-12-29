# DuMon Architecture

## Stack
- **Frontend:** Static `index.html` + `styles/app.css` + ES modules in `js/app/` (vanilla HTML/CSS/JS, mobile-first iPhone layout, SVG pie charts, no build step/framework) + `grechka` UI kit (`css/`, `js/ui/kit/`, `kit.html` synced via `scripts/sync-ui.mjs`).
- **Backend:** Vercel Serverless Functions (`api/*.js`, ESM Node.js). Git auto-deploy disabled in `vercel.json` (`deploymentEnabled: false`).
- **Database:** Upstash Redis (`@upstash/redis` via `KV_REST_API_URL`/`KV_REST_API_TOKEN`).
- **Auth:** Profile picker + 4-digit PIN (`api/login.js`, `api/logout.js`, `api/me.js`, HMAC cookie in `api/_auth.js`).
- **Tests:** Playwright layout tests (`playwright.config.js`, `tests/layout.spec.js`).

## KV Schema
- `transactions`: JSON array of `{ id, type: 'income' | 'expense' | 'advance', user, createdBy, date, amount, category, description, used, documentId, createdAt }`.
- `documents`: JSON array of finalized monthly summary documents (`{ id, date, antonIncome, nastyaIncome, antonAdvances, nastyaAdvances, totalExpenses, splitMode, percentage, antonShare, nastyaShare, antonFinalPay, nastyaFinalPay, incomeByCategory, expenseByCategory, transactionIds }`).
- `categories`: `{ income: string[], expense: string[] }` (defaults: `Salary`/`Other`, `Credit Card`/`Other`).

## Local Dev & Scripts
- Mock DB mode: `MOCK_KV=1 SESSION_SECRET=dev-local-secret-only vercel dev --yes --listen 3000` (in-memory mock data in `api/_kv.js`, skips Upstash Redis; `SESSION_SECRET` is required by `api/_auth.js` for `/api/login`).
- `npm run sync:ui` (`scripts/sync-ui.mjs`, also runs on `postinstall`): copies `css/tokens.css`, `css/base.css`, `css/utilities.css`, `css/components`, `js/ui/kit`, `kit.html` from `node_modules/grechka`.
- `npm run test:layout` (`playwright test`): runs `tests/layout.spec.js`.
- `npm run click` (`scripts/click.mjs`): fast local CDP clicker for active Chrome tab (`localhost:3000`).
- `scripts/scenario.mjs`: safe UI click scenario (profiles, tabs, modes, themes).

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
│   ├── _auth.js          # PIN & HMAC session cookie helpers
│   ├── _kv.js            # Redis client + JSON helpers + computeSplit()
│   ├── login.js          # POST /api/login
│   ├── logout.js         # POST /api/logout
│   ├── me.js             # GET /api/me
│   ├── transactions.js   # GET/POST/PUT/DELETE /api/transactions
│   ├── documents.js      # GET/POST/DELETE (rollback last) /api/documents
│   └── categories.js     # GET/PUT /api/categories
├── scripts/
│   ├── click.mjs         # Local CDP clicker for Chrome
│   ├── scenario.mjs      # UI click scenario
│   └── sync-ui.mjs       # Copies grechka UI kit assets into repo
├── tests/
│   └── layout.spec.js    # Playwright layout tests
├── playwright.config.js  # Playwright configuration
├── package.json          # `@upstash/redis`, `grechka`, `@playwright/test`
├── vercel.json           # Disables Git auto-deploy
└── .env.local            # Local secrets (gitignored)
```
