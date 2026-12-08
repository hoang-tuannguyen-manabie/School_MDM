import React from 'react';
import { cn } from '@school-mdm/ui';
import { MaterialIcon } from './MaterialIcon';

export interface WorkspaceTabItem {
  id: string;
  label: string;
  icon: string;
  path: string;
  closable?: boolean;
}

export interface WorkspaceTabsProps {
  tabs: WorkspaceTabItem[];
  activeTabId: string;
  onSelect: (tabId: string) => void;
  onClose: (tabId: string) => void;
}

export function WorkspaceTabs({
  tabs,
  activeTabId,
  onSelect,
  onClose,
}: WorkspaceTabsProps): React.ReactElement {
  return (
    <div className="bg-light-surface-container border-b border-light-outline-variant shrink-0">
      <div role="tablist" aria-label="Các tab đang mở" className="flex items-center overflow-x-auto">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onSelect(tab.id)}
              className={cn(
                'inline-flex items-center gap-gutter-sm px-gutter-md py-2 border-r border-light-outline-variant border-t-2 shrink-0 transition-colors duration-state-change',
                isActive
                  ? 'bg-light-surface border-t-accent text-light-on-surface'
                  : 'bg-light-surface-container border-t-transparent text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface',
              )}
            >
              <MaterialIcon
                name={tab.icon}
                size={15}
                className={isActive ? 'text-accent' : undefined}
              />
              <span className="font-label text-label-lg">{tab.label}</span>
              {tab.closable !== false && tabs.length > 1 && (
                <span
                  role="button"
                  aria-label={`Đóng tab ${tab.label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose(tab.id);
                  }}
                  className="inline-flex items-center justify-center rounded-sm text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-high ml-1 p-0.5"
                >
                  <MaterialIcon name="close" size={14} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
