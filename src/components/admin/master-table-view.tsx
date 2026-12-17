import Link from 'next/link';
import { FolderOpen, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { DataTable, type Column } from '@/components/shell/data-table';
import { Button } from '@/components/ui/button';

type Row = { id: string } & Record<string, unknown>;

export type TableColumn<T> = {
    key: string;
    header: string;
    align?: 'right';
    className?: string;
    /** Already-rendered text or markup. This is a server component, so a
     *  page can compute it here directly instead of passing a function
     *  across the server → client boundary (which React refuses). */
    cell: (row: T) => React.ReactNode;
};

function buildActionHref(
    pathname: string,
    preservedQuery: Record<string, string | undefined> | undefined,
    key: string,
    value: string,
) {
    const params = new URLSearchParams();
    if (preservedQuery) {
        for (const [k, v] of Object.entries(preservedQuery)) {
            if (v) params.set(k, v);
        }
    }
    params.set(key, value);
    return `${pathname}?${params.toString()}`;
}

/**
 * The ledger half of a master-data screen, backed by TanStack Table v9 via
 * `<DataTable>`. Only the form needs React state, so rows and links are
 * pre-rendered on the server and hydrated into an interactive sortable table.
 *
 * Open/edit/delete are links and query strings, not callbacks: `?tambah=1`
 * opens a blank form, `?ubah=<id>` opens that row, `?hapus=<id>` asks for the
 * confirmation. The URL is the state, so a dialog survives a refresh and can
 * be linked to.
 */
export function MasterTableView<T extends Row>({
    singular,
    pathname,
    rows,
    columns,
    empty,
    preservedQuery,
    canUpdate = true,
    canDelete = true,
}: {
    singular: string;
    pathname: string;
    rows: T[];
    columns: TableColumn<T>[];
    empty: React.ReactNode;
    preservedQuery?: Record<string, string | undefined>;
    canUpdate?: boolean;
    canDelete?: boolean;
}) {
    if (rows.length === 0) {
        return (
            <div className="flex flex-col items-center px-4 py-12 text-center">
                <span
                    aria-hidden
                    className="grid size-10 place-items-center rounded-[10px] border border-[var(--border)] bg-[var(--raised)] text-muted-foreground"
                >
                    <FolderOpen className="size-4" strokeWidth={1.75} />
                </span>
                <p className="mx-auto mt-3 max-w-[46ch] text-[13px] text-muted-foreground">
                    {empty}
                </p>
                <Button asChild variant="outline" size="sm" className="mt-4">
                    <Link
                        href={buildActionHref(
                            pathname,
                            preservedQuery,
                            'tambah',
                            '1',
                        )}
                        scroll={false}
                    >
                        <PlusIcon /> Tambah {singular.toLowerCase()}
                    </Link>
                </Button>
            </div>
        );
    }

    const tableColumns: Column<T>[] = [
        ...columns.map((c) => ({
            key: c.key,
            header: c.header,
            align: c.align,
            className: c.className,
            cell: c.cell,
        })),
        ...(canUpdate || canDelete
            ? [
                  {
                      key: 'aksi',
                      header: 'Aksi',
                      align: 'right' as const,
                      sortable: false,
                      cell: (row: T) => (
                          <div className="flex justify-end gap-1">
                              {canUpdate && (
                                  <Button
                                      asChild
                                      variant="ghost"
                                      size="icon-sm"
                                      className="text-muted-foreground hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                                  >
                                      <Link
                                          href={buildActionHref(
                                              pathname,
                                              preservedQuery,
                                              'ubah',
                                              row.id,
                                          )}
                                          scroll={false}
                                          title={`Ubah ${String(row.name ?? row.id)}`}
                                          aria-label={`Ubah ${String(row.name ?? row.id)}`}
                                      >
                                          <PencilIcon className="size-3.5" />
                                      </Link>
                                  </Button>
                              )}
                              {canDelete && (
                                  <Button
                                      asChild
                                      variant="ghost"
                                      size="icon-sm"
                                      className="text-muted-foreground hover:bg-[var(--pill-negative-bg)] hover:text-[var(--negative)]"
                                  >
                                      <Link
                                          href={buildActionHref(
                                              pathname,
                                              preservedQuery,
                                              'hapus',
                                              row.id,
                                          )}
                                          scroll={false}
                                          title={`Hapus ${String(row.name ?? row.id)}`}
                                          aria-label={`Hapus ${String(row.name ?? row.id)}`}
                                      >
                                          <Trash2Icon className="size-3.5" />
                                      </Link>
                                  </Button>
                              )}
                          </div>
                      ),
                  },
              ]
            : []),
    ];

    return (
        <DataTable<T>
            rows={rows}
            columns={tableColumns}
            empty={empty}
            minWidth={720}
            borderless
        />
    );
}
