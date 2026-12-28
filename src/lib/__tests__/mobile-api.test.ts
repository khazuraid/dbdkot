import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it } from 'vitest';
import {
    clearMemoryIdempotencyCache,
    withIdempotency,
} from '../api-idempotency';
import {
    buildMobileBootstrapPayload,
    mobileBootstrapSchema,
} from '../mobile-contracts/schemas';
import {
    registerSchema,
    SELF_REGISTER_ROLE_PROFILES,
} from '../auth-schemas';
import {
    deriveBaseRoleFromProfiles,
    deriveProgramScopeFromProfiles,
    hasAnyWritePermission,
    resolveEffectivePermissions,
    type RoleProfile,
} from '../permissions';

const FIXTURE_DIR = resolve(
    __dirname,
    '../mobile-contracts/__fixtures__',
);

function buildForProfiles(
    roleProfiles: RoleProfile[],
    opts?: { writeFixtures?: string },
) {
    const role = deriveBaseRoleFromProfiles(roleProfiles);
    const programScope = deriveProgramScopeFromProfiles(roleProfiles);
    const permissions = resolveEffectivePermissions({
        role,
        roleProfile: roleProfiles[0],
        roleProfiles,
        programScope,
    });
    const payload = buildMobileBootstrapPayload({
        branding: {
            appTitle: 'WALI-EPI',
            appTagline: 'Sistem Surveilans Epidemiologi Terpadu',
            institutionName: 'Dinas Kesehatan Kota Cirebon',
            logoUrl: null,
            hotline: '119',
            supportEmail: 'surveilans@dinkes.go.id',
        },
        userId: '00000000-0000-4000-8000-000000000001',
        name: 'Petugas Uji',
        email: 'petugas@dinkes.go.id',
        username: 'petugas.uji',
        role,
        roleProfiles,
        programScope,
        institutionId:
            role === 'PUSKESMAS' || role === 'RUMAH_SAKIT'
                ? '00000000-0000-4000-8000-000000000010'
                : null,
        institutionName:
            role === 'PUSKESMAS'
                ? 'Puskesmas Kejaksan'
                : role === 'RUMAH_SAKIT'
                  ? 'RSUD Gunung Jati'
                  : 'Dinas Kesehatan Kota Cirebon',
        isReadOnly: !hasAnyWritePermission(permissions),
        permissions,
        unreadNotifications: 3,
        badgeCounts: {
            '/laporan': 3,
            '/pe': 2,
            '/abj': 1,
            '/ghpr/pemantauan': 2,
        },
        programPendingCounts: {
            DBD: 6,
            ZOONOSIS: 2,
            PAGHBTB: 1,
            DKPPP: 2,
            ADMIN: 1,
        },
    });

    if (opts?.writeFixtures) {
        mkdirSync(FIXTURE_DIR, { recursive: true });
        writeFileSync(
            resolve(FIXTURE_DIR, opts.writeFixtures),
            `${JSON.stringify(payload, null, 2)}\n`,
            'utf8',
        );
    }

    return payload;
}

