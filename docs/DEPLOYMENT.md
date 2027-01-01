# Deployment

How the frontend is deployed today, and how the backend will be.

## 1. Frontend (works today)

Hosted on Cloudflare Workers through OpenNext. Settings are in `wrangler.jsonc` and `open-next.config.ts`.

**Automatic:** Cloudflare builds from GitHub. Merging to `main` deploys production.

**By hand**, from the project root, signed in to Cloudflare with `npx wrangler login`:

```powershell
npm ci
```

```powershell
npm run deploy
```

To test the Cloudflare build locally first, use `npm run preview`.

**On an ordinary Node host instead:** `npm run build:next`, then `npm run start`. `npm run build` makes the Cloudflare build, which `npm run start` can't use.

### Known problems

| Problem | What to do |
|---|---|
| Branch builds fail on Cloudflare while `main` works | Cause not confirmed. Check the non-production deploy command under Settings → Build. It should upload a version, for example `npx wrangler versions upload`. |
| `build:next` stops with `SecurityFatalError` | Seen now and then on Windows. Run it again. |
| Packages fail to install on Windows | Stop `npm run dev` first |

### After deploying

1. Open `/login` and sign in.
2. Open `/dashboard`, one event and `/store`.
3. On a phone, check that the update banner appears and the app reloads.

### Roll back

Cloudflare dashboard → the `evently-erp` Worker → Deployments → choose the previous version → Roll back. Then revert the commit on `main`, or the next build will bring the problem back.

## 2. Target environments (planned)

| | Development | Staging | Production |
|---|---|---|---|
| Database | PostgreSQL started by `npm run dev` | Own project | Own project |
| Data | Demo tenant | Demo tenants, never real data | Real |
| Integrations | Fakes | Provider sandboxes | Live |
| API contract (`/api/v1/openapi.json`) | On | On, readable by anyone who can reach it | Off |

No environment shares a database, key or storage bucket with another.

## 3. Backend hosting (planned)

Two processes from one build: `npm start` (**api**) and `npm run worker`. Both need the [variables](ENVIRONMENT_VARIABLES.md#2-backend). There is no container file yet; it depends on the host.

Nothing here has been deployed.

The host (open decision O1) must offer:

- Long-running Node processes. Cloudflare Workers, where the frontend runs, isn't suitable for the worker.
- The same region as Supabase, in or near India
- Health checks, zero-downtime deploys, secret storage, log export
- At least two API instances in production

**Domain.** Use `app.` and `api.` under one domain you own, so the refresh cookie works. Set the exact app origin in the API's CORS list and the API origin in the frontend's Content Security Policy.

## 4. Supabase set-up (planned)

1. Create the staging and production projects in the chosen region.
2. Turn on asymmetric JWT signing keys, and set the access token's life to 900 seconds.
3. Run `npm run db:migrate` with the owner's login and the three role URLs. It creates the tables and roles, and gives each role the password in its URL.
4. Turn off public sign-up. Accounts come from invitations.
5. Create a **private** storage bucket named `documents`.
6. Set up your own email sender.
7. Turn on point-in-time recovery if your plan includes it.

## 5. Backend release (planned)

1. CI passes (`.github/workflows/backend.yml`): types, lint, all tests, generated types, build.
2. Deploy to staging, run migrations, run end-to-end tests.
3. Confirm a recent production backup.
4. Run migrations on production. They must work with the version still running.
5. Deploy worker, then API, one instance at a time.
6. Check readiness, error rate, queue age, one sign-in and one report.

**Roll back** by deploying the previous image. Migrations only go forward; fix a bad one with a new one. Never edit production tables by hand.

## 6. Backups and recovery (planned)

- Automatic database backups by Supabase, as your plan provides. **Storage files need their own copy**; database backups don't include them.
- Practise a full restore before launch and every three months. Write the time taken in the development log.
- Targets to agree with you: lose at most 15 minutes of data, be back within 4 hours.
- A tenant export is not a disaster-recovery backup.

## 7. Rotating secrets

| Secret | How |
|---|---|
| Supabase secret key | Create a new one, deploy it, check, delete the old one |
| Database password | Same, in a quiet period; pools reconnect |
| JWT signing key | Add a standby key, rotate, wait for old tokens to expire, revoke |
| Encryption key for tenant credentials | Add the new version, re-encrypt as a job, remove the old one |
| Webhook secrets | Accept both for a short time, then drop the old one |

If a secret leaks: rotate it first, then investigate the audit log.

## 8. Incidents (planned)

| Signal | First steps |
|---|---|
| API down | Readiness check → Supabase status → last deploy → roll back |
| Queue age rising | Worker logs → failing job → pause that job type, not the queue |
| Payments missing | Webhook events table → provider dashboard → replay stored events. Never type in receipts to catch up. |
| Ledger doesn't match stock or receivables | Stop posting for that tenant, find the first mismatch, correct by reversal |
| Possible data leak between tenants | Treat as critical: cut off the endpoint, keep the logs, tell the owner, take legal advice on notices |
