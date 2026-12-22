import {
    ExternalLink,
    FileText,
    FolderOpen,
    HardDrive,
    Image as ImageIcon,
    Search,
    ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { AutoFilterForm } from '@/components/shell/auto-filter-form';
import { Dash, DataTable } from '@/components/shell/data-table';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Pager, readPage } from '@/components/shell/pager-view';
import { Stat } from '@/components/shell/stat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
} from '@/components/ui/input-group';
import {
    type AdminUploadedFileRow,
    listAllUploadedFiles,
} from '@/lib/domain/attachments';
import { formatDate, formatNumber, formatTime } from '@/lib/format';
import { requirePermission } from '@/lib/session';
import { cn } from '@/lib/utils';
import { UploadedFileRowActions } from './file-controls';

export const instant = false;

type FileKind = 'image' | 'pdf';

function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) {
        return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    }
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function shortFileTypeLabel(fileType: string): string {
    const lower = fileType.toLowerCase();
    if (lower === 'application/pdf') return 'PDF';
    if (lower === 'image/jpeg' || lower === 'image/jpg') return 'JPG';
    if (lower === 'image/png') return 'PNG';
    if (lower === 'image/webp') return 'WEBP';
    const sub = lower.split('/')[1];
    return sub ? sub.toUpperCase() : 'BERKAS';
}

