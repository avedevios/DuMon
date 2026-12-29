# DuMon Testing Guide

## Commands
- `npm test` — run all suites (`test:unit` → `test:api` → `test:e2e`).
- `npm run test:unit` — `node --test tests/unit/*.test.js`
- `npm run test:api` — `node --test tests/api/*.test.js`
- `npm run test:e2e` — `playwright test` (`tests/e2e/*.spec.js`)
- `npm run test:layout` — `playwright test tests/e2e/layout.spec.js`

## When to Run What
- Math, auth, or shared helpers (`api/_kv.js`, `api/_auth.js`, `js/app/api.js`) → `npm run test:unit`
- Backend handlers (`api/*.js`) → `npm run test:api`
- UI, CSS, or layout (`index.html`, `styles/`, `js/app/`) → `npm run test:layout` (or `npm run test:e2e`)
- Before commit → `npm test`

## Suites & Conventions
- **Unit (`tests/unit/*.test.js`, `node:test`):**
  - `split.test.js`: `round2`, `computeSplit` vs `computeClientSplit` parity, edge cases.
  - `auth.test.js`: `parseCookies`, HMAC session cookie roundtrip/tamper/missing-secret, logout cookie.
  - Pure logic only (no network/KV). Client modules imported in Node must guard browser globals (e.g. `window.localStorage`).
- **API (`tests/api/*.test.js`, `node:test`):**
  - `handlers.test.js`: invokes `api/*.js` handlers directly via a mock `req`/`res` helper.
  - Sets `MOCK_KV=1` and `SESSION_SECRET="api-test-secret"`; resets `globalThis.__dumonMockKv = undefined` in `beforeEach` for isolation.
- **E2E (`tests/e2e/*.spec.js`, Playwright):**
  - Projects (`playwright.config.js`): `desktop-chromium` (1280×800), `mobile-chromium` (390×844), `mobile-webkit` (iPhone 14).
  - `server.js`: exports `startTestServer()` → `{ baseUrl, reset, close }` (ephemeral port `0`, stateful in-memory `/api/*`, serves static assets). Call `srv.reset()` in `beforeEach`.
  - `layout.spec.js`: horizontal overflow, field bounds, PIN-less login, split mode toggle, theme switcher.
  - `app.spec.js`: transaction add/edit/delete, month finalize + rollback, category creation.

## Adding Tests
- Keep every test isolated; never hit external network or production Redis.
- Reuse `startTestServer()` from `tests/e2e/server.js` for new Playwright specs.
- Keep zero external test dependencies (`node:test`, `node:assert/strict`, `@playwright/test`).
