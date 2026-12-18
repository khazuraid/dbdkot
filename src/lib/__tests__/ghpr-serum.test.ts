import { describe, expect, it } from 'vitest';
import {
    adjustGhprSerumStockSchema,
    createGhprSerumStockSchema,
    getSerumExpiryStatus,
    planFefoStockDeduction,
    transferGhprSerumStockSchema,
    type FefoStockCandidate,
} from '../domain/ghpr-serum-contracts';

describe('GHPR Rabies Serum (SAR/VAR) contracts & expiry helpers', () => {
    it('validates createGhprSerumStockSchema payloads', () => {
        const ok = createGhprSerumStockSchema.safeParse({
            name: 'Equirab SAR Heterolog',
            productType: 'SAR',
            sarSubtype: 'HETEROLOG_KUDA',
            brand: 'Bharat',
            batchNumber: 'EQ-2026-01',
            expiryDate: '2027-06-30',
            unit: 'vial',
            currentStock: 25,
            minimumStock: 5,
            institutionId: '11111111-1111-4111-8111-111111111111',
        });
        expect(ok.success).toBe(true);

        const badQty = createGhprSerumStockSchema.safeParse({
            name: 'Verorab',
            productType: 'VAR',
            batchNumber: 'VR-01',
            expiryDate: '2027-01-01',
            currentStock: -3,
            institutionId: '11111111-1111-4111-8111-111111111111',
        });
        expect(badQty.success).toBe(false);
    });

    it('validates adjustGhprSerumStockSchema for IN and OUT movements', () => {
        expect(
            adjustGhprSerumStockSchema.safeParse({
                id: '11111111-1111-4111-8111-111111111111',
                direction: 'IN',
                quantity: 10,
                reason: 'Dropping dari Kemenkes RI',
            }).success,
        ).toBe(true);

        expect(
            adjustGhprSerumStockSchema.safeParse({
                id: '11111111-1111-4111-8111-111111111111',
                direction: 'OUT',
                quantity: 0,
                reason: 'Distribusi',
            }).success,
        ).toBe(false);

        expect(
            adjustGhprSerumStockSchema.safeParse({
                id: '11111111-1111-4111-8111-111111111111',
                direction: 'OUT',
                quantity: 2,
                reason: 'ok',
            }).success,
        ).toBe(false);
    });

    it('detects EXPIRED, EXPIRING_SOON, and OK serum expiry statuses', () => {
        const ref = new Date('2026-12-15T00:00:00Z');
        expect(getSerumExpiryStatus('2026-12-01', ref)).toBe('EXPIRED');
        expect(getSerumExpiryStatus('2027-02-01', ref)).toBe('EXPIRING_SOON');
        expect(getSerumExpiryStatus('2027-12-31', ref)).toBe('OK');
    });

    it('accepts SABU (Serum Anti Bisa Ular) in createGhprSerumStockSchema', () => {
        const sabuOk = createGhprSerumStockSchema.safeParse({
            name: 'Biosave SABU Polivalen',
            productType: 'SABU',
            brand: 'Bio Farma',
            batchNumber: 'SABU-2026-01',
            expiryDate: '2027-08-30',
            unit: 'vial',
            currentStock: 12,
            minimumStock: 4,
            institutionId: '11111111-1111-4111-8111-111111111111',
        });
        expect(sabuOk.success).toBe(true);
    });

    it('validates transferGhprSerumStockSchema payloads', () => {
        expect(
            transferGhprSerumStockSchema.safeParse({
                sourceStockId: '11111111-1111-4111-8111-111111111111',
                targetInstitutionId: '22222222-2222-4222-8222-222222222222',
                quantity: 10,
                reason: 'Distribusi rutin ke PKM Kesambi',
            }).success,
        ).toBe(true);

        expect(
            transferGhprSerumStockSchema.safeParse({
                sourceStockId: '11111111-1111-4111-8111-111111111111',
                targetInstitutionId: '22222222-2222-4222-8222-222222222222',
                quantity: 0,
                reason: 'Distribusi',
            }).success,
        ).toBe(false);

        expect(
            transferGhprSerumStockSchema.safeParse({
                sourceStockId: '11111111-1111-4111-8111-111111111111',
                targetInstitutionId: '22222222-2222-4222-8222-222222222222',
                quantity: 5,
                reason: 'ok',
            }).success,
        ).toBe(false);
    });

    it('plans FEFO VAR deductions with batch matching, multi-batch split, Dinkes fallback, expiry skipping, and strict zero-debt rejection', () => {
        const refNow = new Date('2026-12-18T00:00:00Z');
        const candidates: FefoStockCandidate[] = [
            {
                id: 'stk-expired',
                institutionId: 'pkm-kesambi',
                institutionName: 'PKM Kesambi',
                institutionType: 'PUSKESMAS',
                batchNumber: 'B-OLD-EXP',
                expiryDate: '2026-12-01T23:59:59Z',
                currentStock: 10,
                unit: 'vial',
                isActive: true,
            },
            {
                id: 'stk-kesambi-late',
                institutionId: 'pkm-kesambi',
                institutionName: 'PKM Kesambi',
                institutionType: 'PUSKESMAS',
                batchNumber: 'B-KES-2',
                expiryDate: '2027-09-30T23:59:59Z',
                currentStock: 5,
                unit: 'vial',
                isActive: true,
            },
            {
                id: 'stk-kesambi-early',
                institutionId: 'pkm-kesambi',
                institutionName: 'PKM Kesambi',
                institutionType: 'PUSKESMAS',
                batchNumber: 'B-KES-1',
                expiryDate: '2027-03-31T23:59:59Z',
                currentStock: 1,
                unit: 'vial',
                isActive: true,
            },
            {
                id: 'stk-dinkes',
                institutionId: 'dinkes',
                institutionName: 'Gudang Dinkes',
                institutionType: 'DINAS_KESEHATAN',
                batchNumber: 'B-DK-1',
                expiryDate: '2027-06-30T23:59:59Z',
                currentStock: 2,
                unit: 'vial',
                isActive: true,
            },
        ];

        // 1. Zagreb H-0 (2 vials) at PKM Kesambi splits FEFO: 1 from B-KES-1 (earlier) + 1 from B-KES-2 (later), skipping expired
        const splitPlan = planFefoStockDeduction({
            candidates,
            neededQty: 2,
            preferredInstitutionIds: ['pkm-kesambi'],
            allowDinkesFallback: true,
            now: refNow,
        });
        expect(splitPlan.ok).toBe(true);
        expect(splitPlan.shortfallQty).toBe(0);
        expect(splitPlan.allocations).toEqual([
            {
                stockId: 'stk-kesambi-early',
                institutionId: 'pkm-kesambi',
                institutionName: 'PKM Kesambi',
                batchNumber: 'B-KES-1',
                quantity: 1,
                unit: 'vial',
            },
            {
                stockId: 'stk-kesambi-late',
                institutionId: 'pkm-kesambi',
                institutionName: 'PKM Kesambi',
                batchNumber: 'B-KES-2',
                quantity: 1,
                unit: 'vial',
            },
        ]);

        // 2. Explicit batch match prioritizes requested batch
        const batchMatchPlan = planFefoStockDeduction({
            candidates,
            neededQty: 2,
            preferredInstitutionIds: ['pkm-kesambi'],
            preferredBatchNumber: 'B-KES-2',
            allowDinkesFallback: true,
            now: refNow,
        });
        expect(batchMatchPlan.ok).toBe(true);
        expect(batchMatchPlan.allocations[0]).toMatchObject({
            stockId: 'stk-kesambi-late',
            quantity: 2,
        });

        // 3. Non-RC Puskesmas (PKM Majasem) has 0 stock -> automatic fallback to Dinkes FEFO
        const fallbackPlan = planFefoStockDeduction({
            candidates,
            neededQty: 2,
            preferredInstitutionIds: ['pkm-majasem'],
            allowDinkesFallback: true,
            now: refNow,
        });
        expect(fallbackPlan.ok).toBe(true);
        expect(fallbackPlan.allocations).toEqual([
            {
                stockId: 'stk-dinkes',
                institutionId: 'dinkes',
                institutionName: 'Gudang Dinkes',
                batchNumber: 'B-DK-1',
                quantity: 2,
                unit: 'vial',
            },
        ]);

        // 4. Explicit cross-kecamatan source (allowDinkesFallback: false) rejects strictly when selected source has 0 active stock
        const explicitEmpty = planFefoStockDeduction({
            candidates,
            neededQty: 2,
            preferredInstitutionIds: ['pkm-sitopeng'],
            allowDinkesFallback: false,
            now: refNow,
        });
        expect(explicitEmpty.ok).toBe(false);
        expect(explicitEmpty.totalAvailable).toBe(0);
        expect(explicitEmpty.shortfallQty).toBe(2);

        // 5. Insufficient stock across facility + Dinkes (need 3, Dinkes only has 2) rejects strictly (no debt)
        const strictShort = planFefoStockDeduction({
            candidates,
            neededQty: 3,
            preferredInstitutionIds: ['pkm-majasem'],
            allowDinkesFallback: true,
            now: refNow,
        });
        expect(strictShort.ok).toBe(false);
        expect(strictShort.totalAvailable).toBe(2);
        expect(strictShort.shortfallQty).toBe(1);
    });
});
