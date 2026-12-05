import { isValidElement, type ReactNode } from 'react';
import {
    TanStackSerializedTable,
    type SerializedTableColumn,
    type SerializedTableRow,
    type SortablePrimitive,
} from './tanstack-table-client';

export type Column<T> = {
    key: string;
    header: ReactNode;
    cell: (row: T) => ReactNode;
    /** Optional explicit sort value extractor; auto-extracted from cell text when omitted. */
    sortBy?: (row: T) => string | number | Date | null | undefined;
    /** Defaults to true for non-action columns with extractable values. */
    sortable?: boolean;
    align?: 'right' | 'center';
    className?: string;
    headerClassName?: string;
    footer?: ReactNode;
};

/** A dash for "no value", in the faint tone so it never reads as data. */
export function Dash() {
    return (
        <span aria-label="tidak ada data" className="text-faint">
            -
        </span>
    );
}

const NON_SORTABLE_KEYS = new Set([
    'aksi',
    'action',
    'actions',
    'kontrol',
    'detail',
    'menu',
]);

function extractNodeText(node: ReactNode, depth = 0): string {
    if (depth > 6 || node == null || typeof node === 'boolean') return '';
    if (typeof node === 'string' || typeof node === 'number') {
        return String(node);
    }
    if (Array.isArray(node)) {
        return node
            .map((child) => extractNodeText(child, depth + 1))
            .filter(Boolean)
            .join(' ');
    }
    if (isValidElement<{ children?: ReactNode }>(node)) {
        return extractNodeText(node.props?.children, depth + 1);
    }
    return '';
}

function toSortPrimitive(
    value: string | number | Date | null | undefined,
): SortablePrimitive {
    if (value == null) return null;
    if (value instanceof Date) return value.getTime();
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const cleaned = String(value).trim();
    if (!cleaned || cleaned === '-' || cleaned === '—') return null;
    // Detect Indonesian/plain numbers (e.g. "1.250", "87,5%", "42") for numeric sort.
    const numericCandidate = cleaned
        .replace(/%$/, '')
        .replace(/\./g, '')
        .replace(',', '.');
    if (/^-?\d+(\.\d+)?$/.test(numericCandidate)) {
        const parsed = Number(numericCandidate);
        if (Number.isFinite(parsed)) return parsed;
    }
    return cleaned.toLowerCase();
}

/**
 * Shared ledger table for all operational list views (Server & Client compatible),
 * powered by `@tanstack/react-table` v9 with interactive sorting, optional search,
 * and optional pagination.
 */
export function DataTable<T extends { id: string }>({
    rows,
    columns,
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
    columns: Column<T>[];
    empty: ReactNode;
    caption?: string;
    minWidth?: number;
    rowClassName?: (row: T) => string | undefined;
    maxHeight?: string | number;
    className?: string;
    tableClassName?: string;
    searchable?: boolean;
    searchPlaceholder?: string;
    pageSize?: number;
    compact?: boolean;
    borderless?: boolean;
}) {
    const serializedRows: SerializedTableRow[] = rows.map((row) => {
        const cells: Record<string, ReactNode> = {};
        const sortValues: Record<string, SortablePrimitive> = {};
        const searchParts: string[] = [];

        for (const col of columns) {
            const rendered = col.cell(row);
            cells[col.key] = rendered;

            const isActionCol = NON_SORTABLE_KEYS.has(col.key.toLowerCase());
            const sortPrimitive = col.sortBy
                ? toSortPrimitive(col.sortBy(row))
                : isActionCol
                  ? null
                  : toSortPrimitive(extractNodeText(rendered));

            sortValues[col.key] = sortPrimitive;

            const text = extractNodeText(rendered).trim();
            if (text && text !== '-') {
                searchParts.push(text);
            }
        }

        return {
            id: row.id,
            rowClassName: rowClassName?.(row),
            cells,
            sortValues,
            searchText: searchParts.join(' ').toLowerCase(),
        };
    });

    const serializedColumns: SerializedTableColumn[] = columns.map((col) => {
        const isActionCol = NON_SORTABLE_KEYS.has(col.key.toLowerCase());
        const hasAnySortValue = serializedRows.some(
            (r) => r.sortValues[col.key] !== null,
        );
        return {
            key: col.key,
            header: col.header,
            align: col.align,
            className: col.className,
            headerClassName: col.headerClassName,
            sortable: col.sortable ?? (!isActionCol && hasAnySortValue),
            footer: col.footer,
        };
    });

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
