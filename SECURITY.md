# Security policy

## Reporting a problem

Write to egytronic.official@googlemail.com. Keep the report off public issues until
it is fixed. Include the URL, what you sent and what came back.

Never include a live token, session cookie or customer record in the report.

## What this repository runs

- `worker/` — the Cloudflare Pages worker: public API, console, OAuth, MCP.
- `src/` — the static site, built at deploy time. No user input is rendered server
  side; every page is pre-rendered from `src/`.
- `studio/` — a local CLI that turns a JSON document model into printable HTML
  and PDF. It runs on your machine against your own files.
- `public/assets/js/admin.js` — the console front end that talks to `worker/`.

## Secrets

Nothing secret is committed. Worker secrets live in Cloudflare
(`wrangler pages secret put`) and are read from `env` at runtime. `.env.example`
lists the names only.

## Known advisories

`npm audit` reports three entries in the `react-router` 6 line. They cannot be
fixed while `vite-react-ssg` requires `react-router-dom ^6.14.1`; the patched
versions are 7.x only.

Why the risk is low here: this project does not call `useLoaderData`, does not
render a route from user input and does not load routes dynamically. Routing is
a fixed list of paths resolved at build time, so the reported bypass and the
open redirect both need a code path that does not exist in the bundle. The
advisory entry stays visible until the static site generator supports 7.x; then
the upgrade is a one-line change to `package.json`.
