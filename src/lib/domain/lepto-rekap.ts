import type { LeptoRegisterRow } from './lepto';
import {
    type LeptoCaseClass,
    LEPTO_OUTCOME_LABEL,
    type LeptoOutcome,
} from './lepto-labels';
import {
    type PeriodSpec,
    type ResolvedPeriod,
    resolvePeriod,
    toWibParts,
} from './report-period';

export type LeptoRekapGroup = {
    key: string;
    total: number;
    suspect: number;
    probable: number;
    confirmed: number;
    died: number;
    klb: number;
    peDone: number;
};

export type LeptoRekapResult = {
    total: number;
    suspect: number;
    probable: number;
    confirmed: number;
    died: number;
    klb: number;
    peDone: number;
    pePending: number;
    byMonth: Array<{ month: number; label: string; total: number }>;
    byOutcome: Array<{ key: string; label: string; total: number }>;
    bySource: LeptoRekapGroup[];
    byWilayah: LeptoRekapGroup[];
};

const MONTH_LABEL = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
];

/** Bulan onset kasus menurut WIB (0–11). */
function onsetMonthWib(date: Date): number {
    const jakarta = new Date(date.getTime() + 7 * 60 * 60 * 1000);
    return jakarta.getUTCMonth();
}

function onsetYearWib(date: Date): number {
    const jakarta = new Date(date.getTime() + 7 * 60 * 60 * 1000);
    return jakarta.getUTCFullYear();
}

function emptyGroup(key: string): LeptoRekapGroup {
    return {
        key,
        total: 0,
        suspect: 0,
        probable: 0,
        confirmed: 0,
        died: 0,
        klb: 0,
        peDone: 0,
    };
}

function addToGroup(group: LeptoRekapGroup, row: LeptoRegisterRow) {
    group.total += 1;
    if (row.caseClass === 'SUSPEK') group.suspect += 1;
    if (row.caseClass === 'PROBABLE') group.probable += 1;
    if (row.caseClass === 'KONFIRMASI') group.confirmed += 1;
    if (row.outcome === 'MENINGGAL') group.died += 1;
    if (row.isKlbAlert) group.klb += 1;
    if (row.hasPe) group.peDone += 1;
}

function groupRows(
    rows: LeptoRegisterRow[],
    keyFn: (row: LeptoRegisterRow) => string,
): LeptoRekapGroup[] {
    const map = new Map<string, LeptoRekapGroup>();
    for (const row of rows) {
        const key = keyFn(row) || '—';
        let group = map.get(key);
        if (!group) {
            group = emptyGroup(key);
            map.set(key, group);
        }
        addToGroup(group, row);
    }
    return [...map.values()].sort(
        (a, b) => b.total - a.total || a.key.localeCompare(b.key),
    );
}

export function buildLeptoRekap(
    rows: LeptoRegisterRow[],
    filters: { year?: number } = {},
): LeptoRekapResult {
    const filtered = filters.year
        ? rows.filter((r) => onsetYearWib(r.onsetDate) === filters.year)
        : rows;

    const totals = emptyGroup('total');
    const monthCounts = new Array<number>(12).fill(0);
    const outcomeCounts = new Map<string, number>();

    for (const row of filtered) {
        addToGroup(totals, row);
        monthCounts[onsetMonthWib(row.onsetDate)] += 1;
        outcomeCounts.set(
            row.outcome,
            (outcomeCounts.get(row.outcome) ?? 0) + 1,
        );
    }

    const byOutcome = [...outcomeCounts.entries()]
        .map(([key, total]) => ({
            key,
            label: LEPTO_OUTCOME_LABEL[key as LeptoOutcome] ?? key,
            total,
        }))
        .sort((a, b) => b.total - a.total);

    return {
        total: totals.total,
        suspect: totals.suspect,
        probable: totals.probable,
        confirmed: totals.confirmed,
        died: totals.died,
        klb: totals.klb,
        peDone: totals.peDone,
        pePending: totals.total - totals.peDone,
        byMonth: monthCounts.map((total, idx) => ({
            month: idx + 1,
            label: MONTH_LABEL[idx],
            total,
        })),
        byOutcome,
        bySource: groupRows(
            filtered,
            (r) =>
                r.sourceFacilityName ??
                r.assignedPuskesmasName ??
                (r.sourceType === 'RS'
                    ? 'Rumah Sakit'
                    : r.sourceType === 'PUSKESMAS'
                      ? 'Puskesmas'
                      : 'Manual'),
        ),
        byWilayah: groupRows(filtered, (r) =>
            [r.kecamatan, r.kelurahan].filter(Boolean).join(' / '),
        ),
    };
}

