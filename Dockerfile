# Build with: docker build -t arcticshift .
# Run with production environment variables injected by your deployment platform.
FROM node:20-bookworm-slim AS dependencies
WORKDIR /app
# Prisma schema environment placeholders are needed by client generation during npm ci.
ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build
ENV DIRECT_URL=postgresql://build:build@127.0.0.1:5432/build
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# One-off release migration image. Run it before deploying the new app image.
FROM dependencies AS migrator
WORKDIR /app
COPY prisma ./prisma
CMD ["npx", "prisma", "migrate", "deploy"]

FROM node:20-bookworm-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# Build-time placeholders only. Supply real values at runtime through the secret manager.
ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build
ENV DIRECT_URL=postgresql://build:build@127.0.0.1:5432/build
ENV AUTH0_DOMAIN=build.invalid
ENV AUTH0_CLIENT_ID=build-placeholder
ENV AUTH0_CLIENT_SECRET=build-placeholder
ENV AUTH0_SECRET=build-only-placeholder-secret-value-at-least-32-characters
ENV APP_BASE_URL=https://build.invalid
ENV APP_ENCRYPTION_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:20-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
RUN groupadd --system --gid 1001 nextjs && useradd --system --uid 1001 --gid nextjs nextjs
COPY --from=builder --chown=nextjs:nextjs /app/public ./public
COPY --from=builder --chown=nextjs:nextjs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nextjs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nextjs /app/scripts/worker-scheduler.mjs ./scripts/worker-scheduler.mjs
USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
