import React from 'react';
import { cn } from '@school-mdm/ui';
import { MaterialIcon } from './MaterialIcon';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  sorted?: 'asc' | 'desc';
  headerClassName?: string;
  cellClassName?: string;
  render: (row: T) => React.ReactNode;
}

export interface DataTableProps<T> {
  rows: T[];
  columns: DataTableColumn<T>[];
  getRowId: (row: T) => string;
  selectedIds?: Set<string>;
  activeRowId?: string | null;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: () => void;
  onRowClick?: (row: T) => void;
  emptyState?: React.ReactNode;
  pagination?: {
    page: number;
    totalPages: number;
    totalItems: number;
    pageSize: number;
    itemLabel?: string;
    onPageChange: (page: number) => void;
  };
  className?: string;
}

export function DataTable<T>({
  rows,
  columns,
  getRowId,
  selectedIds,
  activeRowId,
  onToggleSelect,
  onToggleSelectAll,
  onRowClick,
  emptyState,
  pagination,
  className,
}: DataTableProps<T>): React.ReactElement {
  const selectable = Boolean(selectedIds && onToggleSelect);
  const allChecked =
    selectable && rows.length > 0 && rows.every((row) => selectedIds!.has(getRowId(row)));

  const startIdx = pagination ? (pagination.page - 1) * pagination.pageSize + 1 : 1;
  const endIdx = pagination
    ? Math.min(pagination.totalItems, pagination.page * pagination.pageSize)
    : rows.length;

  return (
    <div
      className={cn(
        'w-full overflow-x-auto border border-light-outline-variant rounded bg-light-surface',
        className,
      )}
    >
      <table className="w-full border-collapse text-left">
        <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
          <tr>
            {selectable && (
              <th scope="col" className="w-8 px-2 py-2">
                <input
                  type="checkbox"
                  checked={allChecked}
                  onChange={() => onToggleSelectAll?.()}
                  aria-label="Chọn tất cả dòng"
                  className="rounded-sm border-light-outline text-accent focus:ring-accent"
                />
              </th>
            )}
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                aria-sort={col.sorted ? (col.sorted === 'asc' ? 'ascending' : 'descending') : undefined}
                className={cn('px-2 py-2 whitespace-nowrap', col.headerClassName)}
              >
                <span
                  className={cn(
                    'font-label text-label-sm uppercase tracking-wider inline-flex items-center gap-1',
                    col.sorted ? 'text-accent' : 'text-light-on-surface-variant',
                  )}
                >
                  {col.header}
                  {col.sorted && (
                    <MaterialIcon
                      name={col.sorted === 'asc' ? 'arrow_upward' : 'arrow_downward'}
                      size={13}
                    />
                  )}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-light-outline-variant">
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length + (selectable ? 1 : 0)}
                className="px-gutter-lg py-8 text-center text-body-sm text-light-on-surface-variant"
              >
                {emptyState ?? 'Chưa có dữ liệu.'}
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const id = getRowId(row);
              const isChecked = Boolean(selectedIds?.has(id));
              const isActive = activeRowId === id;
              return (
                <tr
                  key={id}
                  aria-selected={isActive || isChecked || undefined}
                  onClick={() => onRowClick?.(row)}
                  className={cn(
                    'transition-colors duration-state-change',
                    onRowClick && 'cursor-pointer',
                    isActive
                      ? 'bg-accent-container/40 hover:bg-accent-container/60'
                      : isChecked
                        ? 'bg-accent-container/20 hover:bg-accent-container/40'
                        : 'hover:bg-light-surface-container-low',
                  )}
                >
                  {selectable && (
                    <td
                      className="w-8 px-2 py-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => onToggleSelect?.(id)}
                        aria-label={`Chọn ${id}`}
                        className="rounded-sm border-light-outline text-accent focus:ring-accent"
                      />
                    </td>
                  )}
                  {columns.map((col) => (
                    <td key={col.key} className={cn('px-2 py-1.5', col.cellClassName)}>
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
      </table>

      {pagination && pagination.totalItems > 0 && (
        <div className="px-gutter-md py-2 bg-light-surface-container-low border-t border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            Hiển thị {startIdx}–{endIdx} / {pagination.totalItems} {pagination.itemLabel ?? 'mục'}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => pagination.onPageChange(pagination.page - 1)}
              className="px-2 py-0.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container font-label text-label-sm disabled:bg-light-surface-container disabled:text-light-on-surface-variant disabled:cursor-not-allowed"
            >
              Trước
            </button>
            {Array.from({ length: Math.min(5, pagination.totalPages) }, (_, idx) => {
              const p = idx + 1;
              const isCurrent = p === pagination.page;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => pagination.onPageChange(p)}
                  className={cn(
                    'px-2 py-0.5 rounded border font-label text-label-sm tabular-nums',
                    isCurrent
                      ? 'border-accent bg-accent text-on-accent'
                      : 'border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container',
                  )}
                >
                  {p}
                </button>
              );
            })}
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => pagination.onPageChange(pagination.page + 1)}
              className="px-2 py-0.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container font-label text-label-sm disabled:bg-light-surface-container disabled:text-light-on-surface-variant disabled:cursor-not-allowed"
            >
              Sau
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
