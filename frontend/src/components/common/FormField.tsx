import * as React from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  hint?: string;
  compact?: boolean;
  /** Default is 'inline' when compact is true, 'stacked' otherwise. */
  layout?: 'inline' | 'stacked';
  labelClassName?: string;
  children: React.ReactNode;
  className?: string;
}

export function FormField({
  label,
  htmlFor,
  required,
  error,
  hint,
  compact = false,
  layout,
  labelClassName,
  children,
  className,
}: FormFieldProps) {
  const effectiveLayout = layout ?? (compact ? 'inline' : 'stacked');
  const isInline = effectiveLayout === 'inline';

  return (
    <div className={cn('min-w-0', compact ? 'flex flex-col gap-0.5' : 'grid gap-1.5', className)}>
      {isInline ? (
        <div className="flex min-w-0 items-center gap-1.5">
          <Label
            htmlFor={htmlFor}
            required={required}
            className={cn(
              'shrink-0 max-w-[46%] text-[11.5px] leading-[1.15] text-ink',
              labelClassName,
            )}
          >
            {label}
          </Label>
          <div className="min-w-0 flex-1">{children}</div>
        </div>
      ) : (
        <>
          <Label
            htmlFor={htmlFor}
            required={required}
            className={cn(compact ? 'text-[11.5px] leading-tight' : undefined, labelClassName)}
          >
            {label}
          </Label>
          {children}
        </>
      )}
      {hint && !error ? (
        <span className={cn('text-muted', compact ? 'text-[10.5px] leading-tight' : 'text-[11.5px]')}>
          {hint}
        </span>
      ) : null}
      {error ? (
        <span role="alert" className={cn('text-danger', compact ? 'text-[11px] leading-tight' : 'text-[12px]')}>
          {error}
        </span>
      ) : null}
    </div>
  );
}
