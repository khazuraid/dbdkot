import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    GUIDE_CHAPTERS,
    GUIDE_FAQS,
    GUIDE_GLOSSARY,
    PDF_PANDUAN_URL,
    ROLE_QUICK_START,
} from '../guide-content';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

describe('beginner guide content & static assets', () => {
    it('contains all 9 beginner chapters with steps and valid role tags', () => {
        expect(GUIDE_CHAPTERS).toHaveLength(9);
        expect(ROLE_QUICK_START.map((q) => q.role)).toEqual([
            'RUMAH_SAKIT',
            'PUSKESMAS',
            'DINKES',
        ]);
        expect(GUIDE_GLOSSARY.length).toBeGreaterThanOrEqual(8);
        expect(GUIDE_FAQS.length).toBeGreaterThanOrEqual(8);

        for (const role of ['RUMAH_SAKIT', 'PUSKESMAS', 'DINKES'] as const) {
            const matched = GUIDE_CHAPTERS.filter((c) =>
                c.roles.includes(role),
            );
            expect(matched.length).toBeGreaterThanOrEqual(4);
        }
    });

    it('references existing WebP screenshots and a valid PDF in public/panduan/', () => {
        for (const chap of GUIDE_CHAPTERS) {
            for (const img of chap.images ?? []) {
                const abs = path.join(PUBLIC_DIR, img.src.replace(/^\//, ''));
                expect(fs.existsSync(abs)).toBe(true);
                expect(img.width).toBeGreaterThan(0);
                expect(img.height).toBeGreaterThan(0);
            }
        }

        const pdfAbs = path.join(
            PUBLIC_DIR,
            PDF_PANDUAN_URL.replace(/^\//, ''),
        );
        expect(fs.existsSync(pdfAbs)).toBe(true);
        const head = fs.readFileSync(pdfAbs).subarray(0, 5).toString('ascii');
        expect(head).toBe('%PDF-');
    });
});
