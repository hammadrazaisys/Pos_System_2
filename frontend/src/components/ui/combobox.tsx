import * as React from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { focusRelativeField } from '@/hooks/useKeyboardFormNav';

export interface ComboboxOption {
  value: string;
  label: string;
  code?: string;
  meta?: string;
  badge?: string;
  badgeVariant?: 'brand' | 'muted' | 'warn';
}

export interface SearchComboboxProps {
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  id?: string;
  /** Move focus to next editable form field after selecting an option (default true). */
  autoAdvance?: boolean;
  /** Optional custom focus handler after selection (e.g. jump to newly added invoice row rate). */
  onAfterSelect?: (value: string) => void;
}

function filterComboboxOptions(options: ComboboxOption[], query: string): ComboboxOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return options;
  return options.filter(
    (o) =>
      o.label.toLowerCase().includes(q) ||
      (o.code && o.code.toLowerCase().includes(q)) ||
      (o.meta && o.meta.toLowerCase().includes(q)) ||
      (o.badge && o.badge.toLowerCase().includes(q)),
  );
}

/**
 * Viewport-aware, portal-rendered searchable combobox matching PRD/TRD dropdown rules:
 * anchored to input width, keyboard navigable (ArrowUp/ArrowDown/Enter/Escape), no scroll-container clipping.
 */
