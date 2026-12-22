import {
    Droplets,
    FilePlus2,
    FileText,
    Search,
    Siren,
    Skull,
    Stethoscope,
} from 'lucide-react';
import Link from 'next/link';
import { LeptoModuleNav } from '@/components/lepto/lepto-module-nav';
import { AccessDeniedBanner } from '@/components/shell/access-denied-banner';
import { AutoFilterForm } from '@/components/shell/auto-filter-form';
import { DataTable } from '@/components/shell/data-table';
import {
    Empty,
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Pager, readPage } from '@/components/shell/pager-view';
import { Stat, StatRow } from '@/components/shell/stat';
import { StatusText } from '@/components/shell/status-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
} from '@/components/ui/input-group';
import type { StatusTone } from '@/lib/domain/account-labels';
import { getLeptoStats, listLeptoReports } from '@/lib/domain/lepto';
import {
    LEPTO_CASE_CLASS_LABEL,
    LEPTO_OUTCOME_LABEL,
    LEPTO_OUTCOME_TONE,
    LEPTO_STATUS_LABEL,
    LEPTO_STATUS_TONE,
    LEPTO_STATUSES,
    type LeptoReportStatus,
} from '@/lib/domain/lepto-labels';
import { formatDate, formatNumber } from '@/lib/format';
import { actorHasPermission, requireProgram } from '@/lib/session';

export const instant = false;

const SELECT_CLS =
    'h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';

type TabKey = 'all' | 'tindakan' | 'lintas_wilayah' | 'klb';

