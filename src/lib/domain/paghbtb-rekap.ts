import { and, asc, eq, gte, lt, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    institutions,
    kelurahan as kelurahanTable,
    paghbtbReports,
} from '@/db/schema';
import { decryptPii } from '@/lib/crypto';
import type { Actor } from '@/lib/session';
import { getKemenkesAgeGroup } from './ghpr-labels';
import { paghbtbTenantScopeSql } from './paghbtb';
import {
    evaluatePaghbtbClinicalGuidance,
    getPaghbtbAgentLabel,
    PAGHBTB_AGENT_CATEGORY_LABEL,
    PAGHBTB_AGENT_META,
    PAGHBTB_ANTIVENOM_LABEL,
    PAGHBTB_CARE_PLAN_LABEL,
    PAGHBTB_ENVENOMATION_LABEL,
    PAGHBTB_MECHANISM_LABEL,
    PAGHBTB_OUTCOME_LABEL,
    PAGHBTB_STATUS_LABEL,
    type PaghbtbAgentCategory,
    type PaghbtbAgentType,
    type PaghbtbAntivenomType,
    type PaghbtbCarePlan,
    type PaghbtbEnvenomationGrade,
    type PaghbtbOutcome,
    type PaghbtbReportStatus,
} from './paghbtb-labels';
import {
    classifyPaghbtbStratification,
    computePaghbtbComplianceScore,
    createEmptyPaghbtbMetrics,
    type PaghbtbComplianceRow,
    type PaghbtbDailyRow,
    type PaghbtbEpiweekRow,
    type PaghbtbFaskesGroupSummary,
    type PaghbtbFaskesRow,
    type PaghbtbGroupBy,
    type PaghbtbMetricsBlock,
    type PaghbtbStratificationRow,
    type PaghbtbStratificationSummary,
    type PaghbtbSurveillanceFilters,
    type PaghbtbSurveillanceRekapResult,
    type PaghbtbSurveillanceRow,
} from './paghbtb-rekap-types';
import {
    BODY_AREA_LABEL_MAP,
    FIRST_AID_LABEL_MAP,
    type PaghbtbSpecialReportRow,
    SYMPTOM_LABEL_MAP,
} from './paghbtb-special-report';
import {
    daysInMonth,
    getIsoWeekJakarta,
    getIsoWeeksInYear,
    isWeekendWib,
    MONTH_NAMES_ID,
    type ResolvedPeriod,
    todayJakartaParts,
    toWibParts,
    wibMidnight,
} from './report-period';
import type {
    BreadcrumbItem,
    DrillLevel,
    FaskesCategory,
    WilayahScope,
} from './surveillance-types';

export type PaghbtbRegisterExportRow = {
    reportNumber: string;
    medicalRecordNumber: string;
    patientName: string;
    patientNik: string;
    age: number;
    ageGroup: string;
    gender: 'L' | 'P';
    phonePrimary: string;
    phoneSecondary: string;
    kelurahan: string;
    kecamatan: string;
    kota: string;
    incidentAt: Date;
    agentCategory: string;
    agentType: string;
    agentDetail: string;
    exposureMechanism: string;
    biteCount: number;
    envenomationGrade: string;
    carePlan: string;
    antivenomGiven: boolean;
    antivenomType: string;
    antivenomTotalVials: number;
    antivenomAdverseReaction: boolean;
    patientOutcome: string;
    isSevereAlert: boolean;
    status: string;
    sourceFacilityName: string;
    assignedPuskesmasName: string;
};