export function SearchCombobox({
  options,
  value,
  onChange,
  placeholder = 'Select...',
  emptyText = 'No matching records',
  disabled = false,
  className,
  ariaLabel,
  id,
  autoAdvance = true,
  onAfterSelect,
}: SearchComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [highlightIndex, setHighlightIndex] = React.useState(0);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const optionRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const pendingAdvanceRef = React.useRef<'next' | 'prev' | 'custom' | null>(null);
  const pendingSelectedValueRef = React.useRef<string>('');
  const seededQueryRef = React.useRef(false);
  const [triggerWidth, setTriggerWidth] = React.useState<number>(280);
  const listboxId = React.useId();

  const selectedOption = React.useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  );

  const filtered = React.useMemo(
    () => filterComboboxOptions(options, query),
    [options, query],
  );

  React.useEffect(() => {
    if (!open) return;
    if (query.trim().length > 0) {
      setHighlightIndex(0);
      return;
    }
    const selectedIdx = filtered.findIndex((o) => o.value === value);
    setHighlightIndex(selectedIdx >= 0 ? selectedIdx : 0);
    // Intentionally omit `filtered` identity so parent re-renders never reset keyboard highlight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, open]);

  React.useEffect(() => {
    if (!open) return;
    const el = optionRefs.current[highlightIndex];
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [highlightIndex, open, filtered.length]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen && triggerRef.current) {
      setTriggerWidth(Math.max(triggerRef.current.getBoundingClientRect().width, 240));
    }
    setOpen(nextOpen);
    if (!nextOpen) {
      setQuery('');
      seededQueryRef.current = false;
    }
  };

  const openWithOptionalSeed = (seedQuery?: string) => {
    if (disabled) return;
    if (triggerRef.current) {
      setTriggerWidth(Math.max(triggerRef.current.getBoundingClientRect().width, 240));
    }
    if (seedQuery !== undefined) {
      seededQueryRef.current = true;
      setQuery(seedQuery);
    } else if (!seededQueryRef.current) {
      setQuery('');
    }
    setOpen(true);
  };

  const selectOption = (opt: ComboboxOption) => {
    pendingSelectedValueRef.current = opt.value;
    if (onAfterSelect) {
      pendingAdvanceRef.current = 'custom';
    } else if (autoAdvance) {
      pendingAdvanceRef.current = 'next';
    } else {
      pendingAdvanceRef.current = null;
    }
    onChange(opt.value);
    setOpen(false);
    setQuery('');
    seededQueryRef.current = false;
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled || open) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      openWithOptionalSeed();
      return;
    }
    if (e.key === 'Enter' && e.shiftKey) {
      // Allow Shift+Enter on closed trigger to bubble to useKeyboardFormNav to go backward.
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      openWithOptionalSeed();
      return;
    }
    if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      openWithOptionalSeed(e.key);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      pendingAdvanceRef.current = null;
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex((i) => (filtered.length === 0 ? 0 : Math.min(filtered.length - 1, i + 1)));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex((i) => Math.max(0, i - 1));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) {
        pendingAdvanceRef.current = 'prev';
        setOpen(false);
        return;
      }
      if (filtered[highlightIndex]) {
        selectOption(filtered[highlightIndex]);
      }
    }
  };

  const activeOptionId =
    open && filtered[highlightIndex] ? `${listboxId}-opt-${highlightIndex}` : undefined;

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <PopoverPrimitive.Trigger asChild>
        <button
          ref={triggerRef}
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-activedescendant={activeOptionId}
          aria-label={ariaLabel}
          disabled={disabled}
          onKeyDown={handleTriggerKeyDown}
          className={cn(
            'flex h-10 min-h-[40px] w-full items-center justify-between gap-2 rounded-[6px] border border-line bg-surface px-3 py-1.5 text-start text-[13px] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-[#B33132]/15 disabled:cursor-not-allowed disabled:bg-canvas disabled:text-muted',
            className,
          )}
        >
          <span className={cn('truncate', !selectedOption && 'text-muted')}>
            {selectedOption ? (
              <bdi dir="auto">
                {selectedOption.code ? `${selectedOption.code} · ${selectedOption.label}` : selectedOption.label}
              </bdi>
            ) : (
              placeholder
            )}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted" />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          collisionPadding={8}
          onEscapeKeyDown={(e) => {
            e.stopPropagation();
          }}
          onCloseAutoFocus={(e) => {
            const action = pendingAdvanceRef.current;
            pendingAdvanceRef.current = null;
            if (!action) return;
            e.preventDefault();
            const selectedVal = pendingSelectedValueRef.current;
            pendingSelectedValueRef.current = '';
            const trigger = triggerRef.current;
            if (action === 'custom' && onAfterSelect) {
              onAfterSelect(selectedVal);
              return;
            }
            if (trigger) {
              focusRelativeField(trigger, action === 'prev' ? -1 : 1);
            }
          }}
          style={{ width: triggerWidth, maxWidth: 'calc(100vw - 16px)' }}
          className="z-50 overflow-hidden rounded-[6px] border border-brand-border bg-surface shadow-[0_6px_18px_rgba(137,36,38,0.14)]"
        >
          <div className="flex items-center gap-2 border-b border-line bg-brand-tint px-2.5 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted" />
            <input
              type="text"
              autoFocus
              value={query}
              aria-activedescendant={activeOptionId}
              aria-controls={listboxId}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              className="w-full bg-transparent text-[12.5px] text-ink outline-none placeholder:text-muted"
            />
          </div>
          <div id={listboxId} role="listbox" className="thin-scroll max-h-[240px] overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-[12px] text-muted">{emptyText}</div>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightIndex;
                return (
                  <button
                    key={opt.value}
                    id={`${listboxId}-opt-${idx}`}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-highlighted={isHighlighted ? 'true' : undefined}
                    onMouseEnter={() => setHighlightIndex(idx)}
                    onClick={() => selectOption(opt)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 border-b border-line-soft px-3 py-2 text-start text-[12.5px] last:border-b-0',
                      isHighlighted || isSelected ? 'bg-brand-soft text-[#731E20]' : 'bg-surface text-ink hover:bg-brand-tint',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {opt.code ? (
                        <bdi className="num-ltr shrink-0 text-[11.5px] font-medium text-brand">
                          {opt.code}
                        </bdi>
                      ) : null}
                      <bdi dir="auto" className="truncate">
                        {opt.label}
                      </bdi>
                    </span>
                    {opt.meta ? <span className="shrink-0 text-[11px] text-muted">{opt.meta}</span> : null}
                  </button>
                );
              })
            )}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

export interface SearchInputComboboxProps {
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  emptyText?: string;
  customHintText?: (query: string) => string;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  clearLabel?: string;
  toggleLabel?: string;
  activeBadge?: string;
  selectOnAutoFocus?: boolean;
  forceLtr?: boolean;
  id?: string;
  autoAdvance?: boolean;
  onAfterSelect?: (value: string) => void;
}

/**
 * Editable searchable combobox supporting both dynamic selection from existing records
 * and manual text entry for new references without portal overflow clipping.
 */
