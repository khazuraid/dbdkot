import { FileSpreadsheet } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LeptoModuleNav } from '@/components/lepto/lepto-module-nav';
import { DataTable } from '@/components/shell/data-table';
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
import { formatDate } from '@/lib/format';
import { actorHasPermission, requireProgram } from '@/lib/session';

export const instant = false;

function GroupTable({
    title,
    groups,
    firstHeader,
}: {
    title: string;
    groups: LeptoRekapGroup[];
    firstHeader: string;
}) {
    return (
        <Panel>
            <div className="border-b border-[var(--rule)] px-4 py-3 text-[13px] font-semibold">
                {title}
            </div>
            <div className="p-4">
                {groups.length === 0 ? (
                    <p className="text-[12.5px] text-muted-foreground">
                        Belum ada data pada periode ini.
                    </p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[560px] text-[12.5px]">
                            <thead>
                                <tr className="border-b border-[var(--rule)] text-left text-[11.5px] text-muted-foreground">
                                    <th className="py-2 pr-3 font-medium">
                                        {firstHeader}
                                    </th>
                                    <th className="py-2 pr-3 text-right font-medium">
                                        Total
                                    </th>
                                    <th className="py-2 pr-3 text-right font-medium">
                                        Suspek
                                    </th>
                                    <th className="py-2 pr-3 text-right font-medium">
                                        Probable
                                    </th>
                                    <th className="py-2 pr-3 text-right font-medium">
                                        Konfirmasi
                                    </th>
                                    <th className="py-2 pr-3 text-right font-medium">
                                        Meninggal
                                    </th>
                                    <th className="py-2 text-right font-medium">
                                        PE Selesai
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {groups.map((g) => (
                                    <tr
                                        key={g.key}
                                        className="border-b border-[var(--rule)]/60 last:border-0"
                                    >
                                        <td className="py-2 pr-3 font-medium">
                                            {g.key}
                                        </td>
                                        <td className="py-2 pr-3 text-right tabular-nums">
                                            {g.total}
                                        </td>
                                        <td className="py-2 pr-3 text-right tabular-nums">
                                            {g.suspect}
                                        </td>
                                        <td className="py-2 pr-3 text-right tabular-nums">
                                            {g.probable}
                                        </td>
                                        <td className="py-2 pr-3 text-right tabular-nums">
                                            {g.confirmed}
                                        </td>
                                        <td className="py-2 pr-3 text-right tabular-nums">
                                            {g.died}
                                        </td>
                                        <td className="py-2 text-right tabular-nums">
                                            {g.peDone}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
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
    const maxMonth = Math.max(1, ...rekap.byMonth.map((m) => m.total));
    const tableRows = rows
        .slice(0, 300)
        .map((r) => ({ ...r, id: r.reportNumber }));

    return (
        <PageBody>
            <PageHeader
                title="Rekap & Excel Leptospirosis"
                context="Rekapitulasi surveilans Leptospirosis per wilayah, klasifikasi & pekan episemi."
                aside={
                    canExport ? (
                        <Button asChild size="sm">
                            <a href="/api/export/lepto/excel">
                                <FileSpreadsheet
                                    className="size-3.5"
                                    aria-hidden
                                />
                                Unduh Excel
                            </a>
                        </Button>
                    ) : undefined
                }
            >
                <LeptoModuleNav active="rekap" role={actor.role} />
            </PageHeader>

            <PageContent>
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[12px] font-medium text-muted-foreground">
                        Tahun onset:
                    </span>
                    {years.length === 0 ? (
                        <span className="text-[12.5px]">{currentYear}</span>
                    ) : (
                        years.map((y) => (
                            <Link
                                key={y}
                                href={`/lepto/rekap?year=${y}`}
                                className={
                                    'rounded-full border px-3 py-1 text-[12px] font-medium transition-colors ' +
                                    (y === activeYear
                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                        : 'border-[var(--border)] text-muted-foreground hover:text-foreground')
                                }
                            >
                                {y}
                            </Link>
                        ))
                    )}
                </div>

                <StatRow>
                    <Stat label="Total Kasus" value={rekap.total} />
                    <Stat
                        label="Suspek / Probable / Konfirmasi"
                        value={`${rekap.suspect} / ${rekap.probable} / ${rekap.confirmed}`}
                    />
                    <Stat
                        label="Meninggal"
                        value={rekap.died}
                        signal={rekap.died > 0 ? 'bad' : 'neutral'}
                    />
                    <Stat
                        label="PE Selesai"
                        value={`${rekap.peDone} / ${rekap.total}`}
                        signal={rekap.pePending > 0 ? 'warn' : 'neutral'}
                    />
                </StatRow>

                <Panel>
                    <div className="border-b border-[var(--rule)] px-4 py-3 text-[13px] font-semibold">
                        Distribusi Kasus per Bulan (Onset, WIB) — {activeYear}
                    </div>
                    <div className="grid grid-cols-4 gap-3 p-4 sm:grid-cols-6 lg:grid-cols-12">
                        {rekap.byMonth.map((m) => (
                            <div key={m.month} className="space-y-1">
                                <div className="flex h-24 items-end rounded-[var(--radius-control)] bg-[var(--surface-muted)] p-1">
                                    <div
                                        className="w-full rounded-[4px] bg-[var(--accent)]"
                                        style={{
                                            height: `${Math.round((m.total / maxMonth) * 100)}%`,
                                            minHeight:
                                                m.total > 0 ? '6px' : '0px',
                                        }}
                                        title={`${m.label}: ${m.total} kasus`}
                                    />
                                </div>
                                <p className="text-center text-[11.5px] font-medium">
                                    {m.label}
                                </p>
                                <p className="text-center text-[11.5px] text-muted-foreground tabular-nums">
                                    {m.total}
                                </p>
                            </div>
                        ))}
                    </div>
                </Panel>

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

                {rekap.byOutcome.length > 0 && (
                    <Panel>
                        <div className="border-b border-[var(--rule)] px-4 py-3 text-[13px] font-semibold">
                            Keadaan Akhir Penderita — {activeYear}
                        </div>
                        <div className="flex flex-wrap gap-2 p-4">
                            {rekap.byOutcome.map((o) => (
                                <StatusText
                                    key={o.key}
                                    tone={
                                        LEPTO_OUTCOME_TONE[
                                            o.key as keyof typeof LEPTO_OUTCOME_TONE
                                        ] ?? 'neutral'
                                    }
                                >
                                    {o.label}: {o.total}
                                </StatusText>
                            ))}
                        </div>
                    </Panel>
                )}

                <Panel>
                    <div className="border-b border-[var(--rule)] px-4 py-3 text-[13px] font-semibold">
                        Daftar Register Kasus — {activeYear}
                        <span className="ml-2 font-normal text-muted-foreground">
                            {rekap.total} kasus
                        </span>
                    </div>
                    <div className="p-4">
                        {tableRows.length === 0 ? (
                            <Empty>
                                Belum ada kasus Leptospirosis pada tahun{' '}
                                {activeYear}.
                            </Empty>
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
                                                <p className="font-mono text-[12px] font-semibold">
                                                    {r.reportNumber}
                                                </p>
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
                                                <p>
                                                    {r.kecamatan ?? '—'} /{' '}
                                                    {r.kelurahan ?? '—'}
                                                </p>
                                                <p className="text-[11.5px] text-muted-foreground">
                                                    {r.kota ?? ''}
                                                </p>
                                            </div>
                                        ),
                                    },
                                    {
                                        key: 'onset',
                                        header: 'Onset / Dirawat',
                                        cell: (r) => (
                                            <div className="space-y-0.5 text-[12.5px]">
                                                <p>{formatDate(r.onsetDate)}</p>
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
                                                tone={
                                                    LEPTO_OUTCOME_TONE[
                                                        r.outcome
                                                    ]
                                                }
                                            >
                                                {LEPTO_OUTCOME_LABEL[r.outcome]}
                                            </StatusText>
                                        ),
                                        sortBy: (r) => r.outcome,
                                    },
                                    {
                                        key: 'status',
                                        header: 'Status / PE',
                                        cell: (r) => (
                                            <div className="space-y-0.5">
                                                <StatusText
                                                    tone={leptoStatusTone(
                                                        r.status,
                                                    )}
                                                >
                                                    {leptoStatusLabel(r.status)}
                                                </StatusText>
                                                <p className="text-[11.5px] text-muted-foreground">
                                                    PE:{' '}
                                                    {r.hasPe
                                                        ? 'Selesai'
                                                        : 'Belum'}
                                                </p>
                                            </div>
                                        ),
                                        sortBy: (r) => r.status,
                                    },
                                ]}
                            />
                        )}
                    </div>
                </Panel>
            </PageContent>
        </PageBody>
    );
}
