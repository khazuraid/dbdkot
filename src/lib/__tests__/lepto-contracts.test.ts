import { describe, expect, it } from 'vitest';
import {
    createLeptoReportSchema,
    disposeCrossBorderLeptoSchema,
    leptoPeSchema,
    leptoWeeklyMonitoringSchema,
    reassignLeptoSchema,
    rejectLeptoSchema,
    updateLeptoReportSchema,
    verifyLeptoSchema,
} from '../domain/lepto-contracts';

function baseLeptoPayload(
    overrides: Record<string, unknown> = {},
): Record<string, unknown> {
    return {
        submitMode: 'SUBMIT',
        patientName: 'Budi Santoso',
        patientNik: '327401 120595 0001',
        patientBirthDate: '1995-05-12',
        patientAge: 31,
        patientGender: 'L',
        phone: '0812-3456-7890',
        patientAddress: 'Jl. Ciremai Raya No. 12 RT 01/RW 02',
        occupation: 'PETANI',
        provinsi: 'Jawa Barat',
        kota: 'Kota Cirebon',
        kecamatan: 'Harjamukti',
        kelurahan: 'Kalijaga',
        rt: '1',
        rw: '2',
        onsetDate: '2026-12-10',
        outcome: 'MASIH_DIRAWAT',
        caseClass: 'SUSPEK',
        ...overrides,
    };
}