type RawPaghbtbRow = {
    id: string;
    patientAge: number;
    patientGender: 'L' | 'P';
    phonePrimaryEncrypted: string | null;
    phoneSecondaryEncrypted: string | null;
    agentCategory: PaghbtbAgentCategory;
    agentType: string;
    envenomationGrade: string;
    symptomTags: string[];
    carePlan: PaghbtbCarePlan;
    antivenomGiven: boolean;
    antivenomVialCount: number | null;
    antivenomTotalVials: number | null;
    antivenomAdverseReaction: boolean;
    patientOutcome: PaghbtbOutcome;
    isSevereAlert: boolean;
    status: PaghbtbReportStatus;
    incidentAt: Date;
    kelurahan: string | null;
    kecamatan: string | null;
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

function periodBounds(
    year: number,
    month: number | null,
): { start: Date; end: Date } {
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
    if (instType === 'RUMAH_SAKIT' || sourceType === 'RS') {
        return 'RUMAH_SAKIT';
    }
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

function isSnakeAgent(agentType: string): boolean {
    return Boolean(PAGHBTB_AGENT_META[agentType as PaghbtbAgentType]?.isSnake);
}

function applyReportToMetrics(
    target: PaghbtbMetricsBlock,
    r: RawPaghbtbRow,
): { sabuIndicated: boolean; isSevereOrDeath: boolean } {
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

    if (r.agentCategory === 'TUMBUHAN_JAMUR_BERACUN') {
        target.plantMushroomCount += 1;
    } else if (isSnakeAgent(r.agentType)) {
        target.snakeCount += 1;
    } else {
        target.otherVenomousCount += 1;
    }

    if (r.envenomationGrade === 'TANPA_ENVENOMASI') {
        target.dryBiteCount += 1;
    } else if (r.envenomationGrade === 'LOKAL') {
        target.localCount += 1;
    } else if (r.envenomationGrade === 'KERACUNAN_TUMBUHAN_JAMUR') {
        target.plantPoisonCount += 1;
    } else {
        target.systemicCount += 1;
    }

    const guidance = evaluatePaghbtbClinicalGuidance({
        agentCategory: r.agentCategory,
        agentType: r.agentType,
        envenomationGrade: r.envenomationGrade as PaghbtbEnvenomationGrade,
        symptomTags: r.symptomTags,
    });
    const isSevereOrDeath =
        r.isSevereAlert ||
        guidance.isSevere ||
        r.patientOutcome === 'MENINGGAL';

    if (isSevereOrDeath) target.severeAlertCount += 1;
    if (r.carePlan === 'RAWAT_INAP') target.inpatientCount += 1;

    if (r.antivenomGiven) {
        target.antivenomGivenCount += 1;
        target.totalSabuVials +=
            r.antivenomTotalVials ?? r.antivenomVialCount ?? 0;
        if (r.antivenomAdverseReaction) target.adverseReactionCount += 1;
    }

    if (guidance.sabuIndicated) {
        target.sabuIndicatedCount += 1;
        if (r.antivenomGiven) target.sabuIndicatedGivenCount += 1;
    }

    if (
        r.patientOutcome === 'SEMBUH' ||
        r.patientOutcome === 'CACAT_DISABILITAS'
    ) {
        target.recoveredCount += 1;
    } else if (r.patientOutcome === 'MASIH_DIRAWAT') {
        target.underCareCount += 1;
    } else if (r.patientOutcome === 'MENINGGAL') {
        target.diedCount += 1;
    } else {
        target.referredOrApsCount += 1;
    }

    return { sabuIndicated: guidance.sabuIndicated, isSevereOrDeath };
}

async function queryRawPaghbtbReports(
    actor: Actor,
    start: Date,
    end: Date,
    filters?: PaghbtbSurveillanceFilters,
): Promise<RawPaghbtbRow[]> {
    const db = getDb();
    const scope = paghbtbTenantScopeSql(actor);
    const conditions = [
        gte(paghbtbReports.incidentAt, start),
        lt(paghbtbReports.incidentAt, end),
        sql`${paghbtbReports.status} NOT IN ('DRAFT', 'REJECTED')`,
    ];
    if (scope) conditions.push(scope);
    if (filters?.agentCategory) {
        conditions.push(
            eq(paghbtbReports.agentCategory, filters.agentCategory),
        );
    }
    if (filters?.agentType) {
        conditions.push(eq(paghbtbReports.agentType, filters.agentType));
    }
    if (filters?.envenomationGrade) {
        conditions.push(
            eq(paghbtbReports.envenomationGrade, filters.envenomationGrade),
        );
    }
    if (filters?.gender) {
        conditions.push(eq(paghbtbReports.patientGender, filters.gender));
    }
    if (filters?.ageGroup === 'under15') {
        conditions.push(lt(paghbtbReports.patientAge, 15));
    } else if (filters?.ageGroup === '15plus') {
        conditions.push(gte(paghbtbReports.patientAge, 15));
    }

    const assignedInst = alias(institutions, 'paghbtb_pkm');
    const sourceInst = alias(institutions, 'paghbtb_src');

    return db
        .select({
            id: paghbtbReports.id,
            patientAge: paghbtbReports.patientAge,
            patientGender: paghbtbReports.patientGender,
            phonePrimaryEncrypted: paghbtbReports.phonePrimaryEncrypted,
            phoneSecondaryEncrypted: paghbtbReports.phoneSecondaryEncrypted,
            agentCategory: paghbtbReports.agentCategory,
            agentType: paghbtbReports.agentType,
            envenomationGrade: paghbtbReports.envenomationGrade,
            symptomTags: paghbtbReports.symptomTags,
            carePlan: paghbtbReports.carePlan,
            antivenomGiven: paghbtbReports.antivenomGiven,
            antivenomVialCount: paghbtbReports.antivenomVialCount,
            antivenomTotalVials: paghbtbReports.antivenomTotalVials,
            antivenomAdverseReaction: paghbtbReports.antivenomAdverseReaction,
            patientOutcome: paghbtbReports.patientOutcome,
            isSevereAlert: paghbtbReports.isSevereAlert,
            status: paghbtbReports.status,
            incidentAt: paghbtbReports.incidentAt,
            kelurahan: paghbtbReports.kelurahan,
            kecamatan: paghbtbReports.kecamatan,
            sourceType: paghbtbReports.sourceType,
            sourceFacilityName: paghbtbReports.sourceFacilityName,
            assignedPuskesmasId: paghbtbReports.assignedPuskesmasId,
            assignedPuskesmasName: assignedInst.name,
            institutionId: paghbtbReports.institutionId,
            sourceInstName: sourceInst.name,
            sourceInstType: sourceInst.type,
        })
        .from(paghbtbReports)
        .leftJoin(
            assignedInst,
            eq(assignedInst.id, paghbtbReports.assignedPuskesmasId),
        )
        .leftJoin(sourceInst, eq(sourceInst.id, paghbtbReports.institutionId))
        .where(and(...conditions))
        .orderBy(asc(paghbtbReports.incidentAt));
}

function filterReportsByScope(
    rows: RawPaghbtbRow[],
    scope: WilayahScope,
    kelIdToName: Map<string, { name: string; kecamatan: string }>,
): RawPaghbtbRow[] {
    const selectedKel = scope.kelurahanId
        ? kelIdToName.get(scope.kelurahanId)
        : undefined;
    const targetKelName = selectedKel
        ? normText(selectedKel.name)
        : scope.kelurahanId
          ? normText(scope.kelurahanId)
          : '';
    const targetKec = normText(scope.kecamatan);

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
        return true;
    });
}

