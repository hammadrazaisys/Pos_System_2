import * as React from 'react';
import { cn } from '@/lib/utils';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  className?: string;
  compact?: boolean;
}

export function PageHeader({ title, subtitle, actions, className, compact = false }: PageHeaderProps) {
  if (compact) {
    return (
      <div className={cn('mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2', className)}>
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h1 className="text-[18px] font-semibold leading-tight text-navy">{title}</h1>
          {subtitle ? <p className="text-[11.5px] text-muted">{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-1.5">{actions}</div> : null}
      </div>
    );
  }

  return (
    <div className={cn('mb-5 flex flex-wrap items-center justify-between gap-4', className)}>
      <div className="min-w-0">
        <h1 className="text-[24px] font-semibold leading-tight text-navy">{title}</h1>
        {subtitle ? <p className="mt-1 text-[13px] text-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
