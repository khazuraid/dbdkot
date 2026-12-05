# syntax=docker/dockerfile:1

# One lean image serves web app, worker, migrate, and seed-admin.
# Worker, migrate, and seed-admin are pre-bundled with esbuild into standalone
# CJS files (`dist-runtime/*.cjs`), so the final runner image NEVER ships
# devDependencies, `tsx`, `drizzle-kit`, TypeScript, or the full `node_modules`
# (~965 MB saved vs copying full node_modules).

FROM node:24-alpine AS base
WORKDIR /app
# `postgres` is pure JS, so no build toolchain is needed here.
ENV NEXT_TELEMETRY_DISABLED=1


# ── deps ─────────────────────────────────────────────────────────────
# Full install, cached on the manifests alone.
#
# Lifecycle scripts are off so `redis-memory-server` (a test devDependency)
# never tries to compile Redis from source. `esbuild` ships prebuilt binaries
# via optionalDependencies, so `build:runtime` works cleanly without scripts.
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts


# ── build ────────────────────────────────────────────────────────────
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# `next build` prerenders the static routes, and the dynamic ones are only
# compiled — no page is rendered at build time, so no database is contacted.
# A placeholder is enough to satisfy a module that reads DATABASE_URL at
# import; the real value arrives at run time.
ARG NEXT_PUBLIC_APP_NAME=WALI-EPI
ARG NEXT_PUBLIC_APP_URL=
ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build
ENV NEXT_PUBLIC_APP_NAME=${NEXT_PUBLIC_APP_NAME}
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL}
ENV BETTER_AUTH_URL=http://localhost:3000

RUN npm run build \
    && npm run build:runtime \
    && mkdir -p /app/drizzle-runtime/meta \
    && cp /app/drizzle/*.sql /app/drizzle-runtime/ \
    && cp /app/drizzle/meta/_journal.json /app/drizzle-runtime/meta/


# ── runner ───────────────────────────────────────────────────────────
FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
# Keep V8 heap bounded so GC runs proactively instead of hitting container OOM.
# Override per-service in compose.yaml / compose.coolify.yaml when needed.
ENV NODE_OPTIONS="--max-old-space-size=384"

RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs

# `output: 'standalone'` gives a server that carries only the traced runtime
# modules (~73 MB), never the full ~965 MB node_modules tree.
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=build --chown=nextjs:nodejs /app/public ./public

# Pre-bundled worker, SQL migrator, and admin seeder (~5 MB total) plus only
# the SQL migration files + journal (~50 KB, excluding large snapshot JSONs).
COPY --from=build --chown=nextjs:nodejs /app/dist-runtime ./dist-runtime
COPY --from=build --chown=nextjs:nodejs /app/drizzle-runtime ./drizzle
COPY --from=build --chown=nextjs:nodejs /app/docker-entrypoint.sh ./docker-entrypoint.sh

# Attachments and exports are written to disk, so the directory must exist and
# be writable by the unprivileged user. Mount a shared volume (or NFS/S3 for
# multi-node load balancing) at /app/uploads.
RUN chmod +x /app/docker-entrypoint.sh \
    && mkdir -p /app/uploads/attachments /app/uploads/exports \
    && chown -R nextjs:nodejs /app/uploads
VOLUME /app/uploads

USER nextjs
EXPOSE 3000

# Liveness only: no `?ready=1`, so a transient database blip never gets a
# healthy container restarted. Load balancers / deploy gates should probe
# `/api/health?ready=1` instead.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/api/health || exit 1

CMD ["/app/docker-entrypoint.sh"]
