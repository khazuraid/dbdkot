import { and, asc, eq, gte, lt, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    ghprReports,
    ghprVarDoses,
    institutions,
    kelurahan as kelurahanTable,
} from '@/db/schema';
import { decryptPii } from '@/lib/crypto';
import type { Actor } from '@/lib/session';
import { ghprTenantScopeSql } from './ghpr';
import {
    getKemenkesAgeGroup,
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_OWNERSHIP_LABEL,
    GHPR_EXPOSURE_LABEL,
    GHPR_OBSERVATION_LABEL,
    GHPR_PATIENT_OUTCOME_LABEL,
    GHPR_STATUS_LABEL,
    type GhprAnimalType,
    type GhprExposureCategory,
} from './ghpr-labels';
import {
    classifyGhprStratification,
    computeGhprComplianceScore,
    createEmptyGhprMetrics,
    type GhprComplianceRow,
    type GhprDailyRow,
    type GhprEpiweekRow,
    type GhprFaskesGroupSummary,
    type GhprFaskesRow,
    type GhprGroupBy,
    type GhprMetricsBlock,
    type GhprStratificationRow,
    type GhprStratificationSummary,
    type GhprSurveillanceFilters,
    type GhprSurveillanceRekapResult,
    type GhprSurveillanceRow,
} from './ghpr-rekap-types';
import {
    daysInMonth,
    getIsoWeekJakarta,
    getIsoWeeksInYear,
    isWeekendWib,
    MONTH_NAMES_ID,
    resolvePeriod,
    todayJakartaParts,
    toWibParts,
    wibMidnight,
    type ResolvedPeriod,
} from './report-period';
import {
    formatRtRwLabel,
    parseRtRwNumber,
    type BreadcrumbItem,
    type DrillLevel,
    type FaskesCategory,
    type WilayahScope,
} from './surveillance-types';

export type GhprRekapRow = {
    id: string;
    facilityId: string;
    facilityName: string;
    totalCases: number;
    maleCount: number;
    femaleCount: number;
    under15Count: number;
    age15PlusCount: number;
    dogCount: number;
    catCount: number;
    monkeyCount: number;
    otherAnimalCount: number;
    kat1Count: number;
    kat2Count: number;
    kat3Count: number;
    woundWashedCount: number;
    woundWashedLe12hCount: number;
    varH0Count: number;
    varCompletedCount: number;
    varStoppedHealthyCount: number;
    sarCount: number;
    obsHealthy14dCount: number;
    specimenTestedCount: number;
    specimenPositiveCount: number;
    lyssaOrDiedCount: number;
};

export type GhprRekapSummary = {
    year: number;
    month: number | null;
    rows: GhprRekapRow[];
    totals: Omit<GhprRekapRow, 'id' | 'facilityId' | 'facilityName'>;
};

export type GhprRegisterExportRow = {
    reportNumber: string;
    medicalRecordNumber: string;
    patientName: string;
    patientNik: string;
    age: number;
    ageGroup: string;
    gender: 'L' | 'P';
    kelurahan: string;
    kecamatan: string;
    kota: string;
    incidentAt: Date;
    animalType: string;
    animalOwnership: string;
    exposureCategory: string;
    isHighRiskWound: boolean;
    woundAreaSpecific: string;
    woundWashTiming: string;
    varGiven: boolean;
    varRegimen: string;
    sarGiven: boolean;
    observationResult: string;
    labSpecimenResult: string;
    patientOutcome: string;
    status: string;
    sourceFacilityName: string;
    assignedPuskesmasName: string;
};

type DoseStat = {
    h0Done: boolean;
    allDone: boolean;
    stoppedHealthy: boolean;
};

type RawReportRow = {
    id: string;
    patientAge: number;
    patientGender: 'L' | 'P';
    animalType: GhprAnimalType;
    exposureCategory: GhprExposureCategory;
    woundWashTiming: string;
    varGiven: boolean;
    sarGiven: boolean;
    observationResult: string;
    labSpecimenTested: boolean;
    labSpecimenResult: string | null;
    patientOutcome: string;
    incidentAt: Date;
    kelurahan: string | null;
    kecamatan: string | null;
    rt: string | null;
    rw: string | null;
    sourceType: string;
    sourceFacilityName: string | null;
    assignedPuskesmasId: string | null;
    assignedPuskesmasName: string | null;
    institutionId: string;
    sourceInstName: string | null;
    sourceInstType: string | null;
};

function normText(s?: string | null): string {
    return (s ?? '').trim().toLowerCase();
}

function periodBounds(year: number, month: number | null): { start: Date; end: Date } {
    if (month && month >= 1 && month <= 12) {
        const start = wibMidnight(year, month, 1);
        const end =
            month === 12
                ? wibMidnight(year + 1, 1, 1)
                : wibMidnight(year, month + 1, 1);
        return { start, end };
    }
    return {
        start: wibMidnight(year, 1, 1),
        end: wibMidnight(year + 1, 1, 1),
    };
}

function classifyFaskesCategory(
    sourceType: string | null,
    instType: string | null,
): FaskesCategory {
    if (instType === 'RUMAH_SAKIT' || sourceType === 'RS') return 'RUMAH_SAKIT';
    if (instType === 'PUSKESMAS' || sourceType === 'PUSKESMAS_POLI') {
        return 'PUSKESMAS';
    }
    return 'LAINNYA';
}

const FASKES_CATEGORY_LABEL: Record<FaskesCategory, string> = {
    RUMAH_SAKIT: 'Rumah Sakit',
    PUSKESMAS: 'Puskesmas',
    LAINNYA: 'Faskes Lain / Lintas',
};

