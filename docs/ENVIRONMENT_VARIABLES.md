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

## 2. Backend

`npm run dev` and `npm test` need none of these. The built API and worker check them at start-up. If one is missing or wrong, the process stops and names it, without printing its value. The template is `backend/.env.example`.

| Variable | Secret | Example or note |
|---|---|---|
| `APP_ENV` | | `local`, `staging`, `production` |
| `PORT` | | `4000` |
| `LOG_LEVEL` | | `info` |
| `APP_ORIGINS` | | Exact origins, comma-separated. Never `*`. |
| `PUBLIC_APP_URL` | | Used in emails and links |
| `COOKIE_DOMAIN` | | Shared parent domain. Optional. |
| `TRUST_PROXY` | | How many proxies stand in front of the API. A wrong number lets people fake their IP address. |
| `DATABASE_URL` | **Yes** | Connection as `erp_api` |
| `DATABASE_PLATFORM_URL` | **Yes** | Connection as `erp_platform` |
| `DATABASE_WORKER_URL` | **Yes** | Connection as `erp_worker` |
| `DATABASE_DIRECT_URL` | **Yes** | The owner's login, for migrations only. Don't give it to the API or worker. |
| `DATABASE_POOL_MAX` | | `10` per process |
| `SUPABASE_URL` | | Project address |
| `SUPABASE_PUBLISHABLE_KEY` | | Sign-in calls made by the API |
| `SUPABASE_SECRET_KEY` | **Yes** | Bypasses RLS. Auth administration and storage only. |
| `JWT_ISSUER`, `JWT_AUDIENCE` | | Checked on every token |
| `SHARE_TOKEN_PEPPER` | **Yes** | At least 32 random characters. Used to make invitation links and to hash emails for lockout. Changing it cancels open invitations. |
| `RATE_LIMIT_ENABLED` | | `true`. Can be off only when `APP_ENV` is `local`. |

**Not read by any code yet:** `CREDENTIALS_ENCRYPTION_KEY` (Phase 7), `EMAIL_PROVIDER`, `EMAIL_API_KEY` and `EMAIL_FROM` (once a provider is chosen), `ERROR_TRACKING_DSN`.

**Tenants' own keys** for payments, WhatsApp, e-invoicing and e-way bills are not environment variables. They are entered in the app and stored encrypted for each tenant.

## 3. Handling secrets

- Keep them in the host's secret store. `.env*` files are ignored by Git.
- Different values for each environment.
- Never paste them into chat, tickets or screenshots.
- Rotation steps are in [DEPLOYMENT.md](DEPLOYMENT.md#7-rotating-secrets).
- `.gitignore` ignores every `.env*` file except the two templates, `.env.example` and `backend/.env.example`.
