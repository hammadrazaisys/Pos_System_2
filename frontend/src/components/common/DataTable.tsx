import * as React from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DEFAULT_PAGE_SIZE,
  PaginationBar,
  useClientPagination,
} from '@/components/common/PaginationBar';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'start' | 'end';
  sortValue?: (row: T) => string | number;
  render: (row: T, index: number) => React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

export interface DataTableProps<T> {
  columns: Array<DataTableColumn<T>>;
  rows: T[];
  getRowKey: (row: T, index: number) => string;
  emptyText?: string;
  toolbar?: React.ReactNode;
  className?: string;
  tableContainerClassName?: string;
  compact?: boolean;
  stickyHeader?: boolean;
  fillHeight?: boolean;
  paginated?: boolean;
  pageSize?: number;
  paginationResetKey?: string | number;
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  emptyText = 'No matching records',
  toolbar,
  className,
  tableContainerClassName,
  compact = false,
  stickyHeader = false,
  fillHeight = false,
  paginated = true,
  pageSize = DEFAULT_PAGE_SIZE,
  paginationResetKey,
  onRowClick,
}: DataTableProps<T>) {
  const [sortKey, setSortKey] = React.useState<string | null>(null);
  const [sortDir, setSortDir] = React.useState<'asc' | 'desc'>('asc');

  const sortedRows = React.useMemo(() => {
    if (!sortKey) return rows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return rows;
    const getter = col.sortValue;
    return [...rows].sort((a, b) => {
      const av = getter(a);
      const bv = getter(b);
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av;
      }
      const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [columns, rows, sortDir, sortKey]);

  const effectiveResetKey = `${paginationResetKey ?? ''}|${sortKey ?? ''}|${sortDir}`;
  const pagination = useClientPagination(sortedRows, effectiveResetKey, pageSize);
  const visibleRows = paginated ? pagination.pageRows : sortedRows;

  const toggleSort = (col: DataTableColumn<T>) => {
    if (!col.sortValue) return;
    if (sortKey !== col.key) {
      setSortKey(col.key);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortKey(null);
    }
  };

  const hasFooter = columns.some((c) => c.footer !== undefined);

  return (
    <div
      className={cn(
        'w-full',
        fillHeight && 'flex min-h-0 flex-1 flex-col',
        className,
      )}
    >
      {toolbar ? (
        <div
          className={cn(
            'flex shrink-0 flex-wrap items-end',
            compact ? 'mb-2 gap-2' : 'mb-4 gap-4',
          )}
        >
          {toolbar}
        </div>
      ) : null}
      <div
        className={cn(
          'thin-scroll w-full overflow-x-auto rounded-[6px] border border-line',
          fillHeight && 'min-h-[100px] flex-1 overflow-y-auto',
          tableContainerClassName,
        )}
      >
        <table className="w-full border-collapse text-start tabular-nums">
          <thead>
            <tr>
              {columns.map((col) => {
                const sortable = !!col.sortValue;
                const isSorted = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    className={cn(
                      'whitespace-nowrap border-b border-line bg-table-head font-semibold text-table-head-text',
                      compact ? 'px-2 py-1.5 text-[11.5px]' : 'px-3 py-[10px] text-[12px]',
                      stickyHeader && 'sticky top-0 z-10',
                      col.align === 'end' ? 'text-end' : 'text-start',
                      col.className,
                    )}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col)}
                        className="inline-flex items-center gap-1 font-semibold text-inherit hover:text-brand"
                      >
                        <span>{col.header}</span>
                        {isSorted ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="h-3 w-3" />
                          ) : (
                            <ArrowDown className="h-3 w-3" />
                          )
                        ) : null}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className={cn('px-3 text-center text-[13px] text-muted', compact ? 'py-5' : 'py-8')}>
                  {emptyText}
                </td>
              </tr>
            ) : (
              visibleRows.map((row, idx) => {
                const globalIdx = paginated ? pagination.startIndex + idx : idx;
                return (
                <tr
                  key={getRowKey(row, globalIdx)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn(
                    'border-b border-line-soft even:bg-row-alt last:border-b-0 hover:bg-brand-tint/70',
                    onRowClick && 'cursor-pointer',
                  )}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={cn(
                        'whitespace-nowrap first:font-medium',
                        compact ? 'px-2 py-1.5 text-[12px]' : 'px-3 py-[10px] text-[12.5px]',
                        col.align === 'end' ? 'num text-end' : 'text-start',
                        col.className,
                      )}
                    >
                      {col.render(row, globalIdx)}
                    </td>
                  ))}
                </tr>
                );
              })
            )}
          </tbody>
          {hasFooter && sortedRows.length > 0 ? (
            <tfoot>
              <tr>
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={cn(
                      'border-t border-line bg-row-total font-semibold text-ink',
                      compact ? 'px-2 py-1.5 text-[12px]' : 'px-3 py-[10px] text-[12.5px]',
                      fillHeight && stickyHeader && 'sticky bottom-0 z-10',
                      col.align === 'end' ? 'num text-end' : 'text-start',
                    )}
                  >
                    {col.footer ?? ''}
                  </td>
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      {paginated ? (
        <PaginationBar
          page={pagination.page}
          pageSize={pagination.pageSize}
          totalCount={sortedRows.length}
          onPageChange={pagination.setPage}
        />
      ) : null}
    </div>
  );
}