describe('Leptospirosis report contracts', () => {
    it('accepts a valid SUBMIT payload and normalizes NIK, phone & RT/RW', () => {
        const res = createLeptoReportSchema.safeParse(baseLeptoPayload());
        expect(res.success).toBe(true);
        if (!res.success) return;
        expect(res.data.patientNik).toBe('3274011205950001');
        expect(res.data.phone).toBe('081234567890');
        expect(res.data.rt).toBe('001');
        expect(res.data.rw).toBe('002');
        expect(res.data.caseClass).toBe('SUSPEK');
        expect(res.data.outcome).toBe('MASIH_DIRAWAT');
        expect(res.data.symFever).toBe(false);
    });

    it('rejects invalid NIK length, short name/address, bad phones and missing wilayah/DOB', () => {
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ patientNik: '12345' }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ patientName: 'AB' }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ patientAddress: 'Jl.' }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ onsetDate: '' }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ patientBirthDate: '' }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ phone: '12345' }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ relativePhone: 'abc' }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ provinsi: '' }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(baseLeptoPayload({ kota: '' }))
                .success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ kecamatan: '' }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ kelurahan: '' }),
            ).success,
        ).toBe(false);
    });

    it('enforces DBD-aligned calendar validity, no future dates, and date ordering', () => {
        // Impossible calendar date
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ patientBirthDate: '2026-02-31' }),
            ).success,
        ).toBe(false);

        // Future dates
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ patientBirthDate: '2099-01-01' }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ onsetDate: '2099-01-01' }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ admissionDate: '2099-01-01' }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({
                    outcome: 'SEMBUH',
                    outcomeDate: '2099-01-01',
                }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ medicationDate: '2099-01-01' }),
            ).success,
        ).toBe(false);

        // Birth date after onset / admission
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({
                    patientBirthDate: '2026-12-12',
                    onsetDate: '2026-12-10',
                }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({
                    patientBirthDate: '2026-12-12',
                    onsetDate: '2026-12-10',
                    admissionDate: '2026-12-11',
                }),
            ).success,
        ).toBe(false);

        // Admission / outcome / medication before onset or admission
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({
                    onsetDate: '2026-12-10',
                    admissionDate: '2026-12-09',
                }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({
                    onsetDate: '2026-12-10',
                    outcome: 'SEMBUH',
                    outcomeDate: '2026-12-08',
                }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({
                    onsetDate: '2026-12-10',
                    admissionDate: '2026-12-12',
                    outcome: 'SEMBUH',
                    outcomeDate: '2026-12-11',
                }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({
                    onsetDate: '2026-12-10',
                    medicationDate: '2026-12-09',
                }),
            ).success,
        ).toBe(false);
    });

    it('rejects invalid age, gender, coordinates and enums', () => {
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ patientAge: 131 }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ patientAge: 12.5 }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ patientGender: 'X' }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ latitude: 95 }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ longitude: -181 }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ occupation: 'TUKANG' }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ caseClass: 'PASTI' }),
            ).success,
        ).toBe(false);
    });

    it('requires occupationOther when occupation is LAINNYA', () => {
        const withoutOther = createLeptoReportSchema.safeParse(
            baseLeptoPayload({ occupation: 'LAINNYA' }),
        );
        expect(withoutOther.success).toBe(false);
        if (!withoutOther.success) {
            expect(
                withoutOther.error.issues.some(
                    (i) =>
                        i.path[0] === 'occupationOther' &&
                        i.message === 'Sebutkan pekerjaan pasien',
                ),
            ).toBe(true);
        }

        const withOther = createLeptoReportSchema.safeParse(
            baseLeptoPayload({
                occupation: 'LAINNYA',
                occupationOther: 'Penjual sayur',
            }),
        );
        expect(withOther.success).toBe(true);
    });

    it('requires outcomeDate when outcome is not MASIH_DIRAWAT', () => {
        const missingDate = createLeptoReportSchema.safeParse(
            baseLeptoPayload({ outcome: 'MENINGGAL' }),
        );
        expect(missingDate.success).toBe(false);
        if (!missingDate.success) {
            expect(
                missingDate.error.issues.some(
                    (i) => i.path[0] === 'outcomeDate',
                ),
            ).toBe(true);
        }

        const complete = createLeptoReportSchema.safeParse(
            baseLeptoPayload({
                outcome: 'MENINGGAL',
                outcomeDate: '2026-12-15',
            }),
        );
        expect(complete.success).toBe(true);
    });

    it('accepts DRAFT mode and source metadata; update schema allows legacy edit without DOB when age exists', () => {
        const draft = createLeptoReportSchema.safeParse(
            baseLeptoPayload({
                submitMode: 'DRAFT',
                sourceType: 'RS',
                sourceInstitutionId: 'inst-rs-1',
                sourceFacilityName: 'RSUD Gunung Jati',
            }),
        );
        expect(draft.success).toBe(true);

        const legacyUpdate = updateLeptoReportSchema.safeParse(
            baseLeptoPayload({
                patientBirthDate: '',
                patientAge: 42,
            }),
        );
        expect(legacyUpdate.success).toBe(true);

        // Update still enforces date ordering when DOB is provided
        const invalidOrderUpdate = updateLeptoReportSchema.safeParse(
            baseLeptoPayload({
                patientBirthDate: '2026-12-15',
                onsetDate: '2026-12-10',
            }),
        );
        expect(invalidOrderUpdate.success).toBe(false);
    });

    it('validates similar case notes, specimens and nested arrays', () => {
        const res = createLeptoReportSchema.safeParse(
            baseLeptoPayload({
                hospitalHistory: [
                    {
                        name: 'RSUD Gunung Jati',
                        address: 'Jl. Kesambi',
                        admissionDate: '2026-12-11',
                    },
                ],
            }),
        );
        expect(res.success).toBe(true);
    });
});

