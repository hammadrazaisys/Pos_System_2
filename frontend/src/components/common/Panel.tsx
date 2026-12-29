import * as React from 'react';
import { cn } from '@/lib/utils';

export interface PanelProps {
  title?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  headerClassName?: string;
  bodyClassName?: string;
  padded?: boolean;
  compact?: boolean;
}

export function Panel({
  title,
  actions,
  children,
  className,
  headerClassName,
  bodyClassName,
  padded = true,
  compact = false,
}: PanelProps) {
  return (
    <section
      data-erp-panel="true"
      className={cn(
        'overflow-hidden rounded-[8px] border border-line bg-surface',
        compact ? 'mb-2' : 'mb-5',
        className,
      )}
    >
      {title || actions ? (
        <div
          className={cn(
            'flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line-soft',
            compact ? 'px-3.5 py-1.5' : 'gap-3 px-5 py-3.5',
            headerClassName,
          )}
        >
          {title ? (
            <h2
              className={cn(
                'font-semibold text-ink',
                compact ? 'text-[13.5px] leading-snug' : 'text-[16px]',
              )}
            >
              {title}
            </h2>
          ) : (
            <span />
          )}
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className={cn(padded && (compact ? 'p-2.5' : 'p-5'), bodyClassName)}>{children}</div>
    </section>
  );
}
