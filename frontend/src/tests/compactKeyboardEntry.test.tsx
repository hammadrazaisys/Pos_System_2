import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ALL_UNITS, type AuthSession, type Contact, type Employee, type Product } from '@shared/index';
import { ContactsPage } from '@/features/master/ContactsPage';
import { ProductsPage } from '@/features/master/ProductsPage';
import { EmployeesPage } from '@/features/master/EmployeesPage';
import { AppShell } from '@/layouts/AppShell';
import { useKeyboardFormNav } from '@/hooks/useKeyboardFormNav';
import { erpService } from '@/services/erpService';
import { applyDocumentLanguage } from '@/lib/i18n';
import { useAppStore } from '@/store/useAppStore';

function makeSession(): AuthSession {
  return {
    userId: 'usr-owner',
    username: 'owner',
    displayName: 'Owner',
    isProtectedOwner: true,
    privileges: [],
    loggedInAt: '2026-12-29T00:00:00.000Z',
  };
}

function makeContact(overrides: Partial<Contact> = {}): Contact {
  return {
    id: 'c-1',
    code: 'C-001',
    name: 'Existing Trader',
    nameUr: 'موجودہ تاجر',
    phone: '03001112223',
    normalizedPhone: '03001112223',
    address: 'Main Street',
    email: 'a@example.com',
    isCustomer: true,
    isSupplier: true,
    active: true,
    hasActivity: false,
    createdAt: '2026-12-29T00:00:00.000Z',
    updatedAt: '2026-12-29T00:00:00.000Z',
    ...overrides,
  };
}

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p-1',
    sku: 'BT-101',
    name: 'Steel Pot',
    nameUr: 'اسٹیل برتن',
    category: 'Metal utensils',
    measureCategory: 'Weight',
    unit: 'Kg',
    packing: 'Box',
    barcode: 'BT-101',
    pictureDataUrl: '',
    minStock: '2',
    openingStock: '0',
    cost: '100',
    wholesale: '120',
    retail: '150',
    packRatios: {},
    active: true,
    hasActivity: false,
    createdAt: '2026-12-29T00:00:00.000Z',
    updatedAt: '2026-12-29T00:00:00.000Z',
    ...overrides,
  };
}

function makeEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 'e-1',
    code: 'EMP-001',
    name: 'Usman Ali',
    designation: 'Salesman',
    phone: '03112223334',
    normalizedPhone: '03112223334',
    email: 'u@example.com',
    address: 'Model Town',
    salary: '35000',
    pictureDataUrl: '',
    active: true,
    hasActivity: false,
    createdAt: '2026-12-29T00:00:00.000Z',
    updatedAt: '2026-12-29T00:00:00.000Z',
    ...overrides,
  };
}