export default async function LeptoPage({
    searchParams,
}: {
    searchParams: Promise<{
        tab?: string;
        status?: string;
        caseClass?: string;
        q?: string;
        page?: string;
        error?: string;
    }>;
}) {
    const actor = await requireProgram('LEPTO');
    const sp = await searchParams;
    const isCity = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const canCreate = actorHasPermission(actor, 'lepto:create');

    const tab: TabKey =
        sp.tab === 'tindakan' || sp.tab === 'lintas_wilayah' || sp.tab === 'klb'
            ? sp.tab
            : 'all';

    const page = readPage(sp.page);
    const [{ rows, total }, stats] = await Promise.all([
        listLeptoReports(actor, {
            tab,
            status: sp.status,
            caseClass: sp.caseClass,
            search: sp.q,
            page,
            perPage: 25,
        }),
        getLeptoStats(actor),
    ]);

    const tabs: Array<{ key: TabKey; label: string; count?: number }> = [
        { key: 'all', label: 'Semua', count: stats.total },
        { key: 'tindakan', label: 'Perlu Tindakan', count: stats.needAction },
        ...(isCity
            ? [
                  {
                      key: 'lintas_wilayah' as const,
                      label: 'Lintas Wilayah',
                      count: stats.crossBorder,
                  },
              ]
            : []),
        { key: 'klb', label: 'KLB / Bencana', count: stats.klb },
    ];

    return (
        <PageBody>
            <PageHeader
                title="Surveilans Leptospirosis"
                context="Kasus tersangka Leptospirosis, PE di fasyankes & surat notifikasi Dinkes."
                aside={
                    <div className="flex flex-wrap items-center gap-2">
                        {actor.role !== 'RUMAH_SAKIT' && (
                            <Button asChild variant="outline" size="sm">
                                <Link href="/lepto/pe">
                                    <Search className="size-3.5" aria-hidden />
                                    PE Leptospirosis
                                </Link>
                            </Button>
                        )}
                        {canCreate && (
                            <Button asChild size="sm">
                                <Link href="/lepto/baru">
                                    <FilePlus2
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Lapor Lepto Baru
                                </Link>
                            </Button>
                        )}
                    </div>
                }
            >
                <LeptoModuleNav active="kasus" role={actor.role} />
            </PageHeader>

            <PageContent>
                <AccessDeniedBanner code={sp.error} />
                <StatRow className="grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Total Kasus"
                        value={stats.total}
                        icon={Droplets}
                        hint="Seluruh laporan tercatat"
                    />
                    <Stat
                        label="Perlu Tindakan"
                        value={stats.needAction}
                        icon={Stethoscope}
                        signal={stats.needAction > 0 ? 'warn' : 'neutral'}
                        hint="Menunggu tindak lanjut"
                    />
                    <Stat
                        label="KLB / Bencana"
                        value={stats.klb}
                        icon={Siren}
                        signal={stats.klb > 0 ? 'bad' : 'neutral'}
                        hint="Alert 24 jam aktif"
                    />
                    <Stat
                        label="Meninggal"
                        value={stats.died}
                        icon={Skull}
                        signal={stats.died > 0 ? 'bad' : 'neutral'}
                        hint="Outcome fatal tercatat"
                    />
                </StatRow>

                <Panel>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] px-4 py-3">
                        <p className="text-[13px] font-semibold">
                            Daftar Kasus Leptospirosis
                        </p>
                        <AutoFilterForm action="/lepto">
                            <input type="hidden" name="tab" value={tab} />
                            <InputGroup className="w-56">
                                <InputGroupAddon>
                                    <Search className="size-3.5" />
                                </InputGroupAddon>
                                <InputGroupInput
                                    name="q"
                                    defaultValue={sp.q ?? ''}
                                    placeholder="No. laporan / kelurahan"
                                />
                            </InputGroup>
                            <select
                                name="status"
                                defaultValue={sp.status ?? ''}
                                className={SELECT_CLS}
                                aria-label="Status"
                            >
                                <option value="">Semua status</option>
                                {LEPTO_STATUSES.map((s) => (
                                    <option key={s} value={s}>
                                        {LEPTO_STATUS_LABEL[s]}
                                    </option>
                                ))}
                            </select>
                            <select
                                name="caseClass"
                                defaultValue={sp.caseClass ?? ''}
                                className={SELECT_CLS}
                                aria-label="Klasifikasi"
                            >
                                <option value="">Semua klasifikasi</option>
                                {(
                                    [
                                        'SUSPEK',
                                        'PROBABLE',
                                        'KONFIRMASI',
                                    ] as const
                                ).map((c) => (
                                    <option key={c} value={c}>
                                        {LEPTO_CASE_CLASS_LABEL[c]}
                                    </option>
                                ))}
                            </select>
                            <Button type="submit" size="sm" variant="outline">
                                Terapkan
                            </Button>
                        </AutoFilterForm>
                    </div>
                    <div className="space-y-3 p-4">
                        <div className="mb-3 flex flex-wrap gap-1.5">
                            {tabs.map((t) => (
                                <Link
                                    key={t.key}
                                    href={`/lepto?tab=${t.key}`}
                                    className={
                                        'rounded-full border px-3 py-1 text-[12px] font-medium transition-colors ' +
                                        (tab === t.key
                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                            : 'border-[var(--border)] text-muted-foreground hover:text-foreground')
                                    }
                                >
                                    {t.label}
                                    {typeof t.count === 'number'
                                        ? ` · ${formatNumber(t.count)}`
                                        : ''}
                                </Link>
                            ))}
                        </div>

                        {total === 0 ? (
                            <Empty
                                action={
                                    canCreate
                                        ? {
                                              href: '/lepto/baru',
                                              label: 'Lapor Lepto Baru',
                                          }
                                        : undefined
                                }
                            >
                                Belum ada kasus Leptospirosis pada filter ini.
                            </Empty>
                        ) : (
                            <DataTable
                                rows={rows}
                                minWidth={920}
                                empty="Belum ada kasus Leptospirosis."
                                caption="Daftar kasus tersangka Leptospirosis (PE & surat notifikasi)"
                                columns={[
                                    {
                                        key: 'number',
                                        header: 'Pasien & No. Laporan',
                                        cell: (r) => (
                                            <div className="space-y-0.5">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <Link
                                                        href={`/lepto/${r.id}`}
                                                        className="font-mono text-[12.5px] font-semibold text-[var(--accent)] underline-offset-4 hover:underline"
                                                    >
                                                        {r.reportNumber}
                                                    </Link>
                                                    {r.isKlbAlert && (
                                                        <Badge
                                                            variant="destructive"
                                                            className="text-[10px]"
                                                        >
                                                            KLB
                                                        </Badge>
                                                    )}
                                                </div>
                                                <p className="text-[12.5px] font-medium text-foreground">
                                                    {r.patientName}{' '}
                                                    <span className="font-normal text-muted-foreground">
                                                        ({r.patientAge} th
                                                        {r.patientAgeMonths
                                                            ? ` ${r.patientAgeMonths} bl`
                                                            : ''}
                                                        ,{' '}
                                                        {r.patientGender === 'L'
                                                            ? 'L'
                                                            : 'P'}
                                                        )
                                                    </span>
                                                </p>
                                                <p className="text-[11.5px] text-muted-foreground">
                                                    {r.sourceFacilityName ??
                                                        r.institutionName ??
                                                        '—'}
                                                </p>
                                            </div>
                                        ),
                                        sortBy: (r) => r.reportNumber,
                                    },
                                    {
                                        key: 'wilayah',
                                        header: 'Wilayah',
                                        cell: (r) => (
                                            <div className="space-y-0.5">
                                                <p className="text-[12.5px]">
                                                    {r.kelurahan ?? '—'}
                                                </p>
                                                <p className="text-[11.5px] text-muted-foreground">
                                                    {r.kecamatan ?? ''}
                                                </p>
                                            </div>
                                        ),
                                        sortBy: (r) => r.kelurahan ?? '',
                                    },
                                    {
                                        key: 'onset',
                                        header: 'Mulai Sakit',
                                        cell: (r) => (
                                            <div className="space-y-0.5">
                                                <p className="text-[12.5px]">
                                                    {formatDate(r.onsetDate)}
                                                </p>
                                                {r.admissionDate && (
                                                    <p className="text-[11.5px] text-muted-foreground">
                                                        Masuk RS{' '}
                                                        {formatDate(
                                                            r.admissionDate,
                                                        )}
                                                    </p>
                                                )}
                                            </div>
                                        ),
                                        sortBy: (r) =>
                                            r.onsetDate.toISOString(),
                                    },
                                    {
                                        key: 'case',
                                        header: 'Klasifikasi',
                                        cell: (r) => (
                                            <div className="flex flex-col items-start gap-1">
                                                <Badge
                                                    variant={
                                                        r.caseClass ===
                                                        'KONFIRMASI'
                                                            ? 'destructive'
                                                            : 'secondary'
                                                    }
                                                    className="text-[10.5px]"
                                                >
                                                    {
                                                        LEPTO_CASE_CLASS_LABEL[
                                                            r.caseClass
                                                        ]
                                                    }
                                                </Badge>
                                            </div>
                                        ),
                                        sortBy: (r) => r.caseClass,
                                    },
                                    {
                                        key: 'outcome',
                                        header: 'Keadaan',
                                        cell: (r) => {
                                            const tone: StatusTone =
                                                LEPTO_OUTCOME_TONE[r.outcome];
                                            return (
                                                <StatusText tone={tone}>
                                                    {
                                                        LEPTO_OUTCOME_LABEL[
                                                            r.outcome
                                                        ]
                                                    }
                                                </StatusText>
                                            );
                                        },
                                        sortBy: (r) => r.outcome,
                                    },
                                    {
                                        key: 'status',
                                        header: 'Status',
                                        cell: (r) => (
                                            <div className="flex flex-col items-start gap-1">
                                                <StatusText
                                                    tone={
                                                        LEPTO_STATUS_TONE[
                                                            r.status as LeptoReportStatus
                                                        ] ?? 'neutral'
                                                    }
                                                >
                                                    {LEPTO_STATUS_LABEL[
                                                        r.status as LeptoReportStatus
                                                    ] ?? r.status}
                                                </StatusText>
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <Badge
                                                        variant={
                                                            r.hasPe
                                                                ? 'secondary'
                                                                : 'outline'
                                                        }
                                                        className="text-[10px]"
                                                    >
                                                        {r.hasPe
                                                            ? 'PE Selesai'
                                                            : 'Belum PE'}
                                                    </Badge>
                                                    {r.assignedPuskesmasName && (
                                                        <span className="text-[11px] text-muted-foreground">
                                                            {
                                                                r.assignedPuskesmasName
                                                            }
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        ),
                                        sortBy: (r) => r.status,
                                    },
                                    {
                                        key: 'aksi',
                                        header: 'Aksi',
                                        cell: (r) => (
                                            <div className="flex items-center justify-end gap-2">
                                                <Button
                                                    asChild
                                                    variant="outline"
                                                    size="xs"
                                                >
                                                    <Link
                                                        href={`/lepto/${r.id}`}
                                                    >
                                                        <FileText
                                                            className="size-3"
                                                            aria-hidden
                                                        />
                                                        Detail
                                                    </Link>
                                                </Button>
                                            </div>
                                        ),
                                    },
                                ]}
                            />
                        )}

                        <div className="mt-4 flex items-center justify-between gap-4">
                            <p className="text-[12px] text-muted-foreground">
                                {formatNumber(total)} kasus · halaman {page}
                            </p>
                            <Pager
                                info={{ page, perPage: 25, total }}
                                buildHref={(p) => {
                                    const params = new URLSearchParams();
                                    if (tab !== 'all') params.set('tab', tab);
                                    if (sp.status)
                                        params.set('status', sp.status);
                                    if (sp.caseClass)
                                        params.set('caseClass', sp.caseClass);
                                    if (sp.q) params.set('q', sp.q);
                                    params.set('page', String(p));
                                    return `/lepto?${params.toString()}`;
                                }}
                            />
                        </div>
                    </div>
                </Panel>
            </PageContent>
        </PageBody>
    );
}
