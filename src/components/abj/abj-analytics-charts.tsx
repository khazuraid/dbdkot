'use client';

import {
    Bar,
    BarChart,
    CartesianGrid,
    Legend,
    Line,
    LineChart,
    ReferenceLine,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { ABJ_TARGET_PERCENT } from '@/lib/abj-calculator';
import type { AbjAnalyticsData } from '@/lib/domain/abj';

export function AbjMonthlyTrendChart({
    data,
}: {
    data: AbjAnalyticsData['monthlyTrend'];
}) {
    const values = data.flatMap((d) =>
        [d.abjRutin, d.abjPe].filter((v): v is number => v !== null),
    );

    if (values.length === 0) {
        return (
            <div className="flex h-[260px] items-center justify-center text-[13px] text-muted-foreground">
                Belum ada data tren ABJ sepanjang tahun ini.
            </div>
        );
    }

    const minValue = Math.min(...values, ABJ_TARGET_PERCENT);
    const yMin = Math.max(0, Math.floor((minValue - 5) / 10) * 10);

    return (
        <figure className="w-full">
            <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                        accessibilityLayer
                        data={data}
                        margin={{ top: 12, right: 16, left: 0, bottom: 4 }}
                    >
                        <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="var(--border)"
                            vertical={false}
                        />
                        <XAxis
                            dataKey="label"
                            tick={{ fontSize: 12, fill: 'var(--muted)' }}
                            axisLine={{ stroke: 'var(--border)' }}
                            tickLine={false}
                        />
                        <YAxis
                            domain={[yMin, 100]}
                            tickFormatter={(v) => `${v}%`}
                            tick={{ fontSize: 12, fill: 'var(--muted)' }}
                            axisLine={false}
                            tickLine={false}
                            width={42}
                        />
                        <Tooltip
                            contentStyle={{
                                backgroundColor: 'var(--surface)',
                                borderColor: 'var(--border)',
                                borderRadius: 8,
                                fontSize: 12,
                                fontVariantNumeric: 'tabular-nums',
                            }}
                            formatter={(value, name) => {
                                const num =
                                    typeof value === 'number'
                                        ? `${value.toFixed(1)}%`
                                        : '—';
                                return [num, String(name)];
                            }}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <ReferenceLine
                            y={ABJ_TARGET_PERCENT}
                            stroke="var(--positive)"
                            strokeDasharray="5 4"
                            strokeWidth={1.5}
                            label={{
                                value: `Target ${ABJ_TARGET_PERCENT}%`,
                                position: 'insideTopRight',
                                fill: 'var(--positive)',
                                fontSize: 11,
                            }}
                        />
                        <Line
                            type="monotone"
                            dataKey="abjRutin"
                            name="ABJ Rutin (SILANTOR)"
                            stroke="var(--viz-1)"
                            strokeWidth={2.5}
                            dot={{ r: 3 }}
                            isAnimationActive={false}
                        />
                        <Line
                            type="monotone"
                            dataKey="abjPe"
                            name="ABJ PE Kasus DBD"
                            stroke="var(--viz-2)"
                            strokeWidth={2}
                            strokeDasharray="4 3"
                            dot={{ r: 3 }}
                            isAnimationActive={false}
                        />
                    </LineChart>
                </ResponsiveContainer>
            </div>
            <figcaption className="sr-only">
                Grafik tren bulanan ABJ Rutin (SILANTOR) dan ABJ PE Kasus DBD
                dibandingkan target {ABJ_TARGET_PERCENT}%. Nilai minimum
                tercatat {minValue.toFixed(1)}%.
            </figcaption>
        </figure>
    );
}

export function AbjContainerChart({
    data,
}: {
    data: AbjAnalyticsData['containerAnalysis'];
}) {
    if (data.length === 0) {
        return (
            <div className="flex h-[240px] items-center justify-center text-[13px] text-muted-foreground">
                Belum ada rincian jenis TPA/kontainer pada periode ini.
            </div>
        );
    }

    const topData = data.slice(0, 8);
    const chartHeight = Math.max(260, topData.length * 36 + 44);

    return (
        <figure className="w-full">
            <div style={{ height: chartHeight }} className="w-full">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                        accessibilityLayer
                        data={topData}
                        layout="vertical"
                        margin={{ top: 8, right: 16, left: 16, bottom: 4 }}
                    >
                        <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="var(--border)"
                            horizontal={false}
                        />
                        <XAxis
                            type="number"
                            allowDecimals={false}
                            tick={{ fontSize: 11.5, fill: 'var(--muted)' }}
                            axisLine={{ stroke: 'var(--border)' }}
                            tickLine={false}
                        />
                        <YAxis
                            type="category"
                            dataKey="label"
                            width={145}
                            tick={{ fontSize: 11.5, fill: 'var(--foreground)' }}
                            axisLine={false}
                            tickLine={false}
                        />
                        <Tooltip
                            contentStyle={{
                                backgroundColor: 'var(--surface)',
                                borderColor: 'var(--border)',
                                borderRadius: 8,
                                fontSize: 12,
                                fontVariantNumeric: 'tabular-nums',
                            }}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar
                            dataKey="inspected"
                            name="Diperiksa"
                            fill="var(--viz-1)"
                            radius={[0, 4, 4, 0]}
                            barSize={12}
                            isAnimationActive={false}
                        />
                        <Bar
                            dataKey="positive"
                            name="Positif Jentik"
                            fill="var(--viz-2)"
                            radius={[0, 4, 4, 0]}
                            barSize={12}
                            isAnimationActive={false}
                        />
                    </BarChart>
                </ResponsiveContainer>
            </div>
            <figcaption className="sr-only">
                Grafik perbandingan jumlah kontainer/TPA yang diperiksa dan
                positif jentik untuk {topData.length} jenis kontainer utama.
            </figcaption>
        </figure>
    );
}

export function AbjPeComparisonChart({
    data,
}: {
    data: AbjAnalyticsData['peComparison'];
}) {
    const both = data
        .filter((d) => d.abjRutin !== null || d.abjPe !== null)
        .slice(0, 12);

    if (both.length === 0) {
        return (
            <div className="flex h-[240px] items-center justify-center text-[13px] text-muted-foreground">
                Belum ada data ABJ Rutin maupun ABJ PE pada periode ini.
            </div>
        );
    }

    const chartHeight = Math.max(280, both.length * 34 + 48);

    return (
        <figure className="w-full">
            <div style={{ height: chartHeight }} className="w-full">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                        accessibilityLayer
                        data={both}
                        layout="vertical"
                        margin={{ top: 8, right: 20, left: 12, bottom: 8 }}
                    >
                        <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="var(--border)"
                            horizontal={false}
                        />
                        <XAxis
                            type="number"
                            domain={[0, 100]}
                            tickFormatter={(v) => `${v}%`}
                            tick={{ fontSize: 11.5, fill: 'var(--muted)' }}
                            axisLine={{ stroke: 'var(--border)' }}
                            tickLine={false}
                        />
                        <YAxis
                            type="category"
                            dataKey="kelurahanName"
                            width={136}
                            tick={{ fontSize: 11.5, fill: 'var(--foreground)' }}
                            axisLine={false}
                            tickLine={false}
                        />
                        <Tooltip
                            contentStyle={{
                                backgroundColor: 'var(--surface)',
                                borderColor: 'var(--border)',
                                borderRadius: 8,
                                fontSize: 12,
                                fontVariantNumeric: 'tabular-nums',
                            }}
                            formatter={(value, name) => [
                                typeof value === 'number'
                                    ? `${value.toFixed(1)}%`
                                    : '—',
                                String(name),
                            ]}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <ReferenceLine
                            x={ABJ_TARGET_PERCENT}
                            stroke="var(--positive)"
                            strokeDasharray="4 4"
                            strokeWidth={1.5}
                            label={{
                                value: `${ABJ_TARGET_PERCENT}%`,
                                position: 'top',
                                fill: 'var(--positive)',
                                fontSize: 11,
                            }}
                        />
                        <Bar
                            dataKey="abjRutin"
                            name="ABJ Rutin (SILANTOR)"
                            fill="var(--viz-1)"
                            radius={[0, 4, 4, 0]}
                            barSize={10}
                            isAnimationActive={false}
                        />
                        <Bar
                            dataKey="abjPe"
                            name="ABJ PE Kasus DBD"
                            fill="var(--viz-2)"
                            radius={[0, 4, 4, 0]}
                            barSize={10}
                            isAnimationActive={false}
                        />
                    </BarChart>
                </ResponsiveContainer>
            </div>
            <figcaption className="sr-only">
                Grafik perbandingan ABJ Rutin dan ABJ PE per kelurahan (
                {both.length} kelurahan) terhadap target {ABJ_TARGET_PERCENT}%.
            </figcaption>
        </figure>
    );
}