describe('Compact Keyboard Data Entry', () => {
  beforeEach(() => {
    applyDocumentLanguage('en');
    useAppStore.setState({
      settings: {
        businessName: 'Junaid POS',
        businessNameUr: 'جنید پی او ایس',
        address: 'Lahore',
        addressUr: 'لاہور',
        phone: '03000000000',
        email: '',
        logoDataUrl: null,
        language: 'en',
        timezone: 'Asia/Karachi',
        businessDate: '2026-12-29',
        currency: 'PKR',
        closedThroughDate: null,
        updatedAt: '2026-12-29T00:00:00.000Z',
      } as never,
      unitSettings: { mode: 'all', enabledUnits: [...ALL_UNITS], updatedAt: '' },
      session: makeSession(),
      sidebarCollapsed: false,
      mobileNavOpen: false,
      expandedGroup: null,
    });
    vi.spyOn(erpService, 'getContactBalancesReport').mockResolvedValue({
      ok: true,
      data: {
        roleScope: 'client',
        asOfDate: null,
        totals: {
          receivableArPaisa: 0,
          payableApPaisa: 0,
          customerAdvancePaisa: 0,
          supplierAdvancePaisa: 0,
        },
        rows: [],
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    applyDocumentLanguage('en');
    useAppStore.setState({ session: null, expandedGroup: null });
  });

  it('supports keyboard-only navigation, validation, edit selection, save, and repeated entry on Suppliers', async () => {
    const saved: Contact[] = [];
    const listSpy = vi.spyOn(erpService, 'listContacts').mockImplementation(async () => ({
      ok: true,
      data: [...saved],
    }));
    const upsertSpy = vi.spyOn(erpService, 'upsertContact').mockImplementation(async (input) => {
      const rec = makeContact({
        id: input.id ?? `c-${saved.length + 1}`,
        code: `C-00${saved.length + 1}`,
        name: input.name,
        nameUr: input.nameUr ?? '',
        phone: input.phone ?? '',
        address: input.address ?? '',
        email: input.email ?? '',
        isCustomer: false,
        isSupplier: true,
      });
      saved.push(rec);
      return { ok: true, data: { status: 'saved', contact: rec } };
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ContactsPage roleView="supplier" />
      </MemoryRouter>,
    );

    const nameInput = document.getElementById('contact-name') as HTMLInputElement;
    await waitFor(() => expect(nameInput).toHaveFocus());

    // Enter & Shift+Enter move forward/backward; Tab / Shift+Tab retain native behavior
    await user.keyboard('{Enter}');
    expect(document.getElementById('contact-name-ur')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(document.getElementById('contact-phone')).toHaveFocus();
    await user.tab();
    expect(document.getElementById('contact-address')).toHaveFocus();
    await user.tab({ shift: true });
    expect(document.getElementById('contact-phone')).toHaveFocus();
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(document.getElementById('contact-name-ur')).toHaveFocus();
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(nameInput).toHaveFocus();

    // Validation check: explicit Enter on Save with empty Name shows error and does NOT call API
    const saveBtn = screen.getByRole('button', { name: 'Save' });
    for (let i = 0; i < 9; i++) await user.keyboard('{Enter}');
    expect(saveBtn).toHaveFocus();
    expect(upsertSpy).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(upsertSpy).not.toHaveBeenCalled();

    // Keyboard-only entry for Supplier #1
    await user.click(nameInput);
    await user.type(nameInput, 'Supplier One');
    for (let i = 0; i < 9; i++) await user.keyboard('{Enter}');
    expect(saveBtn).toHaveFocus();
    expect(upsertSpy).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(upsertSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(nameInput).toHaveFocus());
    expect(nameInput.value).toBe('');

    // Immediate repeated entry for Supplier #2
    await user.keyboard('Supplier Two');
    for (let i = 0; i < 9; i++) await user.keyboard('{Enter}');
    expect(saveBtn).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(upsertSpy).toHaveBeenCalledTimes(2));

    // Edit selects existing text on focus
    await waitFor(() => expect(listSpy).toHaveBeenCalled());
    const editBtns = await screen.findAllByRole('button', { name: 'Edit' });
    await user.click(editBtns[0]!);
    await waitFor(() => expect(nameInput.value).toBe('Supplier One'));
    await waitFor(() => expect(nameInput).toHaveFocus());
    expect(nameInput.selectionStart).toBe(0);
    expect(nameInput.selectionEnd).toBe('Supplier One'.length);
  });

  it('supports keyboard-only entry on Customers and Parties (including Urdu RTL)', async () => {
    vi.spyOn(erpService, 'listContacts').mockResolvedValue({ ok: true, data: [] });
    const upsertSpy = vi.spyOn(erpService, 'upsertContact').mockImplementation(async (input) => ({
      ok: true,
      data: {
        status: 'saved',
        contact: makeContact({ name: input.name }),
      },
    }));

    const user = userEvent.setup();
    const { unmount } = render(
      <MemoryRouter>
        <ContactsPage roleView="customer" />
      </MemoryRouter>,
    );

    const cusName = document.getElementById('contact-name') as HTMLInputElement;
    await waitFor(() => expect(cusName).toHaveFocus());
    await user.keyboard('Customer Alpha');
    // Customer has 5 editable fields: name -> nameUr -> phone -> address -> email -> Save
    for (let i = 0; i < 5; i++) await user.keyboard('{Enter}');
    const cusSave = screen.getByRole('button', { name: 'Save' });
    expect(cusSave).toHaveFocus();
    expect(upsertSpy).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(upsertSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(cusName).toHaveFocus());
    unmount();

    // Parties in Urdu RTL
    act(() => {
      applyDocumentLanguage('ur');
    });
    render(
      <MemoryRouter>
        <ContactsPage roleView="party" />
      </MemoryRouter>,
    );
    const partyName = document.getElementById('contact-name') as HTMLInputElement;
    await waitFor(() => expect(partyName).toHaveFocus());
    await user.keyboard('Party Urdu');
    for (let i = 0; i < 9; i++) await user.keyboard('{Enter}');
    expect(document.activeElement?.getAttribute('type')).toBe('submit');
    expect(upsertSpy).toHaveBeenCalledTimes(1);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(upsertSpy).toHaveBeenCalledTimes(2));
  });

  it('supports keyboard-only entry, dropdown preservation, validation, edit, and repeated entry on Products', async () => {
    const saved: Product[] = [];
    vi.spyOn(erpService, 'listProducts').mockImplementation(async () => ({
      ok: true,
      data: [...saved],
    }));
    const upsertSpy = vi.spyOn(erpService, 'upsertProduct').mockImplementation(async (input) => {
      const rec = makeProduct({
        id: input.id ?? `p-${saved.length + 1}`,
        sku: `BT-${101 + saved.length}`,
        name: input.name,
        cost: input.cost,
        wholesale: input.wholesale,
        retail: input.retail,
      });
      saved.push(rec);
      return { ok: true, data: rec };
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ProductsPage />
      </MemoryRouter>,
    );

    const nameInput = document.getElementById('prod-name') as HTMLInputElement;
    await waitFor(() => expect(nameInput).toHaveFocus());

    // Enter moves through all 11 editable fields (including selects) to Save without auto-saving
    await user.keyboard('Dinner Set');
    await user.keyboard('{Enter}'); // nameUr
    expect(document.getElementById('prod-name-ur')).toHaveFocus();
    await user.keyboard('{Enter}'); // category
    expect(document.getElementById('prod-category')).toHaveFocus();
    await user.keyboard('{Enter}'); // measureCategory select
    expect(document.getElementById('prod-measure-cat')).toHaveFocus();
    await user.keyboard('{Enter}'); // unit select
    expect(document.getElementById('prod-unit')).toHaveFocus();
    await user.keyboard('{Enter}'); // packing
    await user.keyboard('{Enter}'); // minStock
    await user.keyboard('{Enter}'); // cost
    expect(document.getElementById('prod-cost')).toHaveFocus();
    await user.keyboard('500{Enter}'); // wholesale
    await user.keyboard('650{Enter}'); // retail
    await user.keyboard('750{Enter}'); // barcode
    expect(document.getElementById('prod-barcode')).toHaveFocus();
    await user.keyboard('{Enter}'); // Save button (skips Generate button!)
    const saveBtn = screen.getByRole('button', { name: 'Save' });
    expect(saveBtn).toHaveFocus();
    expect(upsertSpy).not.toHaveBeenCalled();

    // Shift+Enter goes back cleanly from barcode to retail
    await user.click(document.getElementById('prod-barcode')!);
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(document.getElementById('prod-retail')).toHaveFocus();
    await user.keyboard('{Enter}{Enter}');
    expect(saveBtn).toHaveFocus();

    await user.keyboard('{Enter}');
    await waitFor(() => expect(upsertSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(nameInput).toHaveFocus());
    expect(nameInput.value).toBe('');

    // Edit focuses name and selects existing text
    const editBtn = await screen.findByRole('button', { name: 'Edit' });
    await user.click(editBtn);
    await waitFor(() => expect(nameInput.value).toBe('Dinner Set'));
    await waitFor(() => expect(nameInput).toHaveFocus());
    expect(nameInput.selectionStart).toBe(0);
    expect(nameInput.selectionEnd).toBe('Dinner Set'.length);
  });

  it('supports keyboard-only entry and repeated entry on Employees', async () => {
    const saved: Employee[] = [];
    vi.spyOn(erpService, 'listEmployees').mockImplementation(async () => ({
      ok: true,
      data: [...saved],
    }));
    const upsertSpy = vi.spyOn(erpService, 'upsertEmployee').mockImplementation(async (input) => {
      const rec = makeEmployee({ id: `e-${saved.length + 1}`, name: input.name });
      saved.push(rec);
      return { ok: true, data: rec };
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <EmployeesPage />
      </MemoryRouter>,
    );

    const nameInput = document.getElementById('emp-name') as HTMLInputElement;
    await waitFor(() => expect(nameInput).toHaveFocus());
    await user.keyboard('Ali Raza');
    // 6 editable fields: name -> designation -> phone -> email -> address -> salary -> Save
    for (let i = 0; i < 6; i++) await user.keyboard('{Enter}');
    const saveBtn = screen.getByRole('button', { name: 'Save' });
    expect(saveBtn).toHaveFocus();
    expect(upsertSpy).not.toHaveBeenCalled();

    await user.keyboard('{Enter}');
    await waitFor(() => expect(upsertSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(nameInput).toHaveFocus());
    expect(nameInput.value).toBe('');

    // Immediate repeated entry #2
    await user.keyboard('Zainab Khan');
    for (let i = 0; i < 6; i++) await user.keyboard('{Enter}');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(upsertSpy).toHaveBeenCalledTimes(2));
  });

  it('preserves multiline Enter inside textareas in useKeyboardFormNav', async () => {
    function TextareaHarness() {
      const formRef = React.useRef<HTMLFormElement>(null);
      const { handleFocusCapture, handleKeyDown } = useKeyboardFormNav({ formRef });
      return (
        <form ref={formRef} onFocusCapture={handleFocusCapture} onKeyDown={handleKeyDown}>
          <input aria-label="first" defaultValue="abc" />
          <textarea aria-label="notes" defaultValue="line1" />
          <button type="submit">Save</button>
        </form>
      );
    }
    const user = userEvent.setup();
    render(<TextareaHarness />);
    const first = screen.getByLabelText('first') as HTMLInputElement;
    const notes = screen.getByLabelText('notes') as HTMLTextAreaElement;
    await user.click(first);
    await user.keyboard('{Enter}');
    expect(notes).toHaveFocus();
    await user.keyboard('{End}{Enter}line2');
    expect(notes).toHaveFocus();
    expect(notes.value).toBe('line1\nline2');
  });

  it('supports keyboard-accessible sidebar navigation with Arrow, Home, End, expand/collapse, and Escape', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<div>Home View</div>} />
            <Route path="/customers" element={<div>Customers View</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: 'Workspace' });
    const homeLink = nav.querySelector('a[href="/"]') as HTMLElement;
    homeLink.focus();
    expect(homeLink).toHaveFocus();

    // ArrowDown moves to first group (Master Accounts)
    await user.keyboard('{ArrowDown}');
    const masterBtn = nav.querySelector('button[data-nav-group="master"]') as HTMLElement;
    expect(masterBtn).toHaveFocus();
    expect(masterBtn).toHaveAttribute('aria-expanded', 'false');

    // ArrowRight expands Master Accounts and focuses first submenu link
    await user.keyboard('{ArrowRight}');
    expect(masterBtn).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => {
      expect(document.activeElement?.closest('#sidebar-group-master')).toBeTruthy();
    });

    // Escape collapses group and returns focus to group button
    await user.keyboard('{Escape}');
    expect(masterBtn).toHaveAttribute('aria-expanded', 'false');
    expect(masterBtn).toHaveFocus();

    // End jumps to last item (Exit), Home jumps back to Home link
    await user.keyboard('{End}');
    expect(document.activeElement?.textContent).toContain('Exit');
    await user.keyboard('{Home}');
    expect(homeLink).toHaveFocus();
  });
});
