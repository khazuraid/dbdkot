'use client';

import {
    type CellData,
    columnFilteringFeature,
    createColumnHelper,
    createFilteredRowModel,
    createPaginatedRowModel,
    createSortedRowModel,
    FlexRender,
    filterFn_includesString,
    globalFilteringFeature,
    type RowData,
    rowPaginationFeature,
    rowSortingFeature,
    sortFn_alphanumeric,
    sortFn_basic,
    sortFn_datetime,
    sortFn_text,
    type TableFeatures,
    tableFeatures,
    useTable,
} from '@tanstack/react-table';
import {
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    ChevronLeft,
    ChevronRight,
    Search,
    X,
} from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { Empty } from './page';

/* eslint-disable @typescript-eslint/no-unused-vars */
declare module '@tanstack/table-core' {
    interface ColumnMeta<
        TFeatures extends TableFeatures,
        TData extends RowData,
        TValue extends CellData,
    > {
        align?: 'right' | 'center';
        widthClass?: string;
        className?: string;
        headerClassName?: string;
        footer?: ReactNode;
    }
}
/* eslint-enable @typescript-eslint/no-unused-vars */

export const tanStackSortableTableFeatures = tableFeatures({
    rowSortingFeature,
    sortedRowModel: createSortedRowModel(),
    sortFns: {
        alphanumeric: sortFn_alphanumeric,
        basic: sortFn_basic,
        datetime: sortFn_datetime,
        text: sortFn_text,
    },
});

export const tanStackTableFeatures = tableFeatures({
    rowSortingFeature,
    sortedRowModel: createSortedRowModel(),
    sortFns: {
        alphanumeric: sortFn_alphanumeric,
        basic: sortFn_basic,
        datetime: sortFn_datetime,
        text: sortFn_text,
    },
    columnFilteringFeature,
    globalFilteringFeature,
    filteredRowModel: createFilteredRowModel(),
    filterFns: {
        includesString: filterFn_includesString,
    },
    rowPaginationFeature,
    paginatedRowModel: createPaginatedRowModel(),
});

export type SortablePrimitive = string | number | null;

export type SerializedTableColumn = {
    key: string;
    header: ReactNode;
    align?: 'right' | 'center';
    className?: string;
    headerClassName?: string;
    sortable?: boolean;
    footer?: ReactNode;
};

export type SerializedTableRow = {
    id: string;
    rowClassName?: string;
    cells: Record<string, ReactNode>;
    sortValues: Record<string, SortablePrimitive>;
    searchText: string;
};

export type TanStackSerializedTableProps = {
    rows: SerializedTableRow[];
    columns: SerializedTableColumn[];
    empty: ReactNode;
    caption?: string;
    minWidth?: number;
    maxHeight?: string | number;
    className?: string;
    tableClassName?: string;
    searchable?: boolean;
    searchPlaceholder?: string;
    pageSize?: number;
    compact?: boolean;
    borderless?: boolean;
};

const serializedHelper = createColumnHelper<
    typeof tanStackTableFeatures,
    SerializedTableRow
>();

function SortIndicator({ sorted }: { sorted: false | 'asc' | 'desc' }) {
    if (sorted === 'asc') {
        return (
            <ArrowUp aria-hidden className="size-3 shrink-0 text-foreground" />
        );
    }
    if (sorted === 'desc') {
        return (
            <ArrowDown
                aria-hidden
                className="size-3 shrink-0 text-foreground"
            />
        );
    }
    return (
        <ArrowUpDown
            aria-hidden
            className="size-3 shrink-0 opacity-35 transition-opacity group-hover/sort:opacity-75"
        />
    );
}

/**
 * Client-side TanStack Table v9 engine backing both Server Component `<DataTable>`
 * (via pre-rendered ReactNode cells + serializable sort/search keys) and direct
 * client components.
 */
