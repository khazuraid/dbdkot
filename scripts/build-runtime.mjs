import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();
const outDir = resolve(root, 'dist-runtime');
mkdirSync(outDir, { recursive: true });

const entries = [
    {
        name: 'worker',
        entry: resolve(root, 'src/worker/index.ts'),
        outfile: resolve(outDir, 'worker.cjs'),
    },
    {
        name: 'migrate',
        entry: resolve(root, 'src/scripts/migrate.ts'),
        outfile: resolve(outDir, 'migrate.cjs'),
    },
    {
        name: 'seed-admin',
        entry: resolve(root, 'src/scripts/seed-admin.ts'),
        outfile: resolve(outDir, 'seed-admin.cjs'),
    },
];

await Promise.all(
    entries.map(async ({ name, entry, outfile }) => {
        const result = await build({
            entryPoints: [entry],
            outfile,
            bundle: true,
            platform: 'node',
            target: 'node24',
            format: 'cjs',
            minify: true,
            treeShaking: true,
            legalComments: 'none',
            tsconfig: resolve(root, 'tsconfig.worker.json'),
            metafile: true,
            logLevel: 'warning',
        });

        const outputInfo = Object.values(result.metafile.outputs)[0];
        const kb = outputInfo ? (outputInfo.bytes / 1024).toFixed(1) : '?';
        console.log(`[build-runtime] ${name} -> ${outfile} (${kb} KB)`);
    }),
);
