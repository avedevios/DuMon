# DuMon Rules

1. **UI kit (`grechka`):** Never hand-edit synced assets (`css/`, `js/ui/kit/`, `kit.html`); overwritten by `npm run sync:ui` (`postinstall`). Edit UI kit in `grechka`.
2. **Architecture:** Keep `ARCHITECTURE.md` in sync when changing API routes, KV schema, scripts, or file layout.
3. **Checks:** Run `npm test` after code edits (`npm run test:layout` for quick UI/layout checks); see `TESTING.md`.
4. **Local dev:** Use `MOCK_KV=1 SESSION_SECRET=dev-local-secret-only vercel dev --yes --listen 3000` to test locally without production Redis.
5. **Deploy:** Git auto-deploy is disabled in `vercel.json`; `git push` does not deploy.
6. **Scope:** Stay inside `DuMon`; do not inspect other workspace repos (`grechka`, `agents-scaffold`, etc.) unless the task explicitly requires editing or checking them.
