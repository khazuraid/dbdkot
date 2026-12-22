import {
    ClipboardCheck,
    Droplets,
    FileSpreadsheet,
    ShieldAlert,
    Skull,
} from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Dash, DataTable } from '@/components/shell/data-table';
import {
    Empty,
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Stat, StatRow } from '@/components/shell/stat';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import {
    listAvailableLeptoYears,
    listLeptoRegisterRows,
} from '@/lib/domain/lepto';
import {
    currentYearWib,
    LEPTO_CASE_CLASS_LABEL,
    LEPTO_CASE_CLASS_TONE,
    LEPTO_OUTCOME_LABEL,
    LEPTO_OUTCOME_TONE,
    leptoStatusLabel,
    leptoStatusTone,
} from '@/lib/domain/lepto-labels';
import {
    buildLeptoRekap,
    type LeptoRekapGroup,
} from '@/lib/domain/lepto-rekap';
import { formatDate, formatNumber } from '@/lib/format';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { cn } from '@/lib/utils';

export const instant = false;

function pct(part: number, total: number): number {
    if (total <= 0) return 0;
    return Math.round((part / total) * 100);
}

function MonthlyTrendChart({
    months,
    year,
}: {
    months: Array<{ month: number; label: string; total: number }>;
    year: number;
}) {
    const maxVal = Math.max(1, ...months.map((m) => m.total));
    const niceMax = Math.max(4, Math.ceil(maxVal / 4) * 4);
    const width = 640;
    const height = 220;
    const padLeft = 36;
    const padRight = 12;
    const padTop = 24;
    const padBottom = 30;
    const chartW = width - padLeft - padRight;
    const chartH = height - padTop - padBottom;
    const stepX = chartW / 12;
    const barW = Math.min(28, stepX * 0.58);
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(niceMax * t));

    return (
        <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-auto w-full"
            role="img"
            aria-label={`Grafik tren kasus Leptospirosis bulanan tahun ${year}`}
        >
            {ticks.map((tick) => {
                const y = padTop + chartH - (tick / niceMax) * chartH;
                return (
                    <g key={tick}>
                        <line
                            x1={padLeft}
                            x2={width - padRight}
                            y1={y}
                            y2={y}
                            stroke="var(--border)"
                            strokeDasharray={tick === 0 ? undefined : '3 3'}
                            strokeWidth={1}
                        />
                        <text
                            x={padLeft - 8}
                            y={y + 3.5}
                            textAnchor="end"
                            fill="var(--faint)"
                            fontSize={10}
                            className="font-mono tabular-nums"
                        >
                            {tick}
                        </text>
                    </g>
                );
            })}

            {months.map((m, idx) => {
                const cx = padLeft + stepX * idx + stepX / 2;
                const x = cx - barW / 2;
                const barH =
                    m.total > 0 ? Math.max(6, (m.total / niceMax) * chartH) : 3;
                const y = padTop + chartH - barH;
                return (
                    <g key={m.month}>
                        <title>{`${m.label} ${year}: ${m.total} kasus`}</title>
                        <rect
                            x={x}
                            y={y}
                            width={barW}
                            height={barH}
                            rx={m.total > 0 ? 4 : 1.5}
                            fill={
                                m.total > 0
                                    ? 'var(--accent)'
                                    : 'var(--raised)'
                            }
                        />
                        {m.total > 0 && (
                            <text
                                x={cx}
                                y={y - 6}
                                textAnchor="middle"
                                fill="var(--text)"
                                fontSize={10.5}
                                fontWeight={600}
                                className="font-mono tabular-nums"
                            >
                                {m.total}
                            </text>
                        )}
                        <text
                            x={cx}
                            y={height - 10}
                            textAnchor="middle"
                            fill="var(--muted)"
                            fontSize={10.5}
                        >
                            {m.label}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

function CompositionBar({
    title,
    total,
    segments,
}: {
    title: string;
    total: number;
    segments: Array<{ label: string; value: number; colorClass: string }>;
}) {
    return (
        <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[12px]">
                <span className="font-semibold text-foreground">{title}</span>
                <span className="font-mono text-muted-foreground tabular-nums">
                    {formatNumber(total)} kasus
                </span>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                {total > 0 &&
                    segments.map((s) =>
                        s.value > 0 ? (
                            <div
                                key={s.label}
                                className={cn('h-full transition-all', s.colorClass)}
                                style={{
                                    width: `${(s.value / total) * 100}%`,
                                }}
                                title={`${s.label}: ${s.value}`}
                            />
                        ) : null,
                    )}
            </div>
            <ul className="space-y-1.5">
                {segments.map((s) => (
                    <li
                        key={s.label}
                        className="flex items-center justify-between text-[12.5px]"
                    >
                        <span className="flex items-center gap-2 text-muted-foreground">
                            <span
                                className={cn(
                                    'size-2 shrink-0 rounded-full',
                                    s.colorClass,
                                )}
                                aria-hidden
                            />
                            {s.label}
                        </span>
                        <span className="font-mono font-medium text-foreground tabular-nums">
                            {formatNumber(s.value)}{' '}
                            <span className="text-[11px] font-normal text-muted-foreground">
                                ({pct(s.value, total)}%)
                            </span>
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

function GroupTable({
    title,
    groups,
    firstHeader,
}: {
    title: string;
    groups: LeptoRekapGroup[];
    firstHeader: string;
}) {
    const totals = groups.reduce(
        (acc, g) => ({
            total: acc.total + g.total,
            suspect: acc.suspect + g.suspect,
            probable: acc.probable + g.probable,
            confirmed: acc.confirmed + g.confirmed,
            died: acc.died + g.died,
            peDone: acc.peDone + g.peDone,
        }),
        {
            total: 0,
            suspect: 0,
            probable: 0,
            confirmed: 0,
            died: 0,
            peDone: 0,
        },
    );

    return (
        <Panel title={title} aside={`${formatNumber(groups.length)} entri`}>
            {groups.length === 0 ? (
                <p className="px-4 py-8 text-center text-[12.5px] text-muted-foreground">
                    Belum ada data pada periode ini.
                </p>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[540px] text-[12.5px]">
                        <thead className="border-b border-[var(--border)] bg-[var(--raised)]/60 text-left text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                            <tr>
                                <th className="px-4 py-2.5">{firstHeader}</th>
                                <th className="px-3 py-2.5 text-right">
                                    Total
                                </th>
                                <th className="px-3 py-2.5 text-right">
                                    Suspek
                                </th>
                                <th className="px-3 py-2.5 text-right">
                                    Probable
                                </th>
                                <th className="px-3 py-2.5 text-right">
                                    Konfirmasi
                                </th>
                                <th className="px-3 py-2.5 text-right">
                                    Meninggal
                                </th>
                                <th className="px-4 py-2.5 text-right">
                                    PE Selesai
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--rule)]">
                            {groups.map((g) => (
                                <tr
                                    key={g.key}
                                    className="transition-colors hover:bg-[var(--raised)]/35"
                                >
                                    <td className="px-4 py-2.5 font-medium text-foreground">
                                        {g.key}
                                    </td>
                                    <td className="px-3 py-2.5 text-right font-mono font-medium tabular-nums">
                                        {formatNumber(g.total)}
                                    </td>
                                    <td className="px-3 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                                        {formatNumber(g.suspect)}
                                    </td>
                                    <td className="px-3 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                                        {formatNumber(g.probable)}
                                    </td>
                                    <td className="px-3 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                                        {formatNumber(g.confirmed)}
                                    </td>
                                    <td
                                        className={cn(
                                            'px-3 py-2.5 text-right font-mono tabular-nums',
                                            g.died > 0
                                                ? 'font-semibold text-[var(--negative)]'
                                                : 'text-muted-foreground',
                                        )}
                                    >
                                        {formatNumber(g.died)}
                                    </td>
                                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                        <span className="text-foreground">
                                            {formatNumber(g.peDone)}
                                        </span>
                                        <span className="text-[11px] text-muted-foreground">
                                            /{formatNumber(g.total)}
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="border-t border-[var(--border)] bg-[var(--raised)]/45 font-semibold">
                            <tr>
                                <td className="px-4 py-2.5">Total</td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                    {formatNumber(totals.total)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                    {formatNumber(totals.suspect)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                    {formatNumber(totals.probable)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                    {formatNumber(totals.confirmed)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                    {formatNumber(totals.died)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                    {formatNumber(totals.peDone)}/
                                    {formatNumber(totals.total)}
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            )}
        </Panel>
    );
}

export default async function LeptoRekapPage({
    searchParams,
}: {
    searchParams: Promise<{ year?: string }>;
}) {
    const actor = await requireProgram('LEPTO');
    if (!actorHasPermission(actor, 'rekap:view')) {
        redirect('/lepto?error=unauthorized');
    }
    const sp = await searchParams;
    const canExport =
        actorHasPermission(actor, 'lepto:export') ||
        actorHasPermission(actor, 'rekap:export');

    const years = await listAvailableLeptoYears(actor);
    const currentYear = currentYearWib();
    const parsedYear = sp.year ? Number(sp.year) : NaN;
    const activeYear =
        Number.isInteger(parsedYear) && years.includes(parsedYear)
            ? parsedYear
            : (years[0] ?? currentYear);

    const rows = await listLeptoRegisterRows(actor, { year: activeYear });
    const rekap = buildLeptoRekap(rows, { year: activeYear });
    const tableRows = rows.slice(0, 300);

    const confirmPct = pct(rekap.confirmed, rekap.total);
    const pePct = pct(rekap.peDone, rekap.total);
    const cfrPct = pct(rekap.died, rekap.total);

    const outcomeCounts = {
        sembuh: rows.filter((r) => r.outcome === 'SEMBUH').length,
        dirawat: rows.filter((r) => r.outcome === 'MASIH_DIRAWAT').length,
        meninggal: rows.filter((r) => r.outcome === 'MENINGGAL').length,
    };

    const yearOptions = years.length > 0 ? years : [currentYear];

    return (
        <PageBody>
            <PageHeader
                title="Rekap Surveilans Leptospirosis"
                context={`Tahun onset ${activeYear} · ${formatNumber(rekap.total)} kasus tercatat`}
                aside={
                    <div className="flex flex-wrap items-center gap-2">
                        <div
                            role="navigation"
                            aria-label="Pilih tahun onset"
                            className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5"
                        >
                            {yearOptions.map((y) => {
                                const active = y === activeYear;
                                return (
                                    <Link
                                        key={y}
                                        href={`/lepto/rekap?year=${y}`}
                                        aria-current={
                                            active ? 'page' : undefined
                                        }
                                        className={cn(
                                            'inline-flex h-7 items-center rounded-[calc(var(--radius-control)-2px)] px-2.5 font-mono text-[12px] font-medium tabular-nums transition-colors',
                                            active
                                                ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        {y}
                                    </Link>
                                );
                            })}
                        </div>
                        {canExport && (
                            <Button asChild size="sm">
                                <a href="/api/export/lepto/excel">
                                    <FileSpreadsheet
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Unduh Excel
                                </a>
                            </Button>
                        )}
                    </div>
                }
            />

            <PageContent className="space-y-5">
                <StatRow className="grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Total Kasus"
                        value={rekap.total}
                        icon={Droplets}
                        hint={`Suspek ${rekap.suspect} · Probable ${rekap.probable} · Konfirmasi ${rekap.confirmed}`}
                    />
                    <Stat
                        label="Kasus Konfirmasi"
                        value={rekap.confirmed}
                        icon={ShieldAlert}
                        signal={rekap.confirmed > 0 ? 'warn' : 'neutral'}
                        hint={`${confirmPct}% dari total kasus`}
                    />
                    <Stat
                        label="Cakupan PE"
                        value={`${pePct}%`}
                        icon={ClipboardCheck}
                        signal={
                            rekap.total === 0
                                ? 'neutral'
                                : rekap.pePending === 0
                                  ? 'good'
                                  : 'warn'
                        }
                        hint={`${rekap.peDone} dari ${rekap.total} kasus selesai PE`}
                    />
                    <Stat
                        label="Case Fatality Rate"
                        value={`${cfrPct}%`}
                        icon={Skull}
                        signal={rekap.died > 0 ? 'bad' : 'good'}
                        hint={`${rekap.died} meninggal tercatat`}
                    />
                </StatRow>

                <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
                    <Panel
                        title="Tren Kasus Bulanan"
                        aside={`Onset WIB · ${activeYear}`}
                    >
                        <div className="p-4">
                            <MonthlyTrendChart
                                months={rekap.byMonth}
                                year={activeYear}
                            />
                        </div>
                    </Panel>

                    <Panel
                        title="Komposisi Klasifikasi & Outcome"
                        aside={`Tahun ${activeYear}`}
                    >
                        <div className="space-y-5 p-4">
                            <CompositionBar
                                title="Klasifikasi Kasus"
                                total={rekap.total}
                                segments={[
                                    {
                                        label: 'Suspek',
                                        value: rekap.suspect,
                                        colorClass: 'bg-[var(--viz-4)]',
                                    },
                                    {
                                        label: 'Probable',
                                        value: rekap.probable,
                                        colorClass: 'bg-[var(--viz-1)]',
                                    },
                                    {
                                        label: 'Konfirmasi',
                                        value: rekap.confirmed,
                                        colorClass: 'bg-[var(--viz-2)]',
                                    },
                                ]}
                            />
                            <div className="border-t border-[var(--rule)] pt-4">
                                <CompositionBar
                                    title="Keadaan Penderita"
                                    total={rekap.total}
                                    segments={[
                                        {
                                            label: 'Sembuh',
                                            value: outcomeCounts.sembuh,
                                            colorClass: 'bg-[var(--positive)]',
                                        },
                                        {
                                            label: 'Masih Dirawat',
                                            value: outcomeCounts.dirawat,
                                            colorClass: 'bg-[var(--info)]',
                                        },
                                        {
                                            label: 'Meninggal',
                                            value: outcomeCounts.meninggal,
                                            colorClass: 'bg-[var(--negative)]',
                                        },
                                    ]}
                                />
                            </div>
                        </div>
                    </Panel>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                    <GroupTable
                        title="Rekap per Kecamatan / Kelurahan"
                        firstHeader="Kecamatan / Kelurahan"
                        groups={rekap.byWilayah}
                    />
                    <GroupTable
                        title="Rekap per Sumber Laporan / Faskes"
                        firstHeader="Sumber / Faskes"
                        groups={rekap.bySource}
                    />
                </div>

                <Panel
                    title="Register Kasus Leptospirosis"
                    aside={`${formatNumber(rekap.total)} kasus`}
                >
                    {tableRows.length === 0 ? (
                        <div className="p-6">
                            <Empty>
                                Belum ada kasus Leptospirosis pada tahun{' '}
                                {activeYear}.
                            </Empty>
                        </div>
                    ) : (
                        <DataTable
                            rows={tableRows}
                            minWidth={980}
                            empty="Belum ada kasus."
                            caption="Register kasus Leptospirosis"
                            columns={[
                                {
                                    key: 'pasien',
                                    header: 'Pasien & No. Laporan',
                                    cell: (r) => (
                                        <div className="space-y-0.5">
                                            <Link
                                                href={`/lepto/${r.id}`}
                                                className="font-mono text-[12.5px] font-semibold text-[var(--accent)] underline-offset-4 hover:underline"
                                            >
                                                {r.reportNumber}
                                            </Link>
                                            <p className="text-[12.5px] font-medium">
                                                {r.patientName}
                                            </p>
                                            <p className="text-[11.5px] text-muted-foreground">
                                                {r.patientAge} th /{' '}
                                                {r.patientGender === 'L'
                                                    ? 'L'
                                                    : 'P'}
                                                {r.occupation
                                                    ? ` · ${r.occupation}`
                                                    : ''}
                                            </p>
                                        </div>
                                    ),
                                    sortBy: (r) => r.reportNumber,
                                },
                                {
                                    key: 'wilayah',
                                    header: 'Wilayah',
                                    cell: (r) => (
                                        <div className="space-y-0.5 text-[12.5px]">
                                            <p className="font-medium">
                                                {r.kelurahan ?? <Dash />}
                                            </p>
                                            <p className="text-[11.5px] text-muted-foreground">
                                                {r.kecamatan ?? '—'}
                                                {r.kota ? ` · ${r.kota}` : ''}
                                            </p>
                                        </div>
                                    ),
                                },
                                {
                                    key: 'onset',
                                    header: 'Onset / Faskes',
                                    cell: (r) => (
                                        <div className="space-y-0.5 text-[12.5px]">
                                            <p className="tabular-nums">
                                                {formatDate(r.onsetDate)}
                                            </p>
                                            <p className="text-[11.5px] text-muted-foreground">
                                                {r.assignedPuskesmasName ??
                                                    r.sourceFacilityName ??
                                                    '—'}
                                            </p>
                                        </div>
                                    ),
                                    sortBy: (r) => r.onsetDate.getTime(),
                                },
                                {
                                    key: 'klasifikasi',
                                    header: 'Klasifikasi',
                                    cell: (r) => (
                                        <StatusText
                                            tone={
                                                LEPTO_CASE_CLASS_TONE[
                                                    r.caseClass
                                                ]
                                            }
                                        >
                                            {
                                                LEPTO_CASE_CLASS_LABEL[
                                                    r.caseClass
                                                ]
                                            }
                                        </StatusText>
                                    ),
                                    sortBy: (r) => r.caseClass,
                                },
                                {
                                    key: 'outcome',
                                    header: 'Keadaan',
                                    cell: (r) => (
                                        <StatusText
                                            tone={LEPTO_OUTCOME_TONE[r.outcome]}
                                        >
                                            {LEPTO_OUTCOME_LABEL[r.outcome]}
                                        </StatusText>
                                    ),
                                    sortBy: (r) => r.outcome,
                                },
                                {
                                    key: 'status',
                                    header: 'Status & PE',
                                    cell: (r) => (
                                        <div className="flex flex-col items-start gap-1">
                                            <StatusText
                                                tone={leptoStatusTone(r.status)}
                                            >
                                                {leptoStatusLabel(r.status)}
                                            </StatusText>
                                            <span
                                                className={cn(
                                                    'inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium leading-none',
                                                    r.hasPe
                                                        ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                                        : 'border-[var(--border)] bg-[var(--raised)] text-muted-foreground',
                                                )}
                                            >
                                                {r.hasPe
                                                    ? 'PE Selesai'
                                                    : 'Belum PE'}
                                            </span>
                                        </div>
                                    ),
                                    sortBy: (r) => r.status,
                                },
                            ]}
                        />
                    )}
                </Panel>
            </PageContent>
        </PageBody>
    );
}