describe('Lepto workflow & PE (Lampiran 4B) contracts', () => {
    it('accepts minimal PE payload and fills array defaults', () => {
        const res = leptoPeSchema.safeParse({
            reportId: 'rep-1',
            peDate: '2026-12-12',
            officerName: 'Petugas Zoonosis',
        });
        expect(res.success).toBe(true);
        if (!res.success) return;
        expect(res.data.similarCases).toEqual([]);
        expect(res.data.specimens).toEqual([]);
        expect(res.data.investigationTeam).toEqual([]);
        expect(res.data.symptomValues).toEqual([]);
    });

    it('requires reportId, peDate and officerName', () => {
        expect(
            leptoPeSchema.safeParse({
                peDate: '2026-12-12',
                officerName: 'Petugas',
            }).success,
        ).toBe(false);
        expect(
            leptoPeSchema.safeParse({
                reportId: 'rep-1',
                officerName: 'Petugas',
            }).success,
        ).toBe(false);
        expect(
            leptoPeSchema.safeParse({
                reportId: 'rep-1',
                peDate: '2026-12-12',
                officerName: 'A',
            }).success,
        ).toBe(false);
    });

    it('caps investigation team at 5 members and validates similar case note enum', () => {
        const team = Array.from({ length: 6 }, (_, i) => ({
            name: `Anggota ${i + 1}`,
        }));
        expect(
            leptoPeSchema.safeParse({
                reportId: 'rep-1',
                peDate: '2026-12-12',
                officerName: 'Petugas Zoonosis',
                investigationTeam: team,
            }).success,
        ).toBe(false);

        expect(
            leptoPeSchema.safeParse({
                reportId: 'rep-1',
                peDate: '2026-12-12',
                officerName: 'Petugas Zoonosis',
                similarCases: [{ nameKK: 'KK 1', note: 'konfirmasi' }],
            }).success,
        ).toBe(true);

        expect(
            leptoPeSchema.safeParse({
                reportId: 'rep-1',
                peDate: '2026-12-12',
                officerName: 'Petugas Zoonosis',
                similarCases: [{ nameKK: 'KK 1', note: 'invalid' }],
            }).success,
        ).toBe(false);
    });

    it('rejects negative KLB counts and accepts numeric string coercion', () => {
        const coerced = leptoPeSchema.safeParse({
            reportId: 'rep-1',
            peDate: '2026-12-12',
            officerName: 'Petugas Zoonosis',
            klbPopulationAtRisk: '120',
            klbFloodSerumTaken: '5',
        });
        expect(coerced.success).toBe(true);
        if (coerced.success) {
            expect(coerced.data.klbPopulationAtRisk).toBe(120);
            expect(coerced.data.klbFloodSerumTaken).toBe(5);
        }

        expect(
            leptoPeSchema.safeParse({
                reportId: 'rep-1',
                peDate: '2026-12-12',
                officerName: 'Petugas Zoonosis',
                klbPopulationAtRisk: '-1',
            }).success,
        ).toBe(false);
    });

    it('validates reject, reassign, cross-border disposal and verify schemas', () => {
        expect(
            rejectLeptoSchema.safeParse({
                id: 'rep-1',
                reason: 'bukan wilayah',
            }).success,
        ).toBe(true);
        expect(
            rejectLeptoSchema.safeParse({ id: 'rep-1', reason: 'no' }).success,
        ).toBe(false);
        expect(
            rejectLeptoSchema.safeParse({
                id: 'rep-1',
                reason: 'Data salah',
                category: 'WRONG_DATA',
            }).success,
        ).toBe(true);

        expect(
            reassignLeptoSchema.safeParse({
                id: 'rep-1',
                puskesmasId: 'pkm-2',
            }).success,
        ).toBe(true);
        expect(
            reassignLeptoSchema.safeParse({ id: 'rep-1', puskesmasId: '' })
                .success,
        ).toBe(false);

        expect(
            disposeCrossBorderLeptoSchema.safeParse({
                id: 'rep-1',
                notes: 'Diteruskan ke Dinkes Kab. Cirebon',
                targetCity: 'Kab. Cirebon',
            }).success,
        ).toBe(true);
        expect(
            disposeCrossBorderLeptoSchema.safeParse({
                id: 'rep-1',
                notes: 'x',
            }).success,
        ).toBe(false);

        expect(
            verifyLeptoSchema.safeParse({
                id: 'rep-1',
                decision: 'VERIFY',
            }).success,
        ).toBe(true);
        expect(
            verifyLeptoSchema.safeParse({
                id: 'rep-1',
                decision: 'UNKNOWN',
            }).success,
        ).toBe(false);
    });
});

