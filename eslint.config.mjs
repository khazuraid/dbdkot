import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const eslintConfig = defineConfig([
    ...nextVitals,
    ...nextTs,
    // Override default ignores of eslint-config-next.
    globalIgnores([
        // Default ignores of eslint-config-next:
        '.next/**',
        'out/**',
        'build/**',
        'dist-runtime/**',
        'next-env.d.ts',
        // Vendored skill bundles & generated output:
        '.claude/**',
        '.agents/**',
        '.taste-skill/**',
        'drizzle/**',
        'coverage/**',
        'public/ai/**',
    ]),
]);

export default eslintConfig;
