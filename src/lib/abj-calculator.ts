/**
 * Pure entomology calculation engine for routine ABJ (Angka Bebas Jentik)
 * surveillance modeled on Kemenkes RI SILANTOR 2.0.
 *
 * Zero DB imports so client forms, server domain writes, analytics queries,
 * exports, and Vitest unit tests share identical formulas and thresholds.
 */

export const ABJ_TARGET_PERCENT = 95;
export const ABJ_WASPADA_MIN_PERCENT = 85;

export type AbjZone = 'AMAN' | 'WASPADA' | 'RAWAN';
export type AbjZoneOrEmpty = AbjZone | 'NO_DATA';

export const CONTAINER_TYPES = [
    { key: 'BAK_MANDI', label: 'Bak Mandi / WC' },
    { key: 'EMBER', label: 'Ember / Baskom' },
    { key: 'DRUM', label: 'Drum / Tong Air' },
    { key: 'TOREN', label: 'Toren / Penampungan Atas' },
    { key: 'TEMPAYAN', label: 'Tempayan / Gentong' },
    { key: 'VAS_BUNGA', label: 'Vas Bunga / Pot Air' },
    { key: 'DISPENSER', label: 'Tatakan Dispenser / Kulkas' },
    { key: 'BARANG_BEKAS', label: 'Ban / Kaleng / Barang Bekas' },
    { key: 'LAINNYA', label: 'TPA Lainnya (Minum Hewan, dll.)' },
] as const;

export type ContainerTypeKey = (typeof CONTAINER_TYPES)[number]['key'];

export const CONTAINER_TYPE_KEYS: readonly ContainerTypeKey[] =
    CONTAINER_TYPES.map((c) => c.key);

export const CONTAINER_TYPE_LABEL: Record<ContainerTypeKey, string> =
    Object.fromEntries(CONTAINER_TYPES.map((c) => [c.key, c.label])) as Record<
        ContainerTypeKey,
        string
    >;

export type ContainerBreakdownEntry = {
    inspected: number;
    positive: number;
};

export type ContainerBreakdownMap = Partial<
    Record<ContainerTypeKey, ContainerBreakdownEntry>
>;

export type PremiseContainerDetail = {
    type: ContainerTypeKey;
    location: 'IN' | 'OUT';
    inspected: number;
    positive: number;
};

export type AbjPremiseInput = {
    insideContainersInspected: number;
    insideContainersPositive: number;
    outsideContainersInspected: number;
    outsideContainersPositive: number;
    containerDetails?: PremiseContainerDetail[];
};

export type AbjIndicesInput = {
    housesInspected: number;
    housesPositive: number;
    containersInspected: number;
    containersPositive: number;
};

export type AbjIndicesResult = {
    housesInspected: number;
    housesPositive: number;
    housesFree: number;
    containersInspected: number;
    containersPositive: number;
    /** Angka Bebas Jentik (%): (housesFree / housesInspected) * 100 */
    abj: number;
    /** House Index (%): (housesPositive / housesInspected) * 100 */
    hi: number;
    /** Container Index (%): (containersPositive / containersInspected) * 100 */
    ci: number;
    /** Breteau Index (%): (containersPositive / housesInspected) * 100 (can exceed 100) */
    bi: number;
    zone: AbjZone;
    meetsTarget: boolean;
};

export type AbjPremiseRollupResult = AbjIndicesResult & {
    containersInsideInspected: number;
    containersInsidePositive: number;
    containersOutsideInspected: number;
    containersOutsidePositive: number;
    containerBreakdown: ContainerBreakdownMap;
    premisePositivity: boolean[];
};

function clampNonNegativeInt(value: number | null | undefined): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
    return Math.max(0, Math.floor(value));
}

function round2(value: number): number {
    return Number(value.toFixed(2));
}

/**
 * Classifies an ABJ percentage against Kemenkes RI national threshold (>= 95%).
 * - AMAN: >= 95%
 * - WASPADA: 85% to 94.99%
 * - RAWAN: < 85%
 */
export function classifyAbjZone(abj: number): AbjZone {
    if (!Number.isFinite(abj)) return 'RAWAN';
    if (abj >= ABJ_TARGET_PERCENT) return 'AMAN';
    if (abj >= ABJ_WASPADA_MIN_PERCENT) return 'WASPADA';
    return 'RAWAN';
}

/**
 * Deterministic entomology index calculator (ABJ, HI, CI, BI).
 * Clamps positive counts so they never exceed inspected counts.
 */
export function calculateAbjIndices(input: AbjIndicesInput): AbjIndicesResult {
    const housesInspected = clampNonNegativeInt(input.housesInspected);
    const housesPositive = Math.min(
        housesInspected,
        clampNonNegativeInt(input.housesPositive),
    );
    const housesFree = Math.max(0, housesInspected - housesPositive);

    const containersInspected = clampNonNegativeInt(input.containersInspected);
    const containersPositive = Math.min(
        containersInspected,
        clampNonNegativeInt(input.containersPositive),
    );

    const abj =
        housesInspected > 0
            ? round2((housesFree / housesInspected) * 100)
            : 0;
    const hi =
        housesInspected > 0
            ? round2((housesPositive / housesInspected) * 100)
            : 0;
    const ci =
        containersInspected > 0
            ? round2((containersPositive / containersInspected) * 100)
            : 0;
    const bi =
        housesInspected > 0
            ? round2((containersPositive / housesInspected) * 100)
            : 0;

    const zone = classifyAbjZone(abj);

    return {
        housesInspected,
        housesPositive,
        housesFree,
        containersInspected,
        containersPositive,
        abj,
        hi,
        ci,
        bi,
        zone,
        meetsTarget: abj >= ABJ_TARGET_PERCENT && housesInspected > 0,
    };
}