export default async function AdminUploadedFilesPage({
    searchParams,
}: {
    searchParams: Promise<{ page?: string; q?: string; kind?: string }>;
}) {
    const actor = await requirePermission('admin:view');
    const sp = await searchParams;
    const q = sp.q?.trim() ?? '';
    const kind: FileKind | undefined =
        sp.kind === 'image' || sp.kind === 'pdf' ? sp.kind : undefined;
    const currentPage = readPage(sp.page);

    const { rows, page, perPage, total, summary } = await listAllUploadedFiles(
        actor,
        {
            page: currentPage,
            perPage: 25,
            q,
            kind,
        },
    );

    const buildHref = (overrides: {
        page?: number;
        q?: string;
        kind?: FileKind | '';
    }) => {
        const nextQ = overrides.q !== undefined ? overrides.q : q;
        const nextKind =
            overrides.kind !== undefined ? overrides.kind : (kind ?? '');
        const nextPage =
            overrides.page !== undefined
                ? overrides.page
                : overrides.q !== undefined || overrides.kind !== undefined
                  ? 1
                  : currentPage;
        const params = new URLSearchParams();
        if (nextQ) params.set('q', nextQ);
        if (nextKind) params.set('kind', nextKind);
        if (nextPage > 1) params.set('page', String(nextPage));
        const qs = params.toString();
        return qs ? `/admin/berkas?${qs}` : '/admin/berkas';
    };

    const kindFilters: {
        value: FileKind | '';
        label: string;
        count: number;
    }[] = [
        { value: '', label: 'Semua', count: summary.allCount },
        { value: 'image', label: 'Gambar', count: summary.imageCount },
        { value: 'pdf', label: 'PDF', count: summary.pdfCount },
    ];

    const columns = [
        {
            key: 'file',
            header: 'Berkas & Tipe',
            sortBy: (r: AdminUploadedFileRow) => r.fileName.toLowerCase(),
            cell: (r: AdminUploadedFileRow) => {
                const isImage = r.fileType.startsWith('image/');
                const shortType = shortFileTypeLabel(r.fileType);
                return (
                    <div className="flex min-w-0 items-center gap-2.5">
                        <span
                            aria-hidden
                            className={cn(
                                'grid size-9 shrink-0 place-items-center rounded-lg border',
                                isImage
                                    ? 'border-[var(--accent)]/20 bg-[var(--accent-soft)] text-[var(--accent)]'
                                    : 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]',
                            )}
                        >
                            {isImage ? (
                                <ImageIcon className="size-4" />
                            ) : (
                                <FileText className="size-4" />
                            )}
                        </span>
                        <div className="min-w-0">
                            <p
                                className="max-w-[260px] truncate font-medium text-foreground"
                                title={r.fileName}
                            >
                                {r.fileName}
                            </p>
                            <div className="mt-0.5 flex items-center gap-1.5">
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded border px-1.5 py-0 text-[10px] font-semibold tracking-wide',
                                        isImage
                                            ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                            : 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]',
                                    )}
                                >
                                    {shortType}
                                </span>
                                <span className="truncate font-mono text-[11px] text-muted-foreground">
                                    {r.fileType}
                                </span>
                            </div>
                        </div>
                    </div>
                );
            },
        },
        {
            key: 'size',
            header: 'Ukuran',
            align: 'right' as const,
            sortBy: (r: AdminUploadedFileRow) => r.fileSize,
            cell: (r: AdminUploadedFileRow) => (
                <span className="font-mono text-[12.5px] whitespace-nowrap text-foreground tabular-nums">
                    {formatBytes(r.fileSize)}
                </span>
            ),
        },
        {
            key: 'report',
            header: 'Laporan Terkait',
            sortBy: (r: AdminUploadedFileRow) =>
                r.reportNumber ??
                r.reportRSId ??
                r.ghprReportId ??
                r.paghbtbReportId ??
                r.leptoReportId ??
                '',
            cell: (r: AdminUploadedFileRow) => {
                const fallbackId =
                    r.reportRSId ??
                    r.ghprReportId ??
                    r.paghbtbReportId ??
                    r.leptoReportId;
                return r.reportHref && fallbackId ? (
                    <Link
                        href={r.reportHref}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--ground)] px-2 py-0.5 font-mono text-[11.5px] font-medium whitespace-nowrap text-[var(--accent)] transition-colors hover:border-[var(--accent)]/40 hover:bg-[var(--accent-soft)]"
                    >
                        {r.reportModule && r.reportModule !== 'DBD' && (
                            <span className="rounded bg-[var(--raised)] px-1 py-0 text-[10px] font-semibold text-muted-foreground">
                                {r.reportModule}
                            </span>
                        )}
                        <span>
                            {r.reportNumber ?? fallbackId.slice(0, 8)}
                        </span>
                        <ExternalLink className="size-3 shrink-0" aria-hidden />
                    </Link>
                ) : (
                    <Dash />
                );
            },
        },
        {
            key: 'uploader',
            header: 'Pengunggah',
            sortBy: (r: AdminUploadedFileRow) =>
                (r.uploaderName ?? r.uploaderEmail ?? '').toLowerCase(),
            cell: (r: AdminUploadedFileRow) => (
                <div className="max-w-[220px] min-w-0">
                    <p className="truncate text-[13px] font-medium text-foreground">
                        {r.uploaderName ?? 'Pengguna'}
                    </p>
                    <p
                        className="truncate font-mono text-[11.5px] text-muted-foreground"
                        title={r.uploaderEmail ?? r.uploaderId}
                    >
                        {r.uploaderEmail ?? r.uploaderId.slice(0, 8)}
                    </p>
                </div>
            ),
        },
        {
            key: 'createdAt',
            header: 'Waktu Unggah',
            align: 'right' as const,
            sortBy: (r: AdminUploadedFileRow) => r.createdAt,
            cell: (r: AdminUploadedFileRow) => (
                <div className="font-mono text-[12px] whitespace-nowrap tabular-nums">
                    <span className="text-foreground">
                        {formatDate(r.createdAt)}
                    </span>
                    <span className="ml-1.5 text-muted-foreground">
                        {formatTime(r.createdAt)}
                    </span>
                </div>
            ),
        },
        {
            key: 'actions',
            header: 'Tindakan',
            align: 'right' as const,
            sortable: false,
            cell: (r: AdminUploadedFileRow) => (
                <UploadedFileRowActions
                    row={{
                        id: r.id,
                        fileName: r.fileName,
                        fileType: r.fileType,
                        fileSize: r.fileSize,
                        filePath: r.filePath,
                        href: r.href,
                        reportRSId: r.reportRSId,
                        reportNumber: r.reportNumber,
                        reportPEId: r.reportPEId,
                        ghprReportId: r.ghprReportId,
                        paghbtbReportId: r.paghbtbReportId,
                        leptoReportId: r.leptoReportId,
                        reportModule: r.reportModule,
                        reportHref: r.reportHref,
                        uploaderId: r.uploaderId,
                        uploaderName: r.uploaderName,
                        uploaderEmail: r.uploaderEmail,
                        createdAtLabel: `${formatDate(r.createdAt)} ${formatTime(r.createdAt)}`,
                    }}
                />
            ),
        },
    ];

    const panelTitle = `${formatNumber(total)} berkas${kind === 'image' ? ' · Gambar' : kind === 'pdf' ? ' · PDF' : ''}${q ? ` · “${q}”` : ''}`;

    return (
        <PageBody>
            <PageHeader
                title="Berkas Unggahan"
                context="Daftar terpusat seluruh lampiran laporan (PDF & gambar) yang lolos Magic Byte Validator — akses khusus Administrator."
                aside={
                    <Badge
                        variant="outline"
                        className="gap-1.5 border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]"
                    >
                        <ShieldCheck className="size-3.5" aria-hidden />
                        Magic Byte Verified
                    </Badge>
                }
            >
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <AutoFilterForm
                        action="/admin/berkas"
                        debounceMs={300}
                        className="flex flex-wrap items-center gap-2"
                    >
                        {kind && (
                            <input type="hidden" name="kind" value={kind} />
                        )}
                        <InputGroup className="h-9 w-full sm:w-[300px]">
                            <InputGroupAddon>
                                <Search className="size-4" aria-hidden />
                            </InputGroupAddon>
                            <InputGroupInput
                                type="search"
                                name="q"
                                defaultValue={q}
                                placeholder="Cari nama berkas, nomor laporan, pengunggah…"
                                aria-label="Cari berkas"
                            />
                        </InputGroup>
                        {(q || kind) && (
                            <Button asChild variant="ghost" size="sm">
                                <Link href="/admin/berkas">Reset</Link>
                            </Button>
                        )}
                    </AutoFilterForm>

                    <div
                        role="group"
                        aria-label="Filter tipe berkas"
                        className="flex flex-wrap items-center gap-1.5"
                    >
                        {kindFilters.map((opt) => {
                            const active = (kind ?? '') === opt.value;
                            return (
                                <Link
                                    key={opt.value || 'all'}
                                    href={buildHref({ kind: opt.value })}
                                    className={cn(
                                        'inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 text-[12.5px] font-medium transition-colors',
                                        active
                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                            : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                                    )}
                                >
                                    <span>{opt.label}</span>
                                    <span
                                        className={cn(
                                            'text-[11px] tabular-nums',
                                            active
                                                ? 'text-[var(--accent)]/85'
                                                : 'text-muted-foreground/70',
                                        )}
                                    >
                                        {formatNumber(opt.count)}
                                    </span>
                                </Link>
                            );
                        })}
                    </div>
                </div>
            </PageHeader>

            <PageContent className="space-y-5">
                <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Total berkas"
                        value={summary.allCount}
                        hint="Seluruh lampiran tersimpan"
                        icon={FolderOpen}
                    />
                    <Stat
                        label="Total penyimpanan"
                        value={formatBytes(summary.totalBytes)}
                        hint="PostgreSQL persisten & cache disk"
                        icon={HardDrive}
                    />
                    <Stat
                        label="Berkas gambar"
                        value={summary.imageCount}
                        hint="JPG, PNG, WEBP terverifikasi"
                        signal="good"
                        icon={ImageIcon}
                    />
                    <Stat
                        label="Dokumen PDF"
                        value={summary.pdfCount}
                        hint="Lampiran PDF terproteksi CSP"
                        icon={FileText}
                    />
                </dl>

                <Panel
                    title={panelTitle}
                    subtitle="Klik Detail untuk pratinjau atau periksa metadata lengkap sebelum mengunduh atau menghapus berkas."
                    aside={
                        <Link
                            href="/admin/audit-log"
                            className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
                        >
                            <ShieldCheck className="size-3.5" aria-hidden />
                            Lihat audit log
                        </Link>
                    }
                >
                    <DataTable<AdminUploadedFileRow>
                        rows={rows}
                        columns={columns}
                        caption="Daftar berkas unggahan"
                        empty="Belum ada berkas yang diunggah atau cocok dengan filter saat ini."
                        className="rounded-none border-0 shadow-none"
                    />
                    <Pager
                        info={{ page, perPage, total }}
                        buildHref={(n) => buildHref({ page: n })}
                        label="berkas"
                    />
                </Panel>
            </PageContent>
        </PageBody>
    );
}