describe('Mobile Bootstrap Contract (Web-Driven Role Matrix)', () => {
    it('validates all 9 single RoleProfiles and excludes /pesan everywhere', () => {
        const allProfiles: RoleProfile[] = [
            'SUPER_ADMIN',
            'DINKES',
            'DINKES_LINSEK',
            'DKPPP',
            'SURVEILANS_RS',
            'SURVEILANS_PUSKESMAS',
            'ARBOVIROSIS',
            'ZOONOSIS',
            'PAGHBTB',
        ];

        for (const profile of allProfiles) {
            const payload = buildForProfiles([profile]);
            const parsed = mobileBootstrapSchema.safeParse(payload);
            expect(parsed.success, `schema failed for ${profile}`).toBe(true);
            expect(
                payload.menuGrid.some((m) => m.route === '/pesan'),
                `/pesan must be excluded for ${profile}`,
            ).toBe(false);
        }
    });

    it('generates canonical fixtures for single-role & multi-role Dart sync tests', () => {
        const arbo = buildForProfiles(['ARBOVIROSIS'], {
            writeFixtures: 'bootstrap_arbovirosis.json',
        });
        expect(arbo.programs.map((p) => p.key)).toEqual(['DBD']);
        expect(arbo.tabs.showMapTab).toBe(true);
        expect(arbo.actor.isReadOnly).toBe(false);

        const multi = buildForProfiles(['ARBOVIROSIS', 'ZOONOSIS'], {
            writeFixtures: 'bootstrap_arbo_zoonosis.json',
        });
        expect(multi.programs.map((p) => p.key)).toEqual(['DBD', 'ZOONOSIS']);
        expect(multi.actor.roleLabel).toBe('Arbovirosis + Zoonosis');
        expect(multi.menuGrid.some((m) => m.route === '/laporan')).toBe(true);
        expect(multi.menuGrid.some((m) => m.route === '/ghpr')).toBe(true);
        expect(multi.menuGrid.some((m) => m.route === '/lepto')).toBe(true);

        const arboPaghbtb = buildForProfiles(['ARBOVIROSIS', 'PAGHBTB'], {
            writeFixtures: 'bootstrap_arbo_paghbtb.json',
        });
        expect(arboPaghbtb.programs.map((p) => p.key)).toEqual([
            'DBD',
            'PAGHBTB',
        ]);
        expect(arboPaghbtb.menuGrid.some((m) => m.route === '/ghpr')).toBe(
            false,
        );
        expect(arboPaghbtb.menuGrid.some((m) => m.route === '/lepto')).toBe(
            false,
        );

        const dkppp = buildForProfiles(['DKPPP'], {
            writeFixtures: 'bootstrap_dkppp.json',
        });
        expect(dkppp.programs.map((p) => p.key)).toEqual(['DKPPP']);
        expect(dkppp.tabs.showMapTab).toBe(false);
        expect(dkppp.menuGrid.some((m) => m.route === '/laporan')).toBe(false);

        const linsek = buildForProfiles(['DINKES_LINSEK'], {
            writeFixtures: 'bootstrap_dinkes_linsek.json',
        });
        expect(linsek.actor.isReadOnly).toBe(true);
        expect(linsek.tabs.showMapTab).toBe(true);

        const rs = buildForProfiles(['SURVEILANS_RS'], {
            writeFixtures: 'bootstrap_surveilans_rs.json',
        });
        expect(rs.menuGrid.some((m) => m.route === '/pe')).toBe(false);
        expect(rs.menuGrid.some((m) => m.route === '/abj')).toBe(false);
        expect(rs.menuGrid.some((m) => m.route === '/laporan')).toBe(true);
    });
});

describe('withIdempotency', () => {
    beforeEach(() => {
        clearMemoryIdempotencyCache();
    });

    it('replays cached 2xx response for duplicate X-Idempotency-Key', async () => {
        let calls = 0;
        const makeReq = () =>
            new Request('http://localhost:3000/api/mobile/v1/laporan', {
                method: 'POST',
                headers: { 'x-idempotency-key': 'req-12345678-abcd' },
            });

        const first = await withIdempotency(makeReq(), 'user-1', async () => {
            calls += 1;
            return NextResponse.json({ ok: true, id: 'rep-1' }, { status: 201 });
        });
        const second = await withIdempotency(makeReq(), 'user-1', async () => {
            calls += 1;
            return NextResponse.json({ ok: true, id: 'rep-2' }, { status: 201 });
        });

        expect(calls).toBe(1);
        expect(first.status).toBe(201);
        expect(second.status).toBe(201);
        expect(second.headers.get('x-idempotency-replayed')).toBe('true');
        expect(await second.json()).toEqual({ ok: true, id: 'rep-1' });
    });

    it('rejects malformed X-Idempotency-Key with 400', async () => {
        const req = new Request('http://localhost:3000/api/mobile/v1/laporan', {
            method: 'POST',
            headers: { 'x-idempotency-key': 'bad key!' },
        });
        const res = await withIdempotency(req, 'user-1', async () =>
            NextResponse.json({ ok: true }),
        );
        expect(res.status).toBe(400);
    });
});

describe('Mobile Registration Rules', () => {
    it('rejects conflicting RS + Puskesmas program profiles and allows valid multi-program', () => {
        expect(SELF_REGISTER_ROLE_PROFILES).toContain('ARBOVIROSIS');
        expect(SELF_REGISTER_ROLE_PROFILES).toContain('ZOONOSIS');
        expect(SELF_REGISTER_ROLE_PROFILES).not.toContain('SUPER_ADMIN');

        const conflict = registerSchema.safeParse({
            name: 'Budi Santoso',
            email: 'budi@instansi.go.id',
            roleProfiles: ['SURVEILANS_RS', 'ARBOVIROSIS'],
            institutionId: '00000000-0000-4000-8000-000000000010',
            password: 'Password@1',
            confirm: 'Password@1',
        });
        expect(conflict.success).toBe(false);

        const validMulti = registerSchema.safeParse({
            name: 'Siti Rahma',
            username: 'siti.rahma',
            email: 'siti@puskesmas.go.id',
            roleProfiles: ['ARBOVIROSIS', 'ZOONOSIS'],
            institutionId: '00000000-0000-4000-8000-000000000010',
            password: 'Password@1',
            confirm: 'Password@1',
        });
        expect(validMulti.success).toBe(true);
    });
});