function applyReportToMetrics(
    target: GhprMetricsBlock,
    r: RawReportRow,
    dStat: DoseStat,
): void {
    target.totalCases += 1;
    if (r.patientGender === 'L') target.maleCount += 1;
    else target.femaleCount += 1;

    if (getKemenkesAgeGroup(r.patientAge) === 'UNDER_15') {
        target.under15Count += 1;
    } else {
        target.age15PlusCount += 1;
    }

    if (r.patientAge < 1) target.ageUnder1 += 1;
    else if (r.patientAge <= 4) target.age1_4 += 1;
    else if (r.patientAge <= 14) target.age5_14 += 1;
    else if (r.patientAge <= 44) target.age15_44 += 1;
    else target.ageOver44 += 1;

    if (r.animalType === 'ANJING') target.dogCount += 1;
    else if (r.animalType === 'KUCING') target.catCount += 1;
    else if (r.animalType === 'MONYET') target.monkeyCount += 1;
    else target.otherAnimalCount += 1;

    if (r.exposureCategory === 'KATEGORI_1') target.kat1Count += 1;
    else if (r.exposureCategory === 'KATEGORI_2') target.kat2Count += 1;
    else target.kat3Count += 1;

    if (r.woundWashTiming !== 'NOT_WASHED') target.woundWashedCount += 1;
    if (r.woundWashTiming === 'LE_12H') target.woundWashedLe12hCount += 1;

    if (r.varGiven || dStat.h0Done) target.varH0Count += 1;
    if (dStat.allDone) target.varCompletedCount += 1;
    if (dStat.stoppedHealthy) target.varStoppedHealthyCount += 1;
    if (r.sarGiven) target.sarCount += 1;
    if (r.observationResult === 'HEALTHY_14D') target.obsHealthy14dCount += 1;
    if (r.labSpecimenTested) target.specimenTestedCount += 1;
    if (r.labSpecimenResult === 'POSITIVE') target.specimenPositiveCount += 1;
    if (
        r.patientOutcome === 'SUSPECT_LYSSA' ||
        r.patientOutcome === 'DIED_RABIES'
    ) {
        target.lyssaOrDiedCount += 1;
    }
}

async function fetchDoseStatsMap(
    reportIds: string[],
): Promise<Map<string, DoseStat>> {
    const map = new Map<string, DoseStat>();
    if (reportIds.length === 0) return map;

    const db = getDb();
    const doseRows = await db
        .select({
            ghprReportId: ghprVarDoses.ghprReportId,
            dayLabel: ghprVarDoses.dayLabel,
            status: ghprVarDoses.status,
        })
        .from(ghprVarDoses)
        .where(
            sql`${ghprVarDoses.ghprReportId} in (${sql.join(
                reportIds.map((id) => sql`${id}`),
                sql`, `,
            )})`,
        );

    const grouped = new Map<string, typeof doseRows>();
    for (const d of doseRows) {
        const list = grouped.get(d.ghprReportId) ?? [];
        list.push(d);
        grouped.set(d.ghprReportId, list);
    }

    for (const [rid, list] of grouped.entries()) {
        const active = list.filter((d) => d.status !== 'NOT_REQUIRED');
        const h0Done = list.some(
            (d) => d.dayLabel === 'H0' && d.status === 'COMPLETED',
        );
        const stoppedHealthy = list.some(
            (d) => d.status === 'STOPPED_HEALTHY_HPR',
        );
        const allDone =
            active.length > 0 && active.every((d) => d.status === 'COMPLETED');
        map.set(rid, { h0Done, allDone, stoppedHealthy });
    }
    return map;
}

async function queryRawGhprReports(
    actor: Actor,
    start: Date,
    end: Date,
    filters?: GhprSurveillanceFilters,
): Promise<RawReportRow[]> {
    const db = getDb();
    const scope = ghprTenantScopeSql(actor);
    const conditions = [
        gte(ghprReports.incidentAt, start),
        lt(ghprReports.incidentAt, end),
        sql`${ghprReports.status} <> 'DRAFT'`,
    ];
    if (scope) conditions.push(scope);
    if (filters?.exposureCategory) {
        conditions.push(eq(ghprReports.exposureCategory, filters.exposureCategory));
    }
    if (filters?.animalType) {
        conditions.push(eq(ghprReports.animalType, filters.animalType));
    }
    if (filters?.gender) {
        conditions.push(eq(ghprReports.patientGender, filters.gender));
    }
    if (filters?.ageGroup === 'under15') {
        conditions.push(lt(ghprReports.patientAge, 15));
    } else if (filters?.ageGroup === '15plus') {
        conditions.push(gte(ghprReports.patientAge, 15));
    }

    const assignedInst = alias(institutions, 'ghpr_pkm');
    const sourceInst = alias(institutions, 'ghpr_src');

    return db
        .select({
            id: ghprReports.id,
            patientAge: ghprReports.patientAge,
            patientGender: ghprReports.patientGender,
            animalType: ghprReports.animalType,
            exposureCategory: ghprReports.exposureCategory,
            woundWashTiming: ghprReports.woundWashTiming,
            varGiven: ghprReports.varGiven,
            sarGiven: ghprReports.sarGiven,
            observationResult: ghprReports.observationResult,
            labSpecimenTested: ghprReports.labSpecimenTested,
            labSpecimenResult: ghprReports.labSpecimenResult,
            patientOutcome: ghprReports.patientOutcome,
            incidentAt: ghprReports.incidentAt,
            kelurahan: ghprReports.kelurahan,
            kecamatan: ghprReports.kecamatan,
            rt: ghprReports.rt,
            rw: ghprReports.rw,
            sourceType: ghprReports.sourceType,
            sourceFacilityName: ghprReports.sourceFacilityName,
            assignedPuskesmasId: ghprReports.assignedPuskesmasId,
            assignedPuskesmasName: assignedInst.name,
            institutionId: ghprReports.institutionId,
            sourceInstName: sourceInst.name,
            sourceInstType: sourceInst.type,
        })
        .from(ghprReports)
        .leftJoin(assignedInst, eq(assignedInst.id, ghprReports.assignedPuskesmasId))
        .leftJoin(sourceInst, eq(sourceInst.id, ghprReports.institutionId))
        .where(and(...conditions))
        .orderBy(asc(ghprReports.incidentAt));
}

function filterReportsByScope(
    rows: RawReportRow[],
    scope: WilayahScope,
    kelIdToName: Map<string, { name: string; kecamatan: string }>,
): RawReportRow[] {
    const selectedKel = scope.kelurahanId
        ? kelIdToName.get(scope.kelurahanId)
        : undefined;
    const targetKelName = selectedKel
        ? normText(selectedKel.name)
        : scope.kelurahanId
          ? normText(scope.kelurahanId)
          : '';
    const targetKec = normText(scope.kecamatan);
    const targetRw = parseRtRwNumber(scope.rw);
    const targetRt = parseRtRwNumber(scope.rt);

    return rows.filter((r) => {
        if (scope.puskesmasId && r.assignedPuskesmasId !== scope.puskesmasId) {
            return false;
        }
        if (targetKec && normText(r.kecamatan) !== targetKec) {
            return false;
        }
        if (targetKelName && normText(r.kelurahan) !== targetKelName) {
            return false;
        }
        if (targetRw !== null && parseRtRwNumber(r.rw) !== targetRw) {
            return false;
        }
        if (targetRt !== null && parseRtRwNumber(r.rt) !== targetRt) {
            return false;
        }
        return true;
    });
}

