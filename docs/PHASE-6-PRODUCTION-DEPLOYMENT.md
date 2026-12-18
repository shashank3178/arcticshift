# Phase 6 — Production deployment and operations

## Deployment target

This release provides a self-hosted Linux VM deployment using Docker Compose, PostgreSQL 18, an immutable GHCR application image, and GitHub Actions over SSH. The Compose stack includes Caddy for automatic HTTPS certificate issuance and renewal. Point the configured `APP_DOMAIN` DNS A/AAAA records at the VM and allow inbound TCP 80/443 (plus UDP 443 for HTTP/3). Only Caddy publishes ports; the application and PostgreSQL have no host-published ports.

This is an executable deployment path, not a claim that a VM, DNS, TLS certificate, database, secrets, GitHub environment, backups or monitoring account have been provisioned. Those require infrastructure/account access.

## Included in this phase

- Production Compose topology: PostgreSQL with persistent volume and health check, Next.js runner, Caddy automatic HTTPS reverse proxy, one-shot Prisma migrator, and a separate authenticated worker scheduler.
- Immutable commit-tagged application runner and separate Prisma migrator images pushed to GitHub Container Registry.
- Manually approved GitHub Actions deployment workflow with protected `production` environment and SSH host verification.
- Host deployment script: pre-deploy database dump, pull immutable release, run `prisma migrate deploy`, restart app/scheduler, poll the in-container health endpoint, and revert app image to the prior release if health checks fail.
- PostgreSQL custom-format backup, checksum validation, retention cleanup and an interactive restore script.
- Structured scheduler logs, bounded worker request timeout, no overlapping scheduler ticks, container health checks and Docker log rotation.
- Example production environment file and secrets/runbook.

## One-time server provisioning

Use a supported Linux LTS VM with Docker Engine and Compose plugin. Provision adequate CPU/RAM/disk for PostgreSQL and migration workloads, attach persistent SSD storage, configure firewall rules, DNS and TLS. Install Docker using the vendor's official installation instructions.

Create the deployment directory and clone the repository on the host:

```bash
sudo mkdir -p /opt/arcticshift
sudo chown "$USER":"$USER" /opt/arcticshift
git clone https://github.com/shashank3178/arcticshift.git /opt/arcticshift
cd /opt/arcticshift
git checkout feat/arcticshift-vortex-hero
```

For a private repository, configure a read-only deploy key or other approved clone authentication. Do not put a personal access token in the clone URL.

Create the environment file:

```bash
cp .env.production.example .env.production
chmod 600 .env.production
openssl rand -hex 32   # APP_ENCRYPTION_KEY; exactly 64 hex characters
openssl rand -hex 32 # POSTGRES_PASSWORD (hex avoids URL escaping in the internal DB URL)
openssl rand -base64 48 # AUTH0_SECRET / CRON_SECRET candidates
```

Fill in all real values, including `APP_DOMAIN` without a scheme (for example `app.example.com`). The PostgreSQL password should be 64 hex characters as generated above, avoiding reserved URL characters in the Compose-generated internal connection string. The Compose app and migrator construct `DATABASE_URL` using the internal database hostname and POSTGRES credentials. Keep `APP_ENCRYPTION_KEY` stable and back it up separately: losing/changing it can make stored Airbyte credentials undecryptable. Use a different secret for each environment. Configure Auth0 callback/logout/web origins for the exact HTTPS app URL.

## GitHub Actions configuration

Create a GitHub Actions environment named `production`; require reviewers and restrict deployment branches to the intended release branch. Add these environment secrets:

| Secret | Purpose |
|---|---|
| `PRODUCTION_HOST` | DNS name or IP of the VM |
| `PRODUCTION_USER` | Dedicated SSH deployment account |
| `PRODUCTION_SSH_PRIVATE_KEY` | Private key for that account |
| `PRODUCTION_SSH_KNOWN_HOSTS` | Pinned host key line(s), verified out-of-band |

The SSH account needs access to Docker and `/opt/arcticshift`, plus a read-only Git deploy key for fetching the approved commit. Restrict its key and host firewall. On the VM, authenticate Docker to GHCR with a read-only package credential if the repository/package is private. The workflow uses its GitHub token to push the image. The workflow fetches and checks out the exact triggering commit on the host before invoking the deployment script.

Run **Actions → Deploy production**, type `DEPLOY`, and approve the environment if required. The workflow builds the runner image tagged with the commit SHA plus a dedicated `-migrator` image, then invokes the host deploy script. The deployment host must have a Git checkout with an `origin` remote and a read-only deploy key. The workflow fetches and checks out the exact approved triggering commit before deploying; no branch tip is pulled implicitly.

## Database, migration and release sequence