/**
 * Deterministically rolls up per-house / per-TTU inspection rows (DETAIL mode)
 * into aggregate counts, container breakdown by TPA type, and entomology indices.
 */
export function rollupPremisesToSummary(
    premises: readonly AbjPremiseInput[],
): AbjPremiseRollupResult {
    let housesPositive = 0;
    let containersInsideInspected = 0;
    let containersInsidePositive = 0;
    let containersOutsideInspected = 0;
    let containersOutsidePositive = 0;
    const breakdown: ContainerBreakdownMap = {};
    const premisePositivity: boolean[] = [];

    for (const p of premises) {
        let inInsp = clampNonNegativeInt(p.insideContainersInspected);
        let inPos = Math.min(
            inInsp,
            clampNonNegativeInt(p.insideContainersPositive),
        );
        let outInsp = clampNonNegativeInt(p.outsideContainersInspected);
        let outPos = Math.min(
            outInsp,
            clampNonNegativeInt(p.outsideContainersPositive),
        );

        if (p.containerDetails && p.containerDetails.length > 0) {
            let detailInInsp = 0;
            let detailInPos = 0;
            let detailOutInsp = 0;
            let detailOutPos = 0;

            for (const d of p.containerDetails) {
                const dInsp = clampNonNegativeInt(d.inspected);
                const dPos = Math.min(dInsp, clampNonNegativeInt(d.positive));
                if (dInsp === 0 && dPos === 0) continue;

                if (d.location === 'IN') {
                    detailInInsp += dInsp;
                    detailInPos += dPos;
                } else {
                    detailOutInsp += dInsp;
                    detailOutPos += dPos;
                }

                const existing = breakdown[d.type] ?? {
                    inspected: 0,
                    positive: 0,
                };
                breakdown[d.type] = {
                    inspected: existing.inspected + dInsp,
                    positive: existing.positive + dPos,
                };
            }

            // Use detailed totals when containerDetails are provided with non-zero entries
            if (detailInInsp > 0 || detailOutInsp > 0) {
                inInsp = detailInInsp;
                inPos = detailInPos;
                outInsp = detailOutInsp;
                outPos = detailOutPos;
            }
        }

        const isPositive = inPos + outPos > 0;
        if (isPositive) housesPositive += 1;
        premisePositivity.push(isPositive);

        containersInsideInspected += inInsp;
        containersInsidePositive += inPos;
        containersOutsideInspected += outInsp;
        containersOutsidePositive += outPos;
    }

    const indices = calculateAbjIndices({
        housesInspected: premises.length,
        housesPositive,
        containersInspected:
            containersInsideInspected + containersOutsideInspected,
        containersPositive:
            containersInsidePositive + containersOutsidePositive,
    });

    return {
        ...indices,
        containersInsideInspected,
        containersInsidePositive,
        containersOutsideInspected,
        containersOutsidePositive,
        containerBreakdown: breakdown,
        premisePositivity,
    };
}

/**
 * Weighted aggregate across multiple surveys or regions (epidemiological standard).
 * Never averages percentages directly — sums denominators & numerators first.
 */
export function aggregateAbjRecords(
    records: readonly AbjIndicesInput[],
): (AbjIndicesResult & { surveyCount: number; zoneOrEmpty: AbjZoneOrEmpty }) {
    let housesInspected = 0;
    let housesPositive = 0;
    let containersInspected = 0;
    let containersPositive = 0;

    for (const r of records) {
        const hi = clampNonNegativeInt(r.housesInspected);
        const hp = Math.min(hi, clampNonNegativeInt(r.housesPositive));
        const ci = clampNonNegativeInt(r.containersInspected);
        const cp = Math.min(ci, clampNonNegativeInt(r.containersPositive));
        housesInspected += hi;
        housesPositive += hp;
        containersInspected += ci;
        containersPositive += cp;
    }

    const indices = calculateAbjIndices({
        housesInspected,
        housesPositive,
        containersInspected,
        containersPositive,
    });

    return {
        ...indices,
        surveyCount: records.length,
        zoneOrEmpty: housesInspected > 0 ? indices.zone : 'NO_DATA',
    };
}

/** Merges multiple ContainerBreakdownMap records into a single sorted summary array. */
export function mergeContainerBreakdowns(
    maps: readonly (ContainerBreakdownMap | null | undefined)[],
): Array<{
    key: ContainerTypeKey;
    label: string;
    inspected: number;
    positive: number;
    positivityRate: number;
}> {
    const totals = new Map<
        ContainerTypeKey,
        { inspected: number; positive: number }
    >();

    for (const m of maps) {
        if (!m) continue;
        for (const key of CONTAINER_TYPE_KEYS) {
            const entry = m[key];
            if (!entry) continue;
            const insp = clampNonNegativeInt(entry.inspected);
            const pos = Math.min(insp, clampNonNegativeInt(entry.positive));
            if (insp === 0 && pos === 0) continue;
            const cur = totals.get(key) ?? { inspected: 0, positive: 0 };
            totals.set(key, {
                inspected: cur.inspected + insp,
                positive: cur.positive + pos,
            });
        }
    }

    return Array.from(totals.entries())
        .map(([key, v]) => ({
            key,
            label: CONTAINER_TYPE_LABEL[key],
            inspected: v.inspected,
            positive: v.positive,
            positivityRate:
                v.inspected > 0 ? round2((v.positive / v.inspected) * 100) : 0,
        }))
        .sort((a, b) => b.positive - a.positive || b.inspected - a.inspected);
}
