import * as React from 'react';

export const COMPACT_INPUT_CLASS = '!h-8 !min-h-[32px] px-2.5 py-1 text-[12.5px]';
export const COMPACT_SELECT_CLASS = '!h-8 !min-h-[32px] px-2.5 py-1 text-[12.5px]';

export interface UseKeyboardFormNavOptions {
  formRef: React.RefObject<HTMLFormElement | null>;
  saveButtonRef?: React.RefObject<HTMLButtonElement | null>;
  /** Prefer focusing this element first when focusFirstField runs (if editable). */
  firstFieldSelector?: string;
}

const NON_TEXT_INPUT_TYPES = new Set([
  'hidden',
  'file',
  'button',
  'submit',
  'reset',
  'checkbox',
  'radio',
  'image',
  'color',
  'range',
]);

export function isVisibleAndEditable(el: HTMLElement): boolean {
  if (el.getAttribute('aria-hidden') === 'true') return false;
  if (el.getAttribute('data-kb-ignore') === 'true') return false;
  if (el.closest('[data-kb-ignore="true"]')) return false;
  if (el.classList.contains('sr-only')) return false;
  if (el.tabIndex === -1) return false;
  if (el.closest('[hidden]')) return false;
  if (el.style.display === 'none' || el.style.visibility === 'hidden') return false;

  const details = el.closest('details');
  if (details && !details.open && !el.closest('summary')) return false;

  if (el instanceof HTMLInputElement) {
    if (el.disabled || el.readOnly) return false;
    if (NON_TEXT_INPUT_TYPES.has(el.type.toLowerCase())) return false;
    return true;
  }
  if (el instanceof HTMLSelectElement) {
    return !el.disabled;
  }
  if (el instanceof HTMLTextAreaElement) {
    return !el.disabled && !el.readOnly;
  }
  if (
    el instanceof HTMLButtonElement &&
    el.getAttribute('role') === 'combobox' &&
    !el.disabled
  ) {
    return true;
  }
  return false;
}

export function getEditableFormFields(form: HTMLElement): HTMLElement[] {
  const candidates = Array.from(
    form.querySelectorAll<HTMLElement>(
      'input, select, textarea, button[role="combobox"]',
    ),
  );
  return candidates.filter(isVisibleAndEditable);
}

export function selectElementText(el: HTMLElement | null): void {
  if (!el) return;
  if (el instanceof HTMLTextAreaElement) {
    if (!el.readOnly && !el.disabled) {
      try {
        el.select();
      } catch {
        // Ignore selection errors in browsers that reject programmatic selection.
      }
    }
    return;
  }
  if (el instanceof HTMLInputElement) {
    if (el.readOnly || el.disabled) return;
    const t = el.type.toLowerCase();
    if (
      t === 'date' ||
      t === 'datetime-local' ||
      t === 'time' ||
      t === 'month' ||
      t === 'week' ||
      NON_TEXT_INPUT_TYPES.has(t)
    ) {
      return;
    }
    try {
      el.select();
    } catch {
      // Ignore input types where selection APIs are restricted.
    }
  }
}

export function focusFirstInvalidField(form: HTMLFormElement): boolean {
  const invalid = Array.from(
    form.querySelectorAll<HTMLElement>('[aria-invalid="true"]'),
  ).find(isVisibleAndEditable);
  if (invalid) {
    invalid.focus();
    selectElementText(invalid);
    return true;
  }
  return false;
}

function findPrimarySubmitButton(
  form: HTMLElement,
  saveButtonRef?: React.RefObject<HTMLButtonElement | null>,
): HTMLButtonElement | null {
  if (saveButtonRef?.current && !saveButtonRef.current.disabled) {
    return saveButtonRef.current;
  }
  const buttons = Array.from(
    form.querySelectorAll<HTMLButtonElement>(
      'button[type="submit"]:not(:disabled), button[data-kb-primary="true"]:not(:disabled)',
    ),
  );
  return buttons.find((b) => !b.closest('[hidden]') && b.tabIndex !== -1) ?? null;
}

