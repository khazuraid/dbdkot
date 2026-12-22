'use client';

import { Building2, MapPin, PhoneCall } from 'lucide-react';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
    ABJ_ZONE_META,
    type PublicSurveillanceSummary,
    sanitizeTelHref,
} from './landing-content';

export function ProgramOverviewSection({
    summary,
}: {
    summary: PublicSurveillanceSummary;
}) {
    const topKecamatan = summary.topKecamatan.slice(0, 6);
    const maxKecCount = Math.max(...topKecamatan.map((k) => k.count), 1);
    const totalTopCount = Math.max(
        summary.totalThisMonth,
        topKecamatan.reduce((acc, k) => acc + k.count, 0),
        1,
    );

    const abj = summary.abjSummary;
    const abjZone = abj?.zone ?? 'NO_DATA';
    const abjMeta = ABJ_ZONE_META[abjZone];
    const abjPct = abj?.abjPercent ?? null;

    const ghpr = summary.ghprSummary ?? {
        totalThisMonth: 0,
        varGivenCount: 0,
        sarGivenCount: 0,
        kat3Count: 0,
        observingOrCompleted: 0,
        topKecamatan: [],
        rabiesCenters: [],
    };
    const ghprTopKecamatan = ghpr.topKecamatan.slice(0, 5);
    const maxGhprKecCount = Math.max(
        ...ghprTopKecamatan.map((k) => k.count),
        1,
    );
    const totalGhprTopCount = Math.max(
        ghpr.totalThisMonth,
        ghprTopKecamatan.reduce((acc, k) => acc + k.count, 0),
        1,
    );

    const paghbtb = summary.paghbtbSummary ?? {
        totalThisMonth: 0,
        hewanBerbisaCount: 0,
        tumbuhanBeracunCount: 0,
        antivenomGivenCount: 0,
        severeCount: 0,
        topKecamatan: [],
    };
    const paghbtbTopKecamatan = paghbtb.topKecamatan.slice(0, 5);
    const maxPaghbtbKecCount = Math.max(
        ...paghbtbTopKecamatan.map((k) => k.count),
        1,
    );
    const totalAgentCases =
        paghbtb.hewanBerbisaCount + paghbtb.tumbuhanBeracunCount;
    const hewanPct =
        totalAgentCases > 0
            ? Math.round((paghbtb.hewanBerbisaCount / totalAgentCases) * 100)
            : 0;
    const tumbuhanPct = totalAgentCases > 0 ? 100 - hewanPct : 0;

    const lepto = summary.leptoSummary ?? {
        totalThisMonth: 0,
        suspekCount: 0,
        probableConfirmedCount: 0,
        peCompletedCount: 0,
        klbAlertCount: 0,
        topKecamatan: [],
    };
    const leptoTopKecamatan = lepto.topKecamatan.slice(0, 5);
    const maxLeptoKecCount = Math.max(
        ...leptoTopKecamatan.map((k) => k.count),
        1,
    );
    const totalLeptoClass = lepto.suspekCount + lepto.probableConfirmedCount;
    const suspekPct =
        totalLeptoClass > 0
            ? Math.round((lepto.suspekCount / totalLeptoClass) * 100)
            : 0;
    const probConfPct = totalLeptoClass > 0 ? 100 - suspekPct : 0;

    return (
        <section
            id="program"
            className="scroll-mt-16 border-b border-[var(--border)] bg-[var(--ground)]"
        >
            <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
                <div className="max-w-2xl">
                    <h2 className="text-[22px] leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-[28px]">
                        Situasi surveilans per program
                    </h2>
                    <p className="mt-1.5 text-[14px] leading-relaxed text-muted-foreground">
                        Ringkasan agregat tanpa identitas pasien untuk keempat
                        program prioritas beserta indeks pengendalian vektor
                        ABJ.
                    </p>
                </div>

                {/* Band 1: DBD Kecamatan Ledger (7-col) + ABJ SILANTOR Gauge (5-col) */}
                <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
                    <div className="min-w-0 lg:col-span-7">
                        <h3 className="text-[20px] leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-[22px]">
                            Sebaran DBD per kecamatan
                        </h3>
                        <p className="mt-1.5 max-w-[54ch] text-[13.5px] leading-relaxed text-muted-foreground">
                            Rekapitulasi alamat domisili kasus DBD terverifikasi
                            bulan berjalan untuk prioritas PSN 3M Plus.
                        </p>

                        <div className="mt-4 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]">
                            {topKecamatan.length === 0 ? (
                                <p className="px-5 py-10 text-center text-[13.5px] text-muted-foreground">
                                    Belum ada laporan kasus DBD tercatat pada
                                    bulan berjalan.
                                </p>
                            ) : (
                                <>
                                    <div className="grid grid-cols-12 border-b border-[var(--border)] bg-[var(--raised)] px-4 py-2 text-[11.5px] font-medium text-muted-foreground sm:px-5">
                                        <span className="col-span-6 sm:col-span-5">
                                            Kecamatan
                                        </span>
                                        <span className="hidden sm:col-span-4 sm:block">
                                            Proporsi relatif
                                        </span>
                                        <span
                                            data-numeric
                                            className="col-span-6 text-right sm:col-span-3"
                                        >
                                            Kasus
                                        </span>
                                    </div>
                                    <ul className="divide-y divide-[var(--rule)]">
                                        {topKecamatan.map((row, idx) => {
                                            const widthPct = Math.max(
                                                4,
                                                Math.round(
                                                    (row.count / maxKecCount) *
                                                        100,
                                                ),
                                            );
                                            const sharePct = Math.round(
                                                (row.count / totalTopCount) *
                                                    100,
                                            );
                                            return (
                                                <li
                                                    key={row.kecamatan}
                                                    className="grid grid-cols-12 items-center gap-3 px-4 py-3 sm:px-5"
                                                >
                                                    <div className="col-span-7 flex min-w-0 items-center gap-2.5 sm:col-span-5">
                                                        <span
                                                            data-numeric
                                                            className="w-5 shrink-0 font-mono text-[11.5px] text-muted-foreground tabular-nums"
                                                        >
                                                            0{idx + 1}
                                                        </span>
                                                        <span
                                                            title={
                                                                row.kecamatan
                                                            }
                                                            className="truncate text-[13.5px] font-medium text-foreground"
                                                        >
                                                            Kec. {row.kecamatan}
                                                        </span>
                                                    </div>

                                                    <div className="hidden sm:col-span-4 sm:block">
                                                        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                                            <div
                                                                className="h-full rounded-full bg-[var(--viz-1)]"
                                                                style={{
                                                                    width: `${widthPct}%`,
                                                                }}
                                                                aria-hidden
                                                            />
                                                        </div>
                                                    </div>

                                                    <div
                                                        data-numeric
                                                        className="col-span-5 text-right font-mono text-[13px] text-foreground tabular-nums sm:col-span-3"
                                                    >
                                                        {formatNumber(
                                                            row.count,
                                                        )}{' '}
                                                        <span className="text-[11.5px] text-muted-foreground">
                                                            ({sharePct}%)
                                                        </span>
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </>
                            )}
                        </div>
                    </div>

                    <div
                        id="indeks-abj"
                        className="min-w-0 scroll-mt-20 lg:col-span-5"
                    >
                        <h3 className="text-[20px] leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-[22px]">
                            Angka Bebas Jentik (ABJ)
                        </h3>
                        <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">
                            Standar baku mutu Kemenkes RI menetapkan ABJ minimal{' '}
                            <span className="font-mono font-semibold text-foreground tabular-nums">
                                95%
                            </span>{' '}
                            untuk menekan penularan lokal.
                        </p>

                        <div className="mt-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono text-[11.5px] text-muted-foreground">
                                    {abj?.periodLabel || 'Periode aktif'}
                                </span>
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium',
                                        abjMeta.badgeCls,
                                    )}
                                >
                                    {abjMeta.label}
                                </span>
                            </div>

                            <p
                                data-numeric
                                className="mt-4 font-mono text-[42px] leading-none font-semibold tracking-[-0.03em] text-foreground tabular-nums"
                            >
                                {abjPct !== null
                                    ? `${abjPct.toFixed(1)}%`
                                    : '—'}
                            </p>

                            <div className="mt-4">
                                <div className="relative h-3 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                    <div
                                        className={cn(
                                            'h-full rounded-full',
                                            abjMeta.barCls,
                                        )}
                                        style={{
                                            width:
                                                abjPct !== null
                                                    ? `${Math.min(100, Math.max(0, abjPct))}%`
                                                    : '0%',
                                        }}
                                        aria-hidden
                                    />
                                    <span
                                        aria-hidden
                                        title="Target nasional 95%"
                                        className="absolute inset-y-0 left-[95%] w-0.5 bg-foreground/75"
                                    />
                                </div>
                                <div className="mt-1.5 flex justify-between font-mono text-[11px] text-muted-foreground tabular-nums">
                                    <span>0%</span>
                                    <span>Target 95%</span>
                                    <span>100%</span>
                                </div>
                            </div>

                            <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-[var(--rule)] pt-4">
                                <div>
                                    <dt className="text-[12px] text-muted-foreground">
                                        Kelurahan terlapor
                                    </dt>
                                    <dd
                                        data-numeric
                                        className="mt-1 font-mono text-[18px] font-semibold text-foreground tabular-nums"
                                    >
                                        {formatNumber(
                                            abj?.kelurahanReported ?? 0,
                                        )}
                                        <span className="text-[13px] font-normal text-muted-foreground">
                                            {' '}
                                            /{' '}
                                            {formatNumber(
                                                abj?.kelurahanTotal ?? 0,
                                            )}
                                        </span>
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-[12px] text-muted-foreground">
                                        Rumah diperiksa
                                    </dt>
                                    <dd
                                        data-numeric
                                        className="mt-1 font-mono text-[18px] font-semibold text-foreground tabular-nums"
                                    >
                                        {formatNumber(
                                            abj?.housesInspected ?? 0,
                                        )}
                                    </dd>
                                </div>
                            </dl>
                        </div>
                    </div>
                </div>

                {/* Band 2: Rabies Center Directory (7-col) + GHPR Summary (5-col) — visible without hidden tab */}
                <div
                    id="direktori-rabies"
                    className="mt-12 grid scroll-mt-20 grid-cols-1 gap-8 border-t border-[var(--border)] pt-12 lg:grid-cols-12 lg:gap-10"
                >
                    <div className="min-w-0 lg:col-span-7">
                        <h3 className="text-[20px] leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-[22px]">
                            Jejaring Rabies Center aktif
                        </h3>
                        <p className="mt-1.5 text-[13.5px] text-muted-foreground">
                            Fasilitas kesehatan rujukan layanan vaksinasi VAR
                            dan serum SAR di wilayah kota.
                        </p>

                        <div className="mt-4 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]">
                            {ghpr.rabiesCenters.length === 0 ? (
                                <div className="space-y-1.5 px-5 py-8 text-center">
                                    <p className="text-[13.5px] font-medium text-foreground">
                                        Belum ada faskes Rabies Center yang
                                        ditandai aktif.
                                    </p>
                                    <p className="mx-auto max-w-[44ch] text-[12.5px] text-muted-foreground">
                                        Bila terjadi gigitan HPR, segera cuci
                                        luka 15 menit dengan sabun dan kunjungi
                                        Puskesmas atau IGD RSUD terdekat.
                                    </p>
                                </div>
                            ) : (
                                <ul className="divide-y divide-[var(--rule)]">
                                    {ghpr.rabiesCenters.map((rc) => {
                                        const typeLabel =
                                            rc.type === 'RUMAH_SAKIT'
                                                ? 'Rumah Sakit'
                                                : rc.type === 'PUSKESMAS'
                                                  ? 'Puskesmas'
                                                  : rc.type;
                                        return (
                                            <li
                                                key={rc.id}
                                                className="flex flex-col justify-between gap-2.5 px-5 py-3.5 sm:flex-row sm:items-center"
                                            >
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <Building2
                                                            className="size-3.5 shrink-0 text-[var(--accent)]"
                                                            aria-hidden
                                                        />
                                                        <span className="truncate text-[13.5px] font-semibold text-foreground">
                                                            {rc.name}
                                                        </span>
                                                        <span className="rounded-full border border-[var(--border)] bg-[var(--ground)] px-2 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground">
                                                            {typeLabel}
                                                        </span>
                                                    </div>
                                                    {rc.address ||
                                                    rc.district ? (
                                                        <p className="mt-1 flex items-start gap-1.5 text-[12.5px] text-muted-foreground">
                                                            <MapPin
                                                                className="mt-0.5 size-3.5 shrink-0"
                                                                aria-hidden
                                                            />
                                                            <span className="line-clamp-2">
                                                                {rc.address ||
                                                                    `Kec. ${rc.district}`}
                                                            </span>
                                                        </p>
                                                    ) : null}
                                                </div>
                                                {rc.phoneNumber ? (
                                                    <a
                                                        href={sanitizeTelHref(
                                                            rc.phoneNumber,
                                                        )}
                                                        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] px-2.5 font-mono text-[12px] font-medium text-foreground transition-colors hover:bg-[var(--raised)]"
                                                    >
                                                        <PhoneCall
                                                            className="size-3 text-[var(--accent)]"
                                                            aria-hidden
                                                        />
                                                        {rc.phoneNumber}
                                                    </a>
                                                ) : null}
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    </div>

                    <div className="min-w-0 lg:col-span-5">
                        <h3 className="text-[20px] leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-[22px]">
                            GHPR per kecamatan &amp; VAR/SAR
                        </h3>
                        <p className="mt-1.5 text-[13.5px] text-muted-foreground">
                            Distribusi laporan gigitan Hewan Penular Rabies dan
                            cakupan tatalaksana vaksinasi.
                        </p>

                        <div className="mt-4 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]">
                            <div className="p-5">
                                {ghprTopKecamatan.length === 0 ? (
                                    <p className="py-5 text-center text-[13px] text-muted-foreground">
                                        Belum ada laporan kasus GHPR tercatat.
                                    </p>
                                ) : (
                                    <ul className="space-y-3">
                                        {ghprTopKecamatan.map((row, idx) => {
                                            const widthPct = Math.max(
                                                4,
                                                Math.round(
                                                    (row.count /
                                                        maxGhprKecCount) *
                                                        100,
                                                ),
                                            );
                                            const sharePct = Math.round(
                                                (row.count /
                                                    totalGhprTopCount) *
                                                    100,
                                            );
                                            return (
                                                <li
                                                    key={row.kecamatan}
                                                    className="min-w-0"
                                                >
                                                    <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
                                                        <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                                                            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                                                0{idx + 1}
                                                            </span>
                                                            <span className="truncate">
                                                                Kec.{' '}
                                                                {row.kecamatan}
                                                            </span>
                                                        </span>
                                                        <span
                                                            data-numeric
                                                            className="shrink-0 font-mono text-[12.5px] text-foreground tabular-nums"
                                                        >
                                                            {formatNumber(
                                                                row.count,
                                                            )}{' '}
                                                            <span className="text-[11px] text-muted-foreground">
                                                                ({sharePct}%)
                                                            </span>
                                                        </span>
                                                    </div>
                                                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                                        <div
                                                            className="h-full rounded-full bg-[var(--viz-4)]"
                                                            style={{
                                                                width: `${widthPct}%`,
                                                            }}
                                                            aria-hidden
                                                        />
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </div>

                            <dl className="grid grid-cols-3 divide-x divide-[var(--border)] border-t border-[var(--border)] bg-[var(--ground)]/65">
                                <div className="px-4 py-3">
                                    <dt className="text-[11px] text-muted-foreground">
                                        Vaksin VAR
                                    </dt>
                                    <dd
                                        data-numeric
                                        className="mt-0.5 font-mono text-[16px] font-semibold text-foreground tabular-nums"
                                    >
                                        {formatNumber(ghpr.varGivenCount)}
                                    </dd>
                                </div>
                                <div className="px-4 py-3">
                                    <dt className="text-[11px] text-muted-foreground">
                                        Serum SAR
                                    </dt>
                                    <dd
                                        data-numeric
                                        className="mt-0.5 font-mono text-[16px] font-semibold text-foreground tabular-nums"
                                    >
                                        {formatNumber(ghpr.sarGivenCount)}
                                    </dd>
                                </div>
                                <div className="px-4 py-3">
                                    <dt className="text-[11px] text-muted-foreground">
                                        Observasi / Tuntas
                                    </dt>
                                    <dd
                                        data-numeric
                                        className="mt-0.5 font-mono text-[16px] font-semibold text-foreground tabular-nums"
                                    >
                                        {formatNumber(
                                            ghpr.observingOrCompleted,
                                        )}
                                    </dd>
                                </div>
                            </dl>
                        </div>
                    </div>
                </div>

                {/* Band 3: Leptospirosis (6-col) + PAGHBTB (6-col) */}
                <div className="mt-12 grid grid-cols-1 gap-8 border-t border-[var(--border)] pt-12 lg:grid-cols-12 lg:gap-10">
                    {/* Left: Leptospirosis */}
                    <div
                        id="ringkasan-lepto"
                        className="min-w-0 scroll-mt-20 lg:col-span-6"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h3 className="text-[20px] leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-[22px]">
                                    Leptospirosis &amp; penyelidikan
                                    epidemiologi
                                </h3>
                                <p className="mt-1 text-[13.5px] text-muted-foreground">
                                    Klasifikasi kasus suspek hingga konfirmasi
                                    serta capaian PE lapangan.
                                </p>
                            </div>

                            {lepto.klbAlertCount > 0 ? (
                                <span className="inline-flex items-center rounded-full border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-2.5 py-0.5 font-mono text-[11.5px] font-medium text-[var(--pill-negative-ink)] tabular-nums">
                                    {formatNumber(lepto.klbAlertCount)} sinyal
                                    KLB
                                </span>
                            ) : null}
                        </div>

                        <div className="mt-4 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]">
                            <div className="p-5">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                                        <span
                                            aria-hidden
                                            className="size-2 rounded-full bg-[var(--viz-3)]"
                                        />
                                        Suspek:{' '}
                                        <span
                                            data-numeric
                                            className="font-mono font-semibold tabular-nums"
                                        >
                                            {formatNumber(lepto.suspekCount)}
                                        </span>
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                                        <span
                                            aria-hidden
                                            className="size-2 rounded-full bg-[var(--accent)]"
                                        />
                                        Probable / Konf.:{' '}
                                        <span
                                            data-numeric
                                            className="font-mono font-semibold tabular-nums"
                                        >
                                            {formatNumber(
                                                lepto.probableConfirmedCount,
                                            )}
                                        </span>
                                    </span>
                                </div>

                                <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                    {totalLeptoClass > 0 ? (
                                        <>
                                            <div
                                                className="h-full bg-[var(--viz-3)]"
                                                style={{
                                                    width: `${suspekPct}%`,
                                                }}
                                                aria-hidden
                                            />
                                            <div
                                                className="h-full bg-[var(--accent)]"
                                                style={{
                                                    width: `${probConfPct}%`,
                                                }}
                                                aria-hidden
                                            />
                                        </>
                                    ) : null}
                                </div>

                                {leptoTopKecamatan.length === 0 ? (
                                    <p className="mt-5 border-t border-[var(--rule)] pt-5 text-center text-[13px] text-muted-foreground">
                                        Belum ada laporan kasus Leptospirosis
                                        tercatat pada periode berjalan.
                                    </p>
                                ) : (
                                    <ul className="mt-5 space-y-3 border-t border-[var(--rule)] pt-4">
                                        {leptoTopKecamatan.map((row, idx) => {
                                            const widthPct = Math.max(
                                                4,
                                                Math.round(
                                                    (row.count /
                                                        maxLeptoKecCount) *
                                                        100,
                                                ),
                                            );
                                            return (
                                                <li
                                                    key={row.kecamatan}
                                                    className="min-w-0"
                                                >
                                                    <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
                                                        <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                                                            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                                                0{idx + 1}
                                                            </span>
                                                            <span className="truncate">
                                                                Kec.{' '}
                                                                {row.kecamatan}
                                                            </span>
                                                        </span>
                                                        <span
                                                            data-numeric
                                                            className="shrink-0 font-mono text-[12.5px] text-foreground tabular-nums"
                                                        >
                                                            {formatNumber(
                                                                row.count,
                                                            )}
                                                        </span>
                                                    </div>
                                                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                                        <div
                                                            className="h-full rounded-full bg-[var(--viz-3)]"
                                                            style={{
                                                                width: `${widthPct}%`,
                                                            }}
                                                            aria-hidden
                                                        />
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </div>

                            <dl className="grid grid-cols-3 divide-x divide-[var(--border)] border-t border-[var(--border)] bg-[var(--ground)]/65">
                                <div className="px-4 py-3">
                                    <dt className="text-[11px] text-muted-foreground">
                                        Bulan ini
                                    </dt>
                                    <dd
                                        data-numeric
                                        className="mt-0.5 font-mono text-[16px] font-semibold text-foreground tabular-nums"
                                    >
                                        {formatNumber(lepto.totalThisMonth)}
                                    </dd>
                                </div>
                                <div className="px-4 py-3">
                                    <dt className="text-[11px] text-muted-foreground">
                                        PE Selesai
                                    </dt>
                                    <dd
                                        data-numeric
                                        className="mt-0.5 font-mono text-[16px] font-semibold text-foreground tabular-nums"
                                    >
                                        {formatNumber(lepto.peCompletedCount)}
                                    </dd>
                                </div>
                                <div className="px-4 py-3">
                                    <dt className="text-[11px] text-muted-foreground">
                                        Probable / Konf.
                                    </dt>
                                    <dd
                                        data-numeric
                                        className="mt-0.5 font-mono text-[16px] font-semibold text-foreground tabular-nums"
                                    >
                                        {formatNumber(
                                            lepto.probableConfirmedCount,
                                        )}
                                    </dd>
                                </div>
                            </dl>
                        </div>
                    </div>

                    {/* Right: PAGHBTB */}
                    <div
                        id="ringkasan-paghbtb"
                        className="min-w-0 scroll-mt-20 lg:col-span-6"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h3 className="text-[20px] leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-[22px]">
                                    PAGHBTB &amp; pemberian antivenom
                                </h3>
                                <p className="mt-1 text-[13.5px] text-muted-foreground">
                                    Pajanan hewan berbisa, tumbuhan atau jamur
                                    beracun, serta antivenom IGD.
                                </p>
                            </div>

                            {paghbtb.severeCount > 0 ? (
                                <span className="inline-flex items-center rounded-full border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-2.5 py-0.5 font-mono text-[11.5px] font-medium text-[var(--pill-negative-ink)] tabular-nums">
                                    {formatNumber(paghbtb.severeCount)} kasus
                                    berat
                                </span>
                            ) : null}
                        </div>

                        <div className="mt-4 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]">
                            <div className="p-5">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                                        <span
                                            aria-hidden
                                            className="size-2 rounded-full bg-[#7c3aed] dark:bg-[#a78bfa]"
                                        />
                                        Hewan Berbisa:{' '}
                                        <span
                                            data-numeric
                                            className="font-mono font-semibold tabular-nums"
                                        >
                                            {formatNumber(
                                                paghbtb.hewanBerbisaCount,
                                            )}
                                        </span>
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                                        <span
                                            aria-hidden
                                            className="size-2 rounded-full bg-[var(--viz-3)]"
                                        />
                                        Tumbuhan / Jamur:{' '}
                                        <span
                                            data-numeric
                                            className="font-mono font-semibold tabular-nums"
                                        >
                                            {formatNumber(
                                                paghbtb.tumbuhanBeracunCount,
                                            )}
                                        </span>
                                    </span>
                                </div>

                                <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                    {totalAgentCases > 0 ? (
                                        <>
                                            <div
                                                className="h-full bg-[#7c3aed] dark:bg-[#a78bfa]"
                                                style={{
                                                    width: `${hewanPct}%`,
                                                }}
                                                aria-hidden
                                            />
                                            <div
                                                className="h-full bg-[var(--viz-3)]"
                                                style={{
                                                    width: `${tumbuhanPct}%`,
                                                }}
                                                aria-hidden
                                            />
                                        </>
                                    ) : null}
                                </div>

                                {paghbtbTopKecamatan.length === 0 ? (
                                    <p className="mt-5 border-t border-[var(--rule)] pt-5 text-center text-[13px] text-muted-foreground">
                                        Belum ada laporan kasus PAGHBTB tercatat
                                        pada periode berjalan.
                                    </p>
                                ) : (
                                    <ul className="mt-5 space-y-3 border-t border-[var(--rule)] pt-4">
                                        {paghbtbTopKecamatan.map((row, idx) => {
                                            const widthPct = Math.max(
                                                4,
                                                Math.round(
                                                    (row.count /
                                                        maxPaghbtbKecCount) *
                                                        100,
                                                ),
                                            );
                                            return (
                                                <li
                                                    key={row.kecamatan}
                                                    className="min-w-0"
                                                >
                                                    <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
                                                        <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                                                            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                                                0{idx + 1}
                                                            </span>
                                                            <span className="truncate">
                                                                Kec.{' '}
                                                                {row.kecamatan}
                                                            </span>
                                                        </span>
                                                        <span
                                                            data-numeric
                                                            className="shrink-0 font-mono text-[12.5px] text-foreground tabular-nums"
                                                        >
                                                            {formatNumber(
                                                                row.count,
                                                            )}
                                                        </span>
                                                    </div>
                                                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                                        <div
                                                            className="h-full rounded-full bg-[#7c3aed] dark:bg-[#a78bfa]"
                                                            style={{
                                                                width: `${widthPct}%`,
                                                            }}
                                                            aria-hidden
                                                        />
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </div>

                            <dl className="grid grid-cols-3 divide-x divide-[var(--border)] border-t border-[var(--border)] bg-[var(--ground)]/65">
                                <div className="px-4 py-3">
                                    <dt className="text-[11px] text-muted-foreground">
                                        Bulan ini
                                    </dt>
                                    <dd
                                        data-numeric
                                        className="mt-0.5 font-mono text-[16px] font-semibold text-foreground tabular-nums"
                                    >
                                        {formatNumber(paghbtb.totalThisMonth)}
                                    </dd>
                                </div>
                                <div className="px-4 py-3">
                                    <dt className="text-[11px] text-muted-foreground">
                                        Antivenom
                                    </dt>
                                    <dd
                                        data-numeric
                                        className="mt-0.5 font-mono text-[16px] font-semibold text-foreground tabular-nums"
                                    >
                                        {formatNumber(
                                            paghbtb.antivenomGivenCount,
                                        )}
                                    </dd>
                                </div>
                                <div className="px-4 py-3">
                                    <dt className="text-[11px] text-muted-foreground">
                                        Kasus berat
                                    </dt>
                                    <dd
                                        data-numeric
                                        className="mt-0.5 font-mono text-[16px] font-semibold text-foreground tabular-nums"
                                    >
                                        {formatNumber(paghbtb.severeCount)}
                                    </dd>
                                </div>
                            </dl>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
