import React from 'react';
import { cn } from '@school-mdm/ui';

export type StitchStatusTone =
  | 'online'
  | 'live'
  | 'success'
  | 'warning'
  | 'low-bat'
  | 'offline'
  | 'idle'
  | 'pending'
  | 'sent'
  | 'acknowledged'
  | 'failed'
  | 'error'
  | 'unsupported';

const TONE_MAP: Record<
  StitchStatusTone,
  { container: string; dot?: string }
> = {
  online: {
    container: 'bg-success-container text-on-success-container',
    dot: 'bg-success',
  },
  live: {
    container: 'bg-success-container text-on-success-container',
    dot: 'bg-success',
  },
  success: {
    container: 'bg-success-container text-on-success-container',
  },
  warning: {
    container: 'bg-warning-container text-on-warning-container',
    dot: 'bg-warning',
  },
  'low-bat': {
    container: 'bg-warning-container text-on-warning-container',
    dot: 'bg-warning',
  },
  offline: {
    container: 'bg-pending-container text-on-pending-container',
    dot: 'bg-pending',
  },
  idle: {
    container: 'bg-pending-container text-on-pending-container',
  },
  pending: {
    container: 'bg-pending-container text-on-pending-container',
  },
  sent: {
    container: 'bg-accent-container text-on-accent-container',
  },
  acknowledged: {
    container: 'bg-acknowledged-container text-on-acknowledged-container',
  },
  failed: {
    container: 'bg-light-error-container text-light-on-error-container',
  },
  error: {
    container: 'bg-light-error-container text-light-on-error-container',
    dot: 'bg-light-error',
  },
  unsupported: {
    container: 'bg-light-surface-container-high text-light-on-surface-variant',
  },
};

export interface StatusBadgeProps {
  tone: StitchStatusTone;
  label: string;
  showDot?: boolean;
  pill?: boolean;
  className?: string;
}

export function StatusBadge({
  tone,
  label,
  showDot = false,
  pill = false,
  className,
}: StatusBadgeProps): React.ReactElement {
  const styles = TONE_MAP[tone];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-0.5 font-label text-label-sm whitespace-nowrap',
        pill ? 'rounded-full px-2.5 py-1' : 'rounded',
        styles.container,
        className,
      )}
    >
      {showDot && styles.dot && (
        <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', styles.dot)} aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}

export function NumericBadge({
  count,
  tone = 'error',
  className,
}: {
  count: number | string;
  tone?: 'error' | 'secondary' | 'accent';
  className?: string;
}): React.ReactElement {
  const toneClass =
    tone === 'error'
      ? 'bg-light-error text-light-on-error'
      : tone === 'accent'
        ? 'bg-accent text-on-accent'
        : 'bg-teacher-secondary-container text-teacher-on-secondary-container';

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center px-1.5 py-0.5 rounded font-label text-label-sm tabular-nums',
        toneClass,
        className,
      )}
    >
      {count}
    </span>
  );
}