export function getAvailableLeptoYears(rows: LeptoRegisterRow[]): number[] {
    const years = new Set<number>();
    for (const row of rows) years.add(onsetYearWib(row.onsetDate));
    return [...years].sort((a, b) => b - a);
}

export type LeptoAgeCell = {
    lP: number;
    lM: number;
    pP: number;
    pM: number;
};

export type LeptoAgeRow = {
    id: string;
    name: string;
    under1: LeptoAgeCell;
    age1_4: LeptoAgeCell;
    age5_14: LeptoAgeCell;
    age15_44: LeptoAgeCell;
    over44: LeptoAgeCell;
    total: LeptoAgeCell;
    totalP: number;
    totalM: number;
    confirmed: number;
    peDone: number;
    cfrPct: number;
};

export type LeptoAgeReportResult = {
    year: number | null;
    groupBy: 'wilayah' | 'puskesmas';
    rows: LeptoAgeRow[];
    totals: LeptoAgeRow;
};

function emptyAgeCell(): LeptoAgeCell {
    return { lP: 0, lM: 0, pP: 0, pM: 0 };
}

function emptyAgeRow(id: string, name: string): LeptoAgeRow {
    return {
        id,
        name,
        under1: emptyAgeCell(),
        age1_4: emptyAgeCell(),
        age5_14: emptyAgeCell(),
        age15_44: emptyAgeCell(),
        over44: emptyAgeCell(),
        total: emptyAgeCell(),
        totalP: 0,
        totalM: 0,
        confirmed: 0,
        peDone: 0,
        cfrPct: 0,
    };
}

function pickAgeBucket(
    age: number,
): 'under1' | 'age1_4' | 'age5_14' | 'age15_44' | 'over44' {
    if (age < 1) return 'under1';
    if (age <= 4) return 'age1_4';
    if (age <= 14) return 'age5_14';
    if (age <= 44) return 'age15_44';
    return 'over44';
}

function addCaseToAgeRow(target: LeptoAgeRow, row: LeptoRegisterRow) {
    const age = Number.isFinite(row.patientAge) ? row.patientAge : 0;
    const bucket = pickAgeBucket(age);
    const isMale = row.patientGender === 'L';
    const isDied = row.outcome === 'MENINGGAL';

    if (isMale) {
        target[bucket].lP += 1;
        target.total.lP += 1;
        if (isDied) {
            target[bucket].lM += 1;
            target.total.lM += 1;
        }
    } else {
        target[bucket].pP += 1;
        target.total.pP += 1;
        if (isDied) {
            target[bucket].pM += 1;
            target.total.pM += 1;
        }
    }

    target.totalP += 1;
    if (isDied) target.totalM += 1;
    if (row.caseClass === 'KONFIRMASI') target.confirmed += 1;
    if (row.hasPe) target.peDone += 1;
}

function finalizeCfr(row: LeptoAgeRow): LeptoAgeRow {
    row.cfrPct =
        row.totalP > 0 ? Math.round((row.totalM / row.totalP) * 1000) / 10 : 0;
    return row;
}

export function buildLeptoAgeReport(
    rows: LeptoRegisterRow[],
    options: { year?: number; groupBy?: 'wilayah' | 'puskesmas' } = {},
): LeptoAgeReportResult {
    const groupBy = options.groupBy ?? 'wilayah';
    const filtered = options.year
        ? rows.filter((r) => onsetYearWib(r.onsetDate) === options.year)
        : rows;

    const map = new Map<string, LeptoAgeRow>();
    const totals = emptyAgeRow('total', 'JUMLAH');

    for (const row of filtered) {
        const key =
            groupBy === 'puskesmas'
                ? (row.assignedPuskesmasName ??
                  row.sourceFacilityName ??
                  'Belum ditetapkan')
                : [row.kecamatan, row.kelurahan].filter(Boolean).join(' / ') ||
                  'Luar Wilayah / Tidak tercatat';

        let group = map.get(key);
        if (!group) {
            group = emptyAgeRow(key, key);
            map.set(key, group);
        }
        addCaseToAgeRow(group, row);
        addCaseToAgeRow(totals, row);
    }

    const resultRows = [...map.values()]
        .map(finalizeCfr)
        .sort((a, b) => b.totalP - a.totalP || a.name.localeCompare(b.name));

    return {
        year: options.year ?? null,
        groupBy,
        rows: resultRows,
        totals: finalizeCfr(totals),
    };
}

