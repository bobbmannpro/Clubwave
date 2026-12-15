# Instructions for AI coding assistants

Read `README.md`, then `docs/PROJECT_CONTEXT.md`, then `CHANGELOG.md`.

- **Clubwave** is a real multi-business scheduling app (owner: Bobby Manning). Node API in `server/` (built-in
  `node:sqlite`, plain `http`, no framework) + React/Vite in `src/`. Run with `npm run dev`.
- **One SQLite file per business** (`data/b/<slug>.db`), listed in `data/registry.db`. The demo is the business `demo`.
  Requests go to `/api/b/<slug>/…`; `server/index.js` strips that prefix and calls routes written as `/api/…`.
- **Access rules live in `server/auth.js`** (`guard`). Clients are default-deny: a new route is invisible to clients
  until it is added to the `CLIENT` list with an ownership check. Never return other families' data to a client.
- Handlers are `(query, params, body, ctx)`. `ctx` has `demo`, `role` (owner | staff | client), `staffId`,
  `famIds`, `isManager`. The dispatcher sets the business time zone before each handler (`setTZ`).
- Words like swimmer / lesson / coach come from the business's settings (`t.client`, `t.lesson`, `t.staff` in the UI).
  Table and column names still say `swimmers`, `pools`, `lanes`; that's internal only.
- **Never claim a message was sent** unless `boot.notify.email` / `.sms` is true. Use `sent` / `canNotify` from the
  app context and offer a `sms:` link instead.
- **No card numbers, ever.** Payments are tracked (paid / method), not processed.
- Made-up data only in `server/seed.js`. Never add real people, children, or any real club's data.
- Look and feel: one clean, high-contrast base palette for everyone (readable outdoors), plus ONE brand color per
  business set in Settings → Business → Your look. `applyTheme()` in `src/ui/kit.jsx` sets `--accent`,
  `--accent-soft`, `--accent-deep` and darkens light colors until they pass contrast on white. Never hard-code a
  brand color in CSS; use the variables. Everything must work on a phone, staff side included.
- Overrides (booking outside set hours, moving a day to another coach) are manager/owner only, enforced in
  `server/index.js` and `server/auth.js`. Front desk books through the client screens (`src/staff/ClientMode.jsx`).
- Every change gets a dated entry in `CHANGELOG.md`. Run `npm test` (with the app running) after server changes.
