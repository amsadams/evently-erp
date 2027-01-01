# Environment variables

**Rule:** anything starting with `NEXT_PUBLIC_` is visible to every visitor. Never put a secret there.

## 1. Frontend

The demo needs none of these.

| Variable | Status | Purpose |
|---|---|---|
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Optional | Public key for web push. Needs a backend to send. |
| `NEXT_PUBLIC_API_BASE_URL` | Declared, **not read by any code yet** | API address, for example `https://api.example.com/api/v1` |
| `NEXT_PUBLIC_DATA_SOURCE` | Planned | `demo` or `api`, for the changeover |

They are fixed when the app is **built**. Changing one needs a new build. Set them in Cloudflare under Settings → Build → Variables. For local work copy `.env.example` to `.env.local`.

`BASE_URL` can be set when running Playwright, to test a server that is already running.

## 2. Backend (planned)

Checked at start-up by a Zod schema. If one is missing or wrong, the process stops and names it, without printing its value. Names may change in Phase 2; `backend/.env.example` will then be the reference.

| Variable | Secret | Example or note |
|---|---|---|
| `NODE_ENV` | | `development`, `test`, `production` |
| `APP_ENV` | | `local`, `staging`, `production` |
| `PORT` | | `4000` |
| `PROCESS_ROLE` | | `api` or `worker` |
| `LOG_LEVEL` | | `info` |
| `APP_ORIGINS` | | Exact origins, comma-separated. Never `*`. |
| `PUBLIC_APP_URL` | | Used in emails and links |
| `COOKIE_DOMAIN` | | Shared parent domain |
| `DATABASE_URL` | **Yes** | Pooled connection as `erp_api` |
| `DATABASE_DIRECT_URL` | **Yes** | Migrations and queue only |
| `DATABASE_POOL_MAX` | | `10` per process |
| `SUPABASE_URL` | | Project address |
| `SUPABASE_PUBLISHABLE_KEY` | | Sign-in calls made by the API |
| `SUPABASE_SECRET_KEY` | **Yes** | Bypasses RLS. Auth administration and storage only. |
| `JWT_ISSUER`, `JWT_AUDIENCE` | | Checked on every token |
| `CREDENTIALS_ENCRYPTION_KEY` | **Yes** | Encrypts tenants' provider keys; versioned |
| `SHARE_TOKEN_PEPPER` | **Yes** | Added when hashing public link tokens |
| `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM` | Key only | |
| `ERROR_TRACKING_DSN` | | Optional |
| `RATE_LIMIT_ENABLED` | | `true`. May be off only in tests. |

**Tenants' own keys** for payments, WhatsApp, e-invoicing and e-way bills are not environment variables. They are entered in the app and stored encrypted for each tenant.

## 3. Handling secrets

- Keep them in the host's secret store. `.env*` files are ignored by Git.
- Different values for each environment.
- Never paste them into chat, tickets or screenshots.
- Rotation steps are in [DEPLOYMENT.md](DEPLOYMENT.md#7-rotating-secrets).
- `.gitignore` ignores every `.env*` file. `.env.example` is already tracked; `backend/.env.example` will need `git add -f` or an exception.
