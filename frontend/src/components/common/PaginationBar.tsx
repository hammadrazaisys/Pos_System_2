import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

export const DEFAULT_PAGE_SIZE = 12;

export function getTotalPages(totalCount: number, pageSize = DEFAULT_PAGE_SIZE): number {
  const safeSize = Math.max(1, pageSize);
  return Math.max(1, Math.ceil(Math.max(0, totalCount) / safeSize));
}

export function clampPage(page: number, totalCount: number, pageSize = DEFAULT_PAGE_SIZE): number {
  const totalPages = getTotalPages(totalCount, pageSize);
  return Math.min(totalPages, Math.max(1, Math.floor(page) || 1));
}

export function usePaginationState(
  totalCount: number,
  resetKey?: string | number,
  pageSize = DEFAULT_PAGE_SIZE,
) {
  const [rawPage, setRawPage] = React.useState(1);
  const prevResetRef = React.useRef(resetKey);

  React.useEffect(() => {
    if (prevResetRef.current !== resetKey) {
      prevResetRef.current = resetKey;
      setRawPage(1);
    }
  }, [resetKey]);

  const effectiveRawPage = prevResetRef.current !== resetKey ? 1 : rawPage;
  const totalPages = getTotalPages(totalCount, pageSize);
  const page = clampPage(effectiveRawPage, totalCount, pageSize);
  const startIndex = totalCount === 0 ? 0 : (page - 1) * pageSize;
  const endIndex = totalCount === 0 ? 0 : Math.min(totalCount, startIndex + pageSize);

  const setPage = React.useCallback(
    (next: number | ((current: number) => number)) => {
      setRawPage((current) => {
        const value = typeof next === 'function' ? next(current) : next;
        return Math.max(1, Math.floor(value) || 1);
      });
    },
    [],
  );

  return {
    page,
    pageSize,
    totalCount,
    totalPages,
    startIndex,
    endIndex,
    setPage,
  };
}

export function useClientPagination<T>(
  rows: readonly T[],
  resetKey?: string | number,
  pageSize = DEFAULT_PAGE_SIZE,
) {
  const state = usePaginationState(rows.length, resetKey, pageSize);
  const pageRows = React.useMemo(
    () => rows.slice(state.startIndex, state.endIndex),
    [rows, state.endIndex, state.startIndex],
  );
  return {
    ...state,
    pageRows,
  };
}

export interface PaginationBarProps {
  page: number;
  pageSize?: number;
  totalCount: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
  className?: string;
}

export function PaginationBar({
  page,
  pageSize = DEFAULT_PAGE_SIZE,
  totalCount,
  onPageChange,
  disabled = false,
  className,
}: PaginationBarProps) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl' || i18n.language === 'ur';
  const totalPages = getTotalPages(totalCount, pageSize);
  const safePage = clampPage(page, totalCount, pageSize);
  const from = totalCount === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const to = totalCount === 0 ? 0 : Math.min(totalCount, safePage * pageSize);
  const canPrev = !disabled && safePage > 1;
  const canNext = !disabled && safePage < totalPages;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (disabled) return;
    if (e.key === 'Home') {
      if (safePage !== 1) {
        e.preventDefault();
        onPageChange(1);
      }
      return;
    }
    if (e.key === 'End') {
      if (safePage !== totalPages) {
        e.preventDefault();
        onPageChange(totalPages);
      }
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const goPrev = isRtl ? e.key === 'ArrowRight' : e.key === 'ArrowLeft';
      if (goPrev && canPrev) {
        e.preventDefault();
        onPageChange(safePage - 1);
      } else if (!goPrev && canNext) {
        e.preventDefault();
        onPageChange(safePage + 1);
      }
    }
  };

  return (
    <nav
      aria-label={t('pagination.label', 'Table pagination')}
      data-testid="pagination-bar"
      onKeyDown={handleKeyDown}
      className={cn(
        'mt-1.5 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-[6px] border border-line bg-surface px-2.5 py-1.5 text-[11.5px] text-muted',
        className,
      )}
    >
      <div className="font-medium text-ink" aria-live="polite">
        {totalCount === 0 ? (
          t('pagination.showingEmpty', 'Showing 0 of 0')
        ) : (
          <span>
            {t('pagination.showingPrefix', 'Showing')}{' '}
            <bdi className="num-ltr" dir="ltr">
              {from}–{to}
            </bdi>{' '}
            {t('pagination.of', 'of')}{' '}
            <bdi className="num-ltr" dir="ltr">
              {totalCount}
            </bdi>
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <span className="whitespace-nowrap text-muted">
          {t('pagination.pagePrefix', 'Page')}{' '}
          <bdi className="num-ltr" dir="ltr">
            {safePage}
          </bdi>{' '}
          {t('pagination.of', 'of')}{' '}
          <bdi className="num-ltr" dir="ltr">
            {totalPages}
          </bdi>
        </span>
        <div className="inline-flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            disabled={!canPrev}
            onClick={() => onPageChange(safePage - 1)}
            aria-label={t('pagination.previousPage', 'Previous page')}
            className="h-7 gap-1 px-2 text-[11.5px]"
          >
            {isRtl ? (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{t('pagination.previous', 'Previous')}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!canNext}
            onClick={() => onPageChange(safePage + 1)}
            aria-label={t('pagination.nextPage', 'Next page')}
            className="h-7 gap-1 px-2 text-[11.5px]"
          >
            <span>{t('pagination.next', 'Next')}</span>
            {isRtl ? (
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>
    </nav>
  );
}
