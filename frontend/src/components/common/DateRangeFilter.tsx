import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { COMPACT_INPUT_CLASS } from '@/hooks/useKeyboardFormNav';
import { cn } from '@/lib/utils';

export interface DateRangeFilterProps {
  from: string;
  to: string;
  search: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onSearchChange: (value: string) => void;
  onToday: () => void;
  onReset: () => void;
  asOfOnly?: boolean;
  compact?: boolean;
  extraControls?: React.ReactNode;
}

export function DateRangeFilter({
  from,
  to,
  search,
  onFromChange,
  onToChange,
  onSearchChange,
  onToday,
  onReset,
  asOfOnly = false,
  compact = false,
  extraControls,
}: DateRangeFilterProps) {
  const { t } = useTranslation();
  const labelClass = compact
    ? 'shrink-0 whitespace-nowrap text-[11.5px] leading-tight'
    : 'shrink-0 whitespace-nowrap';
  const inputClass = compact ? COMPACT_INPUT_CLASS : undefined;

  return (
    <div
      data-kb-nav="true"
      className={cn(
        'flex w-full flex-wrap',
        compact ? 'items-center gap-x-2.5 gap-y-1.5' : 'items-end gap-4',
      )}
    >
      {extraControls}
      {!asOfOnly ? (
        <div className={cn(compact ? 'flex items-center gap-1.5' : 'grid min-w-[150px] gap-1.5')}>
          <Label className={labelClass}>{t('common.from')}</Label>
          <Input
            type="date"
            className={cn(inputClass, compact && 'w-[126px]')}
            value={from}
            onChange={(e) => onFromChange(e.target.value)}
          />
        </div>
      ) : null}
      <div className={cn(compact ? 'flex items-center gap-1.5' : 'grid min-w-[150px] gap-1.5')}>
        <Label className={labelClass}>{t('common.to')}</Label>
        <Input
          type="date"
          className={cn(inputClass, compact && 'w-[126px]')}
          value={to}
          onChange={(e) => onToChange(e.target.value)}
        />
      </div>
      <div
        className={cn(
          compact
            ? 'flex min-w-[170px] flex-1 items-center gap-1.5 sm:max-w-[260px]'
            : 'grid w-full min-w-[200px] gap-1.5 sm:w-[250px]',
        )}
      >
        <Label className={labelClass}>{t('common.search')}</Label>
        <Input
          type="text"
          className={inputClass}
          value={search}
          placeholder={t('common.searchPlaceholder')}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </div>
      <div className={cn('flex items-center', compact ? 'gap-1.5' : 'gap-2')}>
        <Button type="button" size={compact ? 'sm' : 'default'} onClick={onToday}>
          {t('common.today')}
        </Button>
        <Button type="button" size={compact ? 'sm' : 'default'} onClick={onReset}>
          {t('common.resetFilters')}
        </Button>
      </div>
    </div>
  );
}
