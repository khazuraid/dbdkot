import { and, desc, eq, gte, ne } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import {
    ghprReports,
    institutions,
    kelurahan as kelurahanTable,
    leptospirosisReports,
    paghbtbReports,
    reportsRS,
} from '@/db/schema';
import { suggestAutoRouting } from '@/lib/ai/auto-routing';
import { evaluateInputErrors } from '@/lib/ai/input-error-guard';
import { validateCoordinates } from '@/lib/ai/spatial-cluster';
import {
    assessClinicalAnomaliesAndWarnings,
    findFuzzyDuplicates,
} from '@/lib/ai/triage-anomaly';
import type { AiProgram, TriageResponse } from '@/lib/ai/types';
import { audit } from '@/lib/audit';
import { decryptPii, hashPii } from '@/lib/crypto';
import { requireActor, type Actor } from '@/lib/session';

const evaluateSchema = z.object({
    action: z.literal('EVALUATE').optional().default('EVALUATE'),
    module: z.enum([
        'DBD',
        'GHPR',
        'PAGHBTB',
        'LEPTO',
        'PE',
        'ABJ',
        'FOGGING',
        'SERUM_STOCK',
    ]),
    excludeReportId: z.string().uuid().optional(),
    values: z.record(z.string(), z.unknown()),
});

const overrideSchema = z.object({
    action: z.literal('LOG_OVERRIDE'),
    module: z.enum([
        'DBD',
        'GHPR',
        'PAGHBTB',
        'LEPTO',
        'PE',
        'ABJ',
        'FOGGING',
        'SERUM_STOCK',
    ]),
    entityId: z.string().max(80).optional(),
    errorCodes: z.array(z.string().max(80)).min(1).max(30),
    fields: z.array(z.string().max(80)).max(30),
    reason: z.string().trim().min(5).max(500),
});

function decryptSafe(raw: string | null | undefined): string | null {
    if (!raw) return null;
    try {
        return decryptPii(raw).trim() || null;
    } catch {
        return null;
    }
}

function toAuditEntity(mod: z.infer<typeof overrideSchema>['module']) {
    switch (mod) {
        case 'DBD':
        case 'FOGGING':
            return 'REPORT_RS' as const;
        case 'PE':
            return 'REPORT_PE' as const;
        case 'ABJ':
            return 'ABJ_SURVEY' as const;
        case 'GHPR':
            return 'GHPR_REPORT' as const;
        case 'PAGHBTB':
            return 'PAGHBTB_REPORT' as const;
        case 'LEPTO':
            return 'LEPTO_REPORT' as const;
        case 'SERUM_STOCK':
            return 'GHPR_SERUM_STOCK' as const;
    }
}

/**
 * Real-time Smart Triage & Input Error Guard API (< 30 ms).
 * Strictly zero cross-facility PII disclosure (UU PDP).
 */
