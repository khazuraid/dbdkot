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
# Full install, cached on the manifests alone with BuildKit npm cache mount.
#
# Lifecycle scripts are off so `redis-memory-server` (a test devDependency)
# never tries to compile Redis from source. `esbuild` ships prebuilt binaries
# via optionalDependencies, so `build:runtime` works cleanly without scripts.
FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,id=wali-epi-npm,target=/root/.npm \
    npm ci --ignore-scripts --prefer-offline --no-audit --no-fund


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

# Run esbuild runtime bundling in parallel with `next build` using a persistent
# BuildKit cache mount for `.next/cache`, then prune non-runtime traced files
# and split `standalone/node_modules` into its own cacheable layer.
RUN --mount=type=cache,id=wali-epi-next-cache,target=/app/.next/cache \
    sh -ec ' \
        npm run build:runtime & \
        RUNTIME_PID=$!; \
        NODE_OPTIONS="--max-old-space-size=3072" npm run build; \
        wait "$RUNTIME_PID"; \
    ' \
    && mkdir -p /app/drizzle-runtime/meta \
    && cp /app/drizzle/*.sql /app/drizzle-runtime/ \
    && cp /app/drizzle/meta/_journal.json /app/drizzle-runtime/meta/ \
    && rm -rf /app/.next/standalone/src \
              /app/.next/standalone/drizzle \
              /app/.next/standalone/.env* \
    && find /app/.next/standalone/node_modules -type f \( \
           -name '*.map' -o \
           -name '*.d.ts' -o \
           -name 'README*' -o \
           -name 'CHANGELOG*' -o \
           -name 'HISTORY*' -o \
           -name '*.md' \
       \) -delete \
    && mv /app/.next/standalone/node_modules /app/standalone-node-modules


# ── runner ───────────────────────────────────────────────────────────
FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
# Keep V8 heap bounded so GC runs proactively instead of hitting container OOM.
# Override per-service in compose.yaml / compose.coolify.yaml when needed.
ENV NODE_OPTIONS="--max-old-space-size=384"

# Combine user creation and writable upload dirs into one permanently cached layer.
RUN addgroup -S -g 1001 nodejs \
    && adduser -S -u 1001 -G nodejs nextjs \
    && mkdir -p /app/uploads/attachments /app/uploads/exports \
    && chown -R nextjs:nodejs /app/uploads

# Ordered from most stable -> most frequently changed so layer cache &
# registry push/pull skip unchanged layers (~48 MB node_modules, ~5 MB public).
COPY --from=build --chown=nextjs:nodejs /app/standalone-node-modules ./node_modules
COPY --from=build --chown=nextjs:nodejs /app/public ./public
COPY --from=build --chown=nextjs:nodejs /app/drizzle-runtime ./drizzle
COPY --from=build --chown=nextjs:nodejs --chmod=755 /app/docker-entrypoint.sh ./docker-entrypoint.sh
COPY --from=build --chown=nextjs:nodejs /app/dist-runtime ./dist-runtime
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./

VOLUME /app/uploads

USER nextjs
EXPOSE 3000

# Liveness only: no `?ready=1`, so a transient database blip never gets a
# healthy container restarted. Load balancers / deploy gates should probe
# `/api/health?ready=1` instead.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/api/health || exit 1

CMD ["/app/docker-entrypoint.sh"]
