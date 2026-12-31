import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import {
  useGlobalKeyboardFormNav,
} from '@/hooks/useKeyboardFormNav';
import {
  SearchCombobox,
  SearchInputCombobox,
  type ComboboxOption,
} from '@/components/ui/combobox';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SaleEntryPage } from '@/features/sale/SaleEntryPage';
import { StockPurchasePage } from '@/features/purchase/StockPurchasePage';
import { StockReturnPage } from '@/features/purchase/StockReturnPage';
import { SaleReturnPage } from '@/features/sale/SaleReturnPage';
import { LedgerPaymentModal } from '@/features/reports/LedgerPaymentModal';
import { StockEventsPage } from '@/features/purchase/StockEventsPage';
import { erpService } from '@/services/erpService';
import { applyDocumentLanguage } from '@/lib/i18n';
import { useAppStore } from '@/store/useAppStore';
import {
  ALL_UNITS,
  DEFAULT_TIMEZONE,
  type AccountWithBalance,
  type Contact,
  type Product,
  type ProductStockSummary,
  type TradeDocument,
} from '@shared/index';

function GlobalNavHost({
  route = '/sale/cash',
  children,
}: {
  route?: string;
  children: React.ReactNode;
}) {
  useGlobalKeyboardFormNav(route);
  return <main>{children}</main>;
}

const SAMPLE_OPTIONS: ComboboxOption[] = [
  { value: 'opt-1', label: 'Alpha Metal', code: 'A-1', meta: 'Karachi' },
  { value: 'opt-2', label: 'Beta Steel', code: 'B-2', meta: 'Lahore' },
  { value: 'opt-3', label: 'Gamma Copper', code: 'G-3', meta: 'Multan' },
];

const NOW = '2026-12-31T00:00:00.000Z';

const MOCK_CONTACTS: Contact[] = [
  {
    id: 'cus-1',
    code: 'C-001',
    name: 'Ali Bartan',
    nameUr: '',
    phone: '03001112222',
    normalizedPhone: '03001112222',
    address: 'Karachi',
    email: '',
    isCustomer: true,
    isSupplier: false,
    active: true,
    hasActivity: true,
    createdAt: NOW,
    updatedAt: NOW,
  },
  {
    id: 'sup-1',
    code: 'S-001',
    name: 'Khan Traders',
    nameUr: '',
    phone: '03003334444',
    normalizedPhone: '03003334444',
    address: 'Lahore',
    email: '',
    isCustomer: false,
    isSupplier: true,
    active: true,
    hasActivity: true,
    createdAt: NOW,
    updatedAt: NOW,
  },
];

const MOCK_PRODUCTS: Product[] = [
  {
    id: 'prod-1',
    sku: 'SKU-101',
    name: 'Iron Karahi',
    nameUr: '',
    category: 'Utensils',
    measureCategory: 'Weight',
    unit: 'Kg',
    packing: '1x1',
    barcode: '8901001',
    pictureDataUrl: '',
    minStock: '2',
    cost: '500.00',
    wholesale: '650.00',
    retail: '750.00',
    packRatios: {},
    openingStock: '0',
    active: true,
    hasActivity: true,
    createdAt: NOW,
    updatedAt: NOW,
  },
  {
    id: 'prod-2',
    sku: 'SKU-102',
    name: 'Steel Degchi',
    nameUr: '',
    category: 'Utensils',
    measureCategory: 'Count',
    unit: 'Piece',
    packing: '1x1',
    barcode: '8901002',
    pictureDataUrl: '',
    minStock: '2',
    cost: '800.00',
    wholesale: '950.00',
    retail: '1100.00',
    packRatios: {},
    openingStock: '0',
    active: true,
    hasActivity: true,
    createdAt: NOW,
    updatedAt: NOW,
  },
];

const MOCK_SUMMARIES: ProductStockSummary[] = [
  {
    productId: 'prod-1',
    onHandQty: '25',
    stockValuePaisa: 1250000,
    lastPurchaseRate: '500.00',
  },
  {
    productId: 'prod-2',
    onHandQty: '15',
    stockValuePaisa: 1200000,
    lastPurchaseRate: '800.00',
  },
];

