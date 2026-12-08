import React from 'react';
import { cn } from '@school-mdm/ui';

export interface MaterialIconProps {
  name: string;
  size?: number;
  filled?: boolean;
  className?: string;
}

export function MaterialIcon({
  name,
  size = 16,
  filled = false,
  className,
}: MaterialIconProps): React.ReactElement {
  return (
    <span
      className={cn('material-symbols-outlined shrink-0', className)}
      style={{
        fontSize: `${size}px`,
        fontVariationSettings: filled
          ? "'FILL' 1, 'wght' 400, 'GRAD' 0, 'opsz' 20"
          : "'FILL' 0, 'wght' 400, 'GRAD' 0, 'opsz' 20",
      }}
      aria-hidden="true"
    >
      {name}
    </span>
  );
}
