# Deployment

## Web (Vercel)

The web app is `apps/web`, a Next.js 15 App Router project. Vercel builds and deploys it.

**Build command**: `pnpm build` (runs `next build`).

**Environment variables required** (set in the Vercel project dashboard or via `vercel env`):

| Variable | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | web | Browser-safe. Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | web | Browser-safe. RLS enforces authorization; a leak costs nothing an attacker cannot reach with a free account. |
| `SUPABASE_DEMO_EMAIL` | web | Server-only. Demo account email for the server-side `/auth/demo` sign-in route. Never prefix with `NEXT_PUBLIC_`. |
| `SUPABASE_DEMO_PASSWORD` | web | Server-only. Demo account password for `/auth/demo`. Never prefix with `NEXT_PUBLIC_`. If either demo value is missing, demo sign-in fails closed. |

The API has no Vercel deployment. Its own variables, all prefixed with
`TEAMMATE_`, are set for the Worker: `TEAMMATE_DATABASE_URL`,
`TEAMMATE_SUPABASE_JWT_SECRET`, `TEAMMATE_SUPABASE_URL`,
`TEAMMATE_CORS_ORIGINS`, `TEAMMATE_LOG_LEVEL`. See `apps/api/.env.example`.

**How to deploy**:

```bash
cd apps/web
vercel --prod
```

Or deploy through the Vercel dashboard by importing the repo and setting the environment variables above.

## API (Cloudflare Workers)

The API is `apps/api`, a FastAPI app. It deploys to Cloudflare Python Workers via `wrangler`.

**Build command**:

```bash
cd apps/api
pywrangler deploy
```

**`wrangler.jsonc` config** (`apps/api/wrangler.jsonc`):

- `main`: `server/worker.py` — the entrypoint, which exposes the FastAPI app via `workers.asgi`.
- `compatibility_flags`: `["python_workers"]` — enables the Python Workers runtime.
- `hyperdrive`: a `HYPERDRIVE` binding pointing at a Hyperdrive config that pools Postgres connections. `id` is the Hyperdrive config ID, set per environment. Required — the Worker has no other way to reach Postgres.
- `compatibility_date`: must be `>= 2026-09-08` for Hyperdrive + Python Workers (Cloudflare requirement).
- `observability`: enabled — Cloudflare captures structured logs and metrics for the Worker.

**Environment variables** (set via `wrangler secrets put` or the Cloudflare dashboard):

| Variable | Notes |
|---|---|
| `TEAMMATE_DATABASE_URL` | Direct Postgres connection for **local dev only** (no Hyperdrive locally). The Worker uses `HYPERDRIVE`, never this. Never hardcoded. |
| `TEAMMATE_SUPABASE_JWT_SECRET` | JWT secret used to verify Supabase-issued access tokens. Must match the Supabase project's configured secret, or every token verifies as invalid. |
| `TEAMMATE_SUPABASE_URL` | Supabase project URL, used for token verification and admin calls. |
| `TEAMMATE_CORS_ORIGINS` | Comma-separated browser origins allowed to call the API (the deployed web origin). Defaults to the local web origins `http://localhost:3000` and `http://127.0.0.1:3000`. The browser preflights every API call, so the deployed web origin must be listed. |

**How to run locally**:

```bash
cd apps/api
pywrangler dev server/worker.py --port 8787
```

This starts the Worker on `http://localhost:8787`, wired to the local Supabase instance started by `supabase start`.

### Alternative build and deploy (CI rate limited, or local `pywrangler` broken)

The normal path is the CI `deploy-worker` job, which on Ubuntu runs `uv sync --frozen`, `uv run pywrangler sync`, then `wrangler deploy`. When that job is rate limited or not running, or when local `pywrangler sync` fails on Windows (uv cannot create a Pyodide venv because its helper module is missing inside Pyodide, and the space in the home username breaks some launches), build the bundle in a Linux container, where Pyodide works, then deploy with the local `wrangler`.

Prerequisites: Docker running, and a working local `wrangler` login (the same credentials the CI job uses). The container builds the bundle; the deploy runs on the host with the existing wrangler auth.

```bash
cd apps/api

# 1. Clean stale build output first. A leftover python_modules breaks the
#    setuptools flat-layout build during uv sync.
Remove-Item -Recurse -Force python_modules, .venv-workers, src\vendor -ErrorAction SilentlyContinue

# 2. Build the bundle in Linux. Node is required inside the container,
#    because Pyodide's interpreter runs on it.
docker run --rm -v "${PWD}:/app" -w /app -e UV_PROJECT_ENVIRONMENT=/tmp/venv python:3.13-slim bash -c "apt-get update -qq && apt-get install -y -qq nodejs >/dev/null 2>&1 && python -m pip install --no-cache-dir uv && uv python install 3.13 && uv sync --frozen --python 3.13 && uv run --python 3.13 pywrangler sync"

# 3. Deploy with the existing wrangler auth (use npx/pnpm dlx wrangler if
#    wrangler is not on PATH).
wrangler deploy
```

