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
    const hasAnyData = data.some(
        (d) => d.abjRutin !== null || d.abjPe !== null,
    );

    if (!hasAnyData) {
        return (
            <div className="flex h-[260px] items-center justify-center text-[13px] text-muted-foreground">
                Belum ada data tren ABJ sepanjang tahun ini.
            </div>
        );
    }

    return (
        <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
                <LineChart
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
                        domain={[50, 100]}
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
                            value: 'Target 95%',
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
                        dot={{ r: 3.5 }}
                        connectNulls
                    />
                    <Line
                        type="monotone"
                        dataKey="abjPe"
                        name="ABJ PE Kasus DBD"
                        stroke="var(--viz-2)"
                        strokeWidth={2}
                        strokeDasharray="4 3"
                        dot={{ r: 3 }}
                        connectNulls
                    />
                </LineChart>
            </ResponsiveContainer>
        </div>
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

    return (
        <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
                <BarChart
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
                        }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                        dataKey="inspected"
                        name="Diperiksa"
                        fill="var(--viz-1)"
                        radius={[0, 4, 4, 0]}
                        barSize={12}
                    />
                    <Bar
                        dataKey="positive"
                        name="Positif Jentik"
                        fill="var(--viz-2)"
                        radius={[0, 4, 4, 0]}
                        barSize={12}
                    />
                </BarChart>
            </ResponsiveContainer>
        </div>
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

    return (
        <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
                <BarChart
                    data={both}
                    margin={{ top: 12, right: 16, left: 0, bottom: 24 }}
                >
                    <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        vertical={false}
                    />
                    <XAxis
                        dataKey="kelurahanName"
                        tick={{ fontSize: 11, fill: 'var(--muted)' }}
                        angle={-20}
                        textAnchor="end"
                        interval={0}
                        height={52}
                    />
                    <YAxis
                        domain={[0, 100]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fontSize: 11.5, fill: 'var(--muted)' }}
                        width={42}
                    />
                    <Tooltip
                        contentStyle={{
                            backgroundColor: 'var(--surface)',
                            borderColor: 'var(--border)',
                            borderRadius: 8,
                            fontSize: 12,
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
                        y={ABJ_TARGET_PERCENT}
                        stroke="var(--positive)"
                        strokeDasharray="4 4"
                    />
                    <Bar
                        dataKey="abjRutin"
                        name="ABJ Rutin (SILANTOR)"
                        fill="var(--viz-1)"
                        radius={[4, 4, 0, 0]}
                    />
                    <Bar
                        dataKey="abjPe"
                        name="ABJ PE Kasus DBD"
                        fill="var(--viz-2)"
                        radius={[4, 4, 0, 0]}
                    />
                </BarChart>
            </ResponsiveContainer>
        </div>
    );
}
