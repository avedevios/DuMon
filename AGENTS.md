# DuMon Rules

1. **Language:** All project content (rules, docs, code, comments, UI) = English. User chat = Russian.
2. **Token efficiency:** Write docs, rules, and internal texts for agents, not humans; maximally terse, zero filler.
3. **Security:** Never commit secrets, `.env*`, or `.gitignore` items; validate all inputs.
4. **Dev & checks:** Keep solutions simple; run project checks after edits once configured.
5. **Model check:** On each new task, verify active chat model fits; if not, suggest 1 model + 1 thinking level.
6. **Git:** After every change, commit task changes + separately commit any leftover non-ignored changes (`chore: remaining uncommitted changes`), then push so `git status` stays clean.
