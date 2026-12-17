import { describe, expect, it } from 'vitest';
import { resolveNewCaseWaTargets } from '../domain/wa-routing';

describe('resolveNewCaseWaTargets', () => {
    it('routes RUMAH_SAKIT new cases to both Puskesmas and Dinkes when mapped locally', () => {
        expect(
            resolveNewCaseWaTargets('RUMAH_SAKIT', {
                hasAssignedPuskesmas: true,
                isCrossBorder: false,
            }),
        ).toEqual({
            notifyPuskesmasWa: true,
            notifyDinkesWa: true,
        });
    });

    it('routes RUMAH_SAKIT cross-border or unmapped cases to Dinkes only', () => {
        expect(
            resolveNewCaseWaTargets('RUMAH_SAKIT', {
                hasAssignedPuskesmas: true,
                isCrossBorder: true,
            }),
        ).toEqual({
            notifyPuskesmasWa: false,
            notifyDinkesWa: true,
        });

        expect(
            resolveNewCaseWaTargets('RUMAH_SAKIT', {
                hasAssignedPuskesmas: false,
                isCrossBorder: false,
            }),
        ).toEqual({
            notifyPuskesmasWa: false,
            notifyDinkesWa: true,
        });
    });

    it('routes PUSKESMAS new cases strictly to Dinkes only', () => {
        expect(
            resolveNewCaseWaTargets('PUSKESMAS', {
                hasAssignedPuskesmas: true,
                isCrossBorder: false,
            }),
        ).toEqual({
            notifyPuskesmasWa: false,
            notifyDinkesWa: true,
        });

        expect(
            resolveNewCaseWaTargets('PUSKESMAS', {
                hasAssignedPuskesmas: false,
                isCrossBorder: true,
            }),
        ).toEqual({
            notifyPuskesmasWa: false,
            notifyDinkesWa: true,
        });
    });

    it('routes DINKES and ADMIN new cases to assigned Puskesmas, falling back to Dinkes when unmapped or cross-border', () => {
        expect(
            resolveNewCaseWaTargets('DINKES', {
                hasAssignedPuskesmas: true,
                isCrossBorder: false,
            }),
        ).toEqual({
            notifyPuskesmasWa: true,
            notifyDinkesWa: false,
        });

        expect(
            resolveNewCaseWaTargets('ADMIN', {
                hasAssignedPuskesmas: true,
                isCrossBorder: false,
            }),
        ).toEqual({
            notifyPuskesmasWa: true,
            notifyDinkesWa: false,
        });

        expect(
            resolveNewCaseWaTargets('DINKES', {
                hasAssignedPuskesmas: false,
                isCrossBorder: false,
            }),
        ).toEqual({
            notifyPuskesmasWa: false,
            notifyDinkesWa: true,
        });

        expect(
            resolveNewCaseWaTargets('ADMIN', {
                hasAssignedPuskesmas: true,
                isCrossBorder: true,
            }),
        ).toEqual({
            notifyPuskesmasWa: false,
            notifyDinkesWa: true,
        });
    });
});