export function focusRelativeField(
  from: HTMLElement,
  direction: 1 | -1,
  container?: HTMLElement | null,
  options?: {
    focusSaveAtEnd?: boolean;
    saveButtonRef?: React.RefObject<HTMLButtonElement | null>;
  },
): HTMLElement | null {
  const scope = container ?? from.closest<HTMLElement>('form, [data-kb-nav="true"]');
  if (!scope) return null;

  if (direction === 1) {
    const customTargetSelector = from.getAttribute('data-kb-enter-target');
    if (customTargetSelector) {
      const explicitTarget = scope.querySelector<HTMLElement>(customTargetSelector);
      if (explicitTarget && isVisibleAndEditable(explicitTarget)) {
        explicitTarget.focus();
        selectElementText(explicitTarget);
        return explicitTarget;
      }
    }
  }

  const fields = getEditableFormFields(scope);
  const currentIndex = fields.indexOf(from);
  if (currentIndex === -1) return null;

  if (direction === -1) {
    if (currentIndex > 0) {
      const prev = fields[currentIndex - 1]!;
      prev.focus();
      selectElementText(prev);
      return prev;
    }
    return null;
  }

  if (currentIndex < fields.length - 1) {
    const next = fields[currentIndex + 1]!;
    next.focus();
    selectElementText(next);
    return next;
  }

  if (options?.focusSaveAtEnd !== false) {
    const saveBtn = findPrimarySubmitButton(scope, options?.saveButtonRef);
    if (saveBtn) {
      saveBtn.focus();
      return saveBtn;
    }
  }
  return null;
}

function processFormEnterKey(
  event: KeyboardEvent,
  form: HTMLElement,
  saveButtonRef?: React.RefObject<HTMLButtonElement | null>,
): boolean {
  if (event.key !== 'Enter') return false;
  if (event.defaultPrevented || event.isComposing) return false;
  if (event.ctrlKey || event.altKey || event.metaKey) return false;

  const target = event.target;
  if (!(target instanceof HTMLElement)) return false;

  // Never intercept inside listbox dropdown popups or explicit opt-out containers.
  if (
    target.closest('[role="listbox"]') ||
    target.closest('[data-kb-ignore="true"]')
  ) {
    return false;
  }

  // Preserve native activation on buttons, links, and <summary>, except Shift+Enter on closed combobox triggers.
  const isClosedComboboxButton =
    target instanceof HTMLButtonElement &&
    target.getAttribute('role') === 'combobox' &&
    target.getAttribute('aria-expanded') !== 'true';
  if (
    (target instanceof HTMLButtonElement && !(event.shiftKey && isClosedComboboxButton)) ||
    target instanceof HTMLAnchorElement ||
    target.tagName === 'SUMMARY'
  ) {
    return false;
  }

  // Preserve multiline newlines in textareas.
  if (target instanceof HTMLTextAreaElement) {
    return false;
  }

  // Preserve Enter selection on open ARIA combobox inputs.
  if (
    target.getAttribute('role') === 'combobox' &&
    target.getAttribute('aria-expanded') === 'true'
  ) {
    return false;
  }

  // Preserve native search inputs outside explicit form navigation.
  if (target instanceof HTMLInputElement && target.type.toLowerCase() === 'search') {
    return false;
  }

  const fields = getEditableFormFields(form);
  if (!fields.includes(target)) return false;

  event.preventDefault();
  focusRelativeField(target, event.shiftKey ? -1 : 1, form, {
    focusSaveAtEnd: true,
    saveButtonRef,
  });
  return true;
}

/**
 * Reusable keyboard data-entry hook for forms:
 * - Enter moves forward across editable fields (never prematurely submits).
 * - Shift+Enter moves backward across editable fields.
 * - On the last editable field, Enter moves focus to the Save button (explicit activation required).
 * - Tab / Shift+Tab retain native browser behavior.
 * - Existing text is selected on focus for fast replacement editing.
 * - Native multiline <textarea>, open comboboxes, and buttons keep their native Enter behavior.
 */
export function useKeyboardFormNav({
  formRef,
  saveButtonRef,
  firstFieldSelector,
}: UseKeyboardFormNavOptions) {
  const pendingRafRef = React.useRef<number | null>(null);

  const cancelPendingFocus = React.useCallback(() => {
    if (pendingRafRef.current !== null) {
      cancelAnimationFrame(pendingRafRef.current);
      pendingRafRef.current = null;
    }
  }, []);

  React.useEffect(() => cancelPendingFocus, [cancelPendingFocus]);

  const focusFirstField = React.useCallback(
    (defer = true) => {
      const run = () => {
        pendingRafRef.current = null;
        const form = formRef.current;
        if (!form) return;
        let target: HTMLElement | null = null;
        if (firstFieldSelector) {
          const explicit = form.querySelector<HTMLElement>(firstFieldSelector);
          if (explicit && isVisibleAndEditable(explicit)) {
            target = explicit;
          }
        }
        if (!target) {
          target = getEditableFormFields(form)[0] ?? null;
        }
        if (target) {
          target.focus();
          selectElementText(target);
        }
      };

      cancelPendingFocus();
      if (defer && typeof requestAnimationFrame === 'function') {
        pendingRafRef.current = requestAnimationFrame(run);
      } else {
        run();
      }
    },
    [cancelPendingFocus, firstFieldSelector, formRef],
  );

  const handleFocusCapture = React.useCallback((event: React.FocusEvent<HTMLFormElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (!isVisibleAndEditable(target)) return;
    selectElementText(target);
  }, []);

  const handleKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLFormElement>) => {
      const form = formRef.current;
      if (!form) return;
      processFormEnterKey(event.nativeEvent, form, saveButtonRef);
    },
    [formRef, saveButtonRef],
  );

  return {
    focusFirstField,
    handleFocusCapture,
    handleKeyDown,
  };
}