const MOCK_ACCOUNTS: AccountWithBalance[] = [
  {
    code: '1000',
    name: 'Cash in Hand',
    type: 'Asset',
    subGroup: 'Current Assets',
    isCashBank: true,
    isProtectedControl: false,
    active: true,
    balancePaisa: 500000,
  },
];

const MOCK_PURCHASE_DOC: TradeDocument = {
  id: 'doc-pur-1',
  kind: 'purchase',
  ref: 'PUR-0001',
  supplierRef: 'SUP-INV-1',
  supplierPurchaseRef: 'S001-01',
  date: '2026-12-30',
  contactId: 'sup-1',
  isOpening: false,
  lines: [
    {
      id: 'line-1',
      productId: 'prod-1',
      productName: 'Iron Karahi',
      productNameUr: '',
      stockUnit: 'Kg',
      entryUnit: 'Kg',
      paidEntryQty: '10',
      bonusEntryQty: '0',
      totalEntryQty: '10',
      basePaidQty: '10',
      baseBonusQty: '0',
      baseTotalQty: '10',
      stockFactor: '1',
      ratePerEnteredUnit: '500.00',
      grossPaisa: 500000,
      lineDiscountPct: '0',
      lineDiscountPaisa: 0,
      billDiscountAllocatedPaisa: 0,
      chargesAllocatedPaisa: 0,
      netPaisa: 500000,
      totalPaisa: 500000,
      costPaisa: 0,
      fifoAllocations: [],
    },
  ],
  grossPaisa: 500000,
  itemDiscountPaisa: 0,
  billDiscountPct: '0',
  billDiscountPaisa: 0,
  chargesPaisa: 0,
  chargesReason: '',
  netPaisa: 500000,
  totalPaisa: 500000,
  paidPaisa: 0,
  offsetPaisa: 0,
  paymentAccountCode: '1000',
  note: '',
  returns: [],
  returned: false,
  currentRevision: 1,
  actorName: 'Owner',
  createdAt: NOW,
};

const MOCK_SALE_DOC: TradeDocument = {
  ...MOCK_PURCHASE_DOC,
  id: 'doc-sale-1',
  kind: 'sale',
  ref: 'INV-0001',
  contactId: 'cus-1',
  saleType: 'Retail',
  supplierRef: undefined,
  supplierPurchaseRef: undefined,
  lines: [
    {
      ...MOCK_PURCHASE_DOC.lines[0]!,
      ratePerEnteredUnit: '750.00',
      grossPaisa: 750000,
      netPaisa: 750000,
      totalPaisa: 750000,
      costPaisa: 500000,
    },
  ],
  grossPaisa: 750000,
  netPaisa: 750000,
  totalPaisa: 750000,
};

function stubCommonServices() {
  vi.spyOn(erpService, 'listContacts').mockImplementation(async (roleView) => ({
    ok: true,
    data: roleView
      ? MOCK_CONTACTS.filter((c) => (roleView === 'customer' ? c.isCustomer : c.isSupplier))
      : MOCK_CONTACTS,
  }));
  vi.spyOn(erpService, 'getContactSideBalances').mockResolvedValue({ ok: true, data: [] });
  vi.spyOn(erpService, 'listProducts').mockResolvedValue({ ok: true, data: MOCK_PRODUCTS });
  vi.spyOn(erpService, 'listProductStockSummaries').mockResolvedValue({
    ok: true,
    data: MOCK_SUMMARIES,
  });
  vi.spyOn(erpService, 'getLastSoldRates').mockResolvedValue({ ok: true, data: {} });
  vi.spyOn(erpService, 'listAccounts').mockResolvedValue({ ok: true, data: MOCK_ACCOUNTS });
  vi.spyOn(erpService, 'listInventoryMovements').mockResolvedValue({ ok: true, data: [] });
  vi.spyOn(erpService, 'listTradeDocuments').mockImplementation(async (docType) => ({
    ok: true,
    data: docType === 'purchase' ? [MOCK_PURCHASE_DOC] : [MOCK_SALE_DOC],
  }));
  vi.spyOn(erpService, 'getSupplierPurchaseReferences').mockResolvedValue({
    ok: true,
    data: {
      contactId: 'sup-1',
      supplierCode: 'S-001',
      suggestedRef: 'S001-02',
      previousRefs: [
        {
          docId: 'doc-pur-1',
          invoiceRef: 'PUR-0001',
          refValue: 'SUP-INV-1',
          refKind: 'external',
          date: '2026-12-30',
          totalPaisa: 500000,
        },
      ],
    },
  });
}

