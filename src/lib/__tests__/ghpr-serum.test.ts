import { describe, expect, it } from 'vitest';
import {
    adjustGhprSerumStockSchema,
    createGhprSerumStockSchema,
    getSerumExpiryStatus,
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
});
