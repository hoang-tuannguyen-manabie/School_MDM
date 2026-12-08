import React from 'react';
import { cn } from '@school-mdm/ui';
import { MaterialIcon } from './MaterialIcon';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'danger'
  | 'icon'
  | 'teacher-primary'
  | 'teacher-secondary'
  | 'teacher-danger';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  icon?: string;
  iconClassName?: string;
  iconSize?: number;
  compact?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-on-accent hover:bg-light-tertiary-container hover:text-light-on-tertiary-container border border-transparent',
  secondary:
    'bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container',
  ghost:
    'bg-transparent border border-transparent text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface',
  danger:
    'bg-light-error text-light-on-error hover:bg-light-error-container hover:text-light-on-error-container border border-transparent',
  icon:
    'w-7 h-7 p-0 justify-center rounded border border-light-outline-variant bg-light-surface text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface',
  'teacher-primary':
    'bg-teacher-primary text-teacher-on-primary hover:bg-teacher-primary-container border border-transparent rounded px-4 py-2 text-[13px]',
  'teacher-secondary':
    'border border-teacher-outline-variant bg-teacher-surface-low hover:bg-teacher-surface-container text-teacher-on-surface rounded px-3 py-2 text-[13px]',
  'teacher-danger':
    'bg-teacher-error text-teacher-on-error hover:bg-teacher-error-container hover:text-teacher-on-error-container border border-transparent rounded px-3 py-2 text-[13px]',
};

export function Button({
  variant = 'secondary',
  icon,
  iconClassName,
  iconSize = 15,
  compact = false,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps): React.ReactElement {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded font-label text-label-lg whitespace-nowrap transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50 disabled:cursor-not-allowed',
        variant !== 'icon' &&
          !variant.startsWith('teacher-') &&
          (compact ? 'px-2 py-1' : 'px-gutter-md py-1'),
        VARIANT_CLASSES[variant],
        className,
      )}
      {...rest}
    >
      {icon && <MaterialIcon name={icon} size={iconSize} className={iconClassName} />}
      {children}
    </button>
  );
}
