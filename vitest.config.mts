import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Vitest resolves modules with Vite, so the `@/*` path mapping from
 * `tsconfig.json` is not honoured on its own. Domain modules import each other
 * through that alias (e.g. `@/db/schema`), which made any test touching them
 * fail to load — the reason recipient/routing logic had no regression coverage.
 */
export default defineConfig({
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./src', import.meta.url)),
        },
    },
    test: {
        environment: 'node',
    },
});