describe('Complete Keyboard Navigation Suite', () => {
  beforeEach(() => {
    applyDocumentLanguage('en');
    useAppStore.setState({
      settings: {
        schemaVersion: 1,
        id: 'default',
        businessName: 'Client02 Test Shop',
        businessNameUr: '',
        address: 'Karachi',
        addressUr: '',
        phone: '03000000000',
        email: '',
        logoDataUrl: '',
        language: 'en',
        timezone: DEFAULT_TIMEZONE,
        printWidthMm: 80,
        currencyCode: 'PKR',
        businessDate: '2026-12-31',
        updatedAt: NOW,
      },
      unitSettings: {
        mode: 'all',
        enabledUnits: ALL_UNITS,
        updatedAt: NOW,
      },
      session: {
        userId: 'u-1',
        username: 'owner',
        displayName: 'Owner',
        isProtectedOwner: true,
        privileges: [],
        loggedInAt: NOW,
      },
    });
    stubCommonServices();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    applyDocumentLanguage('en');
  });

  it('SearchCombobox: opens on ArrowDown/Enter/type, navigates Up/Down, selects & advances on Enter, goes back on Shift+Enter, closes on Escape', async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const user = userEvent.setup();

    function Harness() {
      const [val, setVal] = React.useState('');
      return (
        <GlobalNavHost>
          <form onSubmit={onSubmit}>
            <input id="before" defaultValue="1" />
            <SearchCombobox
              id="combo"
              options={SAMPLE_OPTIONS}
              value={val}
              onChange={setVal}
              ariaLabel="Vendor"
            />
            <input id="after" defaultValue="2" />
            <button type="submit">Save</button>
          </form>
        </GlobalNavHost>
      );
    }

    render(<Harness />);
    const before = document.getElementById('before') as HTMLInputElement;
    const combo = document.getElementById('combo') as HTMLButtonElement;
    const after = document.getElementById('after') as HTMLInputElement;

    await waitFor(() => expect(before).toHaveFocus());
    await user.keyboard('{Enter}');
    expect(combo).toHaveFocus();

    // Shift+Enter on closed SearchCombobox moves BACK (does NOT open dropdown)
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(before).toHaveFocus();
    expect(combo).toHaveAttribute('aria-expanded', 'false');

    // Back to combo -> ArrowDown opens dropdown & Escape closes without leaving combo
    await user.keyboard('{Enter}');
    expect(combo).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(combo).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(combo).toHaveAttribute('aria-expanded', 'false'));
    expect(combo).toHaveFocus();

    // Typing on closed combo opens and seeds search query, Enter selects & advances to next input
    await user.keyboard('Beta');
    const option = await screen.findByRole('option', { name: /Beta Steel/i });
    expect(option).toHaveAttribute('data-highlighted', 'true');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(after).toHaveFocus());
    expect(combo.textContent).toContain('Beta Steel');
    expect(onSubmit).not.toHaveBeenCalled();

    // Re-open with Enter, navigate Down/Up, pick Gamma Copper
    await user.click(combo);
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}{ArrowDown}{Enter}');
    await waitFor(() => expect(after).toHaveFocus());
    expect(combo.textContent).toContain('Gamma Copper');
  });

  it('SearchCombobox & SearchInputCombobox inside Dialog: Escape closes only dropdown, not parent modal', async () => {
    const user = userEvent.setup();

    function ModalHarness() {
      const [open, setOpen] = React.useState(true);
      const [comboVal, setComboVal] = React.useState('');
      const [inputVal, setInputVal] = React.useState('');
      return (
        <GlobalNavHost>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Test Modal</DialogTitle>
              </DialogHeader>
              <DialogBody>
                <form onSubmit={(e) => e.preventDefault()}>
                  <SearchCombobox
                    id="m-combo"
                    options={SAMPLE_OPTIONS}
                    value={comboVal}
                    onChange={setComboVal}
                    ariaLabel="Account"
                  />
                  <SearchInputCombobox
                    id="m-ref"
                    options={SAMPLE_OPTIONS}
                    value={inputVal}
                    onChange={setInputVal}
                    ariaLabel="Reference"
                  />
                  <input id="m-next" defaultValue="end" />
                </form>
              </DialogBody>
            </DialogContent>
          </Dialog>
        </GlobalNavHost>
      );
    }

    render(<ModalHarness />);
    const mCombo = await screen.findByRole('combobox', { name: 'Account' });
    const mRef = screen.getByRole('combobox', { name: 'Reference' }) as HTMLInputElement;
    const mNext = document.getElementById('m-next') as HTMLInputElement;

    // Open SearchCombobox, press Escape -> dropdown closes, dialog stays open
    await user.click(mCombo);
    expect(mCombo).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(mCombo).toHaveAttribute('aria-expanded', 'false'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // Open SearchInputCombobox, press Escape -> dropdown closes, dialog stays open
    await user.click(mRef);
    expect(mRef).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(mRef).toHaveAttribute('aria-expanded', 'false'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // ArrowDown on SearchInputCombobox opens, Enter selects & advances to #m-next
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    await waitFor(() => expect(mNext).toHaveFocus());
    expect(mRef.value).toBe('opt-2');

    // Shift+Enter goes back to mRef
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(mRef).toHaveFocus();
  });

  it('SaleEntryPage: hides barcode input on Paid & Credit Sale, and Add Item grid walks Rate -> Unit -> Qty -> Disc% -> DiscAmt -> Bonus -> returns to Add Item', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <MemoryRouter>
        <GlobalNavHost route="/sale/cash">
          <SaleEntryPage mode="cash" />
        </GlobalNavHost>
      </MemoryRouter>,
    );

    const cashAddItem = await screen.findByRole('combobox', { name: /Add item/i });
    expect(screen.queryByPlaceholderText(/Scan barcode/i)).not.toBeInTheDocument();
    await user.click(cashAddItem);
    await user.keyboard('Iron Karahi{Enter}');
    const cashRate1 = await screen.findByLabelText(/Rate 1/i);
    await waitFor(() => expect(cashRate1).toHaveFocus());
    unmount();

    render(
      <MemoryRouter>
        <GlobalNavHost route="/sale/credit">
          <SaleEntryPage mode="credit" />
        </GlobalNavHost>
      </MemoryRouter>,
    );

    const addItem = await screen.findByRole('combobox', { name: /Add item/i });
    expect(screen.queryByPlaceholderText(/Scan barcode/i)).not.toBeInTheDocument();

    // Add Item picker via keyboard focuses newly added row's Rate input
    await user.click(addItem);
    await user.keyboard('Iron Karahi{Enter}');
    const rate1 = await screen.findByLabelText(/Rate 1/i);
    await waitFor(() => expect(rate1).toHaveFocus());

    // Enter walks Rate -> Unit -> Qty -> Disc % -> Disc Amt -> Bonus -> back to Add Item
    await user.keyboard('{Enter}');
    expect(document.activeElement?.tagName).toBe('SELECT');
    await user.keyboard('{Enter}'); // Quantity
    expect(document.activeElement?.tagName).toBe('INPUT');
    await user.keyboard('{Enter}'); // Disc %
    await user.keyboard('{Enter}'); // Disc Amt
    await user.keyboard('{Enter}'); // Bonus
    const bonus1 = screen.getByLabelText(/Bonus 1/i);
    expect(bonus1).toHaveFocus();

    // Shift+Enter moves back to Disc Amt, Enter moves forward to Bonus
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(bonus1).not.toHaveFocus();
    await user.keyboard('{Enter}');
    expect(bonus1).toHaveFocus();

    // Enter on last editable row field returns focus to Add Item picker
    await user.keyboard('{Enter}');
    expect(addItem).toHaveFocus();
  });

  it('StockPurchasePage: Supplier -> Date -> SupplierRef -> Add Item -> Rate -> Unit -> Qty -> returns to Add Item', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <GlobalNavHost route="/purchase/new">
          <StockPurchasePage />
        </GlobalNavHost>
      </MemoryRouter>,
    );

    const supplier = await screen.findByRole('combobox', { name: /Supplier \/ Party/i });
    const addItem = screen.getByRole('combobox', { name: /Add item to purchase bill/i });

    // Select supplier with keyboard -> advances to date -> Enter -> Supplier Ref
    await user.click(supplier);
    await user.keyboard('Khan{Enter}');
    await waitFor(() => {
      expect((document.activeElement as HTMLInputElement)?.type).toBe('date');
    });
    await user.keyboard('{Enter}');
    const supplierRef = document.getElementById('purchase-supplier-ref') as HTMLInputElement;
    expect(supplierRef).toHaveFocus();

    // Enter accepts supplier ref -> advances to Add Item picker
    await user.keyboard('{Enter}');
    await waitFor(() => expect(addItem).toHaveFocus());

    // Open Add Item with ArrowDown, select product with Enter -> focuses row Rate
    await user.keyboard('{ArrowDown}{Enter}');
    const rate1 = await screen.findByLabelText(/Rate 1/i);
    await waitFor(() => expect(rate1).toHaveFocus());

    // Walk Rate -> Unit -> Qty -> Enter returns to Add Item picker
    await user.keyboard('{Enter}');
    expect(document.activeElement?.tagName).toBe('SELECT');
    await user.keyboard('{Enter}');
    const qty1 = screen.getByLabelText(/Quantity 1|Qty 1/i);
    expect(qty1).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(addItem).toHaveFocus();
  });

  it('StockReturnPage & SaleReturnPage: browse modal supports keyboard filter navigation and Enter row selection', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <MemoryRouter>
        <GlobalNavHost route="/purchase/return">
          <StockReturnPage />
        </GlobalNavHost>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: /Browse Bills/i }));
    const billDialog = await screen.findByRole('dialog');
    const searchInput = billDialog.querySelector('input[type="text"]') as HTMLInputElement;
    await waitFor(() => expect(searchInput).toHaveFocus());
    await user.keyboard('{Enter}');
    expect((document.activeElement as HTMLInputElement)?.type).toBe('date');

    const billRow = billDialog.querySelector('tbody tr[tabindex="0"]') as HTMLElement;
    billRow.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByLabelText(/Return.*Iron Karahi/i)).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter>
        <GlobalNavHost route="/sale/return-by-item">
          <SaleReturnPage mode="item" />
        </GlobalNavHost>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: /Browse Invoices/i }));
    const invDialog = await screen.findByRole('dialog');
    const invRow = invDialog.querySelector('tbody tr[tabindex="0"]') as HTMLElement;
    invRow.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByLabelText(/Return.*Iron Karahi/i)).toBeInTheDocument();
  });

  it('LedgerPaymentModal & StockEventsPage: auto-focus, Enter/Shift+Enter, no accidental submit', async () => {
    const onSaved = vi.fn();
    const postPaymentSpy = vi.spyOn(erpService, 'postPaymentBatch');
    const user = userEvent.setup();

    const { unmount } = render(
      <MemoryRouter>
        <GlobalNavHost route="/reports/customer-ledger">
          <LedgerPaymentModal
            open={true}
            onClose={vi.fn()}
            onSaved={onSaved}
            role="client"
            direction="receive"
            contactId="cus-1"
            contactName="Ali Bartan"
            businessDate="2026-12-31"
          />
        </GlobalNavHost>
      </MemoryRouter>,
    );

    const dialog = await screen.findByRole('dialog');
    const txSelect = dialog.querySelector('select') as HTMLSelectElement;
    await waitFor(() => expect(txSelect).toHaveFocus());
    // Type -> Date -> Account -> Amount -> AllocationMode -> Narration -> Save (no auto submit!)
    for (let i = 0; i < 6; i++) {
      await user.keyboard('{Enter}');
    }
    const saveBtn = screen.getByRole('button', { name: 'Save' });
    expect(saveBtn).toHaveFocus();
    expect(postPaymentSpy).not.toHaveBeenCalled();
    unmount();

    // StockEventsPage: SearchCombobox select skips readOnly Stock Unit and advances to Event Type
    render(
      <MemoryRouter>
        <GlobalNavHost route="/purchase/events">
          <StockEventsPage />
        </GlobalNavHost>
      </MemoryRouter>,
    );

    const prodCombo = await screen.findByRole('combobox', { name: /Product/i });
    await user.click(prodCombo);
    await user.keyboard('Karahi{Enter}');
    await waitFor(() => {
      expect(document.activeElement?.tagName).toBe('SELECT');
    });
  });
});