export async function getAvailableGhprYears(actor: Actor): Promise<number[]> {
    await ensureDatabaseSchema();
    const db = getDb();
    const now = todayJakartaParts();
    const scope = ghprTenantScopeSql(actor);
    const rows = await db
        .selectDistinct({
            y: sql<number>`EXTRACT(YEAR FROM (${ghprReports.incidentAt} AT TIME ZONE 'Asia/Jakarta'))::int`,
        })
        .from(ghprReports)
        .where(scope ?? undefined);

    const set = new Set<number>([now.year + 1, now.year, now.year - 1, now.year - 2]);
    for (const r of rows) {
        if (Number.isInteger(r.y) && r.y >= 2020 && r.y <= 2100) {
            set.add(r.y);
        }
    }
    return Array.from(set).sort((a, b) => b - a);
}

export async function getGhprSurveillanceRekap(
    actor: Actor,
    params: {
        period: ResolvedPeriod;
        dailyMonthOverride?: number;
        scope?: WilayahScope;
        groupBy?: GhprGroupBy;
        filters?: GhprSurveillanceFilters;
    },
): Promise<GhprSurveillanceRekapResult> {
    await ensureDatabaseSchema();
    const db = getDb();
    const isRs = actor.role === 'RUMAH_SAKIT';
    const isDinkesOrAdmin = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const scope: WilayahScope = isRs ? {} : (params.scope ?? {});
    const groupBy: GhprGroupBy = isDinkesOrAdmin
        ? (params.groupBy ?? 'wilayah')
        : 'wilayah';
    const filters = params.filters ?? {};
    const { period } = params;

    const dailyYear = period.referenceYear;
    const dailyMonth = params.dailyMonthOverride ?? period.referenceMonth;
    const dailyBounds = periodBounds(dailyYear, dailyMonth);
    const epiBounds = periodBounds(period.referenceYear, null);
    const stratYears: [number, number, number] = [
        period.referenceYear - 2,
        period.referenceYear - 1,
        period.referenceYear,
    ];
    const stratBounds = {
        start: wibMidnight(stratYears[0], 1, 1),
        end: wibMidnight(stratYears[2] + 1, 1, 1),
    };

    const [kelRows, pkmRows, periodReports, epiReports, dailyReports, stratReports] =
        await Promise.all([
            db
                .select({
                    id: kelurahanTable.id,
                    name: kelurahanTable.name,
                    kecamatan: kelurahanTable.kecamatan,
                })
                .from(kelurahanTable)
                .orderBy(asc(kelurahanTable.kecamatan), asc(kelurahanTable.name)),
            isDinkesOrAdmin
                ? db
                      .select({ id: institutions.id, name: institutions.name })
                      .from(institutions)
                      .where(
                          and(
                              eq(institutions.type, 'PUSKESMAS'),
                              eq(institutions.isActive, true),
                          ),
                      )
                      .orderBy(asc(institutions.name))
                : Promise.resolve([]),
            queryRawGhprReports(actor, period.start, period.end, filters),
            queryRawGhprReports(actor, epiBounds.start, epiBounds.end, filters),
            queryRawGhprReports(actor, dailyBounds.start, dailyBounds.end, filters),
            isDinkesOrAdmin
                ? queryRawGhprReports(
                      actor,
                      stratBounds.start,
                      stratBounds.end,
                      filters,
                  )
                : Promise.resolve([]),
        ]);

    const kelIdToName = new Map<string, { name: string; kecamatan: string }>();
    const kelNameToRow = new Map<
        string,
        { id: string; name: string; kecamatan: string }
    >();
    for (const k of kelRows) {
        kelIdToName.set(k.id, { name: k.name, kecamatan: k.kecamatan });
        kelNameToRow.set(normText(k.name), k);
    }
    const pkmMap = new Map(pkmRows.map((p) => [p.id, p.name]));

    const allIds = Array.from(
        new Set([
            ...periodReports.map((r) => r.id),
            ...epiReports.map((r) => r.id),
            ...dailyReports.map((r) => r.id),
        ]),
    );
    const doseStats = await fetchDoseStatsMap(allIds);
    const getDoseStat = (r: RawReportRow): DoseStat =>
        doseStats.get(r.id) ?? {
            h0Done: r.varGiven,
            allDone: false,
            stoppedHealthy: false,
        };

    const scopedPeriod = filterReportsByScope(periodReports, scope, kelIdToName);
    const scopedEpi = filterReportsByScope(epiReports, scope, kelIdToName);
    const scopedDaily = filterReportsByScope(dailyReports, scope, kelIdToName);
    const scopedStrat = filterReportsByScope(stratReports, scope, kelIdToName);

    // Breadcrumbs & level
    const selectedKel = scope.kelurahanId
        ? kelIdToName.get(scope.kelurahanId)
        : undefined;
    const breadcrumbs: BreadcrumbItem[] = [{ label: 'Semua Wilayah', scope: {} }];
    if (isDinkesOrAdmin && scope.puskesmasId) {
        breadcrumbs.push({
            label: pkmMap.get(scope.puskesmasId) ?? 'Puskesmas',
            scope: { pk: scope.puskesmasId },
        });
    }
    if (scope.kecamatan) {
        breadcrumbs.push({
            label: `Kec. ${scope.kecamatan}`,
            scope: { pk: scope.puskesmasId, kec: scope.kecamatan },
        });
    }
    if (scope.kelurahanId) {
        breadcrumbs.push({
            label: `Kel. ${selectedKel?.name ?? scope.kelurahanId}`,
            scope: {
                pk: scope.puskesmasId,
                kec: scope.kecamatan,
                kel: scope.kelurahanId,
            },
        });
    }
    if (scope.rw) {
        breadcrumbs.push({
            label: formatRtRwLabel('RW', parseRtRwNumber(scope.rw)),
            scope: {
                pk: scope.puskesmasId,
                kec: scope.kecamatan,
                kel: scope.kelurahanId,
                rw: scope.rw,
            },
        });
    }
    if (scope.rt) {
        breadcrumbs.push({
            label: formatRtRwLabel('RT', parseRtRwNumber(scope.rt)),
            scope: {
                pk: scope.puskesmasId,
                kec: scope.kecamatan,
                kel: scope.kelurahanId,
                rw: scope.rw,
                rt: scope.rt,
            },
        });
    }

    let level: DrillLevel = 'kecamatan';
    if (isRs) {
        level = 'rs_daily';
    } else if (scope.rt) {
        level = 'rt';
    } else if (scope.rw) {
        level = 'rt';
    } else if (scope.kelurahanId) {
        level = 'rw';
    } else if (scope.kecamatan) {
        level = 'kelurahan';
    } else if (groupBy === 'puskesmas' && isDinkesOrAdmin) {
        level = 'puskesmas';
    } else if (groupBy === 'kelurahan' && isDinkesOrAdmin) {
        level = 'kelurahan';
    } else {
        level = 'kecamatan';
    }

    // Tab 1: Rekap GHPR & Golongan Umur
    const rekapMap = new Map<string, GhprSurveillanceRow>();
    const rekapTotals = createEmptyGhprMetrics();

    for (const r of scopedPeriod) {
        const dStat = getDoseStat(r);
        applyReportToMetrics(rekapTotals, r, dStat);

        let key = '';
        let name = '';
        let drillKey: GhprSurveillanceRow['drillKey'];
        let dateIso: string | undefined;
        let kecamatan: string | undefined;
        let kelurahanName: string | undefined;
        let kelurahanId: string | undefined;
        let rwLabel: string | undefined;
        let rtLabel: string | undefined;

        if (isRs) {
            const parts = toWibParts(r.incidentAt);
            key = parts.isoDate;
            dateIso = parts.isoDate;
            name = `${parts.day} ${MONTH_NAMES_ID[parts.month]} ${parts.year}`;
        } else if (level === 'puskesmas') {
            key = r.assignedPuskesmasId ?? 'UNASSIGNED';
            name =
                r.assignedPuskesmasName ?? 'Belum Dipetakan / Lintas Wilayah';
            if (r.assignedPuskesmasId) {
                drillKey = { pk: r.assignedPuskesmasId };
            }
        } else if (level === 'kecamatan') {
            const kec = r.kecamatan?.trim() || 'Tidak Diketahui';
            key = kec.toLowerCase();
            name = `Kec. ${kec}`;
            kecamatan = kec;
            drillKey = { pk: scope.puskesmasId, kec };
        } else if (level === 'kelurahan') {
            const kelName = r.kelurahan?.trim() || 'Tidak Diketahui';
            const kelRec = kelNameToRow.get(normText(kelName));
            key = kelRec?.id ?? kelName.toLowerCase();
            name = kelRec?.name ?? kelName;
            kelurahanName = name;
            kelurahanId = kelRec?.id ?? kelName;
            kecamatan = kelRec?.kecamatan ?? r.kecamatan ?? undefined;
            drillKey = {
                pk: scope.puskesmasId,
                kec: scope.kecamatan ?? kecamatan,
                kel: kelRec?.id ?? kelName,
            };
        } else if (level === 'rw') {
            const rwNum = parseRtRwNumber(r.rw);
            key = rwNum ? `RW-${rwNum}` : 'RW-UNKNOWN';
            name = rwNum ? formatRtRwLabel('RW', rwNum) : 'RW Tidak Diisi';
            rwLabel = rwNum ? formatRtRwLabel('RW', rwNum) : undefined;
            if (rwNum) {
                drillKey = {
                    pk: scope.puskesmasId,
                    kec: scope.kecamatan,
                    kel: scope.kelurahanId,
                    rw: String(rwNum),
                };
            }
        } else {
            const rtNum = parseRtRwNumber(r.rt);
            key = rtNum ? `RT-${rtNum}` : 'RT-UNKNOWN';
            name = rtNum ? formatRtRwLabel('RT', rtNum) : 'RT Tidak Diisi';
            rtLabel = rtNum ? formatRtRwLabel('RT', rtNum) : undefined;
        }

        const existing = rekapMap.get(key) ?? {
            id: key,
            no: 0,
            name,
            dateIso,
            kecamatan,
            kelurahan: kelurahanName,
            kelurahanId,
            rw: rwLabel,
            rt: rtLabel,
            drillKey,
            ...createEmptyGhprMetrics(),
        };
        applyReportToMetrics(existing, r, dStat);
        rekapMap.set(key, existing);
    }

    const rekapRows = Array.from(rekapMap.values())
        .sort((a, b) =>
            isRs && a.dateIso && b.dateIso
                ? b.dateIso.localeCompare(a.dateIso)
                : a.name.localeCompare(b.name, 'id'),
        )
        .map((row, idx) => ({ ...row, no: idx + 1 }));

    // Tab 2: Penemuan Faskes
    const faskesMap = new Map<string, GhprFaskesRow>();
    const faskesTotals = createEmptyGhprMetrics();
    const emptyGroup = (
        category: FaskesCategory,
        label: string,
    ): GhprFaskesGroupSummary => ({
        category,
        label,
        facilityCount: 0,
        totalCases: 0,
        kat3Count: 0,
        varH0Count: 0,
        sarCount: 0,
        lyssaOrDiedCount: 0,
        sharePct: 0,
    });
    const groups = {
        rumahSakit: emptyGroup('RUMAH_SAKIT', 'Rumah Sakit'),
        puskesmas: emptyGroup('PUSKESMAS', 'Puskesmas'),
        lainnya: emptyGroup('LAINNYA', 'Faskes Lain / Lintas'),
    };
    const facilitySets = {
        RUMAH_SAKIT: new Set<string>(),
        PUSKESMAS: new Set<string>(),
        LAINNYA: new Set<string>(),
    };

    for (const r of scopedPeriod) {
        const dStat = getDoseStat(r);
        applyReportToMetrics(faskesTotals, r, dStat);

        const category = classifyFaskesCategory(r.sourceType, r.sourceInstType);
        const faskesName =
            r.sourceFacilityName?.trim() ||
            r.sourceInstName?.trim() ||
            'Faskes Tidak Diketahui';
        const faskesKey = `${category}:${faskesName.toLowerCase()}`;
        const existing = faskesMap.get(faskesKey) ?? {
            id: faskesKey,
            no: 0,
            faskesName,
            category,
            categoryLabel: FASKES_CATEGORY_LABEL[category],
            sharePct: 0,
            ...createEmptyGhprMetrics(),
        };
        applyReportToMetrics(existing, r, dStat);
        faskesMap.set(faskesKey, existing);
        facilitySets[category].add(faskesKey);

        const targetGroup =
            category === 'RUMAH_SAKIT'
                ? groups.rumahSakit
                : category === 'PUSKESMAS'
                  ? groups.puskesmas
                  : groups.lainnya;
        targetGroup.totalCases += 1;
        if (r.exposureCategory === 'KATEGORI_3') targetGroup.kat3Count += 1;
        if (r.varGiven || dStat.h0Done) targetGroup.varH0Count += 1;
        if (r.sarGiven) targetGroup.sarCount += 1;
        if (
            r.patientOutcome === 'SUSPECT_LYSSA' ||
            r.patientOutcome === 'DIED_RABIES'
        ) {
            targetGroup.lyssaOrDiedCount += 1;
        }
    }

    groups.rumahSakit.facilityCount = facilitySets.RUMAH_SAKIT.size;
    groups.puskesmas.facilityCount = facilitySets.PUSKESMAS.size;
    groups.lainnya.facilityCount = facilitySets.LAINNYA.size;

    const totalFaskesCases = faskesTotals.totalCases;
    if (totalFaskesCases > 0) {
        for (const g of [groups.rumahSakit, groups.puskesmas, groups.lainnya]) {
            g.sharePct = Math.round((g.totalCases / totalFaskesCases) * 1000) / 10;
        }
    }

    const faskesRows = Array.from(faskesMap.values())
        .sort((a, b) => b.totalCases - a.totalCases || a.faskesName.localeCompare(b.faskesName, 'id'))
        .map((row, idx) => ({
            ...row,
            no: idx + 1,
            sharePct:
                totalFaskesCases > 0
                    ? Math.round((row.totalCases / totalFaskesCases) * 1000) / 10
                    : 0,
        }));

    // Tab 3: Mingguan SKDR (W1 - W52/53)
    const epiYear = period.referenceYear;
    const weekCount = getIsoWeeksInYear(epiYear);
    const epiMap = new Map<string, GhprEpiweekRow>();
    const totalWeeks = new Array<number>(weekCount).fill(0);
    let epiGrandTotal = 0;

    for (const r of scopedEpi) {
        const { isoYear, week } = getIsoWeekJakarta(r.incidentAt);
        if (isoYear !== epiYear || week < 1 || week > weekCount) continue;

        const rowKey = isRs
            ? r.sourceFacilityName?.trim() || r.sourceInstName || 'RS Pelapor'
            : scope.kecamatan
              ? r.kelurahan?.trim() || 'Tidak Diketahui'
              : r.kecamatan?.trim() || 'Tidak Diketahui';
        const rowName = isRs
            ? rowKey
            : scope.kecamatan
              ? rowKey
              : `Kec. ${rowKey}`;

        const row = epiMap.get(rowKey.toLowerCase()) ?? {
            id: rowKey.toLowerCase(),
            no: 0,
            name: rowName,
            weeks: new Array<number>(weekCount).fill(0),
            total: 0,
        };
        row.weeks[week - 1] += 1;
        row.total += 1;
        totalWeeks[week - 1] += 1;
        epiGrandTotal += 1;
        epiMap.set(rowKey.toLowerCase(), row);
    }

    const epiRows = Array.from(epiMap.values())
        .sort((a, b) => a.name.localeCompare(b.name, 'id'))
        .map((r, idx) => ({ ...r, no: idx + 1 }));

    // Tab 4: Matriks Harian Tgl 1 - 31
    const monthDays = daysInMonth(dailyYear, dailyMonth);
    const weekendDays: number[] = [];
    for (let d = 1; d <= monthDays; d++) {
        if (isWeekendWib(dailyYear, dailyMonth, d)) weekendDays.push(d);
    }
    const dailyRowMap = new Map<string, GhprDailyRow>();
    const dayTotals = new Array<number>(monthDays).fill(0);
    let dailyGrandTotal = 0;
    const catDays = {
        KATEGORI_1: new Array<number>(monthDays).fill(0),
        KATEGORI_2: new Array<number>(monthDays).fill(0),
        KATEGORI_3: new Array<number>(monthDays).fill(0),
    };
    const animalDays = {
        ANJING: new Array<number>(monthDays).fill(0),
        KUCING: new Array<number>(monthDays).fill(0),
        MONYET: new Array<number>(monthDays).fill(0),
        LAINNYA: new Array<number>(monthDays).fill(0),
    };

    for (const r of scopedDaily) {
        const parts = toWibParts(r.incidentAt);
        if (parts.year !== dailyYear || parts.month !== dailyMonth) continue;
        const idx = parts.day - 1;
        if (idx < 0 || idx >= monthDays) continue;

        const rowKey = isRs
            ? r.kelurahan?.trim() || 'Semua Domisili'
            : scope.kelurahanId
              ? formatRtRwLabel('RW', parseRtRwNumber(r.rw)) || 'RW Tidak Diisi'
              : scope.kecamatan
                ? r.kelurahan?.trim() || 'Tidak Diketahui'
                : r.kecamatan?.trim()
                  ? `Kec. ${r.kecamatan.trim()}`
                  : 'Tidak Diketahui';

        const existing = dailyRowMap.get(rowKey.toLowerCase()) ?? {
            id: rowKey.toLowerCase(),
            no: 0,
            name: rowKey,
            days: new Array<number>(monthDays).fill(0),
            total: 0,
        };
        existing.days[idx] += 1;
        existing.total += 1;
        dayTotals[idx] += 1;
        dailyGrandTotal += 1;
        catDays[r.exposureCategory][idx] += 1;
        if (r.animalType === 'ANJING') animalDays.ANJING[idx] += 1;
        else if (r.animalType === 'KUCING') animalDays.KUCING[idx] += 1;
        else if (r.animalType === 'MONYET') animalDays.MONYET[idx] += 1;
        else animalDays.LAINNYA[idx] += 1;
        dailyRowMap.set(rowKey.toLowerCase(), existing);
    }

    const dailyRows = Array.from(dailyRowMap.values())
        .sort((a, b) => a.name.localeCompare(b.name, 'id'))
        .map((r, idx) => ({ ...r, no: idx + 1 }));

    const sumArr = (arr: number[]) => arr.reduce((s, n) => s + n, 0);

    // Tab 5: Stratifikasi Wilayah Rawan 3 Tahun (Dinkes / Admin)
    const stratMap = new Map<
        string,
        {
            id: string;
            kelurahanName: string;
            kecamatan: string;
            yearCounts: [number, number, number];
            kat3Count: number;
            lyssaOrPositiveCount: number;
        }
    >();
    if (isDinkesOrAdmin) {
        for (const k of kelRows) {
            if (scope.kecamatan && normText(k.kecamatan) !== normText(scope.kecamatan)) {
                continue;
            }
            if (scope.kelurahanId && k.id !== scope.kelurahanId && normText(k.name) !== normText(scope.kelurahanId)) {
                continue;
            }
            stratMap.set(normText(k.name), {
                id: k.id,
                kelurahanName: k.name,
                kecamatan: k.kecamatan,
                yearCounts: [0, 0, 0],
                kat3Count: 0,
                lyssaOrPositiveCount: 0,
            });
        }

        for (const r of scopedStrat) {
            const kelName = r.kelurahan?.trim() || 'Tidak Diketahui';
            const kKey = normText(kelName);
            const y = toWibParts(r.incidentAt).year;
            const yIdx = stratYears.indexOf(y);
            if (yIdx === -1) continue;

            const entry = stratMap.get(kKey) ?? {
                id: kKey,
                kelurahanName: kelName,
                kecamatan: r.kecamatan?.trim() || '-',
                yearCounts: [0, 0, 0] as [number, number, number],
                kat3Count: 0,
                lyssaOrPositiveCount: 0,
            };
            entry.yearCounts[yIdx] += 1;
            if (r.exposureCategory === 'KATEGORI_3') entry.kat3Count += 1;
            if (
                r.patientOutcome === 'SUSPECT_LYSSA' ||
                r.patientOutcome === 'DIED_RABIES' ||
                r.labSpecimenResult === 'POSITIVE'
            ) {
                entry.lyssaOrPositiveCount += 1;
            }
            stratMap.set(kKey, entry);
        }
    }

    const stratSummary: GhprStratificationSummary = {
        siagaRabies: 0,
        rawanBerulang: 0,
        sporadis: 0,
        bebas: 0,
        totalKelurahan: 0,
    };
    const stratRows: GhprStratificationRow[] = Array.from(stratMap.values())
        .map((entry) => {
            const total3Yr =
                entry.yearCounts[0] + entry.yearCounts[1] + entry.yearCounts[2];
            const status = classifyGhprStratification({
                yearCounts: entry.yearCounts,
                lyssaOrPositiveCount: entry.lyssaOrPositiveCount,
            });
            if (status === 'SIAGA_RABIES') stratSummary.siagaRabies += 1;
            else if (status === 'RAWAN_BERULANG') stratSummary.rawanBerulang += 1;
            else if (status === 'SPORADIS') stratSummary.sporadis += 1;
            else stratSummary.bebas += 1;
            stratSummary.totalKelurahan += 1;

            return {
                id: entry.id,
                no: 0,
                kelurahanName: entry.kelurahanName,
                kecamatan: entry.kecamatan,
                yearCounts: entry.yearCounts,
                total3Yr,
                kat3Count: entry.kat3Count,
                lyssaOrPositiveCount: entry.lyssaOrPositiveCount,
                status,
            };
        })
        .sort(
            (a, b) =>
                b.lyssaOrPositiveCount - a.lyssaOrPositiveCount ||
                b.total3Yr - a.total3Yr ||
                a.kelurahanName.localeCompare(b.kelurahanName, 'id'),
        )
        .map((row, idx) => ({ ...row, no: idx + 1 }));

    // Tab 6: Kepatuhan Tatalaksana & Observasi 14 Hari
    const compMap = new Map<
        string,
        {
            id: string;
            facilityName: string;
            totalCases: number;
            washLe12hCount: number;
            varH0Count: number;
            varDoneCount: number;
            obs14dDoneCount: number;
        }
    >();
    let compTotalCases = 0;
    let compTotalWash = 0;
    let compTotalVarH0 = 0;
    let compTotalVarDone = 0;
    let compTotalObs = 0;

    if (isDinkesOrAdmin) {
        for (const r of scopedPeriod) {
            const dStat = getDoseStat(r);
            const fId = r.assignedPuskesmasId ?? r.institutionId;
            const fName =
                r.assignedPuskesmasName ??
                r.sourceInstName ??
                'Belum Dipetakan / Lintas Wilayah';
            const entry = compMap.get(fId) ?? {
                id: fId,
                facilityName: fName,
                totalCases: 0,
                washLe12hCount: 0,
                varH0Count: 0,
                varDoneCount: 0,
                obs14dDoneCount: 0,
            };

            const washOk = r.woundWashTiming === 'LE_12H';
            const varH0Ok = r.varGiven || dStat.h0Done;
            const varDoneOk = dStat.allDone || dStat.stoppedHealthy || !r.varGiven;
            const obsDoneOk =
                r.observationResult !== 'NOT_STARTED' &&
                r.observationResult !== 'OBSERVING';

            entry.totalCases += 1;
            if (washOk) entry.washLe12hCount += 1;
            if (varH0Ok) entry.varH0Count += 1;
            if (varDoneOk) entry.varDoneCount += 1;
            if (obsDoneOk) entry.obs14dDoneCount += 1;
            compMap.set(fId, entry);

            compTotalCases += 1;
            if (washOk) compTotalWash += 1;
            if (varH0Ok) compTotalVarH0 += 1;
            if (varDoneOk) compTotalVarDone += 1;
            if (obsDoneOk) compTotalObs += 1;
        }
    }

    const pct = (n: number, total: number) =>
        total > 0 ? Math.round((n / total) * 1000) / 10 : null;

    const complianceRows: GhprComplianceRow[] = Array.from(compMap.values())
        .map((entry) => ({
            id: entry.id,
            no: 0,
            facilityName: entry.facilityName,
            totalCases: entry.totalCases,
            washLe12hCount: entry.washLe12hCount,
            washLe12hPct: pct(entry.washLe12hCount, entry.totalCases),
            varH0Count: entry.varH0Count,
            varH0Pct: pct(entry.varH0Count, entry.totalCases),
            varDoneCount: entry.varDoneCount,
            varDonePct: pct(entry.varDoneCount, entry.totalCases),
            obs14dDoneCount: entry.obs14dDoneCount,
            obs14dDonePct: pct(entry.obs14dDoneCount, entry.totalCases),
            complianceScore: computeGhprComplianceScore({
                totalCases: entry.totalCases,
                washLe12h: entry.washLe12hCount,
                varH0: entry.varH0Count,
                varCompleteOrStopped: entry.varDoneCount,
                obsHealthyOrDone14d: entry.obs14dDoneCount,
            }),
        }))
        .sort(
            (a, b) =>
                (b.complianceScore ?? -1) - (a.complianceScore ?? -1) ||
                a.facilityName.localeCompare(b.facilityName, 'id'),
        )
        .map((row, idx) => ({ ...row, no: idx + 1 }));

    const locationLabel =
        breadcrumbs.length > 1
            ? breadcrumbs.slice(1).map((b) => b.label).join(' · ')
            : 'Semua Wilayah';

    return {
        periodSpec: period.spec,
        periodLabel: period.label,
        periodShortLabel: period.shortLabel,
        periodFileSlug: period.fileSlug,
        referenceMonth: period.referenceMonth,
        referenceYear: period.referenceYear,
        locationName: locationLabel,
        level,
        groupBy,
        scope,
        filters,
        breadcrumbs,
        rekap: {
            rows: rekapRows,
            totals: rekapTotals,
        },
        faskes: {
            groups,
            rows: faskesRows,
            totals: faskesTotals,
        },
        epiweek: {
            year: epiYear,
            weekCount,
            rows: epiRows,
            totalWeeks,
            grandTotal: epiGrandTotal,
        },
        daily: {
            year: dailyYear,
            month: dailyMonth,
            monthLabel: MONTH_NAMES_ID[dailyMonth] || `Bulan ${dailyMonth}`,
            matrix: {
                daysInMonth: monthDays,
                weekendDays,
                rows: dailyRows,
                dayTotals,
                grandTotal: dailyGrandTotal,
                byCategory: [
                    {
                        key: 'KATEGORI_1',
                        label: GHPR_EXPOSURE_LABEL.KATEGORI_1,
                        days: catDays.KATEGORI_1,
                        total: sumArr(catDays.KATEGORI_1),
                    },
                    {
                        key: 'KATEGORI_2',
                        label: GHPR_EXPOSURE_LABEL.KATEGORI_2,
                        days: catDays.KATEGORI_2,
                        total: sumArr(catDays.KATEGORI_2),
                    },
                    {
                        key: 'KATEGORI_3',
                        label: GHPR_EXPOSURE_LABEL.KATEGORI_3,
                        days: catDays.KATEGORI_3,
                        total: sumArr(catDays.KATEGORI_3),
                    },
                ],
                byAnimal: [
                    {
                        key: 'ANJING',
                        label: 'Anjing',
                        days: animalDays.ANJING,
                        total: sumArr(animalDays.ANJING),
                    },
                    {
                        key: 'KUCING',
                        label: 'Kucing',
                        days: animalDays.KUCING,
                        total: sumArr(animalDays.KUCING),
                    },
                    {
                        key: 'MONYET',
                        label: 'Monyet/Kera',
                        days: animalDays.MONYET,
                        total: sumArr(animalDays.MONYET),
                    },
                    {
                        key: 'LAINNYA',
                        label: 'Hewan Lainnya',
                        days: animalDays.LAINNYA,
                        total: sumArr(animalDays.LAINNYA),
                    },
                ],
            },
        },
        stratification: {
            years: stratYears,
            rows: stratRows,
            summary: stratSummary,
        },
        compliance: {
            rows: complianceRows,
            totals: {
                totalCases: compTotalCases,
                washLe12hCount: compTotalWash,
                varH0Count: compTotalVarH0,
                varDoneCount: compTotalVarDone,
                obs14dDoneCount: compTotalObs,
                complianceScore: computeGhprComplianceScore({
                    totalCases: compTotalCases,
                    washLe12h: compTotalWash,
                    varH0: compTotalVarH0,
                    varCompleteOrStopped: compTotalVarDone,
                    obsHealthyOrDone14d: compTotalObs,
                }),
            },
        },
    };
}

