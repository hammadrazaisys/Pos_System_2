import * as React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ROUTE_DEFINITIONS, isRouteAllowed, type HomeShortcut } from '@shared/index';
import { useAppStore } from '@/store/useAppStore';
import { RouteIcon } from '@/components/common/RouteIcon';

export interface HomeShortcutBinding extends HomeShortcut {
  /** Keycap text shown on the Home card badge (always rendered LTR). */
  shortcutLabel: string;
  /** Standard WAI-ARIA aria-keyshortcuts value. */
  ariaKeyShortcuts: string;
  /** KeyboardEvent.code (physical key) so shortcuts work in EN & Urdu layouts. */
  code: string;
  /** Whether Ctrl+Alt must be held (false = bare function key with no modifiers). */
  ctrlAlt?: boolean;
}

export const CLIENT_HOME_SHORTCUTS: readonly HomeShortcutBinding[] = [
  {
    id: 'cashSale',
    routeId: 'cashSale',
    path: ROUTE_DEFINITIONS.cashSale.path,
    labelKey: 'shortcuts.cashSale',
    iconName: 'receipt',
    shortcutLabel: 'F2',
    ariaKeyShortcuts: 'F2',
    code: 'F2',
  },
  {
    id: 'creditSale',
    routeId: 'creditSale',
    path: ROUTE_DEFINITIONS.creditSale.path,
    labelKey: 'shortcuts.creditSale',
    iconName: 'fileText',
    shortcutLabel: 'F4',
    ariaKeyShortcuts: 'F4',
    code: 'F4',
  },
  {
    id: 'purchase',
    routeId: 'purchase',
    path: ROUTE_DEFINITIONS.purchase.path,
    labelKey: 'shortcuts.purchase',
    iconName: 'truck',
    shortcutLabel: 'F3',
    ariaKeyShortcuts: 'F3',
    code: 'F3',
  },
  {
    id: 'profit',
    routeId: 'profit',
    path: ROUTE_DEFINITIONS.profit.path,
    labelKey: 'shortcuts.profit',
    iconName: 'trendingUp',
    shortcutLabel: 'F5',
    ariaKeyShortcuts: 'F5',
    code: 'F5',
  },
  {
    id: 'cashReceipt',
    routeId: 'cashReceipt',
    path: ROUTE_DEFINITIONS.cashReceipt.path,
    labelKey: 'routes.cashReceipt',
    iconName: 'handCoins',
    shortcutLabel: 'F6',
    ariaKeyShortcuts: 'F6',
    code: 'F6',
  },
  {
    id: 'cashPayment',
    routeId: 'cashPayment',
    path: ROUTE_DEFINITIONS.cashPayment.path,
    labelKey: 'routes.cashPayment',
    iconName: 'landmark',
    shortcutLabel: 'F7',
    ariaKeyShortcuts: 'F7',
    code: 'F7',
  },
  {
    id: 'partyReceipt',
    routeId: 'partyReceipt',
    path: ROUTE_DEFINITIONS.partyReceipt.path,
    labelKey: 'routes.partyReceipt',
    iconName: 'arrowLeftRight',
    shortcutLabel: 'F9',
    ariaKeyShortcuts: 'F9',
    code: 'F9',
  },
  {
    id: 'partyPayment',
    routeId: 'partyPayment',
    path: ROUTE_DEFINITIONS.partyPayment.path,
    labelKey: 'routes.partyPayment',
    iconName: 'arrowLeftRight',
    shortcutLabel: 'F10',
    ariaKeyShortcuts: 'F10',
    code: 'F10',
  },
  {
    id: 'clientLedger',
    routeId: 'clientLedger',
    path: ROUTE_DEFINITIONS.clientLedger.path,
    labelKey: 'shortcuts.clientLedger',
    iconName: 'users',
    shortcutLabel: 'Ctrl+Alt+C',
    ariaKeyShortcuts: 'Control+Alt+C',
    code: 'KeyC',
    ctrlAlt: true,
  },
  {
    id: 'partyLedger',
    routeId: 'partyLedger',
    path: ROUTE_DEFINITIONS.partyLedger.path,
    labelKey: 'shortcuts.partyLedger',
    iconName: 'bookOpen',
    shortcutLabel: 'Ctrl+Alt+P',
    ariaKeyShortcuts: 'Control+Alt+P',
    code: 'KeyP',
    ctrlAlt: true,
  },
  {
    id: 'supplierLedger',
    routeId: 'supplierLedger',
    path: ROUTE_DEFINITIONS.supplierLedger.path,
    labelKey: 'routes.supplierLedger',
    iconName: 'barChart3',
    shortcutLabel: 'Ctrl+Alt+S',
    ariaKeyShortcuts: 'Control+Alt+S',
    code: 'KeyS',
    ctrlAlt: true,
  },
  {
    id: 'expenses',
    routeId: 'expenses',
    path: ROUTE_DEFINITIONS.expenses.path,
    labelKey: 'shortcuts.expenses',
    iconName: 'wallet',
    shortcutLabel: 'F8',
    ariaKeyShortcuts: 'F8',
    code: 'F8',
  },
];

