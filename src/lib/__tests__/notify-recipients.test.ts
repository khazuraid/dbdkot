import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/db', () => ({
    getDb: vi.fn(),
}));
vi.mock('@/db/ensure-schema', () => ({
    ensureDatabaseSchema: vi.fn(async () => {}),
}));

import { inferWaJobProgram, resolveWaRecipients } from '../domain/notify';
import {
    isUserEligibleForProgramNotification,
    notificationProgramScopeSql,
    prioritizePuskesmasWaRecipients,
    programOfficerProfileSql,
    puskesmasProgramOfficerSql,
} from '../domain/program-officers';

const dialect = new PgDialect();
const toSql = (q: Parameters<PgDialect['sqlToQuery']>[0]) =>
    dialect.sqlToQuery(q).sql;

describe('notification program filter (cross-program fan-out regression)', () => {
    it('excludes Arbovirosis-only accounts from zoonosis notifications', () => {
        const sqlText = toSql(notificationProgramScopeSql('GHPR')!);

        // A DBD officer has program_scope ARBOVIROSIS and no zoonosis profile,
        // so the predicate must evaluate to false for that account.
        expect(sqlText).toContain(`"users"."program_scope" = 'ARBOVIROSIS'`);
        expect(sqlText).toContain('NOT');
        expect(sqlText).toMatch(/role_profiles/);
        // Zoonosis + city-wide profiles count as zoonosis-capable accounts.
        for (const profile of [
            'ZOONOSIS',
            'PAGHBTB',
            'DINKES',
            'DINKES_LINSEK',
        ]) {
            expect(sqlText).toContain(`'${profile}'`);
        }
    });

    it('excludes Arbovirosis-only and DKPPP-only accounts from PAGHBTB and LEPTO while keeping DKPPP in GHPR', () => {
        const ghpr = toSql(notificationProgramScopeSql('GHPR')!);
        const paghbtb = toSql(notificationProgramScopeSql('PAGHBTB')!);
        const lepto = toSql(notificationProgramScopeSql('LEPTO')!);

        expect(paghbtb).toBe(lepto);
        expect(paghbtb).toContain(`"users"."program_scope" = 'ARBOVIROSIS'`);
        expect(paghbtb).toContain(`'DKPPP'`);
        expect(ghpr).not.toContain(`'DKPPP'`);
    });

    it('excludes Zoonosis-only and DKPPP-only accounts from DBD notifications', () => {
        const sqlText = toSql(notificationProgramScopeSql('DBD')!);

        expect(sqlText).toContain(`"users"."program_scope" = 'ZOONOSIS'`);
        expect(sqlText).toContain('NOT');
        expect(sqlText).toContain(`'ARBOVIROSIS'`);
        // The ZOONOSIS-scope clause itself must NOT let SURVEILANS_PUSKESMAS/SURVEILANS_RS bypass it.
        const [zoonosisScopeClause] = sqlText.split(' and NOT (');
        expect(zoonosisScopeClause).toContain(`ARRAY['ARBOVIROSIS']`);
        expect(zoonosisScopeClause).not.toContain(`'SURVEILANS_PUSKESMAS'`);
        expect(zoonosisScopeClause).not.toContain(`'SURVEILANS_RS'`);
        // Pure ZOONOSIS/PAGHBTB profiles are also excluded even when program_scope is ALL.
        expect(sqlText).toContain(`ARRAY['ZOONOSIS', 'PAGHBTB']`);
        // DKPPP-only accounts must be excluded from DBD.
        expect(sqlText).toContain(`'DKPPP'`);
    });

    it('filters recipients by effective permissions and program scope', () => {
        // SURVEILANS_PUSKESMAS explicitly scoped to ZOONOSIS must NOT receive DBD alerts.
        expect(
            isUserEligibleForProgramNotification(
                {
                    role: 'PUSKESMAS',
                    roleProfile: 'SURVEILANS_PUSKESMAS',
                    roleProfiles: ['SURVEILANS_PUSKESMAS'],
                    programScope: 'ZOONOSIS',
                },
                'DBD',
            ),
        ).toBe(false);
        expect(
            isUserEligibleForProgramNotification(
                {
                    role: 'PUSKESMAS',
                    roleProfile: 'SURVEILANS_PUSKESMAS',
                    roleProfiles: ['SURVEILANS_PUSKESMAS'],
                    programScope: 'ZOONOSIS',
                },
                'GHPR',
            ),
        ).toBe(true);

        // DKPPP-only receives GHPR, never DBD/PAGHBTB/LEPTO.
        const dkppp = {
            role: 'DINKES',
            roleProfile: 'DKPPP',
            roleProfiles: ['DKPPP'],
            programScope: 'ALL',
        };
        expect(isUserEligibleForProgramNotification(dkppp, 'GHPR', 'DINKES')).toBe(true);
        expect(isUserEligibleForProgramNotification(dkppp, 'DBD', 'DINKES')).toBe(false);
        expect(isUserEligibleForProgramNotification(dkppp, 'PAGHBTB', 'DINKES')).toBe(false);
        expect(isUserEligibleForProgramNotification(dkppp, 'LEPTO', 'DINKES')).toBe(false);

        // Arbovirosis-only receives DBD, never Zoonosis programs.
        const arbo = {
            role: 'PUSKESMAS',
            roleProfile: 'ARBOVIROSIS',
            roleProfiles: ['ARBOVIROSIS'],
            programScope: 'ARBOVIROSIS',
        };
        expect(isUserEligibleForProgramNotification(arbo, 'DBD')).toBe(true);
        expect(isUserEligibleForProgramNotification(arbo, 'GHPR')).toBe(false);
        expect(isUserEligibleForProgramNotification(arbo, 'PAGHBTB')).toBe(false);
        expect(isUserEligibleForProgramNotification(arbo, 'LEPTO')).toBe(false);

        // Custom permissions revoking module view must exclude recipient.
        expect(
            isUserEligibleForProgramNotification(
                {
                    role: 'DINKES',
                    roleProfile: 'DINKES',
                    roleProfiles: ['DINKES'],
                    programScope: 'ALL',
                    customPermissions: ['dasbor:view'],
                },
                'DBD',
                'DINKES',
            ),
        ).toBe(false);
    });

    it('restricts DINKES_LINSEK to urgent WA alerts only', () => {
        const linsek = {
            role: 'DINKES',
            roleProfile: 'DINKES_LINSEK',
            roleProfiles: ['DINKES_LINSEK'],
            programScope: 'ALL',
        };

        for (const [program, eventKind] of [
            ['DBD', 'ASSIGNMENT'],
            ['DBD', 'NEW_REPORT'],
            ['GHPR', 'GHPR_ASSIGNMENT'],
            ['LEPTO', 'LEPTO_NEW_REPORT'],
        ] as const) {
            expect(
                isUserEligibleForProgramNotification(
                    linsek,
                    program,
                    'DINKES',
                    { channel: 'WA', eventKind },
                ),
            ).toBe(false);
        }

        for (const [program, eventKind] of [
            ['DBD', 'CLUSTER_ALERT'],
            ['GHPR', 'GHPR_LYSSA_KLB_ALERT'],
            ['PAGHBTB', 'PAGHBTB_SEVERE_ALERT'],
            ['LEPTO', 'LEPTO_KLB_ALERT'],
        ] as const) {
            expect(
                isUserEligibleForProgramNotification(
                    linsek,
                    program,
                    'DINKES',
                    { channel: 'WA', eventKind },
                ),
            ).toBe(true);
        }
    });

    it('restricts DKPPP-only accounts to GHPR animal-monitoring events', () => {
        const dkppp = {
            role: 'DINKES',
            roleProfile: 'DKPPP',
            roleProfiles: ['DKPPP'],
            programScope: 'ALL',
        };

        for (const eventKind of [
            'GHPR_REJECTED',
            'GHPR_SLA_BREACH',
            'GHPR_UNMAPPED',
            'GHPR_CROSS_BORDER',
            'MANUAL_ALERT',
        ]) {
            expect(
                isUserEligibleForProgramNotification(dkppp, 'GHPR', 'DINKES', {
                    channel: 'WA',
                    eventKind,
                }),
            ).toBe(false);
        }

        for (const eventKind of [
            'GHPR_ASSIGNMENT',
            'GHPR_OBS_14D_REMINDER',
            'GHPR_LYSSA_KLB_ALERT',
        ]) {
            expect(
                isUserEligibleForProgramNotification(dkppp, 'GHPR', 'DINKES', {
                    channel: 'WA',
                    eventKind,
                }),
            ).toBe(true);
        }
    });

    it('excludes legacy programScope ALL accounts holding opposite-program profiles', () => {
        const dbdNotifSql = toSql(notificationProgramScopeSql('DBD')!);
        const dbdOfficerSql = toSql(puskesmasProgramOfficerSql('DBD'));
        expect(dbdNotifSql).toContain(`ARRAY['ZOONOSIS', 'PAGHBTB']`);
        expect(dbdOfficerSql).toContain(`ARRAY['ZOONOSIS', 'PAGHBTB']`);

        const ghprNotifSql = toSql(notificationProgramScopeSql('GHPR')!);
        const ghprOfficerSql = toSql(puskesmasProgramOfficerSql('GHPR'));
        expect(ghprNotifSql).toContain(`ARRAY['ARBOVIROSIS']`);
        expect(ghprOfficerSql).toContain(`ARRAY['ARBOVIROSIS']`);

        expect(
            isUserEligibleForProgramNotification(
                {
                    role: 'PUSKESMAS',
                    roleProfile: 'ZOONOSIS',
                    roleProfiles: ['ZOONOSIS'],
                    programScope: 'ALL',
                },
                'DBD',
                'PUSKESMAS',
            ),
        ).toBe(false);

        for (const program of ['GHPR', 'PAGHBTB', 'LEPTO'] as const) {
            expect(
                isUserEligibleForProgramNotification(
                    {
                        role: 'PUSKESMAS',
                        roleProfile: 'ARBOVIROSIS',
                        roleProfiles: ['ARBOVIROSIS'],
                        programScope: 'ALL',
                    },
                    program,
                    'PUSKESMAS',
                ),
            ).toBe(false);
        }
    });

    it('respects Role Matrix templateByProfile overrides', () => {
        expect(
            isUserEligibleForProgramNotification(
                {
                    role: 'DINKES',
                    roleProfile: 'DINKES',
                    roleProfiles: ['DINKES'],
                    programScope: 'ALL',
                },
                'DBD',
                'DINKES',
                {
                    channel: 'WA',
                    eventKind: 'ASSIGNMENT',
                    templateByProfile: {
                        DINKES: ['dasbor:view'],
                    },
                },
            ),
        ).toBe(false);
    });

    it('prioritizes dedicated Puskesmas program officers over general surveillance officers', () => {
        const arbo = {
            id: 'arbo',
            role: 'PUSKESMAS',
            roleProfile: 'ARBOVIROSIS',
            roleProfiles: ['ARBOVIROSIS'],
            programScope: 'ARBOVIROSIS',
        };
        const zoo = {
            id: 'zoo',
            role: 'PUSKESMAS',
            roleProfile: 'ZOONOSIS',
            roleProfiles: ['ZOONOSIS'],
            programScope: 'ZOONOSIS',
        };
        const general = {
            id: 'gen',
            role: 'PUSKESMAS',
            roleProfile: 'SURVEILANS_PUSKESMAS',
            roleProfiles: ['SURVEILANS_PUSKESMAS'],
            programScope: 'ALL',
        };

        expect(
            prioritizePuskesmasWaRecipients([general, arbo], 'DBD').map(
                (r) => r.id,
            ),
        ).toEqual(['arbo']);

        for (const program of ['GHPR', 'PAGHBTB', 'LEPTO'] as const) {
            expect(
                prioritizePuskesmasWaRecipients([general, zoo], program).map(
                    (r) => r.id,
                ),
            ).toEqual(['zoo']);
        }

        expect(
            prioritizePuskesmasWaRecipients([general], 'DBD').map((r) => r.id),
        ).toEqual(['gen']);
    });

    it('infers owning program cleanly across DBD, GHPR, PAGHBTB, and LEPTO jobs', () => {
        expect(
            inferWaJobProgram({
                paghbtbReportId: 'p-1',
                eventKind: 'PAGHBTB_ASSIGNED',
            }),
        ).toBe('PAGHBTB');
        expect(
            inferWaJobProgram({
                ghprReportId: 'g-1',
                eventKind: 'GHPR_ASSIGNMENT',
            }),
        ).toBe('GHPR');
        expect(
            inferWaJobProgram({
                leptoReportId: 'l-1',
                eventKind: 'LEPTO_NEW_REPORT',
            }),
        ).toBe('LEPTO');
        expect(
            inferWaJobProgram({
                reportRSId: 'd-1',
                eventKind: 'ASSIGNMENT',
            }),
        ).toBe('DBD');
        expect(
            inferWaJobProgram({
                eventKind: 'TEST',
            }),
        ).toBeUndefined();
    });

    it('fails closed when PUSKESMAS or RUMAH_SAKIT target has no institutionId', async () => {
        expect(
            await resolveWaRecipients({
                recipientPhone: '',
                recipientRole: 'PUSKESMAS',
                institutionId: null,
                program: 'DBD',
            }),
        ).toEqual([]);
        expect(
            await resolveWaRecipients({
                recipientPhone: '',
                recipientRole: 'RUMAH_SAKIT',
                institutionId: null,
                program: 'GHPR',
            }),
        ).toEqual([]);
    });

    it('returns no filter when no program is supplied', () => {
        expect(notificationProgramScopeSql(null)).toBeNull();
        expect(notificationProgramScopeSql(undefined)).toBeNull();
    });

    it('keeps the existing Puskesmas officer lookup unchanged', () => {
        const ghprQuery = dialect.sqlToQuery(
            puskesmasProgramOfficerSql('GHPR'),
        );
        expect(ghprQuery.sql).toContain('"users"."role" =');
        expect(ghprQuery.params).toContain('PUSKESMAS');
        expect(ghprQuery.params).toContain('ALL');
        expect(ghprQuery.params).toContain('ZOONOSIS');
        // Zoonosis program profiles are matched by name.
        expect(ghprQuery.sql).toContain(`ARRAY['ZOONOSIS', 'PAGHBTB']`);

        // City-level accounts are never program officers.
        const profileQuery = dialect.sqlToQuery(
            programOfficerProfileSql('GHPR'),
        );
        for (const profile of [
            'DINKES',
            'DINKES_LINSEK',
            'DKPPP',
            'SUPER_ADMIN',
        ]) {
            expect(profileQuery.params).toContain(profile);
        }
    });
});
