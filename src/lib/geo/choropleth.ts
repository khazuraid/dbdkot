/**
 * Pure 7-step sequential choropleth scale inspired by NAR Kesling.
 * Zero DB imports so both server queries, Leaflet components, and unit tests
 * share identical bucket boundaries and color ramps.
 */

export type ChoroplethLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type ChoroplethStep = {
    level: ChoroplethLevel;
    label: string;
    colorLight: string;
    colorDark: string;
    min: number;
    max: number | null;
    rangeLabel: string;
};

export type ChoroplethScale = {
    maxCount: number;
    steps: ChoroplethStep[];
};

const STEP_META: ReadonlyArray<{
    level: ChoroplethLevel;
    label: string;
    colorLight: string;
    colorDark: string;
}> = [
    {
        level: 0,
        label: 'Tidak ada data',
        colorLight: '#e2e8f0',
        colorDark: '#1e293b',
    },
    {
        level: 1,
        label: 'Sangat rendah',
        colorLight: '#e0f2fe',
        colorDark: '#172554',
    },
    {
        level: 2,
        label: 'Rendah',
        colorLight: '#bae6fd',
        colorDark: '#1e3a5f',
    },
    {
        level: 3,
        label: 'Sedang',
        colorLight: '#7dd3fc',
        colorDark: '#1d5b8c',
    },
    {
        level: 4,
        label: 'Cukup tinggi',
        colorLight: '#4895c7',
        colorDark: '#2b82b8',
    },
    {
        level: 5,
        label: 'Tinggi',
        colorLight: '#29618a',
        colorDark: '#4aa8dc',
    },
    {
        level: 6,
        label: 'Sangat tinggi',
        colorLight: '#163a59',
        colorDark: '#7dd3fc',
    },
];

function formatRange(min: number, max: number | null, isTop: boolean): string {
    if (min === 0 && max === 0) return '0';
    if (isTop) {
        return max !== null && max > min ? `${min}–${max}` : `≥ ${min}`;
    }
    if (max === null || max <= min) return `${min}`;
    return `${min}–${max}`;
}

/**
 * Builds a 7-step sequential choropleth scale (`level 0` = 0 cases,
 * `levels 1..6` = positive case counts) calibrated to the dataset's maximum.
 */
export function buildChoroplethScale(
    counts: readonly number[],
): ChoroplethScale {
    let maxCount = 0;
    for (const raw of counts) {
        const n = Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
        if (n > maxCount) maxCount = n;
    }

    const steps: ChoroplethStep[] = [
        {
            ...STEP_META[0],
            min: 0,
            max: 0,
            rangeLabel: '0',
        },
    ];

    if (maxCount <= 6) {
        for (let i = 1; i <= 6; i++) {
            const isTop = i === 6;
            steps.push({
                ...STEP_META[i],
                min: i,
                max: isTop ? null : i,
                rangeLabel: isTop ? '≥ 6' : String(i),
            });
        }
        return { maxCount, steps };
    }

    // Strictly increasing positive breakpoints across 6 non-zero buckets.
    const uppers: number[] = [];
    let prevUpper = 0;
    for (let i = 1; i <= 6; i++) {
        const remainingBuckets = 6 - i;
        const proportional = Math.round((maxCount * i) / 6);
        const minAllowed = prevUpper + 1;
        const maxAllowed = Math.max(minAllowed, maxCount - remainingBuckets);
        const upper =
            i === 6
                ? maxCount
                : Math.min(maxAllowed, Math.max(minAllowed, proportional));
        uppers.push(upper);
        prevUpper = upper;
    }

    let prev = 0;
    for (let i = 1; i <= 6; i++) {
        const min = prev + 1;
        const max = uppers[i - 1];
        const isTop = i === 6;
        steps.push({
            ...STEP_META[i],
            min,
            max,
            rangeLabel: formatRange(min, max, isTop),
        });
        prev = max;
    }

    return { maxCount, steps };
}

export type ResolvedChoroplethBucket = {
    level: ChoroplethLevel;
    label: string;
    color: string;
    rangeLabel: string;
};

/** Maps a non-negative case count to its color & tier in the given scale. */
export function getChoroplethBucket(
    count: number,
    scale: ChoroplethScale,
    dark = false,
): ResolvedChoroplethBucket {
    const safe = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;

    if (safe === 0) {
        const s = scale.steps[0];
        return {
            level: s.level,
            label: s.label,
            color: dark ? s.colorDark : s.colorLight,
            rangeLabel: s.rangeLabel,
        };
    }

    for (let i = 1; i < scale.steps.length; i++) {
        const s = scale.steps[i];
        if (s.max === null || safe <= s.max) {
            return {
                level: s.level,
                label: s.label,
                color: dark ? s.colorDark : s.colorLight,
                rangeLabel: s.rangeLabel,
            };
        }
    }

    const top = scale.steps[scale.steps.length - 1];
    return {
        level: top.level,
        label: top.label,
        color: dark ? top.colorDark : top.colorLight,
        rangeLabel: top.rangeLabel,
    };
}
