# Local setup

## Requirements

- Node.js 20 or later and npm
- PostgreSQL 18
- An Auth0 application
- A hosted or self-managed data-movement service for live connector operations

## PostgreSQL

Create an application role and database:

    CREATE ROLE arcticshift LOGIN PASSWORD 'use-a-strong-password';
    CREATE DATABASE arcticshift OWNER arcticshift;

Set DATABASE_URL and DIRECT_URL in the root .env file. For local PostgreSQL, both can use the same direct connection string:

    DATABASE_URL="postgresql://arcticshift:use-a-strong-password@localhost:5432/arcticshift?schema=public"
    DIRECT_URL="postgresql://arcticshift:use-a-strong-password@localhost:5432/arcticshift?schema=public"

The application database stores metadata and job metrics. It is not the source or destination database.

## Environment

Copy .env.example to .env. Configure DATABASE_URL, DIRECT_URL, APP_BASE_URL, AUTH0_DOMAIN, AUTH0_CLIENT_ID, AUTH0_CLIENT_SECRET, AUTH0_SECRET and APP_ENCRYPTION_KEY. Follow the variable names in src/lib/env.ts and the example file.

APP_ENCRYPTION_KEY must be exactly 64 hexadecimal characters (32 cryptographically random bytes). Keep it stable across deployments. Changing it without re-encrypting stored installation credentials makes those credentials unreadable. Never commit .env or share secrets.

## Install, migrate and run

    npm install
    npx prisma generate
    npx prisma migrate deploy
    npm run dev

Open http://localhost:3000 and sign in. Create a workspace, then use Connections to add an installation.

## Add a data-service installation

Create an API application in the external data-movement service and grant only the permissions required to list workspaces, connector definitions, sources, destinations, connections and jobs, and to create and manage those resources.

In ArcticShift, provide:
- An installation display name.
- Deployment type: hosted or self-managed.
- The external workspace ID. This is distinct from the ArcticShift workspace and project IDs.
- Application client ID and client secret.

The hosted API endpoint is preconfigured by the application. For self-managed deployments, enter the HTTPS service origin or public API base URL ending in /api/public/v1. HTTP is accepted only for localhost development.

Run Test connectivity after saving. It verifies API authentication and workspace access. It does not guarantee that every configured database connector can read or write its target.

## Network requirements

A hosted worker cannot reach a database bound only to localhost on a developer's machine. Use a reachable database endpoint, supported private networking, or deploy the data-movement service inside the network that can reach the database. Prefer TLS, least-privilege database accounts and network allowlists.

## First data flow

1. Create a project.
2. Add a source integration and destination integration in that project.
3. Discover the source streams.
4. Select streams and supported replication modes.
5. Create the pipeline and start a manual sync.
6. Monitor provider-reported job status, records, bytes, duration, and table-level counters when the provider exposes them. Missing per-table telemetry remains unavailable rather than being estimated.
7. Verify the destination data independently.

For a full walkthrough, open the in-app guide at /docs.
