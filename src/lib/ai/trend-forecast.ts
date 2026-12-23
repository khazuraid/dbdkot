import type {
    AiProgram,
    EndemicChannelSeries,
    EndemicChannelWeek,
    EndemicZone,
    TrendDirection,
    TrendForecastPoint,
} from './types';

export type HistoricalEpiWeekRow = {
    year: number;
    epiWeek: number; // 1..53
    count: number;
};

function percentile(sorted: number[], p: number): number {
    if (sorted.length === 0) return 0;
    const clamped = Math.max(0, Math.min(1, p));
    const idx = clamped * (sorted.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    const weight = idx - lo;
    return sorted[lo] * (1 - weight) + sorted[hi] * weight;
}

export function getIsoEpiWeek(date: Date): { year: number; epiWeek: number } {
    const d = new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
    );
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const epiWeek = Math.ceil(
        ((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7,
    );
    return { year: d.getUTCFullYear(), epiWeek: Math.min(52, epiWeek) };
}

/**
 * Builds a 52-week Endemic Channel (P50 / P75 / P90) from up to 3 prior years
 * of SQL-aggregated weekly counts, plus the current year's weekly counts.
 */
export function buildEndemicChannel(
    rows: readonly HistoricalEpiWeekRow[],
    currentYear: number,
    currentEpiWeek: number,
): EndemicChannelWeek[] {
    const baselineYears = [currentYear - 3, currentYear - 2, currentYear - 1];
    const byYearWeek = new Map<string, number>();
    for (const r of rows) {
        const key = `${r.year}:${Math.min(52, Math.max(1, r.epiWeek))}`;
        byYearWeek.set(key, (byYearWeek.get(key) ?? 0) + Math.max(0, r.count));
    }

    const weeks: EndemicChannelWeek[] = [];
    for (let w = 1; w <= 52; w++) {
        const samples = baselineYears
            .map((yr) => byYearWeek.get(`${yr}:${w}`) ?? 0)
            .sort((a, b) => a - b);
        weeks.push({
            epiWeek: w,
            p50: Number(percentile(samples, 0.5).toFixed(2)),
            p75: Number(percentile(samples, 0.75).toFixed(2)),
            p90: Number(percentile(samples, 0.9).toFixed(2)),
            currentYearCount:
                w <= currentEpiWeek
                    ? (byYearWeek.get(`${currentYear}:${w}`) ?? 0)
                    : 0,
        });
    }
    return weeks;
}

/**
 * Double Exponential Smoothing (Holt's linear trend) for lightweight 2–4 week forecasting.
 */
export function forecastHoltTrend(
    recentWeeklyCounts: readonly number[],
    horizonWeeks = 4,
    alpha = 0.45,
    beta = 0.2,
    startEpiWeek?: number,
): {
    forecastWeeks: TrendForecastPoint[];
    direction: TrendDirection;
    slope: number;
    projectedTotal30d: number;
} {
    const series = recentWeeklyCounts.map((v) =>
        Number.isFinite(v) && v >= 0 ? v : 0,
    );
    const horizon = Math.max(2, Math.min(4, Math.round(horizonWeeks)));

    if (series.length === 0) {
        const empty = Array.from({ length: horizon }, (_, idx) => {
            const wk = startEpiWeek ? ((startEpiWeek + idx) % 52) + 1 : null;
            return {
                weekOffset: idx + 1,
                label: wk ? `M${wk}` : `+${idx + 1} mgg`,
                predicted: 0,
                low: 0,
                high: 0,
            };
        });
        return {
            forecastWeeks: empty,
            direction: 'STABIL',
            slope: 0,
            projectedTotal30d: 0,
        };
    }

    let level = series[0];
    let trend = series.length >= 2 ? series[1] - series[0] : 0;
    const residuals: number[] = [];

    for (let i = 1; i < series.length; i++) {
        const fitted = level + trend;
        residuals.push(series[i] - fitted);
        const prevLevel = level;
        level = alpha * series[i] + (1 - alpha) * (level + trend);
        trend = beta * (level - prevLevel) + (1 - beta) * trend;
    }

    // Damped trend factor prevents runaway forecasts on noisy small counts.
    const phi = 0.75;
    const residualStd =
        residuals.length >= 2
            ? Math.sqrt(
                  residuals.reduce((s, r) => s + r * r, 0) /
                      (residuals.length - 1),
              )
            : Math.max(1, Math.sqrt(Math.max(1, level)));

    const forecastWeeks: TrendForecastPoint[] = [];
    let dampingSum = 0;
    for (let h = 1; h <= horizon; h++) {
        dampingSum += phi ** h;
        const point = Math.max(0, level + trend * dampingSum);
        const margin = Math.max(1, residualStd * (0.8 + 0.25 * h));
        const wk = startEpiWeek ? ((startEpiWeek + h - 1) % 52) + 1 : null;
        forecastWeeks.push({
            weekOffset: h,
            label: wk ? `M${wk}` : `+${h} mgg`,
            predicted: Number(point.toFixed(1)),
            low: Math.max(0, Math.floor(point - margin)),
            high: Math.ceil(point + margin),
        });
    }

    const direction: TrendDirection =
        trend >= 0.35 ? 'NAIK' : trend <= -0.35 ? 'TURUN' : 'STABIL';
    const projectedTotal30d = Math.round(
        forecastWeeks.slice(0, 4).reduce((s, w) => s + w.predicted, 0),
    );

    return {
        forecastWeeks,
        direction,
        slope: Number(trend.toFixed(3)),
        projectedTotal30d,
    };
}

export function classifyEndemicZone(
    currentCount: number,
    weekThreshold: Pick<EndemicChannelWeek, 'p50' | 'p75' | 'p90'>,
): EndemicZone {
    if (currentCount > weekThreshold.p90 && currentCount > 0) {
        return 'ABOVE_P90';
    }
    if (currentCount > weekThreshold.p75 && currentCount > 0) {
        return 'WATCH';
    }
    if (currentCount > weekThreshold.p50) {
        return 'NORMAL';
    }
    return 'BELOW_MEDIAN';
}

export function computeEndemicChannelSeries(params: {
    program: AiProgram;
    historyRows: readonly HistoricalEpiWeekRow[];
    recentWeeklyCounts: readonly number[];
    now?: Date;
}): EndemicChannelSeries {
    const now = params.now ?? new Date();
    const { year, epiWeek } = getIsoEpiWeek(now);
    const weeks = buildEndemicChannel(params.historyRows, year, epiWeek);
    const currentWeekRow = weeks[Math.max(0, epiWeek - 1)] ?? {
        epiWeek,
        p50: 0,
        p75: 0,
        p90: 0,
        currentYearCount: 0,
    };
    const currentCount =
        params.recentWeeklyCounts.at(-1) ?? currentWeekRow.currentYearCount;
    const { forecastWeeks, direction, projectedTotal30d } = forecastHoltTrend(
        params.recentWeeklyCounts,
        4,
        0.45,
        0.2,
        epiWeek,
    );

    return {
        program: params.program,
        currentEpiWeek: epiWeek,
        currentCount,
        endemicZone: classifyEndemicZone(currentCount, currentWeekRow),
        direction,
        weeks,
        forecastWeeks,
        projectedTotal30d,
    };
}
