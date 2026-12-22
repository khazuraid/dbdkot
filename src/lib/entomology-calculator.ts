export interface HouseholdSurveyRow {
    houseNumber: number;
    houseOwner: string;
    isInsideContainerPositive: boolean;
    isOutsideContainerPositive: boolean;
    totalContainersChecked: number;
    totalPositiveContainers: number;
}

export interface EntomologySummary {
    totalHousesChecked: number;
    positiveHousesCount: number;
    negativeHousesCount: number;
    totalContainersChecked: number;
    positiveContainersCount: number;
    abj: number; // Angka Bebas Jentik (%)
    hi: number; // House Index (%)
    ci: number; // Container Index (%)
    bi: number; // Breteau Index (%)
    transmissionRisk: 'POSITIF_PENULARAN' | 'NEGATIF_PENULARAN';
    foggingRecommended: boolean;
    actionPlan: string;
}

function toSafeNonNegInt(val: unknown, fallback: number): number {
    if (typeof val === 'number' && Number.isFinite(val)) {
        return Math.max(0, Math.round(val));
    }
    if (typeof val === 'string' && val.trim() !== '') {
        const parsed = Number(val);
        if (Number.isFinite(parsed)) {
            return Math.max(0, Math.round(parsed));
        }
    }
    return fallback;
}

export interface RawHouseholdSurveyInput {
    address?: string | null;
    houseCount?: unknown;
    larvaCount?: unknown;
    insidePositive?: boolean | null;
    outsidePositive?: boolean | null;
    containersChecked?: unknown;
    positiveContainers?: unknown;
}

/**
 * Shared client/server mapper so live PE metrics match persisted DB metrics
 * even when TPA (+) > 0 is filled without manually ticking Dalam (+)/Luar (+).
 */
export function buildEntomologySurveyRows(
    households: ReadonlyArray<RawHouseholdSurveyInput>,
): HouseholdSurveyRow[] {
    return households.map((h, idx) => {
        const houseCount = Math.max(1, toSafeNonNegInt(h.houseCount, 1));
        const larvaCount = toSafeNonNegInt(h.larvaCount, 0);
        const positiveContainers = toSafeNonNegInt(
            h.positiveContainers,
            larvaCount,
        );
        const defaultContainers = Math.max(houseCount * 2, positiveContainers);
        const containersChecked = Math.max(
            toSafeNonNegInt(h.containersChecked, defaultContainers),
            positiveContainers,
        );
        const insidePos = Boolean(h.insidePositive);
        const outsidePos = Boolean(h.outsidePositive);
        const isPositive =
            insidePos || outsidePos || positiveContainers > 0 || larvaCount > 0;
        return {
            houseNumber: idx + 1,
            houseOwner: h.address?.trim() || `Rumah #${idx + 1}`,
            isInsideContainerPositive: insidePos || (isPositive && !outsidePos),
            isOutsideContainerPositive: outsidePos,
            totalContainersChecked: containersChecked,
            totalPositiveContainers: positiveContainers,
        };
    });
}

export function calculateEntomologyMetrics(
    surveys: HouseholdSurveyRow[],
    hasOtherDenguePatients: boolean,
    suspectedFeverCount: number,
): EntomologySummary {
    const totalHousesChecked = surveys.length || 1; // Cegah divide-by-zero

    let positiveHousesCount = 0;
    let totalContainersChecked = 0;
    let positiveContainersCount = 0;

    for (const s of surveys) {
        if (
            s.isInsideContainerPositive ||
            s.isOutsideContainerPositive ||
            (s.totalPositiveContainers || 0) > 0
        ) {
            positiveHousesCount++;
        }
        totalContainersChecked += s.totalContainersChecked || 0;
        positiveContainersCount += s.totalPositiveContainers || 0;
    }

    const negativeHousesCount = Math.max(
        0,
        totalHousesChecked - positiveHousesCount,
    );
    const abj = Number(
        ((negativeHousesCount / totalHousesChecked) * 100).toFixed(2),
    );
    const hi = Number(
        ((positiveHousesCount / totalHousesChecked) * 100).toFixed(2),
    );
    const ci =
        totalContainersChecked > 0
            ? Number(
                  (
                      (positiveContainersCount / totalContainersChecked) *
                      100
                  ).toFixed(2),
              )
            : 0;
    const bi =
        surveys.length > 0
            ? Number(
                  ((positiveContainersCount / surveys.length) * 100).toFixed(2),
              )
            : 0;

    // Standar Kemenkes RI:
    // Positif penularan bila: ada penderita DBD lain ATAU ada >= 3 penderita panas tanpa sebab lain,
    // DAN ditemukan jentik (HI >= 5% atau ABJ < 95%)
    const hasFeverCluster = hasOtherDenguePatients || suspectedFeverCount >= 3;
    const isLarvaDangerous = abj < 95 || hi >= 5;

    const isTransmissionPositive = hasFeverCluster && isLarvaDangerous;
    const foggingRecommended = isTransmissionPositive;

    const actionPlan = foggingRecommended
        ? 'FOGGING FOKUS (2 Siklus Interval 7 Hari) + PSN 3M PLUS MASSAL'
        : 'PSN 3M PLUS MASSAL & LARVASIDASI SELEKTIF (ABATISASI)';

    return {
        totalHousesChecked: surveys.length,
        positiveHousesCount,
        negativeHousesCount,
        totalContainersChecked,
        positiveContainersCount,
        abj,
        hi,
        ci,
        bi,
        transmissionRisk: isTransmissionPositive
            ? 'POSITIF_PENULARAN'
            : 'NEGATIF_PENULARAN',
        foggingRecommended,
        actionPlan,
    };
}
