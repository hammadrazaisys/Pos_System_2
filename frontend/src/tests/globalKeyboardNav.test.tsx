import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  useGlobalKeyboardFormNav,
} from '@/hooks/useKeyboardFormNav';
import { applyDocumentLanguage } from '@/lib/i18n';

function GlobalNavHost({
  route = '/test-form',
  children,
}: {
  route?: string;
  children: React.ReactNode;
}) {
  useGlobalKeyboardFormNav(route);
  return <main>{children}</main>;
}

describe('Global Keyboard-First Data Entry (useGlobalKeyboardFormNav)', () => {
  beforeEach(() => {
    applyDocumentLanguage('en');
  });

  afterEach(() => {
    applyDocumentLanguage('en');
    vi.restoreAllMocks();
  });

  it('navigates Enter forward, Shift+Enter backward, skips disabled/readOnly/hidden/closed-details, selects text, preserves textarea, and focuses Save without premature submit', async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const user = userEvent.setup();

    render(
      <GlobalNavHost>
        <form onSubmit={onSubmit}>
          <input id="ro" readOnly defaultValue="AUTO-01" />
          <input id="dis" disabled defaultValue="DISABLED" />
          <input id="hid" type="hidden" defaultValue="secret" />
          <input id="f1" type="text" defaultValue="Hello" />
          <select id="f2" defaultValue="a">
            <option value="a">Alpha</option>
            <option value="b">Beta</option>
          </select>
          <input id="f3" type="number" defaultValue="42" />
          <details>
            <summary>Extra</summary>
            <input id="closed-in" defaultValue="hidden-in-details" />
          </details>
          <textarea id="f4" defaultValue="Line1" />
          <input id="f5" type="text" defaultValue="Last" />
          <button id="save" type="submit">
            Save
          </button>
        </form>
      </GlobalNavHost>,
    );

    const f1 = document.getElementById('f1') as HTMLInputElement;
    const f2 = document.getElementById('f2') as HTMLSelectElement;
    const f3 = document.getElementById('f3') as HTMLInputElement;
    const f4 = document.getElementById('f4') as HTMLTextAreaElement;
    const f5 = document.getElementById('f5') as HTMLInputElement;
    const save = document.getElementById('save') as HTMLButtonElement;

    // Auto-focuses first editable field and selects existing text
    await waitFor(() => expect(f1).toHaveFocus());
    expect(f1.selectionStart).toBe(0);
    expect(f1.selectionEnd).toBe('Hello'.length);

    // Enter moves through select, number, textarea (skipping closed <details>)
    await user.keyboard('{Enter}');
    expect(f2).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(f3).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(f4).toHaveFocus();

    // Enter inside multiline textarea inserts newline (never jumps or submits)
    await user.keyboard('{End}{Enter}Line2');
    expect(f4).toHaveFocus();
    expect(f4.value).toBe('Line1\nLine2');
    expect(onSubmit).not.toHaveBeenCalled();

    // Tab moves to last field; Shift+Enter goes back to textarea
    await user.tab();
    expect(f5).toHaveFocus();
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(f4).toHaveFocus();

    // Jump back to last field via Tab, press Enter -> focuses Save (NO premature submit!)
    await user.tab();
    expect(f5).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(save).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();

    // Explicit activation on Save submits once
    await user.keyboard('{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('auto-focuses the first editable field when a dialog containing a form opens, and works in Urdu RTL', async () => {
    act(() => {
      applyDocumentLanguage('ur');
    });

    function DialogHost() {
      const [open, setOpen] = React.useState(false);
      return (
        <GlobalNavHost route="/payments/receipt-from-customer">
          <button type="button" onClick={() => setOpen(true)}>
            Open Modal
          </button>
          {open ? (
            <div role="dialog">
              <form>
                <input id="dlg-ro" readOnly defaultValue="X" />
                <input id="dlg-first" defaultValue="100" />
                <button type="submit">Save</button>
              </form>
            </div>
          ) : null}
        </GlobalNavHost>
      );
    }

    const user = userEvent.setup();
    render(<DialogHost />);
    await user.click(screen.getByRole('button', { name: 'Open Modal' }));
    const dlgFirst = await screen.findByDisplayValue('100');
    await waitFor(() => expect(dlgFirst).toHaveFocus());
  });

  it('does not override barcode scanner preventDefault, data-kb-ignore, open comboboxes, or Ctrl+Enter shortcuts', async () => {
    const scanSpy = vi.fn();
    const user = userEvent.setup();

    render(
      <GlobalNavHost>
        <form>
          <input
            id="scan"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                scanSpy();
              }
            }}
          />
          <input id="ignored" data-kb-ignore="true" />
          <input
            id="open-combo"
            role="combobox"
            aria-expanded="true"
            defaultValue="Rice"
          />
          <input id="plain" defaultValue="ok" />
          <button id="sub" type="submit">
            Save
          </button>
        </form>
      </GlobalNavHost>,
    );

    const scan = document.getElementById('scan')!;
    const ignored = document.getElementById('ignored')!;
    const openCombo = document.getElementById('open-combo')!;
    const plain = document.getElementById('plain')!;

    await user.click(scan);
    await user.keyboard('{Enter}');
    expect(scanSpy).toHaveBeenCalledTimes(1);
    expect(scan).toHaveFocus();

    await user.click(ignored);
    await user.keyboard('{Enter}');
    expect(ignored).toHaveFocus();

    await user.click(openCombo);
    await user.keyboard('{Enter}');
    expect(openCombo).toHaveFocus();

    await user.click(plain);
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(plain).toHaveFocus();
  });

  it('does not steal focus on the Home shortcut screen', async () => {
    render(
      <GlobalNavHost route="/">
        <form>
          <input id="home-input" />
        </form>
      </GlobalNavHost>,
    );
    await new Promise((r) => setTimeout(r, 40));
    expect(document.getElementById('home-input')).not.toHaveFocus();
  });
});
