import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { GHPR_STATUS_LABEL } from '@/lib/domain/ghpr-labels';
import { LEPTO_STATUS_LABEL } from '@/lib/domain/lepto-labels';
import {
    dashboardMultiProgramMapData,
    uncoveredKelurahan,
} from '@/lib/domain/map-data';
import { PAGHBTB_STATUS_LABEL } from '@/lib/domain/paghbtb-labels';
import { STATUS_LABEL } from '@/lib/domain/report-labels';
import { buildChoroplethScale } from '@/lib/geo/choropleth';
import type { MobileMapPayload } from '@/lib/mobile-contracts/schemas';
import { hasPermission } from '@/lib/permissions';

function resolveStatusLabel(
    program: 'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO',
    status: string,
): string {
    switch (program) {
        case 'GHPR':
            return (GHPR_STATUS_LABEL as Record<string, string>)[status] ?? status;
        case 'PAGHBTB':
            return (
                (PAGHBTB_STATUS_LABEL as Record<string, string>)[status] ?? status
            );
        case 'LEPTO':
            return (LEPTO_STATUS_LABEL as Record<string, string>)[status] ?? status;
        case 'DBD':
        default:
            return (STATUS_LABEL as Record<string, string>)[status] ?? status;
    }
}

function resolveMobileDetailHref(
    program: 'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO',
    id: string,
    dkpppOnly: boolean,
): string {
    switch (program) {
        case 'GHPR':
            return dkpppOnly ? '/ghpr/pemantauan' : `/ghpr/${id}`;
        case 'PAGHBTB':
            return `/paghbtb/${id}`;
        case 'LEPTO':
            return `/lepto/${id}`;
        case 'DBD':
        default:
            return `/laporan/${id}`;
    }
}

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    const perms = actor.permissions ?? [];

    const canDbd = hasPermission(perms, 'dbd:view');
    const canDkppp = hasPermission(perms, 'ghpr_hewan:view');
    const canGhpr =
        hasPermission(perms, 'ghpr:view') &&
        !(
            !hasPermission(perms, 'ghpr:create') &&
            !hasPermission(perms, 'ghpr:update') &&
            !hasPermission(perms, 'rekap:view') &&
            canDkppp
        );
    const dkpppOnly = canDkppp && !canGhpr;
    const canLepto = hasPermission(perms, 'lepto:view');
    const canPaghbtb = hasPermission(perms, 'paghbtb:view');
    const canDasbor = hasPermission(perms, 'dasbor:view');

    if (
        !canDbd &&
        !canGhpr &&
        !dkpppOnly &&
        !canLepto &&
        !canPaghbtb &&
        !canDasbor
    ) {
        return apiError(
            'Anda tidak memiliki izin melihat peta sebaran.',
            403,
            'FORBIDDEN',
        );
    }

    const shouldLoadUncovered =
        canDbd && (actor.role === 'DINKES' || actor.role === 'ADMIN');

    const [mapData, uncovered] = await Promise.all([
        dashboardMultiProgramMapData(actor, {
            dbd: canDbd,
            ghpr: canGhpr,
            paghbtb: canPaghbtb,
            lepto: canLepto,
            dkpppOnly,
        }),
        shouldLoadUncovered
            ? uncoveredKelurahan(actor, 5).catch(() => ({ rows: [], total: 0 }))
            : Promise.resolve({ rows: [], total: 0 }),
    ]);

    const choroplethScale = buildChoroplethScale(
        mapData.zones.map((z) => z.reportCount),
    );

    const payload: MobileMapPayload = {
        points: mapData.points.map((p) => ({
            id: p.id,
            name: p.name,
            type: p.type,
            lat: p.lat,
            lng: p.lng,
            n: p.n,
        })),
        zones: mapData.zones.map((z) => ({
            id: z.id,
            name: z.name,
            kecamatan: z.kecamatan,
            kota: z.kota,
            boundaryGeojson: z.boundaryGeojson,
            puskesmasNames: z.puskesmasNames,
            reportCount: z.reportCount,
            byCaseType: z.byCaseType,
            byProgram: z.byProgram ?? {
                dbd: 0,
                ghpr: 0,
                paghbtb: 0,
                lepto: 0,
            },
        })),
        cases: mapData.cases.map((c) => {
            const program = c.program ?? 'DBD';
            return {
                id: c.id,
                reportNumber: c.reportNumber,
                lat: c.lat,
                lng: c.lng,
                status: c.status,
                statusLabel: resolveStatusLabel(program, c.status),
                caseType: c.caseType ?? null,
                admissionDate:
                    c.admissionDate instanceof Date
                        ? c.admissionDate.toISOString()
                        : (c.admissionDate ?? null),
                kelurahan: c.kelurahan ?? null,
                kecamatan: c.kecamatan ?? null,
                clusterId: c.clusterId ?? null,
                sourceType: c.sourceType ?? null,
                institutionName: c.institutionName ?? null,
                institutionType: c.institutionType ?? null,
                program,
                detailHref: resolveMobileDetailHref(program, c.id, dkpppOnly),
                subtitle: c.subtitle ?? null,
            };
        }),
        stats: mapData.stats,
        choroplethScale: {
            maxCount: choroplethScale.maxCount,
            steps: choroplethScale.steps.map((s) => ({
                level: s.level,
                label: s.label,
                colorLight: s.colorLight,
                colorDark: s.colorDark,
                min: s.min,
                max: s.max,
                rangeLabel: s.rangeLabel,
            })),
        },
        activePrograms: {
            dbd: canDbd,
            ghpr: canGhpr || dkpppOnly,
            paghbtb: canPaghbtb,
            lepto: canLepto,
        },
        uncoveredCount: uncovered.total,
        generatedAt: new Date().toISOString(),
    };

    return apiJson(payload);
}
