# Deploy ArcticShift to Vercel

This guide deploys the Next.js application to Vercel while keeping PostgreSQL and the external Airbyte-compatible data service as separate services.

## 1. Prepare the services

- Create a PostgreSQL database reachable from Vercel. Neon is suitable for a small deployment; use its pooled connection string for the serverless application.
- Keep the Airbyte Cloud workspace, or deploy self-managed Airbyte at a public HTTPS address reachable by Vercel Functions. A service running only on localhost or a private laptop cannot be reached by Vercel.
- Keep a stable copy of the 32-byte APP_ENCRYPTION_KEY. ArcticShift uses it to encrypt stored installation credentials. Changing or losing it makes existing encrypted credentials unreadable.

## 2. Import the Git repository

1. Push the branch you intend to deploy to GitHub.
2. In Vercel, select Add New → Project and import shashank3178/arcticshift.
3. Select the correct production branch.
4. Keep the detected Next.js framework and the default npm run build build command. The repository's build script runs prisma generate && next build.
5. Select Node.js 22 or newer in Project Settings → General → Node.js Version. The repository's CI currently validates on Node.js 20, but Node.js 22 is the preferred deployment runtime.

## 3. Configure environment variables

Add these variables in Project → Settings → Environment Variables. Set Production values and use separate credentials/databases for Preview.

If you connect Neon through the Vercel integration, it may expose the direct string as DATABASE_URL_UNPOOLED. This project's Prisma 6 schema expects that direct value under DIRECT_URL, so add DIRECT_URL with the same value (or rename the environment variable in Vercel).

| Variable | Value |
|---|---|
| DATABASE_URL | PostgreSQL runtime connection string; for Neon, use the pooled (-pooler) connection string and require TLS |
| DIRECT_URL | Direct, non-pooled PostgreSQL connection string for Prisma CLI schema operations and migrations |
| APP_BASE_URL | Exact deployed origin, e.g. https://your-project.vercel.app |
| AUTH0_DOMAIN | Auth0 tenant domain, without a URL path |
| AUTH0_CLIENT_ID | Auth0 application client ID |
| AUTH0_CLIENT_SECRET | Auth0 application client secret |
| AUTH0_SECRET | Random secret of at least 32 characters |
| APP_ENCRYPTION_KEY | Exactly 64 hexadecimal characters (32 random bytes) |
| CRON_SECRET | Long random secret used to authorize the scheduled observability worker |
| LOG_LEVEL | Optional; use info |

Generate secrets locally with:

    openssl rand -hex 32

Generate separate values for AUTH0_SECRET, APP_ENCRYPTION_KEY, and CRON_SECRET. Do not reuse the same value for all three. Do not commit them to GitHub or place them in client-side NEXT_PUBLIC_* variables.

The Docker-only variables in .env.production.example (such as POSTGRES_DB, POSTGRES_USER, and POSTGRES_PASSWORD) are not needed when Vercel connects to an externally hosted database.

## 4. Configure Auth0

In the Auth0 application settings, add the deployed domain to:

- Allowed Callback URLs: https://your-project.vercel.app/auth/callback
- Allowed Logout URLs: https://your-project.vercel.app
- Allowed Web Origins: https://your-project.vercel.app

Replace the example domain with the actual Vercel domain or your custom domain. Set APP_BASE_URL to that same HTTPS origin. Add the Preview origin separately only if you intend to test Auth0 sign-in on Preview deployments.

## 5. Apply Prisma migrations

The application build generates Prisma Client but does not apply database migrations. The Prisma schema uses DATABASE_URL for application connections and DIRECT_URL for Prisma CLI migrations. Before the first production release, run prisma migrate deploy against the production database using DIRECT_URL (the non-pooled connection string) and the same schema version as the branch being deployed:

    npm ci
    npx prisma migrate deploy

Run this from a trusted release environment with the production DIRECT_URL set, or from a protected CI deployment step. Keep both connection strings in Vercel's server-side environment variables so Prisma Client generation during the build can resolve the schema. Never use prisma migrate reset or prisma db push to deploy the production schema. Back up the database before applying migrations.

## 6. Deploy and verify

1. Deploy from the Vercel dashboard or push to the connected production branch.
2. Confirm the build succeeds.
3. Open the deployed URL and test Auth0 login/logout.
4. Check /api/health and confirm the database is reachable.
5. Create or verify an Airbyte installation and confirm the configured Airbyte API base URL is reachable from the Vercel server runtime.
6. Run a small test sync and inspect the job status, records, bytes, duration and any provider-supplied table metrics.

Airbyte connection credentials are stored per installation in the ArcticShift database. The APP_ENCRYPTION_KEY must remain unchanged across redeployments and must be identical for every application instance that needs to decrypt those credentials.

## 7. Scheduled worker and Vercel plan limits

The repository's vercel.json currently uses Vercel's legacy Cron configuration to schedule /api/internal/observability/worker every minute. Existing legacy jobs continue to work, although Vercel recommends its newer Schedules feature for new scheduled work. This endpoint requires CRON_SECRET and runs event processing, job reconciliation, alert evaluation and retention.

- Vercel plans that support per-minute Cron Jobs can use the checked-in schedule.
- Vercel Hobby supports Cron Jobs only once per day. The current every-minute schedule is not suitable for Hobby. For Hobby, remove/disable the Vercel cron entry and use an external scheduler (or a separate always-on worker) to send an authenticated request to the worker endpoint at the cadence you need.
- For an external scheduler, send GET or POST to https://your-project.vercel.app/api/internal/observability/worker with the header Authorization: Bearer YOUR_CRON_SECRET. Store the secret in the scheduler's secret manager, not in a URL.
- Do not run Vercel Cron and an external scheduler against the same deployment simultaneously unless duplicate-worker execution is deliberately coordinated.
- The worker route has a 60-second function duration setting. Keep its workload bounded and monitor function timeouts and database connection usage.

Vercel Functions do not run the persistent scripts/worker-scheduler.mjs process from the Docker deployment. The scheduled HTTP worker route is the serverless replacement.

## 8. Important deployment boundaries

- Vercel hosts the Next.js control plane; it does not host the Airbyte connector runtime or a persistent Airbyte worker.
- A self-managed Airbyte endpoint must be publicly reachable over HTTPS from Vercel, or connected using supported private networking.
- Use separate Neon branches/databases for Preview and Production. Do not allow unreviewed Preview deployments to write to the production database.
- Monitor serverless function duration, database pool usage, Airbyte API availability and webhook delivery.
- Airbyte Cloud does not guarantee per-table live counters through its public job API. ArcticShift shows table-level metrics only when the provider actually returns them; aggregate job metrics remain available separately.
