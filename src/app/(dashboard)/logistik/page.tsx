import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { listAssetsPaged } from '@/lib/domain/master';
import { formatNumber } from '@/lib/format';
import { DataTable } from '@/components/shell/data-table';
import {
    Empty,
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';

export const instant = false;

export default async function LogistikPage() {
    const actor = await requireRole('ADMIN', 'DINKES', 'PUSKESMAS');
    const { rows } = await listAssetsPaged(actor, { q: '', page: 1 });

    const lowStock = rows.filter((r) => r.currentStock <= r.minimumStock);

    return (
        <PageBody>
            <PageHeader
                title="Logistik Pengendalian Vektor"
                context="Pantauan stok Abate, Insektisida, dan Mesin Fogger (berkurang otomatis saat Siklus Fogging dicatat)."
                aside={
                    (actor.role === 'ADMIN' ||
                        actor.role === 'DINKES' ||
                        actor.role === 'PUSKESMAS') && (
                        <Button asChild variant="outline" size="sm">
                            <Link href="/aset">Kelola Master Aset</Link>
                        </Button>
                    )
                }
            />

            <PageContent>
                {lowStock.length > 0 && (
                    <Panel padded title="Peringatan stok minimum">
                        <p className="text-[13px] text-[var(--warning)]">
                            {lowStock.length} item berada di bawah atau tepat
                            pada batas stok minimum. Segera lakukan pengadaan.
                        </p>
                    </Panel>
                )}

                <Panel title={`Inventaris Aktif (${rows.length} item)`}>
                    {rows.length === 0 ? (
                        <Empty action={{ href: '/aset', label: 'Tambah aset logistik' }}>
                            Belum ada data logistik Abate, Insektisida, atau
                            Mesin Fogger.
                        </Empty>
                    ) : (
                        <DataTable
                            rows={rows}
                            borderless
                            searchable
                            searchPlaceholder="Cari barang, kode, institusi…"
                            empty="Belum ada data logistik."
                            minWidth={680}
                            columns={[
                                {
                                    key: 'name',
                                    header: 'Kode / Nama Barang',
                                    sortBy: (item) => item.name,
                                    cell: (item) => (
                                        <div>
                                            <p className="font-medium">
                                                {item.name}
                                            </p>
                                            <p className="font-mono text-[11.5px] text-muted-foreground">
                                                {item.code} · {item.category}
                                            </p>
                                        </div>
                                    ),
                                },
                                {
                                    key: 'institution',
                                    header: 'Institusi',
                                    className: 'text-muted-foreground',
                                    sortBy: (item) =>
                                        item.institutionName ?? '',
                                    cell: (item) =>
                                        item.institutionName ?? '-',
                                },
                                {
                                    key: 'currentStock',
                                    header: 'Stok',
                                    align: 'right',
                                    className: 'font-mono',
                                    sortBy: (item) => item.currentStock,
                                    cell: (item) =>
                                        `${formatNumber(item.currentStock)} ${item.unit}`,
                                },
                                {
                                    key: 'minimumStock',
                                    header: 'Min. Stok',
                                    align: 'right',
                                    className: 'font-mono text-muted-foreground',
                                    sortBy: (item) => item.minimumStock,
                                    cell: (item) =>
                                        `${formatNumber(item.minimumStock)} ${item.unit}`,
                                },
                                {
                                    key: 'status',
                                    header: 'Status',
                                    sortBy: (item) =>
                                        item.currentStock <= item.minimumStock
                                            ? 0
                                            : 1,
                                    cell: (item) => {
                                        const low =
                                            item.currentStock <=
                                            item.minimumStock;
                                        return (
                                            <StatusText
                                                tone={low ? 'bad' : 'good'}
                                            >
                                                {low
                                                    ? 'Stok Menipis'
                                                    : 'Aman'}
                                            </StatusText>
                                        );
                                    },
                                },
                            ]}
                        />
                    )}
                </Panel>
            </PageContent>
        </PageBody>
    );
}