export async function POST(request: Request) {
    let actor: Actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const startMs = Date.now();
    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json(
            { error: 'Body JSON tidak valid.' },
            { status: 400 },
        );
    }

    // Override log path (zero plaintext NIK/name stored)
    if (
        body &&
        typeof body === 'object' &&
        (body as Record<string, unknown>).action === 'LOG_OVERRIDE'
    ) {
        const parsed = overrideSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { error: 'Alasan override minimal 5 karakter.' },
                { status: 400 },
            );
        }
        await audit({
            actor,
            action: 'UPDATE',
            entityType: toAuditEntity(parsed.data.module),
            entityId: parsed.data.entityId ?? 'pre-submit',
            changes: {
                inputGuardOverride: {
                    from: parsed.data.errorCodes,
                    to: {
                        fields: parsed.data.fields,
                        reason: parsed.data.reason,
                    },
                },
            },
        });
        return NextResponse.json({ ok: true });
    }

    const parsed = evaluateSchema.safeParse(body);
    if (!parsed.success) {
        return NextResponse.json(
            { error: 'Payload triage tidak valid.' },
            { status: 400 },
        );
    }

    const { module: mod, values: v, excludeReportId } = parsed.data;
    const db = getDb();
    const isCaseModule =
        mod === 'DBD' || mod === 'GHPR' || mod === 'PAGHBTB' || mod === 'LEPTO';

    const [kelRows, pkmRows] = await Promise.all([
        db
            .select({
                name: kelurahanTable.name,
                kecamatan: kelurahanTable.kecamatan,
                kota: kelurahanTable.kota,
                rtCountsByRw: kelurahanTable.rtCountsByRw,
                boundaryGeojson: kelurahanTable.boundaryGeojson,
            })
            .from(kelurahanTable)
            .catch(() => []),
        db
            .select({
                id: institutions.id,
                name: institutions.name,
                kelurahanList: institutions.kelurahanList,
            })
            .from(institutions)
            .where(
                and(
                    eq(institutions.type, 'PUSKESMAS'),
                    eq(institutions.isActive, true),
                ),
            )
            .catch(() => []),
    ]);

    const kelOptions = kelRows.map((k) => ({
        name: k.name,
        kecamatan: k.kecamatan,
        kota: k.kota,
        rtCountsByRw: k.rtCountsByRw ?? null,
        boundaryGeojson: k.boundaryGeojson ?? null,
    }));

    // 1. Server-side input error guard
    const allErrors = evaluateInputErrors({
        module: mod,
        values: v,
        kelurahanOptions: kelOptions,
    });
    const wilayahErrors = allErrors.filter((e) =>
        e.code.startsWith('WILAYAH_'),
    );

    // 2. Coordinate validation
    const lat =
        typeof v.latitude === 'number'
            ? v.latitude
            : typeof v.latitude === 'string' && v.latitude.trim() !== ''
              ? Number(v.latitude)
              : null;
    const lng =
        typeof v.longitude === 'number'
            ? v.longitude
            : typeof v.longitude === 'string' && v.longitude.trim() !== ''
              ? Number(v.longitude)
              : null;
    const kelStr = typeof v.kelurahan === 'string' ? v.kelurahan : null;

    const coordinate =
        lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)
            ? validateCoordinates(
                  lat,
                  lng,
                  kelStr,
                  kelRows.map((k) => ({
                      name: k.name,
                      kecamatan: k.kecamatan,
                      boundaryGeojson: k.boundaryGeojson ?? null,
                  })),
              )
            : null;

    // 3. Auto-routing suggestion
    const kelToPkm = new Map<string, { id: string; name: string }>();
    for (const pkm of pkmRows) {
        for (const k of pkm.kelurahanList ?? []) {
            kelToPkm.set(k.trim().toLowerCase(), {
                id: pkm.id,
                name: pkm.name,
            });
        }
    }
    const autoRouting = suggestAutoRouting({
        latitude: lat,
        longitude: lng,
        addressHint:
            typeof v.patientAddress === 'string' ? v.patientAddress : null,
        currentKelurahan: kelStr,
        kelurahanEntries: kelRows.map((k) => {
            const pkm = kelToPkm.get(k.name.trim().toLowerCase());
            return {
                name: k.name,
                kecamatan: k.kecamatan,
                boundaryGeojson: k.boundaryGeojson ?? null,
                puskesmasId: pkm?.id ?? null,
                puskesmasName: pkm?.name ?? null,
            };
        }),
    });

    // 4. Clinical anomalies & warning signs
    const clinical = isCaseModule
        ? assessClinicalAnomaliesAndWarnings(
              mod as Exclude<AiProgram, 'ALL'>,
              v,
          )
        : { level: 'NONE' as const, score: 0, badges: [], findings: [] };

    // 5. Fuzzy duplicate check (cross-facility strictly masked, 0 PII leaked)
    let duplicates: TriageResponse['duplicates'] = [];
    if (isCaseModule) {
        const rawNik =
            typeof v.patientNik === 'string'
                ? v.patientNik.replace(/\D/g, '')
                : '';
        const nikHash = rawNik.length === 16 ? hashPii(rawNik) : null;
        const patientName =
            typeof v.patientName === 'string' ? v.patientName.trim() : '';
        const admissionRaw = v.admissionDate ?? v.incidentAt ?? v.onsetDate;
        const admissionDate = admissionRaw ? new Date(String(admissionRaw)) : null;

        if (nikHash || patientName.length >= 3) {
            const cutoff = new Date(Date.now() - 30 * 86_400_000);
            const rawCandidates = await (async () => {
                if (mod === 'DBD') {
                    const rows = await db
                        .select({
                            id: reportsRS.id,
                            reportNumber: reportsRS.reportNumber,
                            institutionId: reportsRS.institutionId,
                            patientNikHash: reportsRS.patientNikHash,
                            patientNameEncrypted: reportsRS.patientNameEncrypted,
                            kelurahan: reportsRS.kelurahan,
                            admissionDate: reportsRS.admissionDate,
                        })
                        .from(reportsRS)
                        .where(
                            and(
                                gte(reportsRS.createdAt, cutoff),
                                ...(excludeReportId
                                    ? [ne(reportsRS.id, excludeReportId)]
                                    : []),
                            ),
                        )
                        .orderBy(desc(reportsRS.createdAt))
                        .limit(80)
                        .catch(() => []);
                    return rows.map((r) => ({
                        id: r.id,
                        reportNumber: r.reportNumber,
                        institutionId: r.institutionId,
                        patientNikHash: r.patientNikHash,
                        patientNamePlain:
                            patientName.length >= 3
                                ? decryptSafe(r.patientNameEncrypted)
                                : null,
                        kelurahan: r.kelurahan,
                        admissionDate: r.admissionDate,
                    }));
                }
                if (mod === 'GHPR') {
                    const rows = await db
                        .select({
                            id: ghprReports.id,
                            reportNumber: ghprReports.reportNumber,
                            institutionId: ghprReports.institutionId,
                            patientNikHash: ghprReports.patientNikHash,
                            patientNameEncrypted: ghprReports.patientNameEncrypted,
                            kelurahan: ghprReports.kelurahan,
                            admissionDate: ghprReports.incidentAt,
                        })
                        .from(ghprReports)
                        .where(
                            and(
                                gte(ghprReports.createdAt, cutoff),
                                ...(excludeReportId
                                    ? [ne(ghprReports.id, excludeReportId)]
                                    : []),
                            ),
                        )
                        .orderBy(desc(ghprReports.createdAt))
                        .limit(80)
                        .catch(() => []);
                    return rows.map((r) => ({
                        id: r.id,
                        reportNumber: r.reportNumber,
                        institutionId: r.institutionId,
                        patientNikHash: r.patientNikHash,
                        patientNamePlain:
                            patientName.length >= 3
                                ? decryptSafe(r.patientNameEncrypted)
                                : null,
                        kelurahan: r.kelurahan,
                        admissionDate: r.admissionDate,
                    }));
                }
                if (mod === 'PAGHBTB') {
                    const rows = await db
                        .select({
                            id: paghbtbReports.id,
                            reportNumber: paghbtbReports.reportNumber,
                            institutionId: paghbtbReports.institutionId,
                            patientNikHash: paghbtbReports.patientNikHash,
                            patientNameEncrypted: paghbtbReports.patientNameEncrypted,
                            kelurahan: paghbtbReports.kelurahan,
                            admissionDate: paghbtbReports.incidentAt,
                        })
                        .from(paghbtbReports)
                        .where(
                            and(
                                gte(paghbtbReports.createdAt, cutoff),
                                ...(excludeReportId
                                    ? [ne(paghbtbReports.id, excludeReportId)]
                                    : []),
                            ),
                        )
                        .orderBy(desc(paghbtbReports.createdAt))
                        .limit(80)
                        .catch(() => []);
                    return rows.map((r) => ({
                        id: r.id,
                        reportNumber: r.reportNumber,
                        institutionId: r.institutionId,
                        patientNikHash: r.patientNikHash,
                        patientNamePlain:
                            patientName.length >= 3
                                ? decryptSafe(r.patientNameEncrypted)
                                : null,
                        kelurahan: r.kelurahan,
                        admissionDate: r.admissionDate,
                    }));
                }
                const rows = await db
                    .select({
                        id: leptospirosisReports.id,
                        reportNumber: leptospirosisReports.reportNumber,
                        institutionId: leptospirosisReports.institutionId,
                        patientNikHash: leptospirosisReports.patientNikHash,
                        patientNameEncrypted:
                            leptospirosisReports.patientNameEncrypted,
                        kelurahan: leptospirosisReports.kelurahan,
                        admissionDate: leptospirosisReports.onsetDate,
                    })
                    .from(leptospirosisReports)
                    .where(
                        and(
                            gte(leptospirosisReports.createdAt, cutoff),
                            ...(excludeReportId
                                ? [ne(leptospirosisReports.id, excludeReportId)]
                                : []),
                        ),
                    )
                    .orderBy(desc(leptospirosisReports.createdAt))
                    .limit(80)
                    .catch(() => []);
                return rows.map((r) => ({
                    id: r.id,
                    reportNumber: r.reportNumber,
                    institutionId: r.institutionId,
                    patientNikHash: r.patientNikHash,
                    patientNamePlain:
                        patientName.length >= 3
                            ? decryptSafe(r.patientNameEncrypted)
                            : null,
                    kelurahan: r.kelurahan,
                    admissionDate: r.admissionDate,
                }));
            })();

            duplicates = findFuzzyDuplicates(
                {
                    actorInstitutionId: actor.institutionId,
                    excludeReportId,
                    patientNikHash: nikHash,
                    patientName,
                    kelurahan: kelStr,
                    admissionDate:
                        admissionDate && !Number.isNaN(admissionDate.getTime())
                            ? admissionDate
                            : null,
                    nikLast4: rawNik.length === 16 ? rawNik.slice(-4) : null,
                },
                rawCandidates,
            );
        }
    }

    const response: TriageResponse = {
        ok: true,
        durationMs: Date.now() - startMs,
        duplicates,
        clinical,
        coordinate,
        autoRouting,
        inputErrors: allErrors,
        wilayahErrors,
    };

    return NextResponse.json(response, {
        headers: { 'Cache-Control': 'no-store' },
    });
}
