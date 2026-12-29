import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { AuthSession } from '@shared/index';
import { CLIENT_HOME_SHORTCUTS, HomePage } from '@/features/home/HomePage';
import { applyDocumentLanguage } from '@/lib/i18n';
import { useAppStore } from '@/store/useAppStore';

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="current-path">{location.pathname}</div>;
}

function makeSession(overrides: Partial<AuthSession> = {}): AuthSession {
  return {
    userId: 'usr-test',
    username: 'owner',
    displayName: 'Test Owner',
    isProtectedOwner: true,
    privileges: [],
    loggedInAt: '2026-12-29T00:00:00.000Z',
    ...overrides,
  };
}

function dispatchKey(init: KeyboardEventInit): KeyboardEvent {
  const evt = new KeyboardEvent('keydown', {
    ...init,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    window.dispatchEvent(evt);
  });
  return evt;
}

function renderHome(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <LocationProbe />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="*" element={<div data-testid="target-page">Target Route</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('HomePage keyboard shortcuts', () => {
  beforeEach(() => {
    applyDocumentLanguage('en');
    useAppStore.setState({
      settings: {
        businessName: 'Junaid POS',
        businessNameUr: 'جنید پی او ایس',
        address: '',
        addressUr: '',
        phone: '',
        email: '',
        logoDataUrl: null,
        language: 'en',
        timezone: 'Asia/Karachi',
        businessDate: '2026-12-29',
        currency: 'PKR',
        closedThroughDate: null,
        updatedAt: '2026-12-29T00:00:00.000Z',
      } as never,
      session: makeSession(),
    });
  });

  afterEach(() => {
    applyDocumentLanguage('en');
    useAppStore.setState({ session: null });
  });

  it('displays all 12 unique shortcut badges in LTR even under Urdu RTL', () => {
    const { rerender } = renderHome('/');
    expect(CLIENT_HOME_SHORTCUTS).toHaveLength(12);

    const codes = CLIENT_HOME_SHORTCUTS.map((s) => (s.ctrlAlt ? `Ctrl+Alt+${s.code}` : s.code));
    expect(new Set(codes).size).toBe(12);

    for (const shortcut of CLIENT_HOME_SHORTCUTS) {
      const btn = screen.getByRole('button', {
        name: new RegExp(shortcut.shortcutLabel.replace(/\+/g, '\\+')),
      });
      expect(btn).toHaveAttribute('aria-keyshortcuts', shortcut.ariaKeyShortcuts);
      const kbd = btn.querySelector('kbd');
      expect(kbd).toHaveTextContent(shortcut.shortcutLabel);
      expect(kbd).toHaveAttribute('dir', 'ltr');
    }

    // Switch to Urdu RTL and verify badges remain LTR and Urdu labels render
    act(() => {
      applyDocumentLanguage('ur');
    });
    rerender(
      <MemoryRouter initialEntries={['/']}>
        <LocationProbe />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="*" element={<div>Target</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByText('وصول شدہ فروخت')).toBeInTheDocument();
    expect(screen.getByText('Ctrl+Alt+C')).toHaveAttribute('dir', 'ltr');
  });

  it.each(CLIENT_HOME_SHORTCUTS.map((s) => [s.shortcutLabel, s] as const))(
    'navigates to %s -> correct canonical route on keydown',
    (_label, shortcut) => {
      renderHome('/');
      expect(screen.getByTestId('current-path')).toHaveTextContent('/');

      const key = shortcut.ctrlAlt ? shortcut.code.slice(3).toLowerCase() : shortcut.code;
      const evt = dispatchKey({
        key,
        code: shortcut.code,
        ctrlKey: Boolean(shortcut.ctrlAlt),
        altKey: Boolean(shortcut.ctrlAlt),
      });

      expect(evt.defaultPrevented).toBe(true);
      expect(screen.getByTestId('current-path')).toHaveTextContent(shortcut.path);
    },
  );

  it('supports Ctrl+Alt+KeyC via physical code even with non-Latin event.key (Urdu keyboard)', () => {
    renderHome('/');
    const evt = dispatchKey({
      key: 'چ',
      code: 'KeyC',
      ctrlKey: true,
      altKey: true,
    });

    expect(evt.defaultPrevented).toBe(true);
    expect(screen.getByTestId('current-path')).toHaveTextContent('/reports/customer-ledger');
  });

  it('enforces route permissions for both visible badges and key presses', () => {
    useAppStore.setState({
      session: makeSession({
        isProtectedOwner: false,
        privileges: ['cashSale', 'clientLedger'],
      }),
    });
    renderHome('/');

    expect(screen.getByText('F2')).toBeInTheDocument();
    expect(screen.getByText('Ctrl+Alt+C')).toBeInTheDocument();
    expect(screen.queryByText('F3')).not.toBeInTheDocument();
    expect(screen.queryByText('F5')).not.toBeInTheDocument();
    expect(screen.queryByText('F8')).not.toBeInTheDocument();
    expect(screen.queryByText('Ctrl+Alt+S')).not.toBeInTheDocument();

    // Forbidden key does nothing and does NOT call preventDefault
    for (const forbidden of [
      { key: 'F3', code: 'F3', ctrlKey: false, altKey: false },
      { key: 'F5', code: 'F5', ctrlKey: false, altKey: false },
      { key: 'F8', code: 'F8', ctrlKey: false, altKey: false },
      { key: 's', code: 'KeyS', ctrlKey: true, altKey: true },
    ]) {
      const evt = dispatchKey(forbidden);
      expect(evt.defaultPrevented).toBe(false);
      expect(screen.getByTestId('current-path')).toHaveTextContent('/');
    }

    // Permitted key navigates cleanly
    const okEvt = dispatchKey({ key: 'F2', code: 'F2' });
    expect(okEvt.defaultPrevented).toBe(true);
    expect(screen.getByTestId('current-path')).toHaveTextContent('/sale/cash');
  });

  it('ignores shortcuts while typing in input, textarea, select, contentEditable, or dialog', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <LocationProbe />
        <input data-testid="txt-input" />
        <textarea data-testid="txt-area" />
        <select data-testid="sel-input">
          <option value="a">A</option>
        </select>
        <div data-testid="editable-div" contentEditable suppressContentEditableWarning />
        <div role="dialog">
          <button type="button" data-testid="dlg-btn">
            OK
          </button>
        </div>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="*" element={<div>Target</div>} />
        </Routes>
      </MemoryRouter>,
    );

    const targets = ['txt-input', 'txt-area', 'sel-input', 'editable-div', 'dlg-btn'];
    for (const tid of targets) {
      const el = screen.getByTestId(tid);
      fireEvent.keyDown(el, { key: 'F2', code: 'F2' });
      fireEvent.keyDown(el, { key: 'F3', code: 'F3' });
      fireEvent.keyDown(el, { key: 'c', code: 'KeyC', ctrlKey: true, altKey: true });
      expect(screen.getByTestId('current-path')).toHaveTextContent('/');
    }
  });

  it('ignores repeat, composing, meta/shift combinations, and non-matching modifier keys', () => {
    renderHome('/');

    const ignoredEvents: KeyboardEventInit[] = [
      { key: 'F2', code: 'F2', repeat: true },
      { key: 'F2', code: 'F2', isComposing: true },
      { key: 'F4', code: 'F4', altKey: true }, // Alt+F4 close window
      { key: 'F5', code: 'F5', ctrlKey: true }, // Ctrl+F5 hard reload
      { key: 'F3', code: 'F3', shiftKey: true }, // Shift+F3 reverse find
      { key: 'F10', code: 'F10', shiftKey: true }, // Shift+F10 context menu
      { key: 'c', code: 'KeyC', ctrlKey: true }, // Ctrl+C copy
      { key: 'c', code: 'KeyC', ctrlKey: true, altKey: true, shiftKey: true },
      { key: 'c', code: 'KeyC', ctrlKey: true, altKey: true, metaKey: true },
    ];

    for (const init of ignoredEvents) {
      const evt = dispatchKey(init);
      expect(evt.defaultPrevented).toBe(false);
      expect(screen.getByTestId('current-path')).toHaveTextContent('/');
    }
  });

  it('deactivates and removes keydown listener on unmount / leaving Home', () => {
    const { unmount } = renderHome('/');
    unmount();

    const evt = dispatchKey({ key: 'F2', code: 'F2' });
    expect(evt.defaultPrevented).toBe(false);

    // Also verify when mounted on another route (never activates off Home)
    renderHome('/sale/cash');
    const offHomeEvt = dispatchKey({ key: 'F3', code: 'F3' });
    expect(offHomeEvt.defaultPrevented).toBe(false);
    expect(screen.getByTestId('current-path')).toHaveTextContent('/sale/cash');
  });
});
