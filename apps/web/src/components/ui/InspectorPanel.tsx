import React from 'react';
import { cn } from '@school-mdm/ui';
import { MaterialIcon } from './MaterialIcon';

export interface InspectorTabOption {
  id: string;
  label: string;
}

export interface InspectorPanelProps {
  title: string;
  icon?: string;
  rightBadge?: React.ReactNode;
  tabs?: InspectorTabOption[];
  activeTab?: string;
  onTabChange?: (tabId: string) => void;
  ariaLabel?: string;
  children: React.ReactNode;
  className?: string;
}

export function InspectorPanel({
  title,
  icon = 'tune',
  rightBadge,
  tabs,
  activeTab,
  onTabChange,
  ariaLabel = 'Bảng kiểm tra chi tiết',
  children,
  className,
}: InspectorPanelProps): React.ReactElement {
  return (
    <aside
      aria-label={ariaLabel}
      className={cn(
        'w-[280px] shrink-0 bg-light-surface border-l border-light-outline-variant flex flex-col min-h-0',
        className,
      )}
    >
      <div className="h-10 px-gutter-md border-b border-light-outline-variant flex items-center justify-between shrink-0 gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {icon && <MaterialIcon name={icon} size={16} className="text-accent" />}
          <span className="font-title text-title-sm text-light-on-surface truncate">{title}</span>
        </div>
        {rightBadge}
      </div>

      {tabs && tabs.length > 0 && (
        <div
          role="tablist"
          aria-label="Mục kiểm tra"
          className="flex items-center border-b border-light-outline-variant px-3 gap-3 shrink-0 overflow-x-auto"
        >
          {tabs.map((tab) => {
            const selected = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => onTabChange?.(tab.id)}
                className={cn(
                  'py-2 border-b-2 font-label text-[11px] font-semibold whitespace-nowrap transition-colors duration-state-change shrink-0',
                  selected
                    ? 'border-accent text-accent'
                    : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface',
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="p-gutter-md flex flex-col gap-gutter-md overflow-y-auto flex-1">
        {children}
      </div>
    </aside>
  );
}

export interface PropertyRow {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  valueClassName?: string;
}

export function PropertyList({ rows }: { rows: PropertyRow[] }): React.ReactElement {
  return (
    <dl className="divide-y divide-light-outline-variant border border-light-outline-variant rounded">
      {rows.map((row) => (
        <div
          key={row.label}
          className="px-gutter-sm py-1.5 flex items-center justify-between gap-2"
        >
          <dt className="font-body text-body-sm text-light-on-surface-variant shrink-0">
            {row.label}
          </dt>
          <dd
            className={cn(
              'text-right truncate',
              row.mono
                ? 'font-mono text-mono-xs tabular-nums'
                : 'font-body text-body-sm',
              row.valueClassName ?? 'text-light-on-surface',
            )}
          >
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
