import { describe, expect, it } from 'vitest';
import {
    isValidUsername,
    loginSchema,
    registerSchema,
    SELF_REGISTER_ROLE_PROFILES,
    verifyRegisterOtpSchema,
} from '../auth-schemas';
import {
    buildDefaultManualNotifyMessage,
    buildManualNotifyTargets,
    matchesDinkesRecipient,
    normalizeKelurahanLookup,
    validateTransitionNote,
} from '../domain/report-labels';

describe('username & identifier auth validation', () => {
    it('validates allowed username format', () => {
        expect(isValidUsername('petugas.pkm01')).toBe(true);
        expect(isValidUsername('dinkes_admin-1')).toBe(true);
        expect(isValidUsername('ab')).toBe(false);
        expect(isValidUsername('bad user')).toBe(false);
        expect(isValidUsername('user@domain.id')).toBe(false);
    });

    it('accepts email or username in loginSchema and trims whitespace', () => {
        const asEmail = loginSchema.safeParse({
            identifier: '  Admin@Dinkes.go.id ',
            password: 'secret',
        });
        expect(asEmail.success).toBe(true);
        if (asEmail.success) {
            expect(asEmail.data.identifier).toBe('Admin@Dinkes.go.id');
        }

        const asUser = loginSchema.safeParse({
            identifier: '  Petugas.Pkm1 ',
            password: 'secret',
        });
        expect(asUser.success).toBe(true);
        if (asUser.success) {
            expect(asUser.data.identifier).toBe('Petugas.Pkm1');
        }

        expect(
            loginSchema.safeParse({ identifier: 'a', password: 'secret' })
                .success,
        ).toBe(false);
        expect(
            loginSchema.safeParse({
                identifier: 'bad@email',
                password: 'secret',
            }).success,
        ).toBe(false);
    });

    it('treats username as optional in registerSchema and validates when provided', () => {
        const base = {
            name: 'Petugas Surveilans',
            email: 'petugas@dinkes.go.id',
            password: 'Password123!',
            confirm: 'Password123!',
            role: 'PUSKESMAS' as const,
            institutionId: '550e8400-e29b-41d4-a716-446655440000',
        };

        expect(
            registerSchema.safeParse({ ...base, username: '' }).success,
        ).toBe(true);
        const withUser = registerSchema.safeParse({
            ...base,
            username: ' PKM.Kejaksan ',
        });
        expect(withUser.success).toBe(true);
        if (withUser.success) {
            expect(withUser.data.username).toBe('pkm.kejaksan');
        }
        expect(
            registerSchema.safeParse({ ...base, username: 'x' }).success,
        ).toBe(false);
    });
});

describe('rejection note enforcement', () => {
    it('requires at least 5 non-whitespace characters for REJECT and REJECT_BY_DINKES', () => {
        expect(validateTransitionNote('REJECT')).toEqual({
            ok: false,
            reason: 'NOTE_REQUIRED',
        });
        expect(validateTransitionNote('REJECT', '   abc  ')).toEqual({
            ok: false,
            reason: 'NOTE_REQUIRED',
        });
        expect(validateTransitionNote('REJECT_BY_DINKES', '1234')).toEqual({
            ok: false,
            reason: 'NOTE_REQUIRED',
        });
        expect(
            validateTransitionNote('REJECT', '  Luar wilayah kerja kami  '),
        ).toEqual({
            ok: true,
            note: 'Luar wilayah kerja kami',
        });
    });

    it('allows empty or optional note for non-rejection transitions', () => {
        expect(validateTransitionNote('ACCEPT')).toEqual({
            ok: true,
            note: null,
        });
        expect(validateTransitionNote('VERIFY')).toEqual({
            ok: true,
            note: null,
        });
        expect(validateTransitionNote('REVERT_TO_ASSIGNED')).toEqual({
            ok: true,
            note: null,
        });
        expect(
            validateTransitionNote('REVERT_TO_ASSIGNED', '  Reset uji WA  '),
        ).toEqual({
            ok: true,
            note: 'Reset uji WA',
        });
    });
});