export function SearchInputCombobox({
  options,
  value,
  onChange,
  placeholder = 'Select or type...',
  emptyText = 'No matching records',
  customHintText,
  disabled = false,
  invalid = false,
  className,
  ariaLabel,
  ariaDescribedBy,
  clearLabel = 'Clear',
  toggleLabel = 'Toggle options',
  activeBadge,
  selectOnAutoFocus = false,
  forceLtr = false,
  id,
  autoAdvance = true,
  onAfterSelect,
}: SearchInputComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [filterActive, setFilterActive] = React.useState(false);
  const [highlightIndex, setHighlightIndex] = React.useState(-1);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const optionRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const pendingOpenHighlightRef = React.useRef<number | null>(null);
  const [triggerWidth, setTriggerWidth] = React.useState<number>(280);
  const listboxId = React.useId();

  const filtered = React.useMemo(
    () => (filterActive ? filterComboboxOptions(options, value) : options),
    [filterActive, options, value],
  );

  const trimmedValue = value.trim();
  const hasExactMatch = React.useMemo(
    () => options.some((opt) => opt.value.trim().toLowerCase() === trimmedValue.toLowerCase()),
    [options, trimmedValue],
  );

  React.useEffect(() => {
    if (open && pendingOpenHighlightRef.current !== null) {
      setHighlightIndex(pendingOpenHighlightRef.current);
      pendingOpenHighlightRef.current = null;
      return;
    }
    setHighlightIndex(-1);
    // Intentionally omit `options` identity so parent re-renders never reset keyboard highlight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, open]);

  React.useEffect(() => {
    if (!open || highlightIndex < 0) return;
    optionRefs.current[highlightIndex]?.scrollIntoView?.({ block: 'nearest' });
  }, [highlightIndex, open, filtered.length]);

  const measureAndOpen = (withFilter: boolean) => {
    if (disabled) return;
    if (containerRef.current) {
      setTriggerWidth(Math.max(containerRef.current.getBoundingClientRect().width, 320));
    }
    setFilterActive(withFilter);
    setOpen(true);
  };

  const advanceAfterSelection = (selectedVal: string, direction: 1 | -1 = 1) => {
    if (direction === 1 && onAfterSelect) {
      onAfterSelect(selectedVal);
      return;
    }
    if (!autoAdvance) return;
    const input = inputRef.current;
    if (!input) return;
    requestAnimationFrame(() => {
      focusRelativeField(input, direction);
    });
  };

  const selectOption = (opt: ComboboxOption) => {
    onChange(opt.value);
    setFilterActive(false);
    setOpen(false);
    setHighlightIndex(-1);
    advanceAfterSelection(opt.value, 1);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen && containerRef.current) {
      setTriggerWidth(Math.max(containerRef.current.getBoundingClientRect().width, 320));
    }
    setOpen(nextOpen);
    if (!nextOpen) {
      setFilterActive(false);
      setHighlightIndex(-1);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        setFilterActive(false);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        pendingOpenHighlightRef.current = options.length > 0 ? 0 : -1;
        measureAndOpen(false);
        setHighlightIndex(options.length > 0 ? 0 : -1);
      } else if (filtered.length > 0) {
        setHighlightIndex((i) => Math.min(filtered.length - 1, i + 1));
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (open) {
        setHighlightIndex((i) => Math.max(-1, i - 1));
      }
      return;
    }
    if (e.key === 'Enter' && open) {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) {
        setOpen(false);
        setFilterActive(false);
        advanceAfterSelection(value, -1);
        return;
      }
      if (highlightIndex >= 0 && filtered[highlightIndex]) {
        selectOption(filtered[highlightIndex]);
      } else {
        setOpen(false);
        setFilterActive(false);
        advanceAfterSelection(value, 1);
      }
    }
  };

  const activeOptionId =
    open && highlightIndex >= 0 && filtered[highlightIndex]
      ? `${listboxId}-opt-${highlightIndex}`
      : undefined;

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <PopoverPrimitive.Anchor asChild>
        <div
          ref={containerRef}
          className={cn(
            'flex h-10 min-h-[40px] w-full items-center rounded-[6px] border bg-surface text-ink transition-shadow focus-within:border-brand focus-within:ring-2 focus-within:ring-[#B33132]/15',
            invalid
              ? 'border-danger ring-1 ring-danger/40 focus-within:border-danger focus-within:ring-danger/30'
              : 'border-line',
            disabled && 'cursor-not-allowed bg-canvas text-muted',
            className,
          )}
        >
          <input
            ref={inputRef}
            id={id}
            size={1}
            type="text"
            role="combobox"
            dir={forceLtr ? 'ltr' : 'auto'}
            data-ltr={forceLtr ? 'true' : undefined}
            aria-expanded={open}
            aria-autocomplete="list"
            aria-controls={open ? listboxId : undefined}
            aria-activedescendant={activeOptionId}
            aria-label={ariaLabel}
            aria-invalid={invalid}
            aria-describedby={ariaDescribedBy}
            disabled={disabled}
            value={value}
            placeholder={placeholder}
            onFocus={(e) => {
              if (selectOnAutoFocus && e.currentTarget.value) {
                e.currentTarget.select();
              }
              if (!open) measureAndOpen(false);
            }}
            onClick={() => {
              if (!open) measureAndOpen(false);
            }}
            onChange={(e) => {
              onChange(e.target.value);
              if (!open) {
                measureAndOpen(true);
              } else {
                setFilterActive(true);
              }
            }}
            onKeyDown={handleKeyDown}
            className="h-full w-0 min-w-0 flex-1 bg-transparent ps-2.5 pe-1 py-0.5 text-[12.5px] text-ink outline-none placeholder:text-muted/80 disabled:cursor-not-allowed disabled:text-muted"
          />
          {activeBadge && !invalid ? (
            <span className="me-1 shrink-0 rounded-[4px] bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
              {activeBadge}
            </span>
          ) : null}
          {value && !disabled ? (
            <button
              type="button"
              tabIndex={-1}
              aria-label={clearLabel}
              onClick={() => {
                onChange('');
                setHighlightIndex(-1);
                measureAndOpen(false);
                inputRef.current?.focus();
              }}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] text-muted hover:bg-brand-tint hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            aria-label={toggleLabel}
            onClick={() => {
              if (open) {
                setOpen(false);
                setFilterActive(false);
              } else {
                measureAndOpen(false);
                inputRef.current?.focus();
              }
            }}
            className="me-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] text-muted hover:bg-brand-tint hover:text-ink disabled:pointer-events-none"
          >
            <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
          </button>
        </div>
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="end"
          sideOffset={4}
          collisionPadding={12}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => {
            e.stopPropagation();
          }}
          onInteractOutside={(e) => {
            if (containerRef.current?.contains(e.target as Node)) {
              e.preventDefault();
            }
          }}
          style={{ width: triggerWidth, maxWidth: 'calc(100vw - 24px)' }}
          className="z-50 overflow-hidden rounded-[6px] border border-brand-border bg-surface shadow-[0_6px_18px_rgba(137,36,38,0.14)]"
        >
          <div id={listboxId} role="listbox" className="thin-scroll max-h-[240px] overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="px-3 py-3 text-center text-[12px] text-muted">{emptyText}</div>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected =
                  opt.value.trim().toLowerCase() === trimmedValue.toLowerCase() &&
                  trimmedValue.length > 0;
                const isHighlighted = idx === highlightIndex;
                return (
                  <button
                    key={`${opt.code ?? ''}-${opt.value}-${idx}`}
                    id={`${listboxId}-opt-${idx}`}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-highlighted={isHighlighted ? 'true' : undefined}
                    onMouseEnter={() => setHighlightIndex(idx)}
                    onClick={() => selectOption(opt)}
                    className={cn(
                      'flex w-full flex-col gap-0.5 border-b border-line-soft px-3 py-2 text-start text-[12.5px] last:border-b-0',
                      isHighlighted || isSelected
                        ? 'bg-brand-soft text-[#731E20]'
                        : 'bg-surface text-ink hover:bg-brand-tint',
                    )}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <bdi dir="ltr" className="num-ltr whitespace-nowrap font-semibold text-ink">
                        {opt.label}
                      </bdi>
                      {opt.code ? (
                        <bdi dir="auto" className="whitespace-nowrap text-[11.5px] font-medium text-brand">
                          {opt.code}
                        </bdi>
                      ) : null}
                    </span>
                    {opt.badge || opt.meta ? (
                      <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                        {opt.badge ? (
                          <span
                            className={cn(
                              'shrink-0 whitespace-nowrap rounded-[4px] px-1.5 py-0.5 text-[10px] font-semibold',
                              opt.badgeVariant === 'brand'
                                ? 'bg-brand text-white'
                                : opt.badgeVariant === 'warn'
                                  ? 'border border-amber-300 bg-amber-50 text-amber-800'
                                  : 'border border-line bg-canvas text-muted',
                            )}
                          >
                            {opt.badge}
                          </span>
                        ) : null}
                        {opt.meta ? <bdi dir="auto">{opt.meta}</bdi> : null}
                      </span>
                    ) : null}
                  </button>
                );
              })
            )}
            {trimmedValue && !hasExactMatch && customHintText ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setFilterActive(false);
                }}
                className="flex w-full items-center gap-2 border-t border-line bg-brand-tint px-3 py-2 text-start text-[12px] font-medium text-brand hover:bg-brand-soft"
              >
                <bdi dir="auto">{customHintText(trimmedValue)}</bdi>
              </button>
            ) : null}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
