import * as React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface EditableGridColumn<T> {
  key: string;
  header: string;
  width?: string;
  align?: 'start' | 'end';
  renderCell: (row: T, index: number) => React.ReactNode;
  footer?: React.ReactNode;
}

export interface EditableGridProps<T> {
  columns: Array<EditableGridColumn<T>>;
  rows: T[];
  getRowKey: (row: T, index: number) => string;
  onAddRow?: () => void;
  onRemoveRow?: (index: number) => void;
  addRowLabel?: string;
  removeRowLabel?: string;
  minHeightClass?: string;
  tableMinWidthClass?: string;
  className?: string;
  compact?: boolean;
  fillHeight?: boolean;
}

/**
 * Reusable editable transaction grid matching V34 pale-blue sticky header and compact cell geometry.
 * Used as foundation for F2–F5 purchase, sales, payment, and voucher entry grids.
 */
export function EditableGrid<T>({
  columns,
  rows,
  getRowKey,
  onAddRow,
  onRemoveRow,
  addRowLabel = '+ Add row',
  removeRowLabel = 'Remove row',
  minHeightClass,
  tableMinWidthClass = 'min-w-[650px]',
  className,
  compact = false,
  fillHeight = false,
}: EditableGridProps<T>) {
  const showFooter = columns.some((c) => c.footer !== undefined);
  const resolvedMinHeightClass =
    minHeightClass ?? (fillHeight ? 'min-h-[120px] flex-1' : 'min-h-[220px] max-h-[48vh]');

  return (
    <div
      className={cn(
        'erp-grid-compact overflow-hidden rounded-[6px] border border-line bg-surface',
        fillHeight && 'flex min-h-0 flex-1 flex-col',
        className,
      )}
    >
      <div
        className={cn(
          'thin-scroll overflow-auto',
          fillHeight && 'flex-1',
          resolvedMinHeightClass,
        )}
      >
        <table className={cn('w-full table-fixed border-collapse', tableMinWidthClass)}>
          <thead>
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={col.width ? { width: col.width } : undefined}
                  className={cn(
                    'sticky top-0 z-10 border-b border-line border-e border-e-line-soft bg-table-head font-semibold text-table-head-text last:border-e-0',
                    compact ? 'px-1.5 py-1.5 text-[11.5px]' : 'px-2 py-2 text-[12px]',
                    col.align === 'end' ? 'text-end' : 'text-start',
                  )}
                >
                  {col.header}
                </th>
              ))}
              {onRemoveRow ? (
                <th
                  className={cn(
                    'sticky top-0 z-10 w-[40px] border-b border-line bg-table-head px-1 text-center font-semibold text-table-head-text',
                    compact ? 'py-1.5 text-[11.5px]' : 'py-2 text-[12px]',
                  )}
                />
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr
                key={getRowKey(row, idx)}
                className="border-b border-line-soft even:bg-row-alt last:border-b-0"
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={cn(
                      'border-e border-e-line-soft align-middle text-[12px] last:border-e-0',
                      compact
                        ? 'px-1.5 py-1 [&_button[role="combobox"]]:!h-7 [&_button[role="combobox"]]:!min-h-[28px] [&_button[role="combobox"]]:px-1.5 [&_button[role="combobox"]]:py-0.5 [&_button[role="combobox"]]:text-[12px] [&_input]:!h-7 [&_input]:!min-h-[28px] [&_input]:px-1.5 [&_input]:py-0.5 [&_input]:text-[12px] [&_select]:!h-7 [&_select]:!min-h-[28px] [&_select]:px-1 [&_select]:py-0.5 [&_select]:text-[11.5px]'
                        : 'px-2 py-1.5',
                      col.align === 'end' ? 'num text-end' : 'text-start',
                    )}
                  >
                    {col.renderCell(row, idx)}
                  </td>
                ))}
                {onRemoveRow ? (
                  <td className={cn('px-1 text-center align-middle', compact ? 'py-1' : 'py-1.5')}>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      aria-label={removeRowLabel}
                      onClick={() => onRemoveRow(idx)}
                      className={cn('px-0', compact ? '!h-7 !min-h-[28px] w-7' : 'h-7 w-7')}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
          {showFooter ? (
            <tfoot>
              <tr className="border-t border-line bg-row-total">
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={cn(
                      'font-semibold text-ink',
                      compact ? 'px-1.5 py-1.5 text-[12px]' : 'px-2 py-2 text-[12.5px]',
                      fillHeight && 'sticky bottom-0 z-10 border-t border-line bg-row-total',
                      col.align === 'end' ? 'num text-end' : 'text-start',
                    )}
                  >
                    {col.footer ?? ''}
                  </td>
                ))}
                {onRemoveRow ? (
                  <td
                    className={cn(
                      fillHeight && 'sticky bottom-0 z-10 border-t border-line bg-row-total',
                    )}
                  />
                ) : null}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      {onAddRow ? (
        <div
          className={cn(
            'shrink-0 border-t border-line bg-brand-tint',
            compact ? 'px-2 py-1' : 'px-2.5 py-2',
          )}
        >
          <Button type="button" variant="default" size="sm" onClick={onAddRow}>
            <Plus className="h-3.5 w-3.5" />
            <span>{addRowLabel.replace(/^\+\s*/, '')}</span>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
