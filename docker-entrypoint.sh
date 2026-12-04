#!/bin/sh
set -eu

# Run Drizzle SQL migrations automatically before starting the Next.js server.
# Safe in both standalone Dockerfile deploys (e.g. Coolify Dockerfile build pack)
# and Docker Compose stacks where a dedicated `migrate` service also exists
# because every migration is idempotent.
if [ "${SKIP_DB_MIGRATE:-false}" != "true" ] && [ -n "${DATABASE_URL:-}" ]; then
    echo "[entrypoint] Menjalankan migrasi database (npm run db:migrate)..."
    attempt=1
    max_attempts=5
    migrated=false

    while [ "$attempt" -le "$max_attempts" ]; do
        if npm run db:migrate; then
            echo "[entrypoint] Migrasi database selesai."
            migrated=true
            break
        fi
        echo "[entrypoint] Migrasi gagal (percobaan ${attempt}/${max_attempts}); mencoba ulang dalam 3 detik..." >&2
        attempt=$((attempt + 1))
        sleep 3
    done

    if [ "$migrated" != "true" ]; then
        echo "[entrypoint] PERINGATAN: npm run db:migrate gagal setelah ${max_attempts} percobaan; lanjut start server dengan schema guard runtime." >&2
    fi
fi

exec node server.js
