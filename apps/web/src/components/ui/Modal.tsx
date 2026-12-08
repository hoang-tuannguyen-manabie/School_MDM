import React from 'react';
import { cn } from '@school-mdm/ui';
import { MaterialIcon } from './MaterialIcon';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  maxWidthClass = 'max-w-lg',
  children,
}: ModalProps): React.ReactElement | null {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={cn(
          'w-full bg-light-surface border border-light-outline-variant rounded-md shadow-[0_4px_12px_rgba(15,23,42,0.12)] overflow-hidden',
          maxWidthClass,
        )}
      >
        <div className="px-gutter-lg py-3 border-b border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {icon && <MaterialIcon name={icon} size={18} className="text-accent" />}
            <div className="min-w-0">
              <h3 className="font-title text-title-md text-light-on-surface truncate">{title}</h3>
              {subtitle && (
                <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="w-7 h-7 inline-flex items-center justify-center rounded border border-light-outline-variant bg-light-surface text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface"
          >
            <MaterialIcon name="close" size={16} />
          </button>
        </div>
        <div className="p-gutter-lg">{children}</div>
      </div>
    </div>
  );
}
