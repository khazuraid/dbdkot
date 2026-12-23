import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/db', () => ({
    getDb: vi.fn(),
}));
vi.mock('@/db/ensure-schema', () => ({
    ensureDatabaseSchema: vi.fn(async () => {}),
}));

import { buildGhprManualNotifyTargets } from '../domain/ghpr-labels';
import { buildLeptoManualNotifyTargets } from '../domain/lepto-labels';
import { inferWaJobProgram, resolveWaRecipients } from '../domain/notify';
import { buildPaghbtbManualNotifyTargets } from '../domain/paghbtb-labels';
import {
    isUserEligibleForProgramNotification,
    notificationProgramScopeSql,
    prioritizePuskesmasWaRecipients,
    programOfficerProfileSql,
    puskesmasProgramOfficerSql,
} from '../domain/program-officers';
import { buildManualNotifyTargets } from '../domain/report-labels';
import { getModuleMatrixTargets } from '../permissions';
import { type Actor, canSendManualWa } from '../session';

const dialect = new PgDialect();
const toSql = (q: Parameters<PgDialect['sqlToQuery']>[0]) =>
    dialect.sqlToQuery(q).sql;

describe('notification program filter (cross-program fan-out regression)', () => {
    it('excludes Arbovirosis-only accounts from zoonosis notifications', () => {
        const sqlText = toSql(notificationProgramScopeSql('GHPR')!);

        // A DBD officer has program_scope ARBOVIROSIS and no zoonosis profile,
        // so the predicate must evaluate to false for that account.
        expect(sqlText).toContain(
            `"users"."program_scope" IN ('ARBOVIROSIS', 'PAGHBTB')`,
        );
        expect(sqlText).toContain('NOT');
        expect(sqlText).toMatch(/role_profiles/);
        // GHPR counts Zoonosis and city-wide profiles as zoonosis-capable.
        // PAGHBTB is a separate desk and must not be treated as GHPR-capable.
        for (const profile of ['ZOONOSIS', 'DINKES', 'DINKES_LINSEK']) {
            expect(sqlText).toContain(`'${profile}'`);
        }
    });

    it('excludes Arbovirosis-only and DKPPP-only accounts from PAGHBTB and LEPTO while keeping DKPPP in GHPR', () => {
        const ghpr = toSql(notificationProgramScopeSql('GHPR')!);
        const paghbtb = toSql(notificationProgramScopeSql('PAGHBTB')!);
        const lepto = toSql(notificationProgramScopeSql('LEPTO')!);

        // PAGHBTB and Lepto are no longer the same desk, so their predicates
        // differ, but both must still drop pure Arbovirosis accounts.
        expect(paghbtb).not.toBe(lepto);
        expect(paghbtb).toContain(`"users"."program_scope" IN ('ARBOVIROSIS', 'ZOONOSIS')`);
        expect(lepto).toContain(`"users"."program_scope" IN ('ARBOVIROSIS', 'PAGHBTB')`);
        expect(paghbtb).toContain(`'DKPPP'`);
        expect(ghpr).not.toContain(`'DKPPP'`);
    });

    it('excludes Zoonosis-only and DKPPP-only accounts from DBD notifications', () => {
        const sqlText = toSql(notificationProgramScopeSql('DBD')!);

        expect(sqlText).toContain(
            `"users"."program_scope" IN ('ZOONOSIS', 'PAGHBTB')`,
        );
        expect(sqlText).toContain('NOT');
        expect(sqlText).toContain(`'ARBOVIROSIS'`);
        // The zoonosis-scope clause itself must NOT let SURVEILANS_PUSKESMAS/SURVEILANS_RS bypass it.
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

    it('honors Role Matrix WA checkboxes for DINKES_LINSEK on both routine and urgent alerts', () => {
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

        const onlyLeptoWaTemplate = {
            DINKES_LINSEK: [
                'dasbor:view',
                'dbd:view',
                'lepto:view',
                'wa:view',
                'wa_lepto:view',
            ] as const,
        };
        expect(
            isUserEligibleForProgramNotification(linsek, 'DBD', 'DINKES', {
                channel: 'WA',
                eventKind: 'ASSIGNMENT',
                templateByProfile: onlyLeptoWaTemplate,
            }),
        ).toBe(false);
        expect(
            isUserEligibleForProgramNotification(linsek, 'LEPTO', 'DINKES', {
                channel: 'WA',
                eventKind: 'LEPTO_NEW_REPORT',
                templateByProfile: onlyLeptoWaTemplate,
            }),
        ).toBe(true);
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
            'MANUAL_ALERT',
            'GHPR_MANUAL',
        ]) {
            expect(
                isUserEligibleForProgramNotification(dkppp, 'GHPR', 'DINKES', {
                    channel: 'WA',
                    eventKind,
                }),
            ).toBe(true);
        }

        // Unchecked wa_ghpr:view in Role Matrix blocks DKPPP manual GHPR WA.
        expect(
            isUserEligibleForProgramNotification(dkppp, 'GHPR', 'DINKES', {
                channel: 'WA',
                eventKind: 'MANUAL_ALERT',
                templateByProfile: {
                    DKPPP: ['dasbor:view', 'ghpr_hewan:view', 'wa:view'],
                },
            }),
        ).toBe(false);
    });

    it('excludes legacy programScope ALL accounts holding opposite-program profiles', () => {
        const dbdNotifSql = toSql(notificationProgramScopeSql('DBD')!);
        const dbdOfficerSql = toSql(puskesmasProgramOfficerSql('DBD'));
        expect(dbdNotifSql).toContain(`ARRAY['ZOONOSIS', 'PAGHBTB']`);
        // The DBD officer lookup proves "not a zoonosis/PAGHBTB account" the same way.
        expect(dbdOfficerSql).toContain(`ARRAY['ZOONOSIS', 'PAGHBTB']`);

        const ghprNotifSql = toSql(notificationProgramScopeSql('GHPR')!);
        const ghprOfficerSql = toSql(puskesmasProgramOfficerSql('GHPR'));
        expect(ghprNotifSql).toContain(`ARRAY['ARBOVIROSIS']`);
        // GHPR officers are bound out by BOTH arbovirosis and PAGHBTB profiles:
        // PAGHBTB is a separate desk and no longer a GHPR officer.
        expect(ghprOfficerSql).toContain(`ARRAY['ARBOVIROSIS', 'PAGHBTB']`);
        expect(ghprOfficerSql).toContain(`ARRAY['ZOONOSIS']`);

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

        for (const program of ['GHPR', 'LEPTO'] as const) {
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
        // Zoonosis program profile is matched by name; PAGHBTB is excluded as a
        // different desk rather than being treated as a GHPR officer.
        expect(ghprQuery.sql).toContain(`ARRAY['ZOONOSIS']`);
        expect(ghprQuery.sql).toContain(`ARRAY['ARBOVIROSIS', 'PAGHBTB']`);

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

        // PAGHBTB has its own officer lookup: matches PAGHBTB scope/profile and
        // excludes pure ARBOVIROSIS and ZOONOSIS profiles.
        const paghbtbQuery = dialect.sqlToQuery(
            puskesmasProgramOfficerSql('PAGHBTB'),
        );
        expect(paghbtbQuery.params).toContain('PUSKESMAS');
        expect(paghbtbQuery.params).toContain('ALL');
        expect(paghbtbQuery.params).toContain('PAGHBTB');
        expect(paghbtbQuery.sql).toContain(`ARRAY['PAGHBTB']`);
        expect(paghbtbQuery.sql).toContain(`ARRAY['ARBOVIROSIS', 'ZOONOSIS']`);
    });

    it('prioritizes PAGHBTB officers for PAGHBTB and ZOONOSIS officers for GHPR/LEPTO', () => {
        const general = {
            role: 'PUSKESMAS',
            roleProfile: 'SURVEILANS_PUSKESMAS',
            roleProfiles: ['SURVEILANS_PUSKESMAS'],
            programScope: 'ALL',
        };
        const zoonosis = {
            role: 'PUSKESMAS',
            roleProfile: 'ZOONOSIS',
            roleProfiles: ['ZOONOSIS'],
            programScope: 'ZOONOSIS',
        };
        const paghbtb = {
            role: 'PUSKESMAS',
            roleProfile: 'PAGHBTB',
            roleProfiles: ['PAGHBTB'],
            programScope: 'PAGHBTB',
        };

        expect(
            prioritizePuskesmasWaRecipients(
                [general, zoonosis, paghbtb],
                'PAGHBTB',
            ),
        ).toEqual([paghbtb]);
        expect(
            prioritizePuskesmasWaRecipients([general, zoonosis], 'PAGHBTB'),
        ).toEqual([general, zoonosis]);
        expect(
            prioritizePuskesmasWaRecipients(
                [general, paghbtb, zoonosis],
                'GHPR',
            ),
        ).toEqual([zoonosis]);
        expect(
            prioritizePuskesmasWaRecipients(
                [general, paghbtb, zoonosis],
                'LEPTO',
            ),
        ).toEqual([zoonosis]);
    });

    it('enforces wa:view for automatic WA and notif:view for in-app notifications', () => {
        const dinkes = {
            role: 'DINKES',
            roleProfile: 'DINKES',
            roleProfiles: ['DINKES'],
            programScope: 'ALL',
        };

        // Revoking wa:view via Role Matrix blocks routine, urgent, and program-less WA.
        const noWaTemplate = {
            DINKES: [
                'dbd:view',
                'dbd:update',
                'ghpr:view',
                'ghpr:update',
                'paghbtb:view',
                'paghbtb:update',
                'notif:view',
            ] as const,
        };
        for (const [program, eventKind] of [
            ['DBD', 'ASSIGNMENT'],
            ['DBD', 'CLUSTER_ALERT'],
            ['GHPR', 'GHPR_ASSIGNMENT'],
            ['GHPR', 'GHPR_LYSSA_KLB_ALERT'],
            ['PAGHBTB', 'PAGHBTB_ASSIGNED'],
            [undefined, 'MANUAL_ALERT'],
        ] as const) {
            expect(
                isUserEligibleForProgramNotification(dinkes, program, 'DINKES', {
                    channel: 'WA',
                    eventKind,
                    templateByProfile: noWaTemplate,
                }),
            ).toBe(false);
        }

        // TEST dispatches stay allowed even without wa:view.
        expect(
            isUserEligibleForProgramNotification(dinkes, 'DBD', 'DINKES', {
                channel: 'WA',
                eventKind: 'TEST',
                templateByProfile: noWaTemplate,
            }),
        ).toBe(true);

        // Revoking wa:view via customPermissions blocks automatic WA.
        expect(
            isUserEligibleForProgramNotification(
                { ...dinkes, customPermissions: ['dbd:view', 'dbd:update', 'notif:view'] },
                'DBD',
                'DINKES',
                { channel: 'WA', eventKind: 'ASSIGNMENT' },
            ),
        ).toBe(false);

        // Revoking notif:view via Role Matrix or customPermissions blocks IN_APP
        // even when program is undefined.
        const noNotifTemplate = {
            DINKES: ['dbd:view', 'dbd:update', 'wa:view'] as const,
        };
        expect(
            isUserEligibleForProgramNotification(dinkes, 'DBD', 'DINKES', {
                channel: 'IN_APP',
                eventKind: 'ASSIGNMENT',
                templateByProfile: noNotifTemplate,
            }),
        ).toBe(false);
        expect(
            isUserEligibleForProgramNotification(dinkes, undefined, undefined, {
                channel: 'IN_APP',
                eventKind: 'ANNOUNCEMENT',
                templateByProfile: noNotifTemplate,
            }),
        ).toBe(false);
        expect(
            isUserEligibleForProgramNotification(
                { ...dinkes, customPermissions: ['dbd:view', 'wa:view'] },
                undefined,
                undefined,
                { channel: 'IN_APP', eventKind: 'ANNOUNCEMENT' },
            ),
        ).toBe(false);

        // Default DINKES profile retains both wa:view and notif:view.
        expect(
            isUserEligibleForProgramNotification(dinkes, 'DBD', 'DINKES', {
                channel: 'WA',
                eventKind: 'ASSIGNMENT',
            }),
        ).toBe(true);
        expect(
            isUserEligibleForProgramNotification(dinkes, undefined, undefined, {
                channel: 'IN_APP',
                eventKind: 'ANNOUNCEMENT',
            }),
        ).toBe(true);
    });

    it('filters IN_APP and automatic WA independently per selected module', () => {
        const dinkesAllModules = {
            role: 'DINKES',
            roleProfile: 'DINKES',
            roleProfiles: ['DINKES'],
            programScope: 'ALL',
        };
        // Role can still access all 4 modules, but only receives DBD notifications & WA.
        const dbdAlertsOnlyTemplate = {
            DINKES: [
                'dbd:view',
                'dbd:update',
                'ghpr:view',
                'ghpr:update',
                'paghbtb:view',
                'paghbtb:update',
                'lepto:view',
                'lepto:update',
                'notif:view',
                'wa:view',
                'notif_dbd:view',
                'wa_dbd:view',
            ] as const,
        };

        expect(
            isUserEligibleForProgramNotification(
                dinkesAllModules,
                'DBD',
                'DINKES',
                {
                    channel: 'IN_APP',
                    eventKind: 'ASSIGNMENT',
                    templateByProfile: dbdAlertsOnlyTemplate,
                },
            ),
        ).toBe(true);
        expect(
            isUserEligibleForProgramNotification(
                dinkesAllModules,
                'DBD',
                'DINKES',
                {
                    channel: 'WA',
                    eventKind: 'CLUSTER_ALERT',
                    templateByProfile: dbdAlertsOnlyTemplate,
                },
            ),
        ).toBe(true);

        for (const [program, eventKind] of [
            ['GHPR', 'GHPR_ASSIGNMENT'],
            ['GHPR', 'GHPR_LYSSA_KLB_ALERT'],
            ['PAGHBTB', 'PAGHBTB_ASSIGNED'],
            ['PAGHBTB', 'PAGHBTB_SEVERE_ALERT'],
            ['LEPTO', 'LEPTO_NEW_REPORT'],
            ['LEPTO', 'LEPTO_KLB_ALERT'],
        ] as const) {
            expect(
                isUserEligibleForProgramNotification(
                    dinkesAllModules,
                    program,
                    'DINKES',
                    {
                        channel: 'IN_APP',
                        eventKind,
                        templateByProfile: dbdAlertsOnlyTemplate,
                    },
                ),
            ).toBe(false);
            expect(
                isUserEligibleForProgramNotification(
                    dinkesAllModules,
                    program,
                    'DINKES',
                    {
                        channel: 'WA',
                        eventKind,
                        templateByProfile: dbdAlertsOnlyTemplate,
                    },
                ),
            ).toBe(false);
        }

        // TEST WA still bypasses per-module WA gating.
        expect(
            isUserEligibleForProgramNotification(
                dinkesAllModules,
                'GHPR',
                'DINKES',
                {
                    channel: 'WA',
                    eventKind: 'TEST',
                    templateByProfile: dbdAlertsOnlyTemplate,
                },
            ),
        ).toBe(true);
    });

    it('makes Role Matrix checkboxes authoritative for legacy DINKES, SUPER_ADMIN, DKPPP, and DINKES_LINSEK', () => {
        const legacyDinkes = {
            role: 'DINKES',
            roleProfile: null,
            roleProfiles: null,
            programScope: 'ALL',
        };
        const dinkesTemplate = {
            DINKES: ['dasbor:view', 'notif:view', 'notif_lepto:view', 'wa:view', 'wa_lepto:view'] as const,
        };
        expect(
            isUserEligibleForProgramNotification(legacyDinkes, 'DBD', 'DINKES', {
                channel: 'IN_APP',
                eventKind: 'ASSIGNMENT',
                templateByProfile: dinkesTemplate,
            }),
        ).toBe(false);
        expect(
            isUserEligibleForProgramNotification(legacyDinkes, 'DBD', 'DINKES', {
                channel: 'WA',
                eventKind: 'ASSIGNMENT',
                templateByProfile: dinkesTemplate,
            }),
        ).toBe(false);
        expect(
            isUserEligibleForProgramNotification(legacyDinkes, 'LEPTO', 'DINKES', {
                channel: 'IN_APP',
                eventKind: 'LEPTO_NEW_REPORT',
                templateByProfile: dinkesTemplate,
            }),
        ).toBe(true);
        expect(
            isUserEligibleForProgramNotification(legacyDinkes, 'LEPTO', 'DINKES', {
                channel: 'WA',
                eventKind: 'LEPTO_NEW_REPORT',
                templateByProfile: dinkesTemplate,
            }),
        ).toBe(true);

        const superAdmin = {
            role: 'ADMIN',
            roleProfile: 'SUPER_ADMIN',
            roleProfiles: ['SUPER_ADMIN'],
            programScope: 'ALL',
        };
        const superAdminTemplate = {
            SUPER_ADMIN: ['dasbor:view', 'notif:view', 'notif_dbd:view', 'wa:view', 'wa_dbd:view'] as const,
        };
        expect(
            isUserEligibleForProgramNotification(superAdmin, 'DBD', 'DINKES', {
                channel: 'IN_APP',
                eventKind: 'ASSIGNMENT',
                templateByProfile: superAdminTemplate,
            }),
        ).toBe(true);
        expect(
            isUserEligibleForProgramNotification(superAdmin, 'DBD', 'DINKES', {
                channel: 'WA',
                eventKind: 'ASSIGNMENT',
                templateByProfile: superAdminTemplate,
            }),
        ).toBe(true);
        expect(
            isUserEligibleForProgramNotification(superAdmin, 'LEPTO', 'DINKES', {
                channel: 'IN_APP',
                eventKind: 'LEPTO_NEW_REPORT',
                templateByProfile: superAdminTemplate,
            }),
        ).toBe(false);
        expect(
            isUserEligibleForProgramNotification(superAdmin, 'LEPTO', 'DINKES', {
                channel: 'WA',
                eventKind: 'LEPTO_NEW_REPORT',
                templateByProfile: superAdminTemplate,
            }),
        ).toBe(false);

        const dkppp = {
            role: 'DINKES',
            roleProfile: 'DKPPP',
            roleProfiles: ['DKPPP'],
            programScope: 'ZOONOSIS',
        };
        const dkpppWithLeptoTemplate = {
            DKPPP: [
                'dasbor:view',
                'ghpr_hewan:view',
                'notif:view',
                'notif_lepto:view',
                'wa:view',
                'wa_lepto:view',
            ] as const,
        };
        expect(
            isUserEligibleForProgramNotification(dkppp, 'LEPTO', 'DINKES', {
                channel: 'IN_APP',
                eventKind: 'LEPTO_NEW_REPORT',
                templateByProfile: dkpppWithLeptoTemplate,
            }),
        ).toBe(true);
        expect(
            isUserEligibleForProgramNotification(dkppp, 'LEPTO', 'DINKES', {
                channel: 'WA',
                eventKind: 'LEPTO_NEW_REPORT',
                templateByProfile: dkpppWithLeptoTemplate,
            }),
        ).toBe(true);
        expect(
            isUserEligibleForProgramNotification(dkppp, 'DBD', 'DINKES', {
                channel: 'WA',
                eventKind: 'ASSIGNMENT',
                templateByProfile: dkpppWithLeptoTemplate,
            }),
        ).toBe(false);
        // Unchecked in default DKPPP template remains excluded
        expect(
            isUserEligibleForProgramNotification(dkppp, 'LEPTO', 'DINKES', {
                channel: 'WA',
                eventKind: 'LEPTO_NEW_REPORT',
            }),
        ).toBe(false);

        const linsek = {
            role: 'DINKES',
            roleProfile: 'DINKES_LINSEK',
            roleProfiles: ['DINKES_LINSEK'],
            programScope: 'ALL',
        };
        const linsekOnlyPaghbtb = {
            DINKES_LINSEK: [
                'dasbor:view',
                'notif:view',
                'notif_paghbtb:view',
                'wa:view',
                'wa_paghbtb:view',
            ] as const,
        };
        expect(
            isUserEligibleForProgramNotification(linsek, 'PAGHBTB', 'DINKES', {
                channel: 'IN_APP',
                eventKind: 'PAGHBTB_NEW_REPORT',
                templateByProfile: linsekOnlyPaghbtb,
            }),
        ).toBe(true);
        expect(
            isUserEligibleForProgramNotification(linsek, 'PAGHBTB', 'DINKES', {
                channel: 'WA',
                eventKind: 'PAGHBTB_NEW_REPORT',
                templateByProfile: linsekOnlyPaghbtb,
            }),
        ).toBe(true);
        expect(
            isUserEligibleForProgramNotification(linsek, 'DBD', 'DINKES', {
                channel: 'IN_APP',
                eventKind: 'ASSIGNMENT',
                templateByProfile: linsekOnlyPaghbtb,
            }),
        ).toBe(false);
        expect(
            isUserEligibleForProgramNotification(linsek, 'DBD', 'DINKES', {
                channel: 'WA',
                eventKind: 'ASSIGNMENT',
                templateByProfile: linsekOnlyPaghbtb,
            }),
        ).toBe(false);
    });

    it('computes active Role Matrix targets per module and prepends ROLE_MATRIX to all 4 manual notify builders', () => {
        const customMatrix = {
            SUPER_ADMIN: ['wa:view', 'wa_lepto:view', 'notif:view', 'notif_lepto:view'] as const,
            DINKES: ['wa:view', 'wa_lepto:view', 'wa_dbd:view'] as const,
            DINKES_LINSEK: ['wa:view', 'wa_lepto:view', 'notif:view', 'notif_dbd:view'] as const,
            DKPPP: ['wa:view', 'wa_ghpr:view', 'notif:view', 'notif_ghpr:view'] as const,
            SURVEILANS_RS: [] as const,
            SURVEILANS_PUSKESMAS: ['wa:view', 'wa_dbd:view'] as const,
            ARBOVIROSIS: ['wa:view', 'wa_dbd:view'] as const,
            ZOONOSIS: ['wa:view', 'wa_lepto:view'] as const,
            PAGHBTB: ['wa:view', 'wa_paghbtb:view'] as const,
        };

        const leptoTargets = getModuleMatrixTargets('LEPTO', customMatrix);
        expect(leptoTargets.waRoles).toEqual([
            'SUPER_ADMIN',
            'DINKES',
            'ZOONOSIS',
            'DINKES_LINSEK',
        ]);
        expect(leptoTargets.notifRoles).toEqual(['SUPER_ADMIN']);
        expect(leptoTargets.summaryText).toBe(
            'Sasaran WA Modul LEPTO: Super Admin, Dinkes, Zoonosis, Dinkes Linsek',
        );

        const ghprTargets = getModuleMatrixTargets('GHPR', customMatrix);
        expect(ghprTargets.waRoles).toEqual(['DKPPP']);
        expect(ghprTargets.summaryText).toContain('DKPPP (Keswan)');

        const emptyDbd = getModuleMatrixTargets('DBD', {
            SUPER_ADMIN: [],
            DINKES: [],
            DINKES_LINSEK: [],
            DKPPP: [],
            SURVEILANS_RS: [],
            SURVEILANS_PUSKESMAS: [],
            ARBOVIROSIS: [],
            ZOONOSIS: [],
            PAGHBTB: [],
        });
        expect(emptyDbd.waRoles).toEqual([]);
        expect(emptyDbd.summaryText).toContain('Belum ada role');

        const dbdOptions = buildManualNotifyTargets({
            actorRole: 'DINKES',
            actorInstitutionId: 'dinkes-1',
            reportInstitutionId: 'rs-1',
            reportInstitutionName: 'RSUD',
            puskesmasId: 'pkm-1',
            puskesmasName: 'PKM Kesambi',
        });
        expect(dbdOptions[0]?.value).toBe('ROLE_MATRIX');

        const ghprOptions = buildGhprManualNotifyTargets({
            actorRole: 'DINKES',
            actorInstitutionId: 'dinkes-1',
            reportInstitutionId: 'rs-1',
            sourceFacilityName: 'RSUD',
            puskesmasId: 'pkm-1',
            puskesmasName: 'PKM Kesambi',
            rabiesCenterId: 'rc-1',
            rabiesCenterName: 'PKM Sitopeng',
            hasPatientPhone: true,
        });
        expect(ghprOptions[0]?.value).toBe('ROLE_MATRIX');
        expect(ghprOptions.some((o) => o.value === 'DINKES')).toBe(true);

        const paghbtbOptions = buildPaghbtbManualNotifyTargets({
            actorRole: 'DINKES',
            actorInstitutionId: 'dinkes-1',
            reportInstitutionId: 'rs-1',
            sourceFacilityName: 'RSUD',
            puskesmasId: 'pkm-1',
            puskesmasName: 'PKM Kesambi',
            hasPatientPhone: true,
        });
        expect(paghbtbOptions[0]?.value).toBe('ROLE_MATRIX');
        expect(paghbtbOptions.some((o) => o.value === 'DINKES')).toBe(true);

        const leptoOptions = buildLeptoManualNotifyTargets({
            actorRole: 'DINKES',
            actorInstitutionId: 'dinkes-1',
            reportInstitutionId: 'rs-1',
            sourceFacilityName: 'RSUD',
            puskesmasId: 'pkm-1',
            puskesmasName: 'PKM Kesambi',
            hasPatientPhone: true,
        });
        expect(leptoOptions[0]?.value).toBe('ROLE_MATRIX');
        expect(leptoOptions.some((o) => o.value === 'DINKES')).toBe(true);
        expect(leptoOptions.some((o) => o.value === 'PATIENT')).toBe(true);
        expect(leptoOptions.some((o) => o.value === 'CUSTOM_PHONE')).toBe(true);
    });

    it('allows manual WA sending regardless of wa:view reception toggle, except read-only actors', () => {
        const superAdminNoWa: Actor = {
            userId: 'sa-1',
            email: 'sa@test.local',
            role: 'ADMIN',
            roleProfile: 'SUPER_ADMIN',
            roleProfiles: ['SUPER_ADMIN'],
            programScope: 'ALL',
            institutionId: null,
            permissions: ['dasbor:view', 'admin:view', 'admin:update'],
            isReadOnly: false,
        };
        expect(canSendManualWa(superAdminNoWa, 'dbd:update')).toBe(true);
        expect(canSendManualWa(superAdminNoWa, 'ghpr:update')).toBe(true);
        expect(canSendManualWa(superAdminNoWa, 'paghbtb:update')).toBe(true);
        expect(canSendManualWa(superAdminNoWa, 'lepto:update')).toBe(true);

        const dinkesNoWa: Actor = {
            userId: 'dk-1',
            email: 'dk@test.local',
            role: 'DINKES',
            roleProfile: 'DINKES',
            roleProfiles: ['DINKES'],
            programScope: 'ALL',
            institutionId: 'dinkes-1',
            permissions: ['dasbor:view', 'dbd:view', 'dbd:update'],
            isReadOnly: false,
        };
        expect(canSendManualWa(dinkesNoWa, 'dbd:update')).toBe(true);
        expect(canSendManualWa(dinkesNoWa, 'ghpr:update')).toBe(false);

        const linsekReadOnly: Actor = {
            userId: 'ls-1',
            email: 'ls@test.local',
            role: 'DINKES',
            roleProfile: 'DINKES_LINSEK',
            roleProfiles: ['DINKES_LINSEK'],
            programScope: 'ALL',
            institutionId: 'dinkes-1',
            permissions: ['dasbor:view', 'dbd:view', 'wa:view', 'wa_dbd:view'],
            isReadOnly: true,
        };
        expect(canSendManualWa(linsekReadOnly, 'dbd:update')).toBe(false);
    });

    it('syncs manual WA dropdown targets with Role Matrix activeRoles and restricts DKPPP option to GHPR only', () => {
        const onlyDinkesAndDkppp = ['DINKES', 'DKPPP'] as const;

        const dbdFiltered = buildManualNotifyTargets({
            actorRole: 'ADMIN',
            actorInstitutionId: null,
            reportInstitutionId: 'rs-1',
            reportInstitutionName: 'RSUD',
            puskesmasId: 'pkm-1',
            puskesmasName: 'PKM Kesambi',
            matrixActiveRoles: onlyDinkesAndDkppp,
        }).map((t) => t.value);
        expect(dbdFiltered).toEqual(['ROLE_MATRIX', 'DINKES']);
        expect(dbdFiltered).not.toContain('DINKES_LINSEK');
        expect(dbdFiltered).not.toContain('DKPPP');
        expect(dbdFiltered).not.toContain('PUSKESMAS');

        const ghprFiltered = buildGhprManualNotifyTargets({
            actorRole: 'ADMIN',
            actorInstitutionId: null,
            reportInstitutionId: 'rs-1',
            sourceFacilityName: 'RSUD',
            puskesmasId: 'pkm-1',
            puskesmasName: 'PKM Kesambi',
            rabiesCenterId: 'rc-1',
            rabiesCenterName: 'PKM Sitopeng',
            hasPatientPhone: true,
            matrixActiveRoles: onlyDinkesAndDkppp,
        }).map((t) => t.value);
        expect(ghprFiltered).toEqual([
            'ROLE_MATRIX',
            'DINKES',
            'DKPPP',
            'PATIENT',
            'CUSTOM_PHONE',
        ]);

        const paghbtbFiltered = buildPaghbtbManualNotifyTargets({
            actorRole: 'ADMIN',
            actorInstitutionId: null,
            reportInstitutionId: 'rs-1',
            sourceFacilityName: 'RSUD',
            puskesmasId: 'pkm-1',
            puskesmasName: 'PKM Kesambi',
            hasPatientPhone: true,
            matrixActiveRoles: onlyDinkesAndDkppp,
        }).map((t) => t.value);
        expect(paghbtbFiltered).toEqual([
            'ROLE_MATRIX',
            'DINKES',
            'PATIENT',
            'CUSTOM_PHONE',
        ]);
        expect(paghbtbFiltered).not.toContain('DKPPP');

        const leptoFiltered = buildLeptoManualNotifyTargets({
            actorRole: 'ADMIN',
            actorInstitutionId: null,
            reportInstitutionId: 'rs-1',
            sourceFacilityName: 'RSUD',
            puskesmasId: 'pkm-1',
            puskesmasName: 'PKM Kesambi',
            hasPatientPhone: true,
            matrixActiveRoles: ['DINKES_LINSEK', 'ZOONOSIS'],
        }).map((t) => t.value);
        expect(leptoFiltered).toContain('DINKES_LINSEK');
        expect(leptoFiltered).toContain('PUSKESMAS');
        expect(leptoFiltered).toContain('PUSKESMAS_AND_DINKES');
        expect(leptoFiltered).not.toContain('DKPPP');
    });

    it('returns activeRoles union (waRoles ∪ notifRoles) from getModuleMatrixTargets', () => {
        const result = getModuleMatrixTargets('GHPR', {
            SUPER_ADMIN: [],
            DINKES: ['notif:view', 'notif_ghpr:view'],
            ARBOVIROSIS: [],
            ZOONOSIS: [],
            PAGHBTB: [],
            DINKES_LINSEK: ['dasbor:view'],
            DKPPP: ['wa:view', 'wa_ghpr:view'],
            SURVEILANS_PUSKESMAS: [],
            SURVEILANS_RS: [],
        });
        expect(result.notifRoles).toEqual(['DINKES']);
        expect(result.waRoles).toEqual(['DKPPP']);
        expect(result.activeRoles).toEqual(['DINKES', 'DKPPP']);
    });
});