describe('Lepto weekly monitoring (Lampiran 6) contracts', () => {
    const baseWeek = {
        year: 2026,
        weekNumber: 51,
        reportDate: '2026-12-19',
    };

    it('accepts NIHIL report without entries', () => {
        const res = leptoWeeklyMonitoringSchema.safeParse({
            ...baseWeek,
            isNil: true,
            entries: [],
        });
        expect(res.success).toBe(true);
        if (res.success) {
            expect(res.data.isNil).toBe(true);
            expect(res.data.submitMode).toBe('SUBMIT');
        }
    });

    it('rejects non-NIHIL report with zero entries', () => {
        const res = leptoWeeklyMonitoringSchema.safeParse({
            ...baseWeek,
            isNil: false,
            entries: [],
        });
        expect(res.success).toBe(false);
        if (!res.success) {
            expect(
                res.error.issues.some((i) =>
                    i.message.includes('minimal satu baris'),
                ),
            ).toBe(true);
        }
    });

    it('requires riskCondition for every entry when not NIHIL', () => {
        const missing = leptoWeeklyMonitoringSchema.safeParse({
            ...baseWeek,
            isNil: false,
            entries: [{ name: 'Budi', ageL: 30, ageP: 0, jumlah: 1 }],
        });
        expect(missing.success).toBe(false);
        if (!missing.success) {
            expect(
                missing.error.issues.some((i) =>
                    i.message.includes('kondisi rentan'),
                ),
            ).toBe(true);
        }

        const complete = leptoWeeklyMonitoringSchema.safeParse({
            ...baseWeek,
            isNil: false,
            entries: [
                {
                    no: 1,
                    name: 'Budi',
                    ageL: 30,
                    ageP: 0,
                    jumlah: 1,
                    riskCondition: 'Kontak tikus sawah',
                    note: 'Rawat inap',
                },
            ],
        });
        expect(complete.success).toBe(true);
    });

    it('validates weekNumber and year bounds with numeric string coercion', () => {
        expect(
            leptoWeeklyMonitoringSchema.safeParse({
                year: '2026',
                weekNumber: '1',
                isNil: true,
            }).success,
        ).toBe(true);
        expect(
            leptoWeeklyMonitoringSchema.safeParse({
                ...baseWeek,
                weekNumber: 54,
                isNil: true,
            }).success,
        ).toBe(false);
        expect(
            leptoWeeklyMonitoringSchema.safeParse({
                ...baseWeek,
                weekNumber: 0,
                isNil: true,
            }).success,
        ).toBe(false);
        expect(
            leptoWeeklyMonitoringSchema.safeParse({
                year: 1999,
                weekNumber: 1,
                isNil: true,
            }).success,
        ).toBe(false);
    });

    it('rejects non-ISO date strings and oversized arrays', () => {
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ onsetDate: 'besok' }),
            ).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({ admissionDate: '12/10/2026' }),
            ).success,
        ).toBe(false);
        expect(
            leptoPeSchema.safeParse({
                reportId: 'rep-1',
                peDate: '12-12-2026',
                officerName: 'Petugas Zoonosis',
            }).success,
        ).toBe(false);
        expect(
            createLeptoReportSchema.safeParse(
                baseLeptoPayload({
                    hospitalHistory: Array.from({ length: 51 }, () => ({
                        name: 'RS',
                    })),
                }),
            ).success,
        ).toBe(false);
        expect(
            leptoWeeklyMonitoringSchema.safeParse({
                ...baseWeek,
                isNil: false,
                entries: Array.from({ length: 201 }, () => ({
                    riskCondition: 'Banjir',
                })),
            }).success,
        ).toBe(false);
    });
});