/**
 * Global keyboard-first data entry controller mounted once at the application root.
 *
 * Runs in the bubble phase so component-level handlers (barcode scanners, searchable comboboxes,
 * explicit form hooks, and sidebar navigation) always take precedence when they call preventDefault().
 */
export function useGlobalKeyboardFormNav(routePathname: string) {
  // 1. Global Enter / Shift+Enter navigation inside every <form>, [data-kb-nav="true"] filter bar, & dialog across the ERP.
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter') return;
      if (event.defaultPrevented || event.isComposing) return;
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const container = target.closest('form, [data-kb-nav="true"]');
      if (!(container instanceof HTMLElement)) return;
      processFormEnterKey(event, container);
    };

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (!target.closest('form, [data-kb-nav="true"]')) return;
      if (!isVisibleAndEditable(target)) return;
      selectElementText(target);
    };

    document.addEventListener('keydown', onKeyDown, false);
    document.addEventListener('focusin', onFocusIn, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, false);
      document.removeEventListener('focusin', onFocusIn, true);
    };
  }, []);

  // 2. Auto-focus first editable field when a new dialog containing a <form> or [data-kb-nav="true"] opens.
  React.useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const seenDialogs = new WeakSet<Element>();

    const focusDialogForm = (dialog: Element) => {
      if (seenDialogs.has(dialog)) return;
      const form = dialog.querySelector('form, [data-kb-nav="true"]');
      if (!(form instanceof HTMLElement)) return;
      seenDialogs.add(dialog);
      requestAnimationFrame(() => {
        if (!dialog.isConnected) return;
        const active = document.activeElement;
        if (
          active instanceof HTMLElement &&
          form.contains(active) &&
          isVisibleAndEditable(active)
        ) {
          selectElementText(active);
          return;
        }
        const first = getEditableFormFields(form)[0];
        if (first) {
          first.focus();
          selectElementText(first);
        }
      });
    };

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of Array.from(m.addedNodes)) {
          if (!(node instanceof Element)) continue;
          if (node.getAttribute('role') === 'dialog') {
            focusDialogForm(node);
          } else {
            node.querySelectorAll('[role="dialog"]').forEach(focusDialogForm);
          }
        }
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  // 3. Auto-focus first editable field when navigating to a form screen (skip Home shortcuts page).
  // Handles both immediately-mounted forms and lazy-loaded/async-fetched forms via MutationObserver.
  React.useEffect(() => {
    if (routePathname === '/') return;
    if (typeof MutationObserver === 'undefined') return;

    let done = false;
    let observer: MutationObserver | null = null;

    const cleanup = () => {
      done = true;
      observer?.disconnect();
      observer = null;
    };

    const tryFocus = () => {
      if (done) return false;
      const active = document.activeElement;
      if (active && active !== document.body && active !== document.documentElement) {
        cleanup();
        return true;
      }
      const root = document.querySelector('main') ?? document.body;
      const firstForm = root.querySelector('form');
      if (!(firstForm instanceof HTMLFormElement)) return false;
      const first = getEditableFormFields(firstForm)[0];
      if (!first) return false;
      first.focus();
      selectElementText(first);
      cleanup();
      return true;
    };

    const onUserInteract = () => cleanup();
    document.addEventListener('pointerdown', onUserInteract, { capture: true, once: true });

    const raf = requestAnimationFrame(() => {
      if (tryFocus()) return;
      const target = document.querySelector('main') ?? document.body;
      observer = new MutationObserver(() => {
        tryFocus();
      });
      observer.observe(target, { childList: true, subtree: true });
    });

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('pointerdown', onUserInteract, true);
      cleanup();
    };
  }, [routePathname]);
}
