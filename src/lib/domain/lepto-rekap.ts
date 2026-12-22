import type { LeptoRegisterRow } from './lepto';
import { LEPTO_OUTCOME_LABEL, type LeptoOutcome } from './lepto-labels';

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