export type LeptoRekapTab = 'age' | 'faskes' | 'klinis' | 'pe_compliance';
export type LeptoGroupBy = 'wilayah' | 'puskesmas' | 'kelurahan';
export type LeptoAgeBracketFilter =
    | 'under1'
    | 'age1_4'
    | 'age5_14'
    | 'age15_44'
    | 'over44';

export type LeptoSurveillanceFilters = {
    caseClass?: LeptoCaseClass;
    outcome?: LeptoOutcome;
    gender?: 'L' | 'P';
    ageBracket?: LeptoAgeBracketFilter;
    peStatus?: 'DONE' | 'PENDING';
};

export type LeptoWilayahScope = {
    puskesmasId?: string;
    kecamatan?: string;
    kelurahan?: string;
};

export type LeptoRekapLevel =
    | 'puskesmas'
    | 'kecamatan'
    | 'kelurahan'
    | 'cases'
    | 'rs_daily';

export type LeptoFaskesRow = {
    id: string;
    name: string;
    category: 'RUMAH_SAKIT' | 'PUSKESMAS' | 'LAINNYA';
    total: number;
    suspect: number;
    probable: number;
    confirmed: number;
    sembuh: number;
    dirawat: number;
    died: number;
    klb: number;
    peDone: number;
    pePending: number;
    cfrPct: number;
    sharePct: number;
};

export type LeptoPeComplianceRow = {
    id: string;
    puskesmasName: string;
    totalCases: number;
    peDone: number;
    pePending: number;
    under24h: number;
    hours24to72: number;
    over72h: number;
    compliancePct: number;
};

export type LeptoSymptomStat = {
    label: string;
    count: number;
    pct: number;
};

export type LeptoSurveillanceSummary = {
    total: number;
    suspect: number;
    probable: number;
    confirmed: number;
    sembuh: number;
    dirawat: number;
    died: number;
    klb: number;
    peDone: number;
    pePending: number;
    cfrPct: number;
    peCoveragePct: number;
    male: number;
    female: number;
};

export type LeptoSurveillanceRekapResult = {
    periodSpec: PeriodSpec;
    periodLabel: string;
    periodShortLabel: string;
    periodFileSlug: string;
    year: number;
    groupBy: LeptoGroupBy;
    scope: LeptoWilayahScope;
    filters: LeptoSurveillanceFilters;
    locationName: string;
    level: LeptoRekapLevel;
    breadcrumbs: Array<{ label: string; scope: LeptoWilayahScope }>;
    summary: LeptoSurveillanceSummary;
    ageReport: LeptoAgeReportResult;
    faskesRows: LeptoFaskesRow[];
    faskesTotals: Omit<LeptoFaskesRow, 'id' | 'category' | 'sharePct'>;
    peComplianceRows: LeptoPeComplianceRow[];
    peComplianceTotals: Omit<LeptoPeComplianceRow, 'id' | 'puskesmasName'>;
    byMonth: Array<{ month: number; label: string; total: number }>;
    symptomCounts: LeptoSymptomStat[];
    filteredRows: LeptoRegisterRow[];
};

function normText(v: string | null | undefined): string {
    return (v ?? '').trim().toLowerCase();
}

function classifySourceCategory(
    sourceType: string,
): 'RUMAH_SAKIT' | 'PUSKESMAS' | 'LAINNYA' {
    const upper = (sourceType ?? '').trim().toUpperCase();
    if (upper === 'RS' || upper === 'RUMAH_SAKIT') return 'RUMAH_SAKIT';
    if (upper === 'PUSKESMAS' || upper === 'PUSKESMAS_POLI') return 'PUSKESMAS';
    return 'LAINNYA';
}

function matchesClinicalFilters(
    row: LeptoRegisterRow,
    filters: LeptoSurveillanceFilters,
): boolean {
    if (filters.caseClass && row.caseClass !== filters.caseClass) return false;
    if (filters.outcome && row.outcome !== filters.outcome) return false;
    if (filters.gender && row.patientGender !== filters.gender) return false;
    if (filters.ageBracket) {
        const age = Number.isFinite(row.patientAge) ? row.patientAge : 0;
        if (pickAgeBucket(age) !== filters.ageBracket) return false;
    }
    if (filters.peStatus === 'DONE' && !row.hasPe) return false;
    if (filters.peStatus === 'PENDING' && row.hasPe) return false;
    return true;
}