export async function getGhprRekapData(
    actor: Actor,
    params: { year: number; month: number | null },
): Promise<GhprRekapSummary> {
    await ensureDatabaseSchema();
    const { start, end } = periodBounds(params.year, params.month);
    const reports = await queryRawGhprReports(actor, start, end);
    const doseStats = await fetchDoseStatsMap(reports.map((r) => r.id));

    const byFacility = new Map<string, GhprRekapRow>();
    const totalsMetrics = createEmptyGhprMetrics();

    for (const r of reports) {
        const facilityId = r.assignedPuskesmasId ?? r.institutionId;
        const facilityName =
            r.assignedPuskesmasName ??
            r.sourceInstName ??
            'Belum Dipetakan / Lintas Wilayah';
        const dStat = doseStats.get(r.id) ?? {
            h0Done: r.varGiven,
            allDone: false,
            stoppedHealthy: false,
        };
        applyReportToMetrics(totalsMetrics, r, dStat);

        const existing = byFacility.get(facilityId) ?? {
            id: facilityId,
            facilityId,
            facilityName,
            totalCases: 0,
            maleCount: 0,
            femaleCount: 0,
            under15Count: 0,
            age15PlusCount: 0,
            dogCount: 0,
            catCount: 0,
            monkeyCount: 0,
            otherAnimalCount: 0,
            kat1Count: 0,
            kat2Count: 0,
            kat3Count: 0,
            woundWashedCount: 0,
            woundWashedLe12hCount: 0,
            varH0Count: 0,
            varCompletedCount: 0,
            varStoppedHealthyCount: 0,
            sarCount: 0,
            obsHealthy14dCount: 0,
            specimenTestedCount: 0,
            specimenPositiveCount: 0,
            lyssaOrDiedCount: 0,
        };

        const tmp = createEmptyGhprMetrics();
        applyReportToMetrics(tmp, r, dStat);
        existing.totalCases += tmp.totalCases;
        existing.maleCount += tmp.maleCount;
        existing.femaleCount += tmp.femaleCount;
        existing.under15Count += tmp.under15Count;
        existing.age15PlusCount += tmp.age15PlusCount;
        existing.dogCount += tmp.dogCount;
        existing.catCount += tmp.catCount;
        existing.monkeyCount += tmp.monkeyCount;
        existing.otherAnimalCount += tmp.otherAnimalCount;
        existing.kat1Count += tmp.kat1Count;
        existing.kat2Count += tmp.kat2Count;
        existing.kat3Count += tmp.kat3Count;
        existing.woundWashedCount += tmp.woundWashedCount;
        existing.woundWashedLe12hCount += tmp.woundWashedLe12hCount;
        existing.varH0Count += tmp.varH0Count;
        existing.varCompletedCount += tmp.varCompletedCount;
        existing.varStoppedHealthyCount += tmp.varStoppedHealthyCount;
        existing.sarCount += tmp.sarCount;
        existing.obsHealthy14dCount += tmp.obsHealthy14dCount;
        existing.specimenTestedCount += tmp.specimenTestedCount;
        existing.specimenPositiveCount += tmp.specimenPositiveCount;
        existing.lyssaOrDiedCount += tmp.lyssaOrDiedCount;

        byFacility.set(facilityId, existing);
    }

    const rows = Array.from(byFacility.values()).sort((a, b) =>
        a.facilityName.localeCompare(b.facilityName, 'id'),
    );

    const {
        ageUnder1: _a1,
        age1_4: _a2,
        age5_14: _a3,
        age15_44: _a4,
        ageOver44: _a5,
        ...totals
    } = totalsMetrics;
    void _a1;
    void _a2;
    void _a3;
    void _a4;
    void _a5;

    return {
        year: params.year,
        month: params.month,
        rows,
        totals,
    };
}