Notes:

- The bundle lands in `python_modules`, not `src/vendor`, for pywrangler 1.17.9. `wrangler deploy` consumes it the same way the CI job does. The CI job also removes `.venv` and `.venv-workers` before deploying; remove the Linux `.venv-workers` the container created if present.
- Set the Worker secrets first if they are not already on the worker: `wrangler secret put TEAMMATE_SUPABASE_URL` and `wrangler secret put TEAMMATE_DATABASE_URL` (CI sets these from repo secrets). Secrets persist across deploys, so normally only needed once.
- Verify after deploying: `curl https://<worker-subdomain>.workers.dev/health` returns ok with database and realtime up, and `https://<worker-subdomain>.workers.dev/openapi.json` lists the new routes.

This path was used to deploy the workspace invite endpoint (`POST /api/v1/workspaces/{workspace_id}/members`) after the CI deploy job was not running.

## API scaling (direct deployment)

This rule applies to the direct uvicorn deployment (`server.main:app` behind a
load balancer), not the single-instance Cloudflare Worker, which uses Hyperdrive.
The ceiling is the **total Postgres connection budget**, `workers × pool size`
kept under the database's `max_connections` (100 by default), not the query
plan. Each worker owns its own pool (`TEAMMATE_DB_POOL_SIZE`, default 24).

Measured on the local API (`scripts/harness.py`, 60 VUs, 0% failures) for the
board-cards endpoint:

| workers | pool | total conns | p95 | throughput |
|---|---|---|---|---|
| 1 | 24 | 24 | 675 ms | ~163 req/s |
| 2 | 24 | 48 | 529 ms | ~243 req/s |
| **4** | **24** | **96** | **347 ms** | **~300 req/s** |
| 4 | 32 | 128 | 11.3 s | over budget, collapses |
| 8 | 24 | 192 | 5.2 s | over budget, degraded |
| 8 | 8 | 64 | 674 ms | safe but underutilized |

The database alone sustains ~867 queries/s, so the query is not the limit;
crossing `max_connections` causes connection starvation and a sharp latency
collapse. Run **~4 workers with pool 24 (96 total)**, and size any change so
`workers × TEAMMATE_DB_POOL_SIZE < max_connections`. Raising the pool alone
without counting workers pushes you over the budget and makes things worse.

## Database

Supabase hosts PostgreSQL. Migrations live in `supabase/migrations/`:

- `001_init.sql` — base schema, initial policies, triggers
- `002_realtime_publication.sql` — the `realtime` publication that streams WAL changes to subscribed clients
- `003`–`014` — presence keys, member directory, membership insert scope, last-owner/role guards, insert locks, same-workspace move triggers, and private helper functions

**How to apply**:

Apply every migration in order, or let the CLI do it. Never apply `001_init.sql` alone.

```bash
supabase db push --link
```

Or:

```bash
for f in supabase/migrations/*.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
done
```

`001_init.sql` contains the original permissive membership-insert and presence-write policies. Migrations `006`–`012` replace them. A database built from `001` alone is not the secured schema.

**RLS policies and guards** are accumulated across `supabase/migrations/001_init.sql` through `014_private_helpers.sql`. They are the authorization boundary: the API has no app-level fallback for a request Postgres rejects. The policy test suite in `supabase/tests/policies.sql` is a required CI gate — it asserts an outsider reads zero rows on every table, a member reads all, and a viewer cannot write.

## Observability

- **Structured logs** come from `server.core.logging`. Every request carries a `request_id` propagated through a context variable, emitted in every log line as `rid=<request_id>`. Set verbosity with `TEAMMATE_LOG_LEVEL` (default `INFO`).
- **Health endpoint** at `/health` (in `server/core/health.py`). It probes the database with `SELECT 1` and reports `realtime` as configured. Returns HTTP 200 when all checks are up, 503 otherwise. Use it as a liveness/readiness probe.
- **Error boundaries** in the web app:
  - `apps/web/src/app/error.tsx` — catches errors in nested segments and offers a "Try again" reset.
  - `apps/web/src/app/global-error.tsx` — catches errors that escape the root layout; renders a full HTML document so the shell never dies blank.

## Rollback

**Web (Vercel)**:

- Via the dashboard: open the deployment, click **Rollback**, and select a previous deployment.
- Via CLI: `vercel rollback`.

**API (Cloudflare Workers)**:

- Via the Cloudflare dashboard: open the Worker, go to **Releases**, and promote a previous release.
- Via CLI: `wrangler rollback`.

**General pattern**: tag the current deploy with `git tag deploy-<date> && git push origin deploy-<date>`. If something breaks, redeploy the previous tag:

```bash
git checkout <previous-tag>
cd apps/web && vercel --prod
cd apps/api && pywrangler deploy
```