function isEditableEventTarget(target: EventTarget | null): boolean {
  const el = target instanceof Element ? target : document.activeElement;
  if (!(el instanceof HTMLElement)) return false;

  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (el.isContentEditable) {
    return true;
  }
  const attrEditable = el.getAttribute('contenteditable');
  if (attrEditable !== null && attrEditable.toLowerCase() !== 'false') {
    return true;
  }
  if (
    el.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="dialog"]',
    )
  ) {
    return true;
  }
  return false;
}

function matchesShortcut(event: KeyboardEvent, binding: HomeShortcutBinding): boolean {
  if (event.metaKey || event.shiftKey) return false;

  if (binding.ctrlAlt) {
    if (!event.ctrlKey || !event.altKey) return false;
    const expectedKey = binding.code.slice(3).toLowerCase(); // KeyC -> 'c'
    return event.code === binding.code || event.key.toLowerCase() === expectedKey;
  }

  if (event.ctrlKey || event.altKey) return false;
  return event.code === binding.code || event.key === binding.code;
}

export function HomePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const settings = useAppStore((s) => s.settings);
  const session = useAppStore((s) => s.session);

  const isUrdu = i18n.language === 'ur';
  const businessName = isUrdu
    ? settings?.businessNameUr || settings?.businessName || t('app.name')
    : settings?.businessName || t('app.name');

  const visibleShortcuts = React.useMemo(
    () => CLIENT_HOME_SHORTCUTS.filter((item) => isRouteAllowed(session, item.routeId)),
    [session],
  );

  React.useEffect(() => {
    if (location.pathname !== '/') return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing) return;
      if (isEditableEventTarget(event.target)) return;

      const matched = visibleShortcuts.find((shortcut) => matchesShortcut(event, shortcut));
      if (!matched) return;
      if (!isRouteAllowed(session, matched.routeId)) return;

      event.preventDefault();
      event.stopPropagation();
      navigate(matched.path);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [location.pathname, navigate, session, visibleShortcuts]);

  return (
    <section className="rounded-[9px] border border-line bg-surface px-6 py-5 lg:py-6">
      <div className="mx-auto flex max-w-[780px] flex-wrap items-center justify-center gap-3.5 border-b border-line pb-4 pt-1">
        {settings?.logoDataUrl ? (
          <img
            src={settings.logoDataUrl}
            alt={businessName}
            className="erp-logo-unframed max-h-[58px] max-w-[84px]"
          />
        ) : (
          <div
            aria-hidden="true"
            className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-[9px] bg-brand font-sans text-[20px] font-semibold text-white"
          >
            iS
          </div>
        )}
        <h1 className="text-center text-[25px] font-semibold tracking-tight text-ink rtl:tracking-normal sm:text-[27px]">
          <bdi dir="auto">{businessName}</bdi>
        </h1>
      </div>

      <div className="classic-shortcuts">
        {visibleShortcuts.map((shortcut) => {
          const label = t(shortcut.labelKey);
          return (
            <button
              key={shortcut.id}
              type="button"
              onClick={() => navigate(shortcut.path)}
              aria-keyshortcuts={shortcut.ariaKeyShortcuts}
              title={`${label} (${shortcut.shortcutLabel})`}
              className="group flex w-full min-w-0 flex-col items-center gap-2 rounded-[8px] border-0 bg-transparent px-1 py-1 text-center font-semibold text-ink outline-none focus-visible:ring-2 focus-visible:ring-[#B33132]/40"
            >
              <span className="erp-shortcut-circle grid h-[64px] w-[64px] place-items-center rounded-full transition-colors duration-150">
                <RouteIcon name={shortcut.iconName} className="h-7 w-7 text-white" />
              </span>
              <span className="text-[13px] leading-snug">{label}</span>
              <kbd dir="ltr" className="erp-shortcut-kbd">
                {shortcut.shortcutLabel}
              </kbd>
            </button>
          );
        })}
      </div>
    </section>
  );
}
