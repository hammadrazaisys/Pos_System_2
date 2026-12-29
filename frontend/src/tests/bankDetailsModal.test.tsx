import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { AuthSession, Contact } from '@shared/index';
import { BankDetailsModal } from '@/features/master/BankDetailsModal';
import { ContactsPage } from '@/features/master/ContactsPage';
import { ContactLedgersReportPage } from '@/features/reports/ContactLedgersReportPage';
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

function makeSupplier(overrides: Partial<Contact> = {}): Contact {
  return {
    id: 'sup-1',
    code: 'C-002',
    name: 'Ahmed Traders',
    nameUr: 'احمد ٹریڈرز',
    phone: '03001234567',
    normalizedPhone: '03001234567',
    address: 'Lahore',
    email: 'ahmed@example.com',
    accountName: 'Meezan Bank',
    accountTitle: 'Ahmed Traders',
    ibanNumber: 'PK36MEZN0002010104567890',
    accountNo: '0201010456789',
    isCustomer: false,
    isSupplier: true,
    active: true,
    hasActivity: false,
    createdAt: '2026-12-29T00:00:00.000Z',
    updatedAt: '2026-12-29T00:00:00.000Z',
    ...overrides,
  };
}

describe('BankDetailsModal (real-time supplier & party bank details)', () => {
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
    vi.spyOn(erpService, 'getContactBalancesReport').mockResolvedValue({
      ok: true,
      data: {
        roleScope: 'supplier',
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
    useAppStore.setState({ session: null });
  });

  it('fetches live data on open, updates on Refresh, copies fields/all, and keeps IBAN/Account No LTR in Urdu', async () => {
    const listSpy = vi
      .spyOn(erpService, 'listContacts')
      .mockResolvedValueOnce({ ok: true, data: [makeSupplier()] })
      .mockResolvedValueOnce({
        ok: true,
        data: [
          makeSupplier({
            accountName: 'HBL',
            ibanNumber: 'PK99HABB0000112233445566',
          }),
        ],
      });

    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    render(
      <BankDetailsModal
        open
        onOpenChange={vi.fn()}
        contactId="sup-1"
      />,
    );

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Meezan Bank')).toBeInTheDocument();
    expect(within(dialog).getByText('PK36MEZN0002010104567890')).toHaveAttribute('dir', 'ltr');
    expect(within(dialog).getByText('0201010456789')).toHaveAttribute('dir', 'ltr');
    expect(listSpy).toHaveBeenCalledTimes(1);

    // Refresh fetches real-time updated DB values
    await user.click(within(dialog).getByRole('button', { name: 'Refresh' }));
    expect(await within(dialog).findByText('HBL')).toBeInTheDocument();
    expect(within(dialog).getByText('PK99HABB0000112233445566')).toBeInTheDocument();
    expect(listSpy).toHaveBeenCalledTimes(2);

    // Copy All copies live formatted text
    await user.click(within(dialog).getByRole('button', { name: 'Copy All' }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('PK99HABB0000112233445566'));
  });

  it('shows honest empty state when no bank details are saved', async () => {
    vi.spyOn(erpService, 'listContacts').mockResolvedValue({
      ok: true,
      data: [
        makeSupplier({
          accountName: '',
          accountTitle: '',
          ibanNumber: '',
          accountNo: '',
        }),
      ],
    });

    render(<BankDetailsModal open onOpenChange={vi.fn()} contactId="sup-1" />);
    expect(
      await screen.findByText('No bank account details saved for this contact yet.'),
    ).toBeInTheDocument();
  });

  it('opens from Suppliers page and Edit button loads fresh contact into form; also opens from Supplier Ledger in Urdu RTL', async () => {
    const supplier = makeSupplier();
    vi.spyOn(erpService, 'listContacts').mockResolvedValue({ ok: true, data: [supplier] });
    const user = userEvent.setup();

    const { unmount } = render(
      <MemoryRouter>
        <ContactsPage roleView="supplier" />
      </MemoryRouter>,
    );

    const bankBtn = await screen.findByRole('button', { name: 'Bank Account Details C-002' });
    await user.click(bankBtn);
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('PK36MEZN0002010104567890')).toBeInTheDocument();

    // Edit jumps straight into ContactsPage edit form
    await user.click(within(dialog).getByRole('button', { name: 'Edit' }));
    await waitFor(() => {
      expect((document.getElementById('contact-iban-number') as HTMLInputElement).value).toBe(
        'PK36MEZN0002010104567890',
      );
    });
    unmount();

    // Supplier Ledger integration in Urdu RTL
    act(() => {
      applyDocumentLanguage('ur');
    });
    vi.spyOn(erpService, 'getContactLedgerReport').mockResolvedValue({
      ok: true,
      data: {
        contact: {
          id: 'sup-1',
          code: 'C-002',
          name: 'Ahmed Traders',
          nameUr: 'احمد ٹریڈرز',
          phone: '03001234567',
          address: 'Lahore',
        },
        roleScope: 'supplier',
        opening: {
          receivablePaisa: 0,
          payablePaisa: 0,
          netPositionPaisa: 0,
          sides: {
            contactId: 'sup-1',
            receivableArPaisa: 0,
            payableApPaisa: 0,
            customerAdvancePaisa: 0,
            supplierAdvancePaisa: 0,
          },
        },
        closing: {
          receivablePaisa: 0,
          payablePaisa: 0,
          netPositionPaisa: 0,
          sides: {
            contactId: 'sup-1',
            receivableArPaisa: 0,
            payableApPaisa: 0,
            customerAdvancePaisa: 0,
            supplierAdvancePaisa: 0,
          },
        },
        rows: [],
      },
    });
    vi.spyOn(erpService, 'listTradeDocuments').mockResolvedValue({ ok: true, data: [] });
    vi.spyOn(erpService, 'listJournalEntries').mockResolvedValue({ ok: true, data: [] });
    vi.spyOn(erpService, 'listAccounts').mockResolvedValue({ ok: true, data: [] });

    render(
      <MemoryRouter initialEntries={['/reports/supplier-ledger?contactId=sup-1']}>
        <ContactLedgersReportPage role="supplier" />
      </MemoryRouter>,
    );

    const openBankLedgerBtn = await screen.findByRole('button', {
      name: 'بینک اکاؤنٹ کی تفصیلات',
    });
    await user.click(openBankLedgerBtn);
    const urDialog = await screen.findByRole('dialog');
    expect(await within(urDialog).findByText('PK36MEZN0002010104567890')).toBeInTheDocument();
    expect(within(urDialog).getByText('Meezan Bank')).toBeInTheDocument();
  });
});
