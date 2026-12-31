import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '@/app/App';
import { useAppStore } from '@/store/useAppStore';
import { applyDocumentLanguage } from '@/lib/i18n';
import i18n from '@/lib/i18n';
import { erpService } from '@/services/erpService';
import { createRequestId } from '@/lib/utils';
import { clearMemoryDemoFallback } from '@/mocks/demoDb';
import { buildCashMemoHtml, getCashMemoLabels } from '@/lib/cashMemo';
import { prepareInvoicePrintData } from '@shared/index';
import { seedTestSampleWorkspace } from './testFixtures';

async function initOwnerSession() {
  window.localStorage.clear();
  clearMemoryDemoFallback();
  await seedTestSampleWorkspace();
  window.location.hash = '#/';
  applyDocumentLanguage('en');
  useAppStore.setState({
    initialized: false,
    initializing: false,
    settings: null,
    unitSettings: null,
    session: null,
    sidebarCollapsed: false,
    mobileNavOpen: false,
    expandedGroup: null,
    toast: null,
  });
  await useAppStore.getState().bootstrap();
  const loginRes = await useAppStore.getState().login({ username: 'owner', password: 'demo123' });
  expect(loginRes.ok).toBe(true);
}

describe('Batch 11: Home Dashboard, Charges Reason, Purchase/Sale Edit & CashMemo', () => {
  beforeEach(async () => {
    await initOwnerSession();
  });

  it('renders all 12 approved Home Dashboard shortcuts with keyboard badges and navigates cleanly', async () => {
    const user = userEvent.setup();
    render(<App />);
    const expectedLabels = [
      /Paid Sale/i,
      /Credit Sale/i,
      /Purchases/i,
      /Profit \/ Loss/i,
      /Receipt From Customer/i,
      /Payment To Supplier/i,
      /Receipt From Party/i,
      /Payment To Party/i,
      /Customer Ledger/i,
      /Party Ledger/i,
      /Supplier Ledger/i,
      /Expense Payment/i,
    ];
    for (const label of expectedLabels) {
      expect(await screen.findByRole('button', { name: label })).toBeInTheDocument();
    }
    const partyLedgerBtn = screen.getByRole('button', { name: /Party Ledger/i });
    await user.click(partyLedgerBtn);
    await waitFor(() => {
      expect(window.location.hash).toContain('party-ledger');
    });
  });

  it('prints chargesReason, hides Dis% on simplified purchase, and distinguishes purchase outstanding balances across 80mm/A5/A4', async () => {
    const supRes = await erpService.listContacts('supplier');
    const prodRes = await erpService.listProducts();
    const settingsRes = await erpService.getSettings();
    const supplier = supRes.ok ? supRes.data[0]! : null;
    const product = prodRes.ok ? prodRes.data[0]! : null;
    const settings = settingsRes.ok ? settingsRes.data : null;
    expect(supplier && product && settings).toBeTruthy();

    const pur = await erpService.postPurchase(
      {
        contactId: supplier!.id,
        supplierRef: 'CM-B11-1',
        date: settings!.businessDate,
        paymentAccountCode: '1000',
        billDiscountPct: '0',
        charges: '150.00',
        chargesReason: 'Delivery Charges',
        paidAmount: '500.00',
        note: '',
        items: [
          {
            productId: product!.id,
            entryUnit: product!.unit,
            paidQty: '10',
            bonusQty: '0',
            ratePerEnteredUnit: '100',
            discountPct: '0',
            discountAmount: '0',
          },
        ],
      },
      { requestId: createRequestId() },
    );
    expect(pur.ok).toBe(true);
    if (!pur.ok) return;

    const labels = getCashMemoLabels(i18n.t.bind(i18n));
    for (const fmt of ['80mm', 'A5', 'A4'] as const) {
      const payload = prepareInvoicePrintData(pur.data, settings!, supplier, fmt, 'en');
      const html = buildCashMemoHtml(payload, labels);
      expect(html).toContain('Delivery Charges');
      expect(html).toContain('Current Bill Outstanding');
      expect(html).toContain('Previous Supplier Balance');
      expect(html).toContain('Total Outstanding Balance');
      expect(html).not.toContain('>Dis%<');
    }
  });

  it('loads Edit Invoice mode without mandatory editReason, saves changes, and shows Revision History', async () => {
    const user = userEvent.setup();
    const supRes = await erpService.listContacts('supplier');
    const prodRes = await erpService.listProducts();
    const settingsRes = await erpService.getSettings();
    const supplier = supRes.ok ? supRes.data[0]! : null;
    const product = prodRes.ok ? prodRes.data[0]! : null;
    const settings = settingsRes.ok ? settingsRes.data : null;
    expect(supplier && product && settings).toBeTruthy();

    const pur = await erpService.postPurchase(
      {
        contactId: supplier!.id,
        supplierRef: 'EDIT-UI-1',
        date: settings!.businessDate,
        paymentAccountCode: '1000',
        billDiscountPct: '0',
        charges: '50.00',
        chargesReason: 'Loading Charges',
        paidAmount: '0',
        note: '',
        items: [
          {
            productId: product!.id,
            entryUnit: product!.unit,
            paidQty: '5',
            bonusQty: '0',
            ratePerEnteredUnit: '100',
            discountPct: '0',
            discountAmount: '0',
          },
        ],
      },
      { requestId: createRequestId() },
    );
    expect(pur.ok).toBe(true);
    if (!pur.ok) return;

    window.location.hash = `#/purchase/new?edit=${encodeURIComponent(pur.data.id)}`;
    render(<App />);

    expect(await screen.findByText(new RegExp(`Editing ${pur.data.ref}`))).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Incorrect quantity/i)).not.toBeInTheDocument();

    const saveBtn = screen.getByRole('button', { name: /Save Changes/i });
    // B-UAT-02: No-change edit must be rejected without creating a revision
    await user.click(saveBtn);
    expect(await screen.findByText(/No changes detected/i)).toBeInTheDocument();

    // Bill details / Charges inputs are intentionally removed on Stock Purchase UI (aff9325).
    // Edit item Rate 1 from 100 to 120 without entering an edit reason and verify existing charges are preserved.
    const rateInput = screen.getByLabelText(/Rate 1/i);
    await user.clear(rateInput);
    await user.type(rateInput, '120');
    await user.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Revision History/i })).toBeInTheDocument();
    });

    // Verify existing Rs. 50.00 charges survived the edit (5 * 120 + 50 = 650.00)
    const reloaded = await erpService.listTradeDocuments('purchase');
    expect(reloaded.ok).toBe(true);
    if (reloaded.ok) {
      const updated = reloaded.data.find((d) => d.id === pur.data.id);
      expect(updated?.chargesPaisa).toBe(5000);
      expect(updated?.totalPaisa).toBe(65000);
    }

    await user.click(screen.getByRole('button', { name: /Revision History/i }));
    expect(await screen.findByText('Purchase invoice updated')).toBeInTheDocument();
    // B-UAT-01: Revision History lists both Rev #2 and Rev #1 original baseline
    expect(screen.getByText('Rev #2')).toBeInTheDocument();
    expect(screen.getByText('Rev #1')).toBeInTheDocument();
    expect(screen.getByText(/Original Posted Invoice/i)).toBeInTheDocument();
  });

  it('keeps Cash & Bank Accounts free of removed COA/GL navigation, shows cash deficit, and opens inline history', async () => {
    const user = userEvent.setup();
    const supRes = await erpService.listContacts('supplier');
    const prodRes = await erpService.listProducts();
    const settingsRes = await erpService.getSettings();
    const supplier = supRes.ok ? supRes.data[0]! : null;
    const product = prodRes.ok ? prodRes.data[0]! : null;
    const settings = settingsRes.ok ? settingsRes.data : null;
    expect(supplier && product && settings).toBeTruthy();

    // Post cash purchase exceeding opening cash to verify signed cash deficit display
    const overCashPur = await erpService.postPurchase(
      {
        contactId: supplier!.id,
        supplierRef: 'BANK-DEF-1',
        date: settings!.businessDate,
        paymentAccountCode: '1000',
        billDiscountPct: '0',
        charges: '0',
        paidAmount: '500000',
        note: '',
        items: [
          {
            productId: product!.id,
            entryUnit: product!.unit,
            paidQty: '100',
            bonusQty: '0',
            ratePerEnteredUnit: '5000',
            discountPct: '0',
            discountAmount: '0',
          },
        ],
      },
      { requestId: createRequestId() },
    );
    expect(overCashPur.ok).toBe(true);
    if (!overCashPur.ok) return;

    window.location.hash = '#/accounts/cash-bank-accounts';
    render(<App />);

    expect(await screen.findByText('Cash & Bank Balances')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chart of Accounts' })).not.toBeInTheDocument();
    expect(await screen.findByText('Recorded cash deficit')).toBeInTheDocument();

    const ledgerBtns = screen.getAllByRole('button', { name: 'Ledger' });
    await user.click(ledgerBtns[0]!);
    expect(await screen.findByText(/Cash in Hand — Transaction history/i)).toBeInTheDocument();
    expect(screen.getByText(overCashPur.data.ref)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText(/Cash in Hand — Transaction history/i)).not.toBeInTheDocument();
  });
});
