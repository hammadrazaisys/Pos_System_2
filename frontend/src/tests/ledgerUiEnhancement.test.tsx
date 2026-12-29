import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type {
  AuthSession,
  ContactLedgerReport,
  JournalEntry,
  TradeDocument,
} from '@shared/index';
import {
  ContactLedgersReportPage,
  computeContactLedgerSummary,
} from '@/features/reports/ContactLedgersReportPage';
import { erpService } from '@/services/erpService';
import { applyDocumentLanguage } from '@/lib/i18n';
import { useAppStore } from '@/store/useAppStore';

function makeSession(overrides: Partial<AuthSession> = {}): AuthSession {
  return {
    userId: 'usr-owner',
    username: 'owner',
    displayName: 'Owner',
    isProtectedOwner: true,
    privileges: [],
    loggedInAt: '2026-12-29T00:00:00.000Z',
    ...overrides,
  };
}

const CLIENT_LEDGER_FIXTURE: ContactLedgerReport = {
  contact: {
    id: 'c-1',
    code: 'CUS-001',
    name: 'Ali Traders',
    nameUr: 'علی ٹریڈرز',
    phone: '03001234567',
    address: 'Main Bazaar, Lahore',
  },
  roleScope: 'client',
  opening: {
    receivablePaisa: 100000,
    payablePaisa: 0,
    netPositionPaisa: 100000,
    sides: {
      contactId: 'c-1',
      receivableArPaisa: 100000,
      payableApPaisa: 0,
      customerAdvancePaisa: 0,
      supplierAdvancePaisa: 0,
    },
  },
  closing: {
    receivablePaisa: 250000,
    payablePaisa: 50000,
    netPositionPaisa: 200000,
    sides: {
      contactId: 'c-1',
      receivableArPaisa: 250000,
      payableApPaisa: 50000,
      customerAdvancePaisa: 50000,
      supplierAdvancePaisa: 0,
    },
  },
  rows: [
    {
      entryId: 'j-inv-1',
      ref: 'INV-0001',
      date: '2026-12-10',
      type: 'Invoice',
      accountCode: '1100',
      description: 'Credit sale invoice INV-0001',
      sourceRefs: 'INV-0001',
      debitPaisa: 300000,
      creditPaisa: 0,
      actorName: 'Hammad',
    },
    {
      entryId: 'j-ret-1',
      ref: 'SR-0001',
      date: '2026-12-11',
      type: 'Credit note',
      accountCode: '1100',
      description: 'Sales return SR-0001',
      returnReason: 'Damaged pack',
      sourceRefs: 'INV-0001',
      debitPaisa: 0,
      creditPaisa: 50000,
      actorName: 'Sara',
    },
    {
      entryId: 'j-rec-1',
      ref: 'CRV-0001',
      date: '2026-12-12',
      type: 'Receipt',
      accountCode: '1100',
      description: 'Invoice recovery',
      sourceRefs: 'INV-0001',
      debitPaisa: 0,
      creditPaisa: 100000,
      actorName: 'Hammad',
    },
    {
      entryId: 'j-adv-1',
      ref: 'CRV-0002',
      date: '2026-12-13',
      type: 'Receipt',
      accountCode: '2010',
      description: 'Customer advance deposit',
      debitPaisa: 0,
      creditPaisa: 50000,
      actorName: '',
    },
  ],
};

const SUPPLIER_LEDGER_FIXTURE: ContactLedgerReport = {
  contact: {
    id: 's-1',
    code: 'SUP-007',
    name: 'Karachi Mills',
    nameUr: 'کراچی ملز',
    phone: '03219876543',
    address: 'SITE Area, Karachi',
  },
  roleScope: 'supplier',
  opening: {
    receivablePaisa: 0,
    payablePaisa: 0,
    netPositionPaisa: 0,
    sides: {
      contactId: 's-1',
      receivableArPaisa: 0,
      payableApPaisa: 0,
      customerAdvancePaisa: 0,
      supplierAdvancePaisa: 0,
    },
  },
  closing: {
    receivablePaisa: 20000,
    payablePaisa: 300000,
    netPositionPaisa: -280000,
    sides: {
      contactId: 's-1',
      receivableArPaisa: 0,
      payableApPaisa: 300000,
      customerAdvancePaisa: 0,
      supplierAdvancePaisa: 20000,
    },
  },
  rows: [
    {
      entryId: 'j-pur-1',
      ref: 'PUR-0005',
      date: '2026-12-10',
      type: 'Purchase',
      accountCode: '2000',
      description: 'Stock purchase PUR-0005',
      sourceRefs: 'PUR-0005',
      debitPaisa: 0,
      creditPaisa: 500000,
      actorName: 'Admin',
    },
    {
      entryId: 'j-pay-1',
      ref: 'CPV-0004',
      date: '2026-12-12',
      type: 'Payment',
      accountCode: '2000',
      description: 'Supplier payment',
      sourceRefs: 'PUR-0005',
      debitPaisa: 200000,
      creditPaisa: 0,
      actorName: 'Admin',
    },
    {
      entryId: 'j-sadv-1',
      ref: 'CPV-0005',
      date: '2026-12-13',
      type: 'Payment',
      accountCode: '1110',
      description: 'Advance to supplier',
      debitPaisa: 20000,
      creditPaisa: 0,
      actorName: 'Admin',
    },
  ],
};