export async function getGhprRegisterByPeriod(
    actor: Actor,
    params: {
        period: ResolvedPeriod;
        scope?: WilayahScope;
        filters?: GhprSurveillanceFilters;
    },
): Promise<GhprRegisterExportRow[]> {
    await ensureDatabaseSchema();
    const db = getDb();
    const scope = actor.role === 'RUMAH_SAKIT' ? {} : (params.scope ?? {});
    const tenantScope = ghprTenantScopeSql(actor);
    const { period, filters } = params;

    const conditions = [
        gte(ghprReports.incidentAt, period.start),
        lt(ghprReports.incidentAt, period.end),
        sql`${ghprReports.status} <> 'DRAFT'`,
    ];
    if (tenantScope) conditions.push(tenantScope);
    if (filters?.exposureCategory) {
        conditions.push(eq(ghprReports.exposureCategory, filters.exposureCategory));
    }
    if (filters?.animalType) {
        conditions.push(eq(ghprReports.animalType, filters.animalType));
    }
    if (filters?.gender) {
        conditions.push(eq(ghprReports.patientGender, filters.gender));
    }
    if (filters?.ageGroup === 'under15') {
        conditions.push(lt(ghprReports.patientAge, 15));
    } else if (filters?.ageGroup === '15plus') {
        conditions.push(gte(ghprReports.patientAge, 15));
    }

    const assignedInst = alias(institutions, 'exp_pkm');
    const kelRows = await db
        .select({ id: kelurahanTable.id, name: kelurahanTable.name })
        .from(kelurahanTable);
    const kelIdMap = new Map(kelRows.map((k) => [k.id, k.name]));

    const rows = await db
        .select({
            r: ghprReports,
            pkmName: assignedInst.name,
        })
        .from(ghprReports)
        .leftJoin(assignedInst, eq(assignedInst.id, ghprReports.assignedPuskesmasId))
        .where(and(...conditions))
        .orderBy(asc(ghprReports.incidentAt));

    const targetKelName = scope.kelurahanId
        ? normText(kelIdMap.get(scope.kelurahanId) ?? scope.kelurahanId)
        : '';
    const targetKec = normText(scope.kecamatan);
    const targetRw = parseRtRwNumber(scope.rw);
    const targetRt = parseRtRwNumber(scope.rt);

    return rows
        .filter(({ r }) => {
            if (
                scope.puskesmasId &&
                r.assignedPuskesmasId !== scope.puskesmasId
            ) {
                return false;
            }
            if (targetKec && normText(r.kecamatan) !== targetKec) return false;
            if (targetKelName && normText(r.kelurahan) !== targetKelName) {
                return false;
            }
            if (targetRw !== null && parseRtRwNumber(r.rw) !== targetRw) {
                return false;
            }
            if (targetRt !== null && parseRtRwNumber(r.rt) !== targetRt) {
                return false;
            }
            return true;
        })
        .map(({ r, pkmName }) => {
            let name = '-';
            let nik = '-';
            try {
                name = decryptPii(r.patientNameEncrypted) || '-';
            } catch {
                name = '-';
            }
            try {
                nik = r.patientNikEncrypted
                    ? decryptPii(r.patientNikEncrypted) || '-'
                    : '-';
            } catch {
                nik = '-';
            }
            return {
                reportNumber: r.reportNumber,
                medicalRecordNumber: r.medicalRecordNumber ?? '-',
                patientName: name,
                patientNik: nik,
                age: r.patientAge,
                ageGroup:
                    getKemenkesAgeGroup(r.patientAge) === 'UNDER_15'
                        ? '< 15 Th'
                        : '≥ 15 Th',
                gender: r.patientGender,
                kelurahan: r.kelurahan ?? '-',
                kecamatan: r.kecamatan ?? '-',
                kota: r.kota ?? '-',
                incidentAt: r.incidentAt,
                animalType: GHPR_ANIMAL_LABEL[r.animalType],
                animalOwnership: GHPR_ANIMAL_OWNERSHIP_LABEL[r.animalOwnership],
                exposureCategory: GHPR_EXPOSURE_LABEL[r.exposureCategory],
                isHighRiskWound: r.isHighRiskWound,
                woundAreaSpecific: r.woundAreaSpecific ?? '-',
                woundWashTiming:
                    r.woundWashTiming === 'LE_12H'
                        ? '≤ 12 jam'
                        : r.woundWashTiming === 'GT_12H'
                          ? '> 12 jam'
                          : 'Tidak dicuci',
                varGiven: r.varGiven,
                varRegimen: r.varRegimen,
                sarGiven: r.sarGiven,
                observationResult: GHPR_OBSERVATION_LABEL[r.observationResult],
                labSpecimenResult: r.labSpecimenTested
                    ? (r.labSpecimenResult ?? 'PENDING')
                    : 'Tidak Diperiksa',
                patientOutcome: GHPR_PATIENT_OUTCOME_LABEL[r.patientOutcome],
                status: GHPR_STATUS_LABEL[r.status],
                sourceFacilityName: r.sourceFacilityName ?? '-',
                assignedPuskesmasName: pkmName ?? '-',
            };
        });
}

export async function getGhprRegisterForExport(
    actor: Actor,
    params: { year: number; month: number | null },
): Promise<GhprRegisterExportRow[]> {
    const period = params.month
        ? resolvePeriod({ type: 'bulanan', year: params.year, value: params.month })
        : resolvePeriod({ type: 'tahunan', year: params.year });
    return getGhprRegisterByPeriod(actor, { period });
}
