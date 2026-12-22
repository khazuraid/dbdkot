import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import {
    notificationProgramScopeSql,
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

    it('treats PAGHBTB and LEPTO like GHPR (zoonosis programs)', () => {
        const ghpr = toSql(notificationProgramScopeSql('GHPR')!);
        const paghbtb = toSql(notificationProgramScopeSql('PAGHBTB')!);
        const lepto = toSql(notificationProgramScopeSql('LEPTO')!);

        expect(paghbtb).toBe(ghpr);
        expect(lepto).toBe(ghpr);
    });

    it('excludes Zoonosis-only accounts from DBD notifications', () => {
        const sqlText = toSql(notificationProgramScopeSql('DBD')!);

        expect(sqlText).toContain(`"users"."program_scope" = 'ZOONOSIS'`);
        expect(sqlText).toContain('NOT');
        for (const profile of [
            'ARBOVIROSIS',
            'SURVEILANS_PUSKESMAS',
            'SURVEILANS_RS',
        ]) {
            expect(sqlText).toContain(`'${profile}'`);
        }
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