const PARTY_LEDGER_FIXTURE: ContactLedgerReport = {
  contact: {
    id: 'p-1',
    code: 'PTY-010',
    name: 'Dual Party Co',
    nameUr: 'ڈوئل پارٹی',
    phone: '03335556667',
    address: 'Industrial Estate',
  },
  roleScope: 'party',
  opening: {
    receivablePaisa: 0,
    payablePaisa: 0,
    netPositionPaisa: 0,
    sides: {
      contactId: 'p-1',
      receivableArPaisa: 0,
      payableApPaisa: 0,
      customerAdvancePaisa: 0,
      supplierAdvancePaisa: 0,
    },
  },
  closing: {
    receivablePaisa: 180000,
    payablePaisa: 120000,
    netPositionPaisa: 60000,
    sides: {
      contactId: 'p-1',
      receivableArPaisa: 180000,
      payableApPaisa: 120000,
      customerAdvancePaisa: 0,
      supplierAdvancePaisa: 0,
    },
  },
  rows: [
    {
      entryId: 'j-pinv',
      ref: 'INV-0099',
      date: '2026-12-14',
      type: 'Invoice',
      accountCode: '1100',
      description: 'Party sale',
      debitPaisa: 200000,
      creditPaisa: 0,
      actorName: 'Bilal',
    },
    {
      entryId: 'j-prec',
      ref: 'CRV-0099',
      date: '2026-12-15',
      type: 'Receipt',
      accountCode: '1100',
      description: 'Party receipt',
      debitPaisa: 0,
      creditPaisa: 20000,
      actorName: 'Bilal',
    },
    {
      entryId: 'j-ppur',
      ref: 'PUR-0099',
      date: '2026-12-14',
      type: 'Purchase',
      accountCode: '2000',
      description: 'Party purchase',
      debitPaisa: 0,
      creditPaisa: 150000,
      actorName: 'Bilal',
    },
    {
      entryId: 'j-ppay',
      ref: 'CPV-0099',
      date: '2026-12-15',
      type: 'Payment',
      accountCode: '2000',
      description: 'Party payment',
      debitPaisa: 30000,
      creditPaisa: 0,
      actorName: 'Bilal',
    },
  ],
};

const SALE_DOC_FIXTURE: TradeDocument = {
  id: 'doc-sale-1',
  ref: 'INV-0001',
  kind: 'sale',
  saleType: 'Retail',
  isOpening: false,
  date: '2026-12-10',
  contactId: 'c-1',
  paymentAccountCode: '1000',
  note: '',
  billDiscountPct: '0',
  billDiscountPaisa: 0,
  chargesPaisa: 0,
  grossPaisa: 300000,
  itemDiscountPaisa: 0,
  netPaisa: 300000,
  totalPaisa: 300000,
  paidPaisa: 100000,
  offsetPaisa: 0,
  returned: false,
  lines: [
    {
      id: 'line-1',
      productId: 'prod-1',
      productName: 'Rice Bag',
      productNameUr: 'چاول بیگ',
      stockUnit: 'kg',
      entryUnit: 'kg',
      paidEntryQty: '10',
      bonusEntryQty: '0',
      totalEntryQty: '10',
      basePaidQty: '10',
      baseBonusQty: '0',
      baseTotalQty: '10',
      stockFactor: '1',
      ratePerEnteredUnit: '300',
      grossPaisa: 300000,
      lineDiscountPct: '0',
      lineDiscountPaisa: 0,
      billDiscountAllocatedPaisa: 0,
      chargesAllocatedPaisa: 0,
      netPaisa: 300000,
      totalPaisa: 300000,
    },
  ],
  returns: [],
  actorName: 'Hammad',
  createdAt: '2026-12-10T10:00:00.000Z',
};

const RECEIPT_JOURNAL_FIXTURE: JournalEntry = {
  id: 'j-rec-1',
  ref: 'CRV-0001',
  date: '2026-12-12',
  type: 'Receipt',
  desc: 'Invoice recovery',
  contactId: 'c-1',
  actorName: 'Hammad',
  createdAt: '2026-12-12T10:00:00.000Z',
  lines: [
    { accountCode: '1000', debitPaisa: 100000, creditPaisa: 0, note: 'Cash received' },
    { accountCode: '1100', debitPaisa: 0, creditPaisa: 100000, note: 'INV-0001' },
  ],
};

