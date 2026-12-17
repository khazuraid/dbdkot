import { Search, PlusIcon } from 'lucide-react';
import Link from 'next/link';
import { actorHasPermission, requirePermission } from '@/lib/session';
import {
    getAssetRowById,
    institutionChoices,
    listAssetsPaged,
} from '@/lib/domain/master';
import { formatNumber } from '@/lib/format';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { AutoFilterForm } from '@/components/shell/auto-filter-form';
import { Dash } from '@/components/shell/data-table';
import { Pager, readPage } from '@/components/shell/pager-view';
import { StatusText } from '@/components/shell/status-text';
import { MasterTable } from '@/components/admin/master-table';
import {
    MasterTableView,
    type TableColumn,
} from '@/components/admin/master-table-view';
import { Button } from '@/components/ui/button';
import {
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
} from '@/components/ui/input-group';
import { deleteAssetAction, saveAssetAction } from './actions';

// Data stok: rute ini dirender per permintaan, bukan dari shell statis.
export const instant = false;

type Row = Awaited<ReturnType<typeof listAssetsPaged>>['rows'][number];

export default async function AsetPage({
    searchParams,
}: {
    searchParams: Promise<{
        page?: string;
        q?: string;
        tambah?: string;
        ubah?: string;
        hapus?: string;
    }>;
}) {
    const sp = await searchParams;
    const actor = await requirePermission(
        'fogging_aset:view',
        'ADMIN',
        'DINKES',
        'PUSKESMAS',
    );
    const canCreateAsset = actorHasPermission(actor, 'fogging_aset:create');
    const canUpdateAsset = actorHasPermission(actor, 'fogging_aset:update');
    const canDeleteAsset = actorHasPermission(actor, 'fogging_aset:delete');
    const q = sp.q?.trim() ?? '';
    const [{ rows, page, perPage, total }, allInstitutions] = await Promise.all(
        [
            listAssetsPaged(actor, { q, page: readPage(sp.page) }),
            institutionChoices(),
        ],
    );
    const institutions =
        actor.role === 'PUSKESMAS' && actor.institutionId
            ? allInstitutions.filter((i) => i.id === actor.institutionId)
            : allInstitutions;

    const targetId = sp.ubah ?? sp.hapus;
    const fallbackRow =
        targetId && !rows.some((r) => r.id === targetId)
            ? await getAssetRowById(actor, targetId)
            : null;

    const preservedQuery = {
        ...(q ? { q } : {}),
        ...(page > 1 ? { page: String(page) } : {}),
    };

    const institutionSelectOptions = institutions.map((i) => ({
        value: i.id,
        label: i.name,
    }));
    const seenInstIds = new Set(institutionSelectOptions.map((o) => o.value));
    for (const r of fallbackRow ? [...rows, fallbackRow] : rows) {
        if (
            r.institutionId &&
            !seenInstIds.has(r.institutionId) &&
            (actor.role !== 'PUSKESMAS' || r.institutionId === actor.institutionId)
        ) {
            seenInstIds.add(r.institutionId);
            institutionSelectOptions.push({
                value: r.institutionId,
                label: `${r.institutionName ?? 'Institusi saat ini'} (Nonaktif)`,
            });
        }
    }

    const addParams = new URLSearchParams(preservedQuery);
    addParams.set('tambah', '1');
    const addHref = `/aset?${addParams.toString()}`;

    const low = rows.filter(
        (a) => Number(a.currentStock) < Number(a.minimumStock),
    ).length;

    const columns: TableColumn<Row>[] = [
        {
            key: 'code',
            header: 'Kode',
            cell: (a) => (
                <span className="font-mono text-[12px] text-muted-foreground">
                    {a.code}
                </span>
            ),
        },
        {
            key: 'name',
            header: 'Nama',
            cell: (a) => (
                <span className="font-medium text-foreground">{a.name}</span>
            ),
        },
        {
            key: 'category',
            header: 'Kategori',
            cell: (a) => (
                <span className="text-muted-foreground">{a.category}</span>
            ),
        },
        {
            key: 'institution',
            header: 'Institusi',
            cell: (a) => a.institutionName ?? <Dash />,
        },
        {
            key: 'stock',
            header: 'Stok',
            align: 'right',
            cell: (a) => (
                <span
                    className={
                        Number(a.currentStock) < Number(a.minimumStock)
                            ? 'font-medium text-[var(--warning)]'
                            : undefined
                    }
                >
                    {formatNumber(Number(a.currentStock))}
                    <span className="text-faint"> / min {a.minimumStock}</span>
                </span>
            ),
        },
        {
            key: 'unit',
            header: 'Satuan',
            cell: (a) => (
                <span className="text-muted-foreground">{a.unit}</span>
            ),
        },
        {
            key: 'status',
            header: 'Status',
            cell: (a) => (
                <StatusText tone={a.isActive ? 'good' : 'neutral'}>
                    {a.isActive ? 'Aktif' : 'Diarsipkan'}
                </StatusText>
            ),
        },
    ];

    return (
        <PageBody>
            <PageHeader
                title="Logistik & Aset Vektor"
                context={
                    <>
                        Pantauan stok Abate, Insektisida, dan Mesin Fogger (berkurang otomatis saat Siklus Fogging dicatat).
                        {low > 0 && (
                            <span className="text-[var(--warning)]">
                                {' '}
                                {low} item di bawah minimum di halaman ini.
                            </span>
                        )}
                    </>
                }
            >
                <AutoFilterForm
                    action="/aset"
                    className="flex flex-wrap items-center gap-2"
                >
                    <InputGroup className="h-9 w-full sm:w-[260px]">
                        <InputGroupAddon>
                            <Search className="size-4" aria-hidden />
                        </InputGroupAddon>
                        <InputGroupInput
                            type="search"
                            name="q"
                            defaultValue={q}
                            placeholder="Cari nama atau kode…"
                            aria-label="Cari aset"
                        />
                    </InputGroup>
                    {q && (
                        <Button asChild variant="ghost" size="sm">
                            <Link href="/aset">Reset</Link>
                        </Button>
                    )}
                </AutoFilterForm>
            </PageHeader>

            <PageContent>
                {low > 0 && (
                    <Panel padded title="Peringatan stok minimum">
                        <p className="text-[13px] text-[var(--warning)] tabular-nums">
                            {low} item pada halaman ini berada di bawah batas stok
                            minimum. Segera lakukan pengadaan.
                        </p>
                    </Panel>
                )}

                <Panel
                    title={`${formatNumber(total)} jenis aset${q ? ` · “${q}”` : ''}`}
                    aside={
                        canCreateAsset ? (
                            <Button asChild size="sm">
                                <Link href={addHref} scroll={false}>
                                    <PlusIcon aria-hidden /> Tambah aset
                                </Link>
                            </Button>
                        ) : undefined
                    }
                >
                    <MasterTableView<Row>
                        singular="Aset"
                        pathname="/aset"
                        rows={rows}
                        columns={columns}
                        preservedQuery={preservedQuery}
                        canUpdate={canUpdateAsset}
                        canDelete={canDeleteAsset}
                        empty={
                            <span className="text-[13px] normal-case">
                                Belum ada aset terdaftar untuk institusi
                                Anda.
                            </span>
                        }
                    />

                    <MasterTable<Row>
                        singular="Aset"
                        rows={rows}
                        editId={
                            canUpdateAsset && sp.ubah
                                ? sp.ubah
                                : canCreateAsset && sp.tambah
                                  ? 'tambah'
                                  : null
                        }
                        deleteId={canDeleteAsset ? sp.hapus : null}
                        preservedQuery={preservedQuery}
                        fallbackRow={fallbackRow}
                        fields={[
                            {
                                name: 'name',
                                label: 'Nama',
                                kind: 'text',
                                required: true,
                                placeholder: 'Malathion 50%',
                            },
                            {
                                name: 'code',
                                label: 'Kode',
                                kind: 'text',
                                required: true,
                                placeholder: 'INS-MAL-50',
                            },
                            {
                                name: 'category',
                                label: 'Kategori',
                                kind: 'text',
                                required: true,
                                placeholder: 'Insektisida',
                            },
                            {
                                name: 'unit',
                                label: 'Satuan',
                                kind: 'text',
                                required: true,
                                placeholder: 'liter',
                            },
                            {
                                name: 'institutionId',
                                label: 'Institusi',
                                kind: 'select',
                                required: true,
                                options: institutionSelectOptions,
                                defaultValue:
                                    institutionSelectOptions.length === 1
                                        ? institutionSelectOptions[0].value
                                        : undefined,
                            },
                            {
                                name: 'currentStock',
                                label: 'Stok',
                                kind: 'number',
                                step: '1',
                                required: true,
                                placeholder: '0',
                            },
                            {
                                name: 'minimumStock',
                                label: 'Stok minimum',
                                kind: 'number',
                                step: '1',
                                required: true,
                                placeholder: '0',
                            },
                            {
                                name: 'isActive',
                                label: 'Aktif',
                                kind: 'checkbox',
                            },
                        ]}
                        saveAction={saveAssetAction}
                        deleteAction={deleteAssetAction}
                    />
                    <Pager
                        info={{ page, perPage, total }}
                        buildHref={(n) =>
                            `/aset?${new URLSearchParams({
                                ...(q ? { q } : {}),
                                page: String(n),
                            })}`
                        }
                    />
                </Panel>
            </PageContent>
        </PageBody>
    );
}