describe('manual notification targets & default messages', () => {
    it('builds role-appropriate targets for RS, Puskesmas, and Dinkes', () => {
        const rsTargets = buildManualNotifyTargets({
            actorRole: 'RUMAH_SAKIT',
            actorInstitutionId: 'rs-1',
            reportInstitutionId: 'rs-1',
            reportInstitutionName: 'RSUD Gunung Jati',
            puskesmasId: 'pkm-1',
            puskesmasName: 'PKM Kejaksan',
        });
        expect(rsTargets.map((t) => t.value)).toEqual([
            'ROLE_MATRIX',
            'PUSKESMAS',
            'PUSKESMAS_AND_DINKES',
            'DINKES',
            'DINKES_LINSEK',
        ]);

        const rsUnassigned = buildManualNotifyTargets({
            actorRole: 'RUMAH_SAKIT',
            actorInstitutionId: 'rs-1',
            reportInstitutionId: 'rs-1',
            reportInstitutionName: 'RSUD Gunung Jati',
            puskesmasId: null,
            puskesmasName: null,
        });
        expect(rsUnassigned.map((t) => t.value)).toEqual([
            'ROLE_MATRIX',
            'DINKES',
            'DINKES_LINSEK',
        ]);

        const pkmTargets = buildManualNotifyTargets({
            actorRole: 'PUSKESMAS',
            actorInstitutionId: 'pkm-1',
            reportInstitutionId: 'rs-1',
            reportInstitutionName: 'RSUD Gunung Jati',
            puskesmasId: 'pkm-1',
            puskesmasName: 'PKM Kejaksan',
        });
        expect(pkmTargets.map((t) => t.value)).toEqual([
            'ROLE_MATRIX',
            'PUSKESMAS',
            'DINKES',
            'DINKES_LINSEK',
            'FASKES',
            'PUSKESMAS_AND_DINKES',
        ]);

        const pkmUnassigned = buildManualNotifyTargets({
            actorRole: 'PUSKESMAS',
            actorInstitutionId: 'pkm-1',
            reportInstitutionId: 'rs-1',
            reportInstitutionName: 'RSUD Gunung Jati',
            puskesmasId: null,
            puskesmasName: null,
        });
        expect(pkmUnassigned.map((t) => t.value)).toEqual([
            'ROLE_MATRIX',
            'DINKES',
            'DINKES_LINSEK',
            'FASKES',
        ]);

        const dinkesTargets = buildManualNotifyTargets({
            actorRole: 'DINKES',
            actorInstitutionId: 'dinkes-1',
            reportInstitutionId: 'rs-1',
            reportInstitutionName: 'RSUD Gunung Jati',
            puskesmasId: 'pkm-1',
            puskesmasName: 'PKM Kejaksan',
        });
        expect(dinkesTargets.map((t) => t.value)).toEqual([
            'ROLE_MATRIX',
            'PUSKESMAS',
            'FASKES',
            'DINKES',
            'DINKES_LINSEK',
            'PUSKESMAS_AND_DINKES',
        ]);
    });

    it('builds context-specific default messages for REPORT, unconfirmed location, PE, and FOGGING', () => {
        expect(
            buildDefaultManualNotifyMessage({
                context: 'REPORT',
                reportId: 'rep-1',
                reportNumber: 'DBD-2026-001',
                kelurahan: 'Kejaksan',
                locationUnconfirmed: true,
            }),
        ).toContain('konfirmasi lokasi/koordinat');

        expect(
            buildDefaultManualNotifyMessage({
                context: 'PE',
                reportId: 'rep-1',
                reportNumber: 'DBD-2026-001',
                kelurahan: 'Kejaksan',
            }),
        ).toContain('Penyelidikan Epidemiologi (PE)');

        expect(
            buildDefaultManualNotifyMessage({
                context: 'FOGGING',
                reportId: 'rep-1',
                reportNumber: 'DBD-2026-001',
                kelurahan: 'Kejaksan',
            }),
        ).toContain('Fogging Fokus');
    });

    it('matches DINKES recipients including ADMIN with actAsDinkes enabled', () => {
        expect(matchesDinkesRecipient({ role: 'DINKES' })).toBe(true);
        expect(
            matchesDinkesRecipient({ role: 'DINKES', actAsDinkes: false }),
        ).toBe(true);
        expect(
            matchesDinkesRecipient({ role: 'ADMIN', actAsDinkes: true }),
        ).toBe(true);
        expect(
            matchesDinkesRecipient({ role: 'ADMIN', actAsDinkes: false }),
        ).toBe(false);
        expect(matchesDinkesRecipient({ role: 'ADMIN' })).toBe(false);
        expect(
            matchesDinkesRecipient({ role: 'PUSKESMAS', actAsDinkes: true }),
        ).toBe(false);
        expect(
            matchesDinkesRecipient({ role: 'RUMAH_SAKIT', actAsDinkes: true }),
        ).toBe(false);
    });

    it('normalizes kelurahan names with optional Kel./Kelurahan/Desa prefixes', () => {
        expect(normalizeKelurahanLookup('Kel. Kesenden')).toBe('kesenden');
        expect(normalizeKelurahanLookup('Kelurahan Kesenden')).toBe('kesenden');
        expect(normalizeKelurahanLookup('Desa  Kesenden')).toBe('kesenden');
        expect(normalizeKelurahanLookup('Ds. Kesenden')).toBe('kesenden');
        expect(normalizeKelurahanLookup('  Kesenden ')).toBe('kesenden');
        expect(normalizeKelurahanLookup('')).toBe('');
        expect(normalizeKelurahanLookup(null)).toBe('');
    });
});

