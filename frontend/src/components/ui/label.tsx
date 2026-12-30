import * as React from 'react';
import { cn } from '@/lib/utils';

export interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  required?: boolean;
}

export const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, children, required, ...props }, ref) => (
    <label
      ref={ref}
      className={cn('text-[12.5px] font-medium text-ink', className)}
      {...props}
    >
      {children}
      {required ? (
        <span className="ms-0.5 text-danger" aria-hidden="true">
          *
        </span>
      ) : null}
    </label>
  ),
);
Label.displayName = 'Label';