function matchesScope(
    row: LeptoRegisterRow,
    scope: LeptoWilayahScope,
): boolean {
    if (scope.puskesmasId) {
        if (row.assignedPuskesmasId !== scope.puskesmasId) return false;
    }
    if (scope.kecamatan) {
        if (normText(row.kecamatan) !== normText(scope.kecamatan)) return false;
    }
    if (scope.kelurahan) {
        if (normText(row.kelurahan) !== normText(scope.kelurahan)) return false;
    }
    return true;
}

function round1(val: number): number {
    return Math.round(val * 10) / 10;
}

export function buildLeptoSurveillanceRekap(
    rows: LeptoRegisterRow[],
    opts: {
        period?: ResolvedPeriod;
        scope?: LeptoWilayahScope;
        filters?: LeptoSurveillanceFilters;
        groupBy?: LeptoGroupBy;
        isRs?: boolean;
        puskesmasNameMap?: Record<string, string>;
    } = {},
): LeptoSurveillanceRekapResult {
    const resolved = opts.period ?? resolvePeriod({ type: 'tahunan' });
    const isRs = Boolean(opts.isRs);
    const scope: LeptoWilayahScope = isRs ? {} : (opts.scope ?? {});
    const filters: LeptoSurveillanceFilters = opts.filters ?? {};
    const groupBy: LeptoGroupBy = isRs ? 'wilayah' : (opts.groupBy ?? 'wilayah');

    // Match scope & clinical filters across all years first (for 12-month trend of referenceYear).
    const scopedAndClinical = rows.filter(
        (r) => matchesScope(r, scope) && matchesClinicalFilters(r, filters),
    );

    const monthCounts = new Array<number>(12).fill(0);
    for (const r of scopedAndClinical) {
        if (onsetYearWib(r.onsetDate) === resolved.referenceYear) {
            monthCounts[onsetMonthWib(r.onsetDate)] += 1;
        }
    }

    // Apply half-open WIB period filter [start, end)
    const startMs = resolved.start.getTime();
    const endMs = resolved.end.getTime();
    const filteredRows = scopedAndClinical.filter((r) => {
        const t = r.onsetDate.getTime();
        return t >= startMs && t < endMs;
    });

    // Summary counters
    const summary: LeptoSurveillanceSummary = {
        total: 0,
        suspect: 0,
        probable: 0,
        confirmed: 0,
        sembuh: 0,
        dirawat: 0,
        died: 0,
        klb: 0,
        peDone: 0,
        pePending: 0,
        cfrPct: 0,
        peCoveragePct: 0,
        male: 0,
        female: 0,
    };

    const symptomMap = new Map<string, number>();

    for (const r of filteredRows) {
        summary.total += 1;
        if (r.caseClass === 'SUSPEK') summary.suspect += 1;
        else if (r.caseClass === 'PROBABLE') summary.probable += 1;
        else if (r.caseClass === 'KONFIRMASI') summary.confirmed += 1;

        if (r.outcome === 'SEMBUH') summary.sembuh += 1;
        else if (r.outcome === 'MASIH_DIRAWAT') summary.dirawat += 1;
        else if (r.outcome === 'MENINGGAL') summary.died += 1;

        if (r.isKlbAlert) summary.klb += 1;
        if (r.hasPe) summary.peDone += 1;
        else summary.pePending += 1;

        if (r.patientGender === 'L') summary.male += 1;
        else summary.female += 1;

        for (const sym of r.symptoms) {
            symptomMap.set(sym, (symptomMap.get(sym) ?? 0) + 1);
        }
    }

    summary.cfrPct =
        summary.total > 0 ? round1((summary.died / summary.total) * 100) : 0;
    summary.peCoveragePct =
        summary.total > 0 ? round1((summary.peDone / summary.total) * 100) : 0;

    // Determine drill-down level & breadcrumbs
    let level: LeptoRekapLevel;
    if (isRs) {
        level = 'rs_daily';
    } else if (scope.kelurahan) {
        level = 'cases';
    } else if (scope.kecamatan) {
        level = 'kelurahan';
    } else if (groupBy === 'puskesmas' && !scope.puskesmasId) {
        level = 'puskesmas';
    } else if (groupBy === 'kelurahan') {
        level = 'kelurahan';
    } else {
        level = 'kecamatan';
    }

    const breadcrumbs: Array<{ label: string; scope: LeptoWilayahScope }> = [];
    if (!isRs) {
        breadcrumbs.push({ label: 'Semua Wilayah', scope: {} });
        if (scope.puskesmasId) {
            const pkmLabel =
                opts.puskesmasNameMap?.[scope.puskesmasId] ??
                filteredRows.find(
                    (r) => r.assignedPuskesmasId === scope.puskesmasId,
                )?.assignedPuskesmasName ??
                'Puskesmas';
            breadcrumbs.push({
                label: pkmLabel,
                scope: { puskesmasId: scope.puskesmasId },
            });
        }
        if (scope.kecamatan) {
            breadcrumbs.push({
                label: `Kec. ${scope.kecamatan}`,
                scope: {
                    puskesmasId: scope.puskesmasId,
                    kecamatan: scope.kecamatan,
                },
            });
        }
        if (scope.kelurahan) {
            breadcrumbs.push({
                label: `Kel. ${scope.kelurahan}`,
                scope: { ...scope },
            });
        }
    }

    const locationName =
        breadcrumbs.length > 1
            ? breadcrumbs
                  .slice(1)
                  .map((b) => b.label)
                  .join(' · ')
            : isRs
              ? 'Fasilitas Pelapor'
              : 'Seluruh Wilayah';

    // Age group matrix according to active level
    const ageMap = new Map<string, LeptoAgeRow>();
    const ageTotals = emptyAgeRow('total', 'JUMLAH');

    for (const r of filteredRows) {
        let key: string;
        if (level === 'rs_daily') {
            key = toWibParts(r.onsetDate).isoDate;
        } else if (level === 'puskesmas') {
            key =
                r.assignedPuskesmasName ??
                r.sourceFacilityName ??
                'Belum ditetapkan';
        } else if (level === 'kelurahan') {
            if (scope.kecamatan) {
                key = r.kelurahan?.trim() || 'Tidak tercatat';
            } else {
                key =
                    [r.kelurahan, r.kecamatan].filter(Boolean).join(' / ') ||
                    'Luar Wilayah / Tidak tercatat';
            }
        } else {
            key = r.kecamatan?.trim() || 'Luar Wilayah / Tidak tercatat';
        }

        let target = ageMap.get(key);
        if (!target) {
            target = emptyAgeRow(key, key);
            ageMap.set(key, target);
        }
        addCaseToAgeRow(target, r);
        addCaseToAgeRow(ageTotals, r);
    }

    const ageRows = [...ageMap.values()].map(finalizeCfr).sort((a, b) => {
        if (level === 'rs_daily') {
            return b.name.localeCompare(a.name);
        }
        return b.totalP - a.totalP || a.name.localeCompare(b.name);
    });

    const ageReport: LeptoAgeReportResult = {
        year: resolved.referenceYear,
        groupBy: groupBy === 'puskesmas' ? 'puskesmas' : 'wilayah',
        rows: ageRows,
        totals: finalizeCfr(ageTotals),
    };

    // Faskes discovery rows
    const faskesMap = new Map<string, LeptoFaskesRow>();
    const faskesTotals: Omit<LeptoFaskesRow, 'id' | 'category' | 'sharePct'> = {
        name: 'TOTAL',
        total: 0,
        suspect: 0,
        probable: 0,
        confirmed: 0,
        sembuh: 0,
        dirawat: 0,
        died: 0,
        klb: 0,
        peDone: 0,
        pePending: 0,
        cfrPct: 0,
    };

    for (const r of filteredRows) {
        const category = classifySourceCategory(r.sourceType);
        const name =
            r.sourceFacilityName?.trim() ||
            r.assignedPuskesmasName?.trim() ||
            (category === 'RUMAH_SAKIT'
                ? 'Rumah Sakit'
                : category === 'PUSKESMAS'
                  ? 'Puskesmas'
                  : 'Faskes Lainnya');
        const id = `${category}:${name.toLowerCase()}`;
        let f = faskesMap.get(id);
        if (!f) {
            f = {
                id,
                name,
                category,
                total: 0,
                suspect: 0,
                probable: 0,
                confirmed: 0,
                sembuh: 0,
                dirawat: 0,
                died: 0,
                klb: 0,
                peDone: 0,
                pePending: 0,
                cfrPct: 0,
                sharePct: 0,
            };
            faskesMap.set(id, f);
        }
        const bump = (t: typeof faskesTotals) => {
            t.total += 1;
            if (r.caseClass === 'SUSPEK') t.suspect += 1;
            else if (r.caseClass === 'PROBABLE') t.probable += 1;
            else if (r.caseClass === 'KONFIRMASI') t.confirmed += 1;
            if (r.outcome === 'SEMBUH') t.sembuh += 1;
            else if (r.outcome === 'MASIH_DIRAWAT') t.dirawat += 1;
            else if (r.outcome === 'MENINGGAL') t.died += 1;
            if (r.isKlbAlert) t.klb += 1;
            if (r.hasPe) t.peDone += 1;
            else t.pePending += 1;
        };
        bump(f);
        bump(faskesTotals);
    }

    const faskesRows = [...faskesMap.values()]
        .map((f) => ({
            ...f,
            cfrPct: f.total > 0 ? round1((f.died / f.total) * 100) : 0,
            sharePct:
                summary.total > 0 ? round1((f.total / summary.total) * 100) : 0,
        }))
        .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    faskesTotals.cfrPct =
        faskesTotals.total > 0
            ? round1((faskesTotals.died / faskesTotals.total) * 100)
            : 0;

    // PE Compliance per Puskesmas
    const peMap = new Map<string, LeptoPeComplianceRow>();
    const peTotals: Omit<LeptoPeComplianceRow, 'id' | 'puskesmasName'> = {
        totalCases: 0,
        peDone: 0,
        pePending: 0,
        under24h: 0,
        hours24to72: 0,
        over72h: 0,
        compliancePct: 0,
    };

    for (const r of filteredRows) {
        const pkmName = r.assignedPuskesmasName?.trim() || 'Belum ditetapkan';
        const pkmId = r.assignedPuskesmasId ?? pkmName.toLowerCase();
        let entry = peMap.get(pkmId);
        if (!entry) {
            entry = {
                id: pkmId,
                puskesmasName: pkmName,
                totalCases: 0,
                peDone: 0,
                pePending: 0,
                under24h: 0,
                hours24to72: 0,
                over72h: 0,
                compliancePct: 0,
            };
            peMap.set(pkmId, entry);
        }
        entry.totalCases += 1;
        peTotals.totalCases += 1;
        if (r.hasPe) {
            entry.peDone += 1;
            peTotals.peDone += 1;
            if (r.peCompletedAt) {
                const diffHours =
                    (r.peCompletedAt.getTime() - r.createdAt.getTime()) /
                    3_600_000;
                if (diffHours <= 24) {
                    entry.under24h += 1;
                    peTotals.under24h += 1;
                } else if (diffHours <= 72) {
                    entry.hours24to72 += 1;
                    peTotals.hours24to72 += 1;
                } else {
                    entry.over72h += 1;
                    peTotals.over72h += 1;
                }
            }
        } else {
            entry.pePending += 1;
            peTotals.pePending += 1;
        }
    }

    const peComplianceRows = [...peMap.values()]
        .map((row) => ({
            ...row,
            compliancePct:
                row.totalCases > 0
                    ? round1((row.peDone / row.totalCases) * 100)
                    : 0,
        }))
        .sort(
            (a, b) =>
                b.totalCases - a.totalCases ||
                a.puskesmasName.localeCompare(b.puskesmasName),
        );
    peTotals.compliancePct =
        peTotals.totalCases > 0
            ? round1((peTotals.peDone / peTotals.totalCases) * 100)
            : 0;

    const symptomCounts: LeptoSymptomStat[] = [...symptomMap.entries()]
        .map(([label, count]) => ({
            label,
            count,
            pct: summary.total > 0 ? round1((count / summary.total) * 100) : 0,
        }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
        .slice(0, 12);

    return {
        periodSpec: resolved.spec,
        periodLabel: resolved.label,
        periodShortLabel: resolved.shortLabel,
        periodFileSlug: resolved.fileSlug,
        year: resolved.referenceYear,
        groupBy,
        scope,
        filters,
        locationName,
        level,
        breadcrumbs,
        summary,
        ageReport,
        faskesRows,
        faskesTotals,
        peComplianceRows,
        peComplianceTotals: peTotals,
        byMonth: MONTH_LABEL.map((label, month) => ({
            month: month + 1,
            label,
            total: monthCounts[month],
        })),
        symptomCounts,
        filteredRows,
    };
}