describe('multi-role registerSchema & verifyRegisterOtpSchema', () => {
    const baseValid = {
        name: 'dr. Sari Wulandari',
        username: 'sari.surveilans',
        email: 'sari@dinkes.go.id',
        password: 'Password!23',
        confirm: 'Password!23',
    };

    it('accepts multiple Dinkes city roles without requiring institutionId', () => {
        const res = registerSchema.safeParse({
            ...baseValid,
            roleProfiles: ['DINKES', 'DINKES_LINSEK', 'DKPPP'],
        });
        expect(res.success).toBe(true);
    });

    it('rejects mixing Dinkes city roles with Puskesmas program officer profiles', () => {
        for (const program of ['ARBOVIROSIS', 'ZOONOSIS'] as const) {
            const res = registerSchema.safeParse({
                ...baseValid,
                roleProfiles: ['DINKES', program],
                institutionId: 'inst-1',
            });
            expect(res.success).toBe(false);
            if (!res.success) {
                expect(
                    res.error.issues.some((i) => i.path[0] === 'roleProfiles'),
                ).toBe(true);
            }
        }
    });

    it('rejects combining SURVEILANS_RS and SURVEILANS_PUSKESMAS in one account', () => {
        const res = registerSchema.safeParse({
            ...baseValid,
            roleProfiles: ['SURVEILANS_RS', 'SURVEILANS_PUSKESMAS'],
            institutionId: 'inst-1',
        });
        expect(res.success).toBe(false);
        if (!res.success) {
            expect(
                res.error.issues.some((i) => i.path[0] === 'roleProfiles'),
            ).toBe(true);
        }
    });

    it('rejects combining SURVEILANS_RS with a Puskesmas program officer', () => {
        const res = registerSchema.safeParse({
            ...baseValid,
            roleProfiles: ['SURVEILANS_RS', 'ZOONOSIS'],
            institutionId: 'inst-1',
        });
        expect(res.success).toBe(false);
    });

    it('requires institutionId when facility-only roles are chosen', () => {
        const rsRes = registerSchema.safeParse({
            ...baseValid,
            roleProfiles: ['SURVEILANS_RS'],
        });
        expect(rsRes.success).toBe(false);
        if (!rsRes.success) {
            expect(
                rsRes.error.issues.some((i) => i.path[0] === 'institutionId'),
            ).toBe(true);
        }

        const pkmRes = registerSchema.safeParse({
            ...baseValid,
            roleProfiles: ['SURVEILANS_PUSKESMAS'],
        });
        expect(pkmRes.success).toBe(false);
        if (!pkmRes.success) {
            expect(
                pkmRes.error.issues.some((i) => i.path[0] === 'institutionId'),
            ).toBe(true);
        }

        // Program officers are Puskesmas staff, so they bind to a Puskesmas.
        for (const program of ['ARBOVIROSIS', 'ZOONOSIS'] as const) {
            const res = registerSchema.safeParse({
                ...baseValid,
                roleProfiles: [program],
            });
            expect(res.success).toBe(false);
            if (!res.success) {
                expect(
                    res.error.issues.some((i) => i.path[0] === 'institutionId'),
                ).toBe(true);
            }
            const withInst = registerSchema.safeParse({
                ...baseValid,
                roleProfiles: [program],
                institutionId: 'pkm-1',
            });
            expect(withInst.success).toBe(true);
        }
    });

    it('excludes SUPER_ADMIN from SELF_REGISTER_ROLE_PROFILES', () => {
        expect(SELF_REGISTER_ROLE_PROFILES as readonly string[]).not.toContain(
            'SUPER_ADMIN',
        );
        const res = registerSchema.safeParse({
            ...baseValid,
            roleProfiles: ['SUPER_ADMIN'],
        });
        expect(res.success).toBe(false);
    });

    it('validates 6-digit OTP in verifyRegisterOtpSchema', () => {
        const invalidOtp = verifyRegisterOtpSchema.safeParse({
            ...baseValid,
            roleProfiles: ['ZOONOSIS'],
            institutionId: 'pkm-1',
            otp: '123',
        });
        expect(invalidOtp.success).toBe(false);

        const validOtp = verifyRegisterOtpSchema.safeParse({
            ...baseValid,
            roleProfiles: ['ZOONOSIS'],
            institutionId: 'pkm-1',
            otp: '654321',
        });
        expect(validOtp.success).toBe(true);
    });
});
