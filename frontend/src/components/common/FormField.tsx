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
  children,
  className,
}: FormFieldProps) {
  return (
    <div className={cn('grid min-w-0', compact ? 'gap-0.5' : 'gap-1.5', className)}>
      <Label
        htmlFor={htmlFor}
        required={required}
        className={compact ? 'text-[11.5px] leading-tight' : undefined}
      >
        {label}
      </Label>
      {children}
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
