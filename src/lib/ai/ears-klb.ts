import type {
    AiProgram,
    EarsLevel,
    EarsMetrics,
    KelurahanRiskItem,
    RiskCategory,
    RiskFactor,
} from './types';

function mean(values: number[]): number {
    if (values.length === 0) return 0;
    return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function sampleStdDev(values: number[], avg: number): number {
    if (values.length < 2) return 0;
    const variance =
        values.reduce((acc, v) => acc + (v - avg) ** 2, 0) / (values.length - 1);
    return Math.sqrt(variance);
}

/**
 * Computes CDC EARS C1, C2, and C3 aberration metrics on an ordered weekly series
 * where the LAST element is the current epi-week.
 * Threshold formula: mean + k * Math.max(stddev, 0.5).
 */
export function computeEarsMetrics(
    weeklyCounts: readonly number[],
    k = 2,
): EarsMetrics {
    const clean = weeklyCounts.map((v) =>
        Number.isFinite(v) && v > 0 ? v : 0,
    );
    const current = clean.at(-1) ?? 0;

    // C1: 7 weeks immediately preceding current week
    const c1Baseline = clean.slice(Math.max(0, clean.length - 8), Math.max(0, clean.length - 1));
    const c1Mean = mean(c1Baseline);
    const c1Std = Math.max(sampleStdDev(c1Baseline, c1Mean), 0.5);
    const c1Threshold = Number((c1Mean + k * c1Std).toFixed(2));

    // C2: 7 weeks with a 2-week guard band preceding current week
    const c2End = Math.max(0, clean.length - 3);
    const c2Start = Math.max(0, c2End - 7);
    const c2Baseline = clean.slice(c2Start, c2End);
    const c2Mean = mean(c2Baseline.length > 0 ? c2Baseline : c1Baseline);
    const c2Std = Math.max(
        sampleStdDev(c2Baseline.length > 0 ? c2Baseline : c1Baseline, c2Mean),
        0.5,
    );
    const c2Threshold = Number((c2Mean + k * c2Std).toFixed(2));

    // C3: Sum of excess above (mean + stddev) over the last 3 weeks using C2 baseline
    const recent3 = clean.slice(Math.max(0, clean.length - 3));
    const c3Value = Number(
        recent3
            .reduce((sum, val) => {
                const z = (val - c2Mean) / c2Std - 1;
                return sum + Math.max(0, z);
            }, 0)
            .toFixed(2),
    );
    const c3Threshold = 2;

    const zScore = Number(((current - c2Mean) / c2Std).toFixed(2));
    const triggeredBy: Array<'C1' | 'C2' | 'C3'> = [];

    if (current > 0 && current > c1Threshold) triggeredBy.push('C1');
    if (current > 0 && current > c2Threshold) triggeredBy.push('C2');
    if (current > 0 && c3Value > c3Threshold) triggeredBy.push('C3');

    let level: EarsLevel = 'NORMAL';
    if (
        (triggeredBy.includes('C2') && triggeredBy.includes('C3')) ||
        (current >= 3 && zScore >= 3.0)
    ) {
        level = 'KLB_CANDIDATE';
    } else if (triggeredBy.length >= 2 || (current >= 2 && zScore >= 2.2)) {
        level = 'ALERT';
    } else if (triggeredBy.length === 1 || (current >= 2 && zScore >= 1.5)) {
        level = 'WATCH';
    }

    return {
        current,
        baselineMean: Number(c2Mean.toFixed(2)),
        baselineStdDev: Number(c2Std.toFixed(2)),
        c1Threshold,
        c2Threshold,
        c3Value,
        c3Threshold,
        zScore,
        level,
        triggeredBy,
    };
}

export type KelurahanRiskInput = {
    kelurahan: string;
    kecamatan?: string | null;
    puskesmasId?: string | null;
    program: AiProgram;
    weeklyCounts: number[];
    cases14d: number;
    latestAbj: number | null;
    activeClusterCount: number;
    severeCases14d: number;
    overdueSlaCount: number;
};

export function riskCategoryFromScore(score: number): RiskCategory {
    if (score >= 75) return 'CRITICAL';
    if (score >= 55) return 'HIGH';
    if (score >= 30) return 'MEDIUM';
    return 'LOW';
}

/**
 * Explainable 0–100 Kelurahan Risk Score:
 * - 14d case rate + EARS spike: max 35 pts
 * - Latest ABJ: <85% (+25), 85–94.9% (+15)
 * - Active spatial cluster: +20 pts
 * - Severe / death / KLB cases: +15 pts
 * - Overdue SLA backlog: +5 pts
 */
export function computeKelurahanRiskScore(
    input: KelurahanRiskInput,
): KelurahanRiskItem {
    const ears = computeEarsMetrics(input.weeklyCounts);
    const factors: RiskFactor[] = [];

    // 1. 14d case rate + EARS spike (max 35)
    let casePoints = Math.min(20, Math.round(input.cases14d * 4));
    if (ears.level === 'KLB_CANDIDATE') casePoints += 15;
    else if (ears.level === 'ALERT') casePoints += 10;
    else if (ears.level === 'WATCH') casePoints += 5;
    casePoints = Math.min(35, casePoints);

    if (casePoints > 0) {
        factors.push({
            code: 'CASE_EARS',
            label: 'Laju kasus 14 hari & EARS',
            points: casePoints,
            detail: `${input.cases14d} kasus/14 hari · EARS ${ears.level} (Z=${ears.zScore}, rata-rata=${ears.baselineMean}/mgg)`,
        });
    }

    // 2. ABJ status (max 25)
    if (input.latestAbj !== null && Number.isFinite(input.latestAbj)) {
        if (input.latestAbj < 85) {
            factors.push({
                code: 'ABJ_CRITICAL',
                label: 'ABJ di bawah 85%',
                points: 25,
                detail: `ABJ terbaru ${input.latestAbj.toFixed(1)}% (jauh di bawah target nasional 95%)`,
            });
        } else if (input.latestAbj < 95) {
            factors.push({
                code: 'ABJ_WATCH',
                label: 'ABJ 85%–94,9%',
                points: 15,
                detail: `ABJ terbaru ${input.latestAbj.toFixed(1)}% (belum mencapai target 95%)`,
            });
        }
    }

    // 3. Active spatial cluster (+20)
    if (input.activeClusterCount > 0) {
        factors.push({
            code: 'SPATIAL_CLUSTER',
            label: 'Klaster spasial aktif',
            points: 20,
            detail: `${input.activeClusterCount} klaster aktif terdeteksi di wilayah ini`,
        });
    }

    // 4. Severe / death / KLB cases (+15)
    if (input.severeCases14d > 0) {
        factors.push({
            code: 'SEVERE_CASE',
            label: 'Kasus berat / KLB / kematian',
            points: 15,
            detail: `${input.severeCases14d} kasus berat/KLB tercatat dalam 14 hari terakhir`,
        });
    }

    // 5. Overdue SLA backlog (+5)
    if (input.overdueSlaCount > 0) {
        factors.push({
            code: 'SLA_BACKLOG',
            label: 'Tunggakan SLA aktif',
            points: 5,
            detail: `${input.overdueSlaCount} laporan melewati SLA PE/verifikasi`,
        });
    }

    const total = Math.min(
        100,
        factors.reduce((sum, f) => sum + f.points, 0),
    );

    return {
        kelurahan: input.kelurahan,
        kecamatan: input.kecamatan ?? null,
        puskesmasId: input.puskesmasId ?? null,
        program: input.program,
        score: total,
        category: riskCategoryFromScore(total),
        cases14d: input.cases14d,
        latestAbj: input.latestAbj,
        activeClusterCount: input.activeClusterCount,
        severeCases14d: input.severeCases14d,
        overdueSlaCount: input.overdueSlaCount,
        ears,
        factors,
    };
}