export async function getAvailablePaghbtbYears(
    actor: Actor,
): Promise<number[]> {
    await ensureDatabaseSchema();
    const db = getDb();
    const now = todayJakartaParts();
    const scope = paghbtbTenantScopeSql(actor);
    const rows = await db
        .selectDistinct({
            y: sql<number>`EXTRACT(YEAR FROM (${paghbtbReports.incidentAt} AT TIME ZONE 'Asia/Jakarta'))::int`,
        })
        .from(paghbtbReports)
        .where(scope ?? undefined);

    const set = new Set<number>([
        now.year + 1,
        now.year,
        now.year - 1,
        now.year - 2,
    ]);
    for (const r of rows) {
        if (Number.isInteger(r.y) && r.y >= 2020 && r.y <= 2100) {
            set.add(r.y);
        }
    }
    return Array.from(set).sort((a, b) => b - a);
}

export async function getPaghbtbSurveillanceRekap(
    actor: Actor,
    params: {
        period: ResolvedPeriod;
        dailyMonthOverride?: number;
        scope?: WilayahScope;
        groupBy?: PaghbtbGroupBy;
        filters?: PaghbtbSurveillanceFilters;
        /** Loads the Laporan Khusus register rows alongside the other tabs. */
        includeSpecial?: boolean;
    },
): Promise<PaghbtbSurveillanceRekapResult> {
    await ensureDatabaseSchema();
    const db = getDb();
    const isRs = actor.role === 'RUMAH_SAKIT';
    const isDinkesOrAdmin = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const scope: WilayahScope = isRs ? {} : (params.scope ?? {});
    const groupBy: PaghbtbGroupBy = isDinkesOrAdmin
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

    const [
        kelRows,
        pkmRows,
        periodReports,
        epiReports,
        dailyReports,
        stratReports,
        specialRows,
    ] = await Promise.all([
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
        queryRawPaghbtbReports(actor, period.start, period.end, filters),
        queryRawPaghbtbReports(actor, epiBounds.start, epiBounds.end, filters),
        queryRawPaghbtbReports(
            actor,
            dailyBounds.start,
            dailyBounds.end,
            filters,
        ),
        isDinkesOrAdmin
            ? queryRawPaghbtbReports(
                  actor,
                  stratBounds.start,
                  stratBounds.end,
                  filters,
              )
            : Promise.resolve([]),
        params.includeSpecial
            ? getPaghbtbSpecialReportRows(actor, {
                  period,
                  scope,
                  filters,
              }).then((raw) => raw.map(mapPaghbtbSpecialReportRow))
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

    const scopedPeriod = filterReportsByScope(
        periodReports,
        scope,
        kelIdToName,
    );
    const scopedEpi = filterReportsByScope(epiReports, scope, kelIdToName);
    const scopedDaily = filterReportsByScope(dailyReports, scope, kelIdToName);
    const scopedStrat = filterReportsByScope(stratReports, scope, kelIdToName);

    const selectedKel = scope.kelurahanId
        ? kelIdToName.get(scope.kelurahanId)
        : undefined;
    const breadcrumbs: BreadcrumbItem[] = [
        { label: 'Semua Wilayah', scope: {} },
    ];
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

    let level: DrillLevel = 'kecamatan';
    if (isRs) {
        level = 'rs_daily';
    } else if (scope.kelurahanId || scope.kecamatan) {
        level = 'kelurahan';
    } else if (groupBy === 'puskesmas' && isDinkesOrAdmin) {
        level = 'puskesmas';
    } else if (groupBy === 'kelurahan' && isDinkesOrAdmin) {
        level = 'kelurahan';
    } else {
        level = 'kecamatan';
    }

    // Tab 1: Rekap PAGHBTB & Golongan Umur
    const rekapMap = new Map<string, PaghbtbSurveillanceRow>();
    const rekapTotals = createEmptyPaghbtbMetrics();

    for (const r of scopedPeriod) {
        applyReportToMetrics(rekapTotals, r);

        let key = '';
        let name = '';
        let drillKey: PaghbtbSurveillanceRow['drillKey'];
        let dateIso: string | undefined;
        let kecamatan: string | undefined;
        let kelurahanName: string | undefined;
        let kelurahanId: string | undefined;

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
        } else {
            const kelName = r.kelurahan?.trim() || 'Tidak Diketahui';
            const kelRec = kelNameToRow.get(normText(kelName));
            key = kelRec?.id ?? kelName.toLowerCase();
            name = kelRec?.name ?? kelName;
            kelurahanName = name;
            kelurahanId = kelRec?.id ?? kelName;
            kecamatan = kelRec?.kecamatan ?? r.kecamatan ?? undefined;
        }

        const existing = rekapMap.get(key) ?? {
            id: key,
            no: 0,
            name,
            dateIso,
            kecamatan,
            kelurahan: kelurahanName,
            kelurahanId,
            drillKey,
            ...createEmptyPaghbtbMetrics(),
        };
        applyReportToMetrics(existing, r);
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
    const faskesMap = new Map<string, PaghbtbFaskesRow>();
    const faskesTotals = createEmptyPaghbtbMetrics();
    const emptyGroup = (
        category: FaskesCategory,
        label: string,
    ): PaghbtbFaskesGroupSummary => ({
        category,
        label,
        facilityCount: 0,
        totalCases: 0,
        severeAlertCount: 0,
        antivenomGivenCount: 0,
        totalSabuVials: 0,
        diedCount: 0,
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
        const { isSevereOrDeath } = applyReportToMetrics(faskesTotals, r);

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
            ...createEmptyPaghbtbMetrics(),
        };
        applyReportToMetrics(existing, r);
        faskesMap.set(faskesKey, existing);
        facilitySets[category].add(faskesKey);

        const targetGroup =
            category === 'RUMAH_SAKIT'
                ? groups.rumahSakit
                : category === 'PUSKESMAS'
                  ? groups.puskesmas
                  : groups.lainnya;
        targetGroup.totalCases += 1;
        if (isSevereOrDeath) targetGroup.severeAlertCount += 1;
        if (r.antivenomGiven) {
            targetGroup.antivenomGivenCount += 1;
            targetGroup.totalSabuVials +=
                r.antivenomTotalVials ?? r.antivenomVialCount ?? 0;
        }
        if (r.patientOutcome === 'MENINGGAL') targetGroup.diedCount += 1;
    }

    groups.rumahSakit.facilityCount = facilitySets.RUMAH_SAKIT.size;
    groups.puskesmas.facilityCount = facilitySets.PUSKESMAS.size;
    groups.lainnya.facilityCount = facilitySets.LAINNYA.size;

    const totalFaskesCases = faskesTotals.totalCases;
    if (totalFaskesCases > 0) {
        for (const g of [groups.rumahSakit, groups.puskesmas, groups.lainnya]) {
            g.sharePct =
                Math.round((g.totalCases / totalFaskesCases) * 1000) / 10;
        }
    }

    const faskesRows = Array.from(faskesMap.values())
        .sort(
            (a, b) =>
                b.totalCases - a.totalCases ||
                a.faskesName.localeCompare(b.faskesName, 'id'),
        )
        .map((row, idx) => ({
            ...row,
            no: idx + 1,
            sharePct:
                totalFaskesCases > 0
                    ? Math.round((row.totalCases / totalFaskesCases) * 1000) /
                      10
                    : 0,
        }));

    // Tab 3: Mingguan SKDR
    const epiYear = period.referenceYear;
    const weekCount = getIsoWeeksInYear(epiYear);
    const epiMap = new Map<string, PaghbtbEpiweekRow>();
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
    const dailyRowMap = new Map<string, PaghbtbDailyRow>();
    const dayTotals = new Array<number>(monthDays).fill(0);
    let dailyGrandTotal = 0;
    const catDays = {
        HEWAN_BERBISA: new Array<number>(monthDays).fill(0),
        TUMBUHAN_JAMUR_BERACUN: new Array<number>(monthDays).fill(0),
    };
    const agentGroupDays = {
        ULAR: new Array<number>(monthDays).fill(0),
        HEWAN_LAIN: new Array<number>(monthDays).fill(0),
        TUMBUHAN_JAMUR: new Array<number>(monthDays).fill(0),
    };

    for (const r of scopedDaily) {
        const parts = toWibParts(r.incidentAt);
        if (parts.year !== dailyYear || parts.month !== dailyMonth) continue;
        const idx = parts.day - 1;
        if (idx < 0 || idx >= monthDays) continue;

        const rowKey = isRs
            ? r.kelurahan?.trim() || 'Semua Domisili'
            : scope.kecamatan || scope.kelurahanId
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
        catDays[r.agentCategory][idx] += 1;
        if (r.agentCategory === 'TUMBUHAN_JAMUR_BERACUN') {
            agentGroupDays.TUMBUHAN_JAMUR[idx] += 1;
        } else if (isSnakeAgent(r.agentType)) {
            agentGroupDays.ULAR[idx] += 1;
        } else {
            agentGroupDays.HEWAN_LAIN[idx] += 1;
        }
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
            severeOrDeathCount: number;
            antivenomGivenCount: number;
        }
    >();

    if (isDinkesOrAdmin) {
        for (const k of kelRows) {
            if (
                scope.kecamatan &&
                normText(k.kecamatan) !== normText(scope.kecamatan)
            ) {
                continue;
            }
            if (
                scope.kelurahanId &&
                k.id !== scope.kelurahanId &&
                normText(k.name) !== normText(scope.kelurahanId)
            ) {
                continue;
            }
            stratMap.set(normText(k.name), {
                id: k.id,
                kelurahanName: k.name,
                kecamatan: k.kecamatan,
                yearCounts: [0, 0, 0],
                severeOrDeathCount: 0,
                antivenomGivenCount: 0,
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
                severeOrDeathCount: 0,
                antivenomGivenCount: 0,
            };
            entry.yearCounts[yIdx] += 1;
            if (r.isSevereAlert || r.patientOutcome === 'MENINGGAL') {
                entry.severeOrDeathCount += 1;
            }
            if (r.antivenomGiven) entry.antivenomGivenCount += 1;
            stratMap.set(kKey, entry);
        }
    }

    const stratSummary: PaghbtbStratificationSummary = {
        siagaPaghbtb: 0,
        rawanBerulang: 0,
        sporadis: 0,
        bebas: 0,
        totalKelurahan: 0,
    };
    const stratRows: PaghbtbStratificationRow[] = Array.from(stratMap.values())
        .map((entry) => {
            const total3Yr =
                entry.yearCounts[0] + entry.yearCounts[1] + entry.yearCounts[2];
            const status = classifyPaghbtbStratification({
                yearCounts: entry.yearCounts,
                severeOrDeathCount: entry.severeOrDeathCount,
            });
            if (status === 'SIAGA_PAGHBTB') stratSummary.siagaPaghbtb += 1;
            else if (status === 'RAWAN_BERULANG') {
                stratSummary.rawanBerulang += 1;
            } else if (status === 'SPORADIS') stratSummary.sporadis += 1;
            else stratSummary.bebas += 1;
            stratSummary.totalKelurahan += 1;

            return {
                id: entry.id,
                no: 0,
                kelurahanName: entry.kelurahanName,
                kecamatan: entry.kecamatan,
                yearCounts: entry.yearCounts,
                total3Yr,
                severeOrDeathCount: entry.severeOrDeathCount,
                antivenomGivenCount: entry.antivenomGivenCount,
                status,
            };
        })
        .sort(
            (a, b) =>
                b.severeOrDeathCount - a.severeOrDeathCount ||
                b.total3Yr - a.total3Yr ||
                a.kelurahanName.localeCompare(b.kelurahanName, 'id'),
        )
        .map((row, idx) => ({ ...row, no: idx + 1 }));

    // Tab 6: Kepatuhan Pencatatan, Pemberian SABU & Tindak Lanjut
    const compMap = new Map<
        string,
        {
            id: string;
            facilityName: string;
            totalCases: number;
            twoPhonesCount: number;
            sabuIndicatedCount: number;
            sabuIndicatedGivenCount: number;
            outcomeRecordedCount: number;
            verifiedOrClosedCount: number;
        }
    >();
    let compTotalCases = 0;
    let compTwoPhones = 0;
    let compSabuIndicated = 0;
    let compSabuGiven = 0;
    let compOutcomeRecorded = 0;
    let compVerifiedClosed = 0;

    if (isDinkesOrAdmin) {
        for (const r of scopedPeriod) {
            const fId = r.assignedPuskesmasId ?? r.institutionId;
            const fName =
                r.assignedPuskesmasName ??
                r.sourceInstName ??
                'Belum Dipetakan / Lintas Wilayah';
            const entry = compMap.get(fId) ?? {
                id: fId,
                facilityName: fName,
                totalCases: 0,
                twoPhonesCount: 0,
                sabuIndicatedCount: 0,
                sabuIndicatedGivenCount: 0,
                outcomeRecordedCount: 0,
                verifiedOrClosedCount: 0,
            };

            const twoPhonesOk = Boolean(
                r.phonePrimaryEncrypted && r.phoneSecondaryEncrypted,
            );
            const guidance = evaluatePaghbtbClinicalGuidance({
                agentCategory: r.agentCategory,
                agentType: r.agentType,
                envenomationGrade:
                    r.envenomationGrade as PaghbtbEnvenomationGrade,
                symptomTags: r.symptomTags,
            });
            const outcomeOk = r.patientOutcome !== 'MASIH_DIRAWAT';
            const verifiedOk =
                r.status === 'FOLLOW_UP_COMPLETED' ||
                r.status === 'VERIFIED' ||
                r.status === 'CLOSED';

            entry.totalCases += 1;
            if (twoPhonesOk) entry.twoPhonesCount += 1;
            if (guidance.sabuIndicated) {
                entry.sabuIndicatedCount += 1;
                if (r.antivenomGiven) entry.sabuIndicatedGivenCount += 1;
            }
            if (outcomeOk) entry.outcomeRecordedCount += 1;
            if (verifiedOk) entry.verifiedOrClosedCount += 1;
            compMap.set(fId, entry);

            compTotalCases += 1;
            if (twoPhonesOk) compTwoPhones += 1;
            if (guidance.sabuIndicated) {
                compSabuIndicated += 1;
                if (r.antivenomGiven) compSabuGiven += 1;
            }
            if (outcomeOk) compOutcomeRecorded += 1;
            if (verifiedOk) compVerifiedClosed += 1;
        }
    }

    const pct = (n: number, total: number) =>
        total > 0 ? Math.round((n / total) * 1000) / 10 : null;

    const complianceRows: PaghbtbComplianceRow[] = Array.from(compMap.values())
        .map((entry) => ({
            id: entry.id,
            no: 0,
            facilityName: entry.facilityName,
            totalCases: entry.totalCases,
            twoPhonesCount: entry.twoPhonesCount,
            twoPhonesPct: pct(entry.twoPhonesCount, entry.totalCases),
            sabuIndicatedCount: entry.sabuIndicatedCount,
            sabuIndicatedGivenCount: entry.sabuIndicatedGivenCount,
            sabuCompliancePct:
                entry.sabuIndicatedCount > 0
                    ? pct(
                          entry.sabuIndicatedGivenCount,
                          entry.sabuIndicatedCount,
                      )
                    : null,
            outcomeRecordedCount: entry.outcomeRecordedCount,
            outcomeRecordedPct: pct(
                entry.outcomeRecordedCount,
                entry.totalCases,
            ),
            verifiedOrClosedCount: entry.verifiedOrClosedCount,
            verifiedOrClosedPct: pct(
                entry.verifiedOrClosedCount,
                entry.totalCases,
            ),
            complianceScore: computePaghbtbComplianceScore({
                totalCases: entry.totalCases,
                twoPhonesCount: entry.twoPhonesCount,
                sabuIndicatedCount: entry.sabuIndicatedCount,
                sabuIndicatedGivenCount: entry.sabuIndicatedGivenCount,
                outcomeRecordedCount: entry.outcomeRecordedCount,
                verifiedOrClosedCount: entry.verifiedOrClosedCount,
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
            ? breadcrumbs
                  .slice(1)
                  .map((b) => b.label)
                  .join(' · ')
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
                        key: 'HEWAN_BERBISA',
                        label: PAGHBTB_AGENT_CATEGORY_LABEL.HEWAN_BERBISA,
                        days: catDays.HEWAN_BERBISA,
                        total: sumArr(catDays.HEWAN_BERBISA),
                    },
                    {
                        key: 'TUMBUHAN_JAMUR_BERACUN',
                        label: PAGHBTB_AGENT_CATEGORY_LABEL.TUMBUHAN_JAMUR_BERACUN,
                        days: catDays.TUMBUHAN_JAMUR_BERACUN,
                        total: sumArr(catDays.TUMBUHAN_JAMUR_BERACUN),
                    },
                ],
                byAgentGroup: [
                    {
                        key: 'ULAR',
                        label: 'Ular Berbisa',
                        days: agentGroupDays.ULAR,
                        total: sumArr(agentGroupDays.ULAR),
                    },
                    {
                        key: 'HEWAN_LAIN',
                        label: 'Hewan Berbisa Lain (Kalajengking/Tawon/dll.)',
                        days: agentGroupDays.HEWAN_LAIN,
                        total: sumArr(agentGroupDays.HEWAN_LAIN),
                    },
                    {
                        key: 'TUMBUHAN_JAMUR',
                        label: 'Tumbuhan / Jamur Beracun',
                        days: agentGroupDays.TUMBUHAN_JAMUR,
                        total: sumArr(agentGroupDays.TUMBUHAN_JAMUR),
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
                twoPhonesCount: compTwoPhones,
                sabuIndicatedCount: compSabuIndicated,
                sabuIndicatedGivenCount: compSabuGiven,
                outcomeRecordedCount: compOutcomeRecorded,
                verifiedOrClosedCount: compVerifiedClosed,
                complianceScore: computePaghbtbComplianceScore({
                    totalCases: compTotalCases,
                    twoPhonesCount: compTwoPhones,
                    sabuIndicatedCount: compSabuIndicated,
                    sabuIndicatedGivenCount: compSabuGiven,
                    outcomeRecordedCount: compOutcomeRecorded,
                    verifiedOrClosedCount: compVerifiedClosed,
                }),
            },
        },
        laporanKhusus: {
            rows: specialRows,
        },
    };
}

export type PaghbtbSpecialRawRow = {
    id: string;
    patientNameEncrypted: string;
    patientAddressEncrypted: string;
    patientOccupation: string | null;
    patientAge: number;
    patientGender: 'L' | 'P';
    kota: string | null;
    kecamatan: string | null;
    kelurahan: string | null;
    incidentKota: string | null;
    incidentAt: Date;
    treatmentDate: Date | null;
    agentCategory: PaghbtbAgentCategory;
    agentType: string;
    agentDetail: string | null;
    affectedBodyAreas: string[];
    affectedBodyDetail: string | null;
    symptomTags: string[];
    activityAtIncident: string | null;
    firstAidTags: string[];
    igdInitialTreatment: string | null;
    dpjpFollowUpTreatment: string | null;
    antivenomGiven: boolean;
    antivenomType: string | null;
    antivenomVialCount: number | null;
    antivenomTotalVials: number | null;
    patientOutcome: PaghbtbOutcome;
    isSevereAlert: boolean;
    sourceType: string;
    sourceFacilityName: string | null;
    institutionId: string;
    sourceInstName: string | null;
    assignedPuskesmasId: string | null;
    assignedPuskesmasName: string | null;
};

function decryptSafeVal(val: string | null | undefined): string {
    if (!val) return '';
    try {
        return decryptPii(val) || '';
    } catch {
        return '';
    }
}

function tagsToLabels(
    keys: readonly string[],
    map: Map<string, string>,
): string {
    if (keys.length === 0) return '';
    return keys
        .map((k) => map.get(k) ?? k)
        .filter(Boolean)
        .join(', ');
}

/**
 * Maps one raw PAGHBTB report into the Laporan Khusus display row.
 * Decrypts PII safely; empty PII falls back to `-` at render time.
 */
export function mapPaghbtbSpecialReportRow(
    r: PaghbtbSpecialRawRow,
): PaghbtbSpecialReportRow {
    const actions = [
        tagsToLabels(r.firstAidTags, FIRST_AID_LABEL_MAP),
        r.igdInitialTreatment?.trim() || '',
        r.dpjpFollowUpTreatment?.trim() || '',
    ]
        .filter(Boolean)
        .join(' — ');

    const patientName = decryptSafeVal(r.patientNameEncrypted);
    const address = decryptSafeVal(r.patientAddressEncrypted);
    const agentBase = getPaghbtbAgentLabel(r.agentType);
    const agentDetail = r.agentDetail?.trim();

    return {
        id: r.id,
        kabKota: r.kota?.trim() || r.incidentKota?.trim() || '-',
        kecamatan: r.kecamatan ?? '',
        kelurahan: r.kelurahan ?? '',
        incidentAt: r.incidentAt.toISOString(),
        patientName: patientName || '-',
        age: r.patientAge,
        gender: r.patientGender,
        occupation: r.patientOccupation?.trim() || '-',
        address: address || '-',
        agentLabel: agentDetail ? `${agentBase} — ${agentDetail}` : agentBase,
        agentCategory: r.agentCategory,
        bodyAreas:
            tagsToLabels(r.affectedBodyAreas, BODY_AREA_LABEL_MAP) +
            (r.affectedBodyDetail?.trim()
                ? ` (${r.affectedBodyDetail.trim()})`
                : ''),
        treatmentDate: r.treatmentDate ? r.treatmentDate.toISOString() : null,
        symptoms: tagsToLabels(r.symptomTags, SYMPTOM_LABEL_MAP) || '-',
        activity: r.activityAtIncident?.trim() || '-',
        actions: actions || '-',
        antivenomType: r.antivenomGiven
            ? r.antivenomType
                ? (PAGHBTB_ANTIVENOM_LABEL[
                      r.antivenomType as PaghbtbAntivenomType
                  ] ?? r.antivenomType)
                : 'Antivenom (Tidak Dirinci)'
            : '-',
        antivenomVials: r.antivenomGiven
            ? (r.antivenomTotalVials ?? r.antivenomVialCount ?? 0)
            : 0,
        outcome: r.patientOutcome,
        facilityName:
            r.sourceFacilityName?.trim() || r.sourceInstName?.trim() || '-',
        puskesmasName: r.assignedPuskesmasName?.trim() || '-',
        isSevere: r.isSevereAlert || r.patientOutcome === 'MENINGGAL',
        sabuGiven: r.antivenomGiven,
    };
}

/**
 * Raw rows for the "Laporan Khusus" 20-column register. Same tenant scope,
 * status filter, and clinical filters as the surveillance rekap.
 */
export async function getPaghbtbSpecialReportRows(
    actor: Actor,
    params: {
        period: ResolvedPeriod;
        scope?: WilayahScope;
        filters?: PaghbtbSurveillanceFilters;
    },
): Promise<PaghbtbSpecialRawRow[]> {
    await ensureDatabaseSchema();
    const db = getDb();
    const tenantScope = paghbtbTenantScopeSql(actor);
    const scope = actor.role === 'RUMAH_SAKIT' ? {} : (params.scope ?? {});
    const filters = params.filters ?? {};
    const conditions = [
        gte(paghbtbReports.incidentAt, params.period.start),
        lt(paghbtbReports.incidentAt, params.period.end),
        sql`${paghbtbReports.status} NOT IN ('DRAFT', 'REJECTED')`,
    ];
    if (tenantScope) conditions.push(tenantScope);
    if (filters.agentCategory) {
        conditions.push(
            eq(paghbtbReports.agentCategory, filters.agentCategory),
        );
    }
    if (filters.agentType) {
        conditions.push(eq(paghbtbReports.agentType, filters.agentType));
    }
    if (filters.envenomationGrade) {
        conditions.push(
            eq(paghbtbReports.envenomationGrade, filters.envenomationGrade),
        );
    }
    if (filters.gender) {
        conditions.push(eq(paghbtbReports.patientGender, filters.gender));
    }
    if (filters.ageGroup === 'under15') {
        conditions.push(lt(paghbtbReports.patientAge, 15));
    } else if (filters.ageGroup === '15plus') {
        conditions.push(gte(paghbtbReports.patientAge, 15));
    }

    const assignedInst = alias(institutions, 'special_pkm');
    const sourceInst = alias(institutions, 'special_src');

    const rows = await db
        .select({
            id: paghbtbReports.id,
            patientNameEncrypted: paghbtbReports.patientNameEncrypted,
            patientAddressEncrypted: paghbtbReports.patientAddressEncrypted,
            patientOccupation: paghbtbReports.patientOccupation,
            patientAge: paghbtbReports.patientAge,
            patientGender: paghbtbReports.patientGender,
            kota: paghbtbReports.kota,
            kecamatan: paghbtbReports.kecamatan,
            kelurahan: paghbtbReports.kelurahan,
            incidentKota: paghbtbReports.incidentKota,
            incidentAt: paghbtbReports.incidentAt,
            treatmentDate: paghbtbReports.treatmentDate,
            agentCategory: paghbtbReports.agentCategory,
            agentType: paghbtbReports.agentType,
            agentDetail: paghbtbReports.agentDetail,
            affectedBodyAreas: paghbtbReports.affectedBodyAreas,
            affectedBodyDetail: paghbtbReports.affectedBodyDetail,
            symptomTags: paghbtbReports.symptomTags,
            activityAtIncident: paghbtbReports.activityAtIncident,
            firstAidTags: paghbtbReports.firstAidTags,
            igdInitialTreatment: paghbtbReports.igdInitialTreatment,
            dpjpFollowUpTreatment: paghbtbReports.dpjpFollowUpTreatment,
            antivenomGiven: paghbtbReports.antivenomGiven,
            antivenomType: paghbtbReports.antivenomType,
            antivenomVialCount: paghbtbReports.antivenomVialCount,
            antivenomTotalVials: paghbtbReports.antivenomTotalVials,
            patientOutcome: paghbtbReports.patientOutcome,
            isSevereAlert: paghbtbReports.isSevereAlert,
            sourceType: paghbtbReports.sourceType,
            sourceFacilityName: paghbtbReports.sourceFacilityName,
            institutionId: paghbtbReports.institutionId,
            sourceInstName: sourceInst.name,
            assignedPuskesmasId: paghbtbReports.assignedPuskesmasId,
            assignedPuskesmasName: assignedInst.name,
        })
        .from(paghbtbReports)
        .leftJoin(
            assignedInst,
            eq(assignedInst.id, paghbtbReports.assignedPuskesmasId),
        )
        .leftJoin(sourceInst, eq(sourceInst.id, paghbtbReports.institutionId))
        .where(and(...conditions))
        .orderBy(asc(paghbtbReports.incidentAt));

    const kelRows = await db
        .select({ id: kelurahanTable.id, name: kelurahanTable.name })
        .from(kelurahanTable);
    const kelIdMap = new Map(kelRows.map((k) => [k.id, k.name]));

    const targetKelName = scope.kelurahanId
        ? normText(kelIdMap.get(scope.kelurahanId) ?? scope.kelurahanId)
        : '';
    const targetKec = normText(scope.kecamatan);

    return rows.filter((r) => {
        if (scope.puskesmasId && r.assignedPuskesmasId !== scope.puskesmasId) {
            return false;
        }
        if (targetKec && normText(r.kecamatan) !== targetKec) return false;
        if (targetKelName && normText(r.kelurahan) !== targetKelName) {
            return false;
        }
        return true;
    });
}

export async function getPaghbtbRegisterByPeriod(
    actor: Actor,
    params: {
        period: ResolvedPeriod;
        scope?: WilayahScope;
        filters?: PaghbtbSurveillanceFilters;
    },
): Promise<PaghbtbRegisterExportRow[]> {
    await ensureDatabaseSchema();
    const db = getDb();
    const tenantScope = paghbtbTenantScopeSql(actor);
    const scope = actor.role === 'RUMAH_SAKIT' ? {} : (params.scope ?? {});
    const filters = params.filters ?? {};
    const conditions = [
        gte(paghbtbReports.incidentAt, params.period.start),
        lt(paghbtbReports.incidentAt, params.period.end),
        sql`${paghbtbReports.status} NOT IN ('DRAFT', 'REJECTED')`,
    ];
    if (tenantScope) conditions.push(tenantScope);
    if (filters.agentCategory) {
        conditions.push(
            eq(paghbtbReports.agentCategory, filters.agentCategory),
        );
    }
    if (filters.agentType) {
        conditions.push(eq(paghbtbReports.agentType, filters.agentType));
    }
    if (filters.envenomationGrade) {
        conditions.push(
            eq(paghbtbReports.envenomationGrade, filters.envenomationGrade),
        );
    }
    if (filters.gender) {
        conditions.push(eq(paghbtbReports.patientGender, filters.gender));
    }
    if (filters.ageGroup === 'under15') {
        conditions.push(lt(paghbtbReports.patientAge, 15));
    } else if (filters.ageGroup === '15plus') {
        conditions.push(gte(paghbtbReports.patientAge, 15));
    }

    const assignedInst = alias(institutions, 'exp_paghbtb_pkm');
    const kelRows = await db
        .select({ id: kelurahanTable.id, name: kelurahanTable.name })
        .from(kelurahanTable);
    const kelIdMap = new Map(kelRows.map((k) => [k.id, k.name]));

    const rows = await db
        .select({
            r: paghbtbReports,
            pkmName: assignedInst.name,
        })
        .from(paghbtbReports)
        .leftJoin(
            assignedInst,
            eq(assignedInst.id, paghbtbReports.assignedPuskesmasId),
        )
        .where(and(...conditions))
        .orderBy(asc(paghbtbReports.incidentAt));

    const targetKelName = scope.kelurahanId
        ? normText(kelIdMap.get(scope.kelurahanId) ?? scope.kelurahanId)
        : '';
    const targetKec = normText(scope.kecamatan);

    const decryptSafeVal = (val: string | null | undefined) => {
        if (!val) return '-';
        try {
            return decryptPii(val) || '-';
        } catch {
            return '-';
        }
    };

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
            return true;
        })
        .map(({ r, pkmName }) => ({
            reportNumber: r.reportNumber,
            medicalRecordNumber: r.medicalRecordNumber ?? '-',
            patientName: decryptSafeVal(r.patientNameEncrypted),
            patientNik: decryptSafeVal(r.patientNikEncrypted),
            age: r.patientAge,
            ageGroup:
                getKemenkesAgeGroup(r.patientAge) === 'UNDER_15'
                    ? '< 15 Th'
                    : '≥ 15 Th',
            gender: r.patientGender,
            phonePrimary: decryptSafeVal(r.phonePrimaryEncrypted),
            phoneSecondary: decryptSafeVal(r.phoneSecondaryEncrypted),
            kelurahan: r.kelurahan ?? '-',
            kecamatan: r.kecamatan ?? '-',
            kota: r.kota ?? '-',
            incidentAt: r.incidentAt,
            agentCategory: PAGHBTB_AGENT_CATEGORY_LABEL[r.agentCategory],
            agentType: getPaghbtbAgentLabel(r.agentType),
            agentDetail: r.agentDetail ?? '-',
            exposureMechanism: PAGHBTB_MECHANISM_LABEL[r.exposureMechanism],
            biteCount: r.biteCount,
            envenomationGrade:
                PAGHBTB_ENVENOMATION_LABEL[
                    r.envenomationGrade as PaghbtbEnvenomationGrade
                ] ?? r.envenomationGrade,
            carePlan: PAGHBTB_CARE_PLAN_LABEL[r.carePlan],
            antivenomGiven: r.antivenomGiven,
            antivenomType: r.antivenomType
                ? (PAGHBTB_ANTIVENOM_LABEL[
                      r.antivenomType as PaghbtbAntivenomType
                  ] ?? r.antivenomType)
                : '-',
            antivenomTotalVials: r.antivenomGiven
                ? (r.antivenomTotalVials ?? r.antivenomVialCount ?? 0)
                : 0,
            antivenomAdverseReaction: r.antivenomAdverseReaction,
            patientOutcome: PAGHBTB_OUTCOME_LABEL[r.patientOutcome],
            isSevereAlert: r.isSevereAlert,
            status: PAGHBTB_STATUS_LABEL[r.status],
            sourceFacilityName: r.sourceFacilityName ?? '-',
            assignedPuskesmasName: pkmName ?? '-',
        }));
}
