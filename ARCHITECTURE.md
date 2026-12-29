# DuMon Architecture

## Stack
- **Frontend:** Static `index.html` (vanilla HTML/CSS/JS, mobile-first iPhone layout, SVG pie charts, no build step/framework).
- **Backend:** Vercel Serverless Functions (`api/*.js`, ESM Node.js).
- **Database:** Upstash Redis (`@upstash/redis` via `KV_REST_API_URL`/`KV_REST_API_TOKEN`).
- **Auth:** Profile picker + 4-digit PIN (`api/login.js`, `api/logout.js`, `api/me.js`, HMAC cookie in `api/_auth.js`).

## KV Schema
- `transactions`: JSON array of `{ id, type: 'income' | 'expense' | 'advance', user, createdBy, date, amount, category, description, used, documentId, createdAt }`.
- `documents`: JSON array of finalized monthly summary documents (`{ id, date, antonIncome, nastyaIncome, antonAdvances, nastyaAdvances, totalExpenses, splitMode, percentage, antonShare, nastyaShare, antonFinalPay, nastyaFinalPay, incomeByCategory, expenseByCategory, transactionIds }`).
- `categories`: `{ income: string[], expense: string[] }` (defaults: `Salary`/`Other`, `Credit Card`/`Other`).

- `scripts/click.mjs`: fast local CDP clicker for active Chrome tab (`localhost:3000`).
- `scripts/scenario.mjs`: safe UI click scenario (profiles, tabs, modes, themes).
- Mock DB mode: `MOCK_KV=1 SESSION_SECRET=dev-local-secret-only vercel dev --yes --listen 3000` (in-memory mock data in `api/_kv.js`, skips Upstash Redis; `SESSION_SECRET` is required by `api/_auth.js` for `/api/login`).

## File Layout
```text
DuMon/
├── index.html            # Mobile-first UI + CSS + vanilla JS + SVG charts
├── api/
│   ├── _auth.js          # PIN & HMAC session cookie helpers
│   ├── _kv.js            # Redis client + JSON helpers + computeSplit()
│   ├── login.js          # POST /api/login
│   ├── logout.js         # POST /api/logout
│   ├── me.js             # GET /api/me
│   ├── transactions.js   # GET/POST/PUT/DELETE /api/transactions
│   ├── documents.js      # GET/POST/DELETE (rollback last) /api/documents
│   └── categories.js     # GET/PUT /api/categories
├── package.json          # `@upstash/redis`
└── .env.local            # Local secrets (gitignored)
```