- PostgreSQL is a separate Compose service on a private network with a persistent named volume.
- `scripts/deploy-production.sh` creates a pre-deploy custom-format dump, pulls the immutable app and migrator images, runs the migrator profile (`prisma migrate deploy`), then updates app, scheduler and proxy.
- Do not use `prisma migrate reset` in production.
- Prefer additive, backward-compatible migrations (expand → deploy compatible code → backfill → contract in a later release). App-image rollback does not reverse database migrations.
- If a migration is not backward-compatible, stop and use the database restore runbook with the app stopped; assess data loss since the backup before restoring.

## Scheduled workers

The Compose scheduler calls `POST /api/internal/observability/worker` once per minute with `Authorization: Bearer $CRON_SECRET`. It prevents overlapping local requests and logs response summaries. Keep exactly one scheduler replica per deployment unless a distributed lock is added. Vercel deployments may use the existing `vercel.json` cron instead; its current once-per-minute schedule requires a Vercel plan that supports per-minute cron execution. Vercel Hobby is limited to daily cron execution, so use an external scheduler for the worker on Hobby. Do not run both schedulers against the same production deployment without a deliberate duplicate-worker review.

## Monitoring and alerting

- Container health checks: database readiness and application `/api/health` (which checks PostgreSQL connectivity).
- Inspect `docker compose ... ps` and `docker compose ... logs --since=15m app scheduler database`.
- Configure an external uptime monitor against `https://YOUR_HOST/api/health` and alert on non-2xx/latency. The health endpoint is a liveness/readiness check, not a complete Airbyte dependency check.
- Configure host monitoring for CPU, memory, disk, inode, PostgreSQL volume growth, container restarts and TLS expiry. Alert before disk exhaustion.
- Forward structured container logs to a durable log service; Docker's local rotated logs are not an audit archive.
- Configure provider-side Airbyte alerts and ArcticShift's in-app alert rules after the first healthy migration. External PagerDuty/email delivery is not included by this phase.

## Backups and restore

Run `./scripts/backup-postgres.sh` daily from host cron/systemd timer. Example root/user crontab (adjust path and account):

```cron
15 2 * * * cd /opt/arcticshift && ./scripts/backup-postgres.sh >> /var/log/arcticshift-backup.log 2>&1
```

Backups are custom-format dumps, checksummed, mode 0600 and retained locally for 14 days by default. For automated off-host replication, install and configure `rclone` for the deployment account, create a dedicated `crypt` remote backed by restricted object storage, and set `BACKUP_REMOTE` to that remote path in `.env.production` (for example `arcticshift-crypt:production`). The backup script uploads both the dump and checksum after validating the local archive. Apply object-store versioning/lifecycle and access controls; separately back up `APP_ENCRYPTION_KEY`. Test restores at least quarterly in an isolated database. A backup is only considered valid after checksum and restore verification.

To restore, stop app/scheduler and run `./scripts/restore-postgres.sh backups/<backup>.dump`. The script verifies its checksum and requires typing `RESTORE`; it replaces the current database. Verify health, authentication, tenant data, encrypted credential decryption and migration history before reopening traffic.

## Rollback

- The deployment script stores the last healthy image tag in `.deployment/last-image`.
- If the new app fails its health check, it automatically restores the previous app/scheduler image.
- This only rolls back application binaries. It does not roll back Prisma migrations.
- For a database-level rollback, restore the pre-deploy dump only after stopping writes and evaluating the recovery point/data-loss window.
- Keep the previous image available in GHCR and preserve deployment logs, backup checksum and release SHA.

## Production acceptance checklist

- [ ] HTTPS, DNS, reverse proxy and firewall verified; app port not public.
- [ ] PostgreSQL persistent volume, disk alerts and connection limits verified.
- [ ] Production secrets installed, least-privilege and backed up securely.
- [ ] Auth0 callback/logout/web origins verified.
- [ ] Migration job completed and Prisma migration status reviewed.
- [ ] App and single scheduler healthy; worker requests authorized and succeeding.
- [ ] External uptime and host/database monitoring alert tested.
- [ ] Encrypted off-host backup completed and restore drill passed.
- [ ] Previous image retained; app rollback and DB restore runbooks rehearsed.
- [ ] Phase 7 production acceptance passed: destination data independently verified, worker/recovery behavior checked, and the evidence report retained.

## Current status and limitations

Repository deployment assets are implemented. No production host, DNS, TLS, Auth0 production application, GitHub environment secrets, database volume, off-site backup bucket, or monitoring destination were supplied or configured from this session. No production deployment, migration against a production database, backup restore drill, or rollback exercise is claimed. Complete the one-time provisioning and acceptance checklist before routing customer traffic.