export function TanStackSerializedTable({
    rows,
    columns,
    empty,
    caption,
    minWidth = 720,
    maxHeight,
    className,
    tableClassName,
    searchable = false,
    searchPlaceholder = 'Cari di tabel…',
    pageSize,
    compact = false,
    borderless = false,
}: TanStackSerializedTableProps) {
    const [globalFilter, setGlobalFilter] = useState('');
    const effectivePageSize = pageSize ?? Math.max(rows.length, 1);

    const colDefs = useMemo(() => {
        return serializedHelper.columns(
            columns.map((col) =>
                serializedHelper.accessor(
                    (row) => row.sortValues[col.key] ?? null,
                    {
                        id: col.key,
                        header: () => col.header,
                        enableSorting: col.sortable ?? false,
                        enableGlobalFilter: true,
                        cell: (info) =>
                            info.row.original.cells[col.key] ?? null,
                        meta: {
                            align: col.align,
                            className: col.className,
                            headerClassName: col.headerClassName,
                            footer: col.footer,
                        },
                    },
                ),
            ),
        );
    }, [columns]);

    const table = useTable({
        features: tanStackTableFeatures,
        columns: colDefs,
        data: rows,
        getRowId: (row) => row.id,
        initialState: {
            pagination: {
                pageIndex: 0,
                pageSize: effectivePageSize,
            },
        },
        state: {
            globalFilter,
        },
        onGlobalFilterChange: setGlobalFilter,
        globalFilterFn: (row, _columnId, filterValue) => {
            const q = String(filterValue ?? '')
                .trim()
                .toLowerCase();
            if (!q) return true;
            return row.original.searchText.includes(q);
        },
    });

    if (rows.length === 0) return <Empty>{empty}</Empty>;

    const headerGroups = table.getHeaderGroups();
    const visibleRows = pageSize
        ? table.getRowModel().rows
        : table.getSortedRowModel().rows;
    const totalFiltered = table.getFilteredRowModel().rows.length;
    const pageCount = pageSize ? table.getPageCount() : 1;
    const pageIndex = table.state.pagination.pageIndex;
    const hasFooter = columns.some((c) => c.footer !== undefined);

    return (
        <div
            className={cn(
                !borderless &&
                    'relative isolate w-full overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-xs',
                borderless && 'relative isolate w-full',
                className,
            )}
        >
            {searchable && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--raised)]/40 px-3.5 py-2">
                    <div className="relative w-full max-w-xs">
                        <Search
                            aria-hidden
                            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                        />
                        <input
                            type="search"
                            enterKeyHint="search"
                            value={globalFilter}
                            onChange={(e) => {
                                setGlobalFilter(e.target.value);
                                if (pageSize) table.setPageIndex(0);
                            }}
                            placeholder={searchPlaceholder}
                            aria-label={searchPlaceholder}
                            className="h-8 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] pr-7 pl-8 text-base text-foreground placeholder:text-muted-foreground focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 focus:outline-none sm:text-xs"
                        />
                        {globalFilter ? (
                            <button
                                type="button"
                                onClick={() => setGlobalFilter('')}
                                aria-label="Hapus pencarian"
                                className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            >
                                <X className="size-3.5" />
                            </button>
                        ) : null}
                    </div>
                    <span className="num text-[11px] text-muted-foreground">
                        {totalFiltered} dari {rows.length} baris
                    </span>
                </div>
            )}

            <div
                className={cn(
                    'w-full overflow-x-auto',
                    maxHeight && 'overflow-y-auto',
                )}
                style={maxHeight ? { maxHeight } : undefined}
            >
                <table
                    className={cn(
                        'ledger w-full caption-bottom',
                        compact ? 'text-xs' : 'text-sm',
                        tableClassName,
                    )}
                    style={
                        minWidth > 0 ? { minWidth: `${minWidth}px` } : undefined
                    }
                >
                    {caption && (
                        <caption className="sr-only">{caption}</caption>
                    )}
                    <thead className="sticky top-0 z-20 bg-[var(--surface)] shadow-[0_1px_0_0_var(--border)]">
                        {headerGroups.map((headerGroup) => (
                            <tr
                                key={headerGroup.id}
                                className="border-b border-[var(--border)] bg-[var(--raised)]/95 backdrop-blur-xs hover:bg-[var(--raised)]/95"
                            >
                                {headerGroup.headers.map((header) => {
                                    const meta = header.column.columnDef.meta;
                                    const canSort = header.column.getCanSort();
                                    const sorted = header.column.getIsSorted();
                                    return (
                                        <th
                                            key={header.id}
                                            scope="col"
                                            aria-sort={
                                                sorted === 'asc'
                                                    ? 'ascending'
                                                    : sorted === 'desc'
                                                      ? 'descending'
                                                      : undefined
                                            }
                                            className={cn(
                                                compact
                                                    ? 'h-8 px-2.5 py-1.5 text-[10.5px]'
                                                    : 'h-10 px-3.5 py-2 text-[11px]',
                                                'bg-inherit text-left font-bold tracking-wider text-muted-foreground uppercase select-none',
                                                meta?.align === 'right' &&
                                                    'text-right',
                                                meta?.align === 'center' &&
                                                    'text-center',
                                                meta?.className,
                                                meta?.headerClassName,
                                            )}
                                        >
                                            {header.isPlaceholder ? null : canSort ? (
                                                <button
                                                    type="button"
                                                    onClick={header.column.getToggleSortingHandler()}
                                                    className={cn(
                                                        'group/sort inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-xs py-0.5 transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 focus-visible:outline-none',
                                                        meta?.align ===
                                                            'right' &&
                                                            'ml-auto flex-row-reverse',
                                                        meta?.align ===
                                                            'center' &&
                                                            'mx-auto',
                                                    )}
                                                >
                                                    <FlexRender
                                                        header={header}
                                                    />
                                                    <SortIndicator
                                                        sorted={sorted}
                                                    />
                                                </button>
                                            ) : (
                                                <FlexRender header={header} />
                                            )}
                                        </th>
                                    );
                                })}
                            </tr>
                        ))}
                    </thead>
                    <tbody className="divide-y divide-[var(--rule)]">
                        {visibleRows.length === 0 ? (
                            <tr>
                                <td
                                    colSpan={columns.length}
                                    className="px-4 py-8 text-center text-xs text-muted-foreground"
                                >
                                    <div className="flex flex-col items-center justify-center gap-2">
                                        <p>
                                            {globalFilter.trim() ? (
                                                <>
                                                    Tidak ada baris yang cocok
                                                    untuk{' '}
                                                    <span className="font-medium text-foreground">
                                                        &ldquo;
                                                        {globalFilter.trim()}
                                                        &rdquo;
                                                    </span>
                                                    .
                                                </>
                                            ) : (
                                                'Tidak ada baris yang cocok dengan pencarian.'
                                            )}
                                        </p>
                                        {globalFilter.trim() ? (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setGlobalFilter('');
                                                    if (pageSize) {
                                                        table.setPageIndex(0);
                                                    }
                                                }}
                                                className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-[var(--raised)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 focus-visible:outline-none"
                                            >
                                                <X
                                                    className="size-3"
                                                    aria-hidden
                                                />
                                                Hapus pencarian
                                            </button>
                                        ) : null}
                                    </div>
                                </td>
                            </tr>
                        ) : (
                            visibleRows.map((row) => (
                                <tr
                                    key={row.id}
                                    className={cn(
                                        'border-b border-[var(--rule)] transition-colors hover:bg-[var(--raised)]/40',
                                        row.original.rowClassName,
                                    )}
                                >
                                    {row.getAllCells().map((cell) => {
                                        const meta = cell.column.columnDef.meta;
                                        return (
                                            <td
                                                key={cell.id}
                                                className={cn(
                                                    compact
                                                        ? 'px-2.5 py-2 text-xs'
                                                        : 'px-3.5 py-2.5 text-sm',
                                                    'align-middle',
                                                    meta?.align === 'right' &&
                                                        'num text-right',
                                                    meta?.align === 'center' &&
                                                        'text-center',
                                                    meta?.className,
                                                )}
                                            >
                                                <FlexRender cell={cell} />
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))
                        )}
                    </tbody>
                    {hasFooter && (
                        <tfoot>
                            <tr className="border-t-2 border-[var(--border)] bg-[var(--raised)]/70 font-semibold">
                                {columns.map((col) => (
                                    <td
                                        key={col.key}
                                        className={cn(
                                            compact
                                                ? 'px-2.5 py-2 text-xs'
                                                : 'px-3.5 py-2.5 text-sm',
                                            col.align === 'right' &&
                                                'num text-right',
                                            col.align === 'center' &&
                                                'text-center',
                                            col.className,
                                        )}
                                    >
                                        {col.footer ?? null}
                                    </td>
                                ))}
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>

            {pageSize && pageCount > 1 && (
                <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--raised)]/30 px-3.5 py-2 text-xs text-muted-foreground">
                    <span className="num">
                        Halaman {pageIndex + 1} dari {pageCount} (
                        {totalFiltered} baris)
                    </span>
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={() => table.previousPage()}
                            disabled={!table.getCanPreviousPage()}
                            className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-xs font-medium text-foreground transition-colors hover:bg-[var(--raised)] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <ChevronLeft className="size-3.5" />
                            Sebelumnya
                        </button>
                        <button
                            type="button"
                            onClick={() => table.nextPage()}
                            disabled={!table.getCanNextPage()}
                            className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-xs font-medium text-foreground transition-colors hover:bg-[var(--raised)] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            Berikutnya
                            <ChevronRight className="size-3.5" />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

export type ClientTableColumn<T> = {
    key: string;
    header: ReactNode;
    cell: (row: T, index: number) => ReactNode;
    sortBy?: (row: T) => string | number | Date | null | undefined;
    searchBy?: (row: T) => string | number | null | undefined;
    sortable?: boolean;
    align?: 'right' | 'center';
    className?: string;
    headerClassName?: string;
    footer?: ReactNode;
};

function normalizeSortValue(
    value: string | number | Date | null | undefined,
): SortablePrimitive {
    if (value == null) return null;
    if (value instanceof Date) return value.getTime();
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const trimmed = String(value).trim();
    return trimmed ? trimmed.toLowerCase() : null;
}

/**
 * Direct client-side TanStack Table v9 component for `'use client'` views.
 */
export function TanStackDataTable<T>({
    rows,
    columns,
    getRowId,
    empty,
    caption,
    minWidth = 720,
    rowClassName,
    maxHeight,
    className,
    tableClassName,
    searchable = false,
    searchPlaceholder,
    pageSize,
    compact = false,
    borderless = false,
}: {
    rows: T[];
    columns: ClientTableColumn<T>[];
    getRowId: (row: T, index: number) => string;
    empty: ReactNode;
    caption?: string;
    minWidth?: number;
    rowClassName?: (row: T, index: number) => string | undefined;
    maxHeight?: string | number;
    className?: string;
    tableClassName?: string;
    searchable?: boolean;
    searchPlaceholder?: string;
    pageSize?: number;
    compact?: boolean;
    borderless?: boolean;
}) {
    const serializedColumns = useMemo<SerializedTableColumn[]>(
        () =>
            columns.map((c) => ({
                key: c.key,
                header: c.header,
                align: c.align,
                className: c.className,
                headerClassName: c.headerClassName,
                sortable: c.sortable ?? Boolean(c.sortBy),
                footer: c.footer,
            })),
        [columns],
    );

    const serializedRows = useMemo<SerializedTableRow[]>(
        () =>
            rows.map((row, idx) => {
                const cells: Record<string, ReactNode> = {};
                const sortValues: Record<string, SortablePrimitive> = {};
                const searchParts: string[] = [];

                for (const c of columns) {
                    cells[c.key] = c.cell(row, idx);
                    const sortVal = c.sortBy
                        ? normalizeSortValue(c.sortBy(row))
                        : null;
                    sortValues[c.key] = sortVal;
                    if (c.searchBy) {
                        const s = c.searchBy(row);
                        if (s != null) searchParts.push(String(s));
                    } else if (sortVal != null) {
                        searchParts.push(String(sortVal));
                    }
                }

                return {
                    id: getRowId(row, idx),
                    rowClassName: rowClassName?.(row, idx),
                    cells,
                    sortValues,
                    searchText: searchParts.join(' ').toLowerCase(),
                };
            }),
        [rows, columns, getRowId, rowClassName],
    );

    return (
        <TanStackSerializedTable
            rows={serializedRows}
            columns={serializedColumns}
            empty={empty}
            caption={caption}
            minWidth={minWidth}
            maxHeight={maxHeight}
            className={className}
            tableClassName={tableClassName}
            searchable={searchable}
            searchPlaceholder={searchPlaceholder}
            pageSize={pageSize}
            compact={compact}
            borderless={borderless}
        />
    );
}
