#!/bin/sh
set -eu

# Run Drizzle SQL migrations automatically before starting the Next.js server
# when deployed as a single standalone container. In Docker Compose / Coolify
# multi-service stacks (or multi-replica load-balanced setups), set
# `SKIP_DB_MIGRATE=true` on `app` so only the one-shot `migrate` service runs
# migrations once and replicas never race each other.
if [ "${SKIP_DB_MIGRATE:-false}" != "true" ] && [ -n "${DATABASE_URL:-}" ]; then
    echo "[entrypoint] Menjalankan migrasi database..."
    attempt=1
    max_attempts=5
    migrated=false

    while [ "$attempt" -le "$max_attempts" ]; do
        if [ -f /app/dist-runtime/migrate.cjs ]; then
            if node /app/dist-runtime/migrate.cjs; then
                echo "[entrypoint] Migrasi database selesai."
                migrated=true
                break
            fi
        elif npm run db:migrate; then
            echo "[entrypoint] Migrasi database selesai."
            migrated=true
            break
        fi
        echo "[entrypoint] Migrasi gagal (percobaan ${attempt}/${max_attempts}); mencoba ulang dalam 3 detik..." >&2
        attempt=$((attempt + 1))
        sleep 3
    done

    if [ "$migrated" != "true" ]; then
        echo "[entrypoint] PERINGATAN: migrasi database gagal setelah ${max_attempts} percobaan; lanjut start server dengan schema guard runtime." >&2
    fi
fi

exec node server.js
