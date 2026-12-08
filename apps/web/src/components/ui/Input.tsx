import React from 'react';
import { cn } from '@school-mdm/ui';
import { MaterialIcon } from './MaterialIcon';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  leadingIcon?: string;
  containerClassName?: string;
}

export function Input({
  leadingIcon,
  containerClassName,
  className,
  ...rest
}: InputProps): React.ReactElement {
  return (
    <div className={cn('relative flex items-center', containerClassName)}>
      {leadingIcon && (
        <MaterialIcon
          name={leadingIcon}
          size={15}
          className="text-light-on-surface-variant absolute left-2.5 pointer-events-none"
        />
      )}
      <input
        className={cn(
          'w-full bg-light-surface-container-low border border-light-outline-variant rounded py-1 text-body-sm text-light-on-surface placeholder:text-light-outline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus:border-accent',
          leadingIcon ? 'pl-8 pr-2.5' : 'px-2.5',
          className,
        )}
        {...rest}
      />
    </div>
  );
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  className?: string;
}

export function Select({ className, children, ...rest }: SelectProps): React.ReactElement {
  return (
    <select
      className={cn(
        'bg-light-surface-container-low border border-light-outline-variant rounded px-2.5 py-1 text-body-sm text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus:border-accent',
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
}