describe('Ledger UI Enhancement', () => {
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
      session: makeSession(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    applyDocumentLanguage('en');
    useAppStore.setState({ session: null });
  });

  it('computes client, supplier, and party summaries without double counting advances, returns, or opening balances', () => {
    const clientSum = computeContactLedgerSummary(CLIENT_LEDGER_FIXTURE);
    expect(clientSum.salesBillsPaisa).toBe(300000);
    expect(clientSum.salesReturnsPaisa).toBe(50000);
    expect(clientSum.receiptsAllocatedPaisa).toBe(100000); // excludes 2010 advance 50000!
    expect(clientSum.customerAdvancePaisa).toBe(50000);
    expect(clientSum.netPositionPaisa).toBe(200000);

    const supSum = computeContactLedgerSummary(SUPPLIER_LEDGER_FIXTURE);
    expect(supSum.purchaseBillsPaisa).toBe(500000);
    expect(supSum.paymentsAllocatedPaisa).toBe(200000); // excludes 1110 advance 20000!
    expect(supSum.supplierAdvancePaisa).toBe(20000);
    expect(supSum.netPositionPaisa).toBe(-280000);

    const partySum = computeContactLedgerSummary(PARTY_LEDGER_FIXTURE);
    expect(partySum.salesBillsPaisa).toBe(200000);
    expect(partySum.receiptsAllocatedPaisa).toBe(20000);
    expect(partySum.purchaseBillsPaisa).toBe(150000);
    expect(partySum.paymentsAllocatedPaisa).toBe(30000);
    expect(partySum.receivablePaisa).toBe(180000);
    expect(partySum.payablePaisa).toBe(120000);
    expect(partySum.netPositionPaisa).toBe(60000);
  });

  it('renders Customer Ledger detail with contact card, 3 cards, contextual buttons below cards, Created By, View/Print actions, and search isolation', async () => {
    vi.spyOn(erpService, 'getContactLedgerReport').mockResolvedValue({
      ok: true,
      data: CLIENT_LEDGER_FIXTURE,
    });
    vi.spyOn(erpService, 'listTradeDocuments').mockImplementation(async (kind) => ({
      ok: true,
      data: kind === 'sale' ? [SALE_DOC_FIXTURE] : [],
    }));
    vi.spyOn(erpService, 'listJournalEntries').mockResolvedValue({
      ok: true,
      data: [RECEIPT_JOURNAL_FIXTURE],
    });
    vi.spyOn(erpService, 'listAccounts').mockResolvedValue({
      ok: true,
      data: [
        {
          code: '1000',
          name: 'Cash in Hand',
          classification: 'asset',
          subGroup: 'Cash',
          isCashBank: true,
          isSystem: true,
          active: true,
          balancePaisa: 500000,
        } as never,
      ],
    });
    vi.spyOn(erpService, 'listContacts').mockResolvedValue({ ok: true, data: [] });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/reports/customer-ledger?contactId=c-1']}>
        <ContactLedgersReportPage role="client" />
      </MemoryRouter>,
    );

    const headerCard = await screen.findByTestId('ledger-contact-header');
    expect(within(headerCard).getByText('Ali Traders')).toBeInTheDocument();
    expect(within(headerCard).getByText('CUS-001')).toBeInTheDocument();
    expect(within(headerCard).getByText('03001234567')).toBeInTheDocument();
    expect(within(headerCard).getByText('Main Bazaar, Lahore')).toBeInTheDocument();

    const cards = screen.getByTestId('ledger-summary-cards');
    expect(within(cards).getByText('Total Bills / Receivables')).toBeInTheDocument();
    expect(within(cards).getByText(/3,000\.00/)).toBeInTheDocument();
    expect(within(cards).getByText('Receipts Allocated')).toBeInTheDocument();
    expect(within(cards).getByText(/1,000\.00/)).toBeInTheDocument();
    expect(within(cards).getByText(/Advance credit:/)).toBeInTheDocument();
    expect(within(cards).getByText(/2,000\.00/)).toBeInTheDocument();

    // Verify exact DOM order: cards -> actions -> filters -> table
    const actionBar = screen.getByTestId('ledger-action-buttons');
    const filterBar = screen.getByTestId('ledger-filters-bar');
    expect(cards.compareDocumentPosition(actionBar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(actionBar.compareDocumentPosition(filterBar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(actionBar).getByRole('button', { name: 'Receive Money' })).toBeInTheDocument();
    expect(within(actionBar).getByRole('button', { name: 'Pay Money' })).toBeInTheDocument();

    // Table shows Created By honestly (Hammad / Sara / '—' when blank — never invented!)
    expect(screen.getByRole('columnheader', { name: 'Created By' })).toBeInTheDocument();
    expect(screen.getAllByText('Hammad').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Sara')).toBeInTheDocument();
    expect(screen.getByText(/Return Reason: Damaged pack/)).toBeInTheDocument();

    // Search filters rows WITHOUT changing summary cards
    const searchInput = within(filterBar).getByRole('textbox');
    await user.type(searchInput, 'SR-0001');
    expect(screen.getByText('Filtered totals')).toBeInTheDocument();
    expect(screen.queryByText('INV-0001', { selector: 'bdi.num-ltr' })).toBeInTheDocument(); // sourceRef still on SR-0001
    expect(within(cards).getByText(/3,000\.00/)).toBeInTheDocument();
    await user.clear(searchInput);

    // View trade doc opens TradeDocumentModal; Print button exists for INV-0001
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'View INV-0001' })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Print INV-0001' })).toBeInTheDocument();
    // Blank actorName on CRV-0002 renders '—' rather than an invented creator name
    const advRow = screen.getByText('CRV-0002').closest('tr')!;
    expect(advRow.querySelectorAll('td')[7]?.textContent?.trim()).toBe('—');
    await user.click(screen.getByRole('button', { name: 'View INV-0001' }));
    const invoiceDialog = await screen.findByRole('dialog');
    expect(within(invoiceDialog).getByText('Sales Invoice INV-0001')).toBeInTheDocument();
    await user.click(within(invoiceDialog).getAllByRole('button', { name: 'Close' })[0]!);

    // View receipt voucher opens JournalVoucherModal (and no fake Print button on voucher row)
    expect(screen.queryByRole('button', { name: 'Print CRV-0001' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'View CRV-0001' }));
    expect(await screen.findByText('Voucher CRV-0001')).toBeInTheDocument();
  });

  it('shows Pay Supplier on Supplier Ledger, respects restricted permissions, and preserves AR/AP separation on Party Ledger in Urdu RTL', async () => {
    vi.spyOn(erpService, 'getContactLedgerReport').mockResolvedValue({
      ok: true,
      data: SUPPLIER_LEDGER_FIXTURE,
    });
    vi.spyOn(erpService, 'listTradeDocuments').mockResolvedValue({ ok: true, data: [] });
    vi.spyOn(erpService, 'listJournalEntries').mockResolvedValue({ ok: true, data: [] });
    vi.spyOn(erpService, 'listAccounts').mockResolvedValue({ ok: true, data: [] });
    vi.spyOn(erpService, 'listContacts').mockResolvedValue({ ok: true, data: [] });

    // Restricted user with supplierLedger + cashPayment only (no supplierRefund)
    useAppStore.setState({
      session: makeSession({
        isProtectedOwner: false,
        privileges: ['supplierLedger', 'cashPayment'],
      }),
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/reports/supplier-ledger?contactId=s-1']}>
        <ContactLedgersReportPage role="supplier" />
      </MemoryRouter>,
    );

    const actionBar = await screen.findByTestId('ledger-action-buttons');
    expect(within(actionBar).getByRole('button', { name: 'Pay Supplier' })).toBeInTheDocument();
    expect(within(actionBar).queryByRole('button', { name: 'Receive Money' })).not.toBeInTheDocument();
    expect(screen.getByText('Karachi Mills')).toBeInTheDocument();
    expect(screen.getByText('SUP-007')).toBeInTheDocument();
    expect(screen.getByText('SITE Area, Karachi')).toBeInTheDocument();
    unmount();

    // Party Ledger in Urdu RTL
    act(() => {
      applyDocumentLanguage('ur');
    });
    useAppStore.setState({ session: makeSession() });
    vi.spyOn(erpService, 'getContactLedgerReport').mockResolvedValue({
      ok: true,
      data: PARTY_LEDGER_FIXTURE,
    });

    render(
      <MemoryRouter initialEntries={['/reports/party-ledger?contactId=p-1']}>
        <ContactLedgersReportPage role="party" />
      </MemoryRouter>,
    );

    const partyHeader = await screen.findByTestId('ledger-contact-header');
    expect(within(partyHeader).getByText('ڈوئل پارٹی')).toBeInTheDocument();
    const partyCards = screen.getByTestId('ledger-summary-cards');
    expect(within(partyCards).getByText('مدت کے کل بل')).toBeInTheDocument();
    expect(within(partyCards).getByText(/2,000\.00/)).toBeInTheDocument();
    expect(within(partyCards).getByText(/1,500\.00/)).toBeInTheDocument();
    expect(within(partyCards).getByText(/1,800\.00/)).toBeInTheDocument();
    expect(within(partyCards).getByText(/1,200\.00/)).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'تیار کنندہ' })).toBeInTheDocument();
  });
});
