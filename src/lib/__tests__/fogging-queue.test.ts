import { describe, expect, it, vi } from 'vitest';

vi.mock('@/db', () => ({
    getDb: () => ({}),
}));

import { shouldIncludeInFoggingQueue } from '@/lib/domain/fogging';
import { resolveHasDoneFogging } from '@/lib/domain/surveillance-report';

describe('shouldIncludeInFoggingQueue', () => {
    it('excludes CLOSED reports without fogging cycles', () => {
        expect(
            shouldIncludeInFoggingQueue({
                status: 'CLOSED',
                hasFoggingCycles: false,
            }),
        ).toBe(false);
    });

    it('includes CLOSED reports that have fogging cycles', () => {
        expect(
            shouldIncludeInFoggingQueue({
                status: 'CLOSED',
                hasFoggingCycles: true,
            }),
        ).toBe(true);
    });

    it.each([
        'FOGGING_REQUIRED',
        'SIKLUS_1_DONE',
        'SIKLUS_2_SCHEDULED',
        'SIKLUS_2_DONE',
    ])('includes active fogging status %s regardless of cycle rows', (status) => {
        expect(
            shouldIncludeInFoggingQueue({ status, hasFoggingCycles: false }),
        ).toBe(true);
        expect(
            shouldIncludeInFoggingQueue({ status, hasFoggingCycles: true }),
        ).toBe(true);
    });

    it.each(['VERIFIED', 'PE_COMPLETED', 'ASSIGNED', 'REJECTED'])(
        'excludes non-fogging status %s',
        (status) => {
            expect(
                shouldIncludeInFoggingQueue({
                    status,
                    hasFoggingCycles: false,
                }),
            ).toBe(false);
            expect(
                shouldIncludeInFoggingQueue({ status, hasFoggingCycles: true }),
            ).toBe(false);
        },
    );
});

describe('resolveHasDoneFogging', () => {
    it('returns false for CLOSED without a completed fogging cycle', () => {
        expect(resolveHasDoneFogging('CLOSED', false)).toBe(false);
    });

    it('returns true for CLOSED with a completed fogging cycle', () => {
        expect(resolveHasDoneFogging('CLOSED', true)).toBe(true);
    });

    it.each(['SIKLUS_1_DONE', 'SIKLUS_2_SCHEDULED', 'SIKLUS_2_DONE'])(
        'returns true for %s even when hasDoneCycle is false',
        (status) => {
            expect(resolveHasDoneFogging(status, false)).toBe(true);
        },
    );

    it.each(['FOGGING_REQUIRED', 'VERIFIED'])(
        'returns false for %s when hasDoneCycle is false',
        (status) => {
            expect(resolveHasDoneFogging(status, false)).toBe(false);
        },
    );
});
