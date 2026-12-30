import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type {
  AuthSession,
  ContactLedgerReport,
  SalesSummaryReport,
} from '@shared/index';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { PaginationBar } from '@/components/common/PaginationBar';
import { ContactLedgersReportPage } from '@/features/reports/ContactLedgersReportPage';
import { TradingReportsPage } from '@/features/reports/TradingReportsPage';
import * as reportExport from '@/lib/reportExport';
import { erpService } from '@/services/erpService';
import { applyDocumentLanguage } from '@/lib/i18n';
import { useAppStore } from '@/store/useAppStore';

interface RowItem {
  id: string;
  name: string;
  amount: number;
}

function makeRows(count: number): RowItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `row-${idx + 1}`,
    name: `Record ${idx + 1}`,
    amount: (idx + 1) * 10,
  }));
}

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

function DataTableHarness({ total = 85 }: { total?: number }) {
  const [search, setSearch] = React.useState('');
  const allRows = React.useMemo(() => makeRows(total), [total]);
  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? allRows.filter((r) => r.name.toLowerCase().includes(q)) : allRows;
  }, [allRows, search]);
  const totalAmount = filtered.reduce((sum, r) => sum + r.amount, 0);

  const columns: Array<DataTableColumn<RowItem>> = [
    { key: 'name', header: 'Name', sortValue: (r) => r.name, render: (r) => r.name, footer: 'Total' },
    {
      key: 'amount',
      header: 'Amount',
      align: 'end',
      sortValue: (r) => r.amount,
      render: (r) => String(r.amount),
      footer: String(totalAmount),
    },
  ];

  return (
    <div>
      <input
        aria-label="Filter rows"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <DataTable
        columns={columns}
        rows={filtered}
        getRowKey={(r) => r.id}
        paginationResetKey={search}
      />
    </div>
  );
}

describe('Pagination across record lists', () => {
  beforeEach(() => {
    applyDocumentLanguage('en');
    useAppStore.setState({
      session: makeSession(),
      settings: {
        businessName: 'Test Store',
        businessNameUr: '',
        address: '',
        addressUr: '',
        phone: '',
        email: '',
        logoDataUrl: null,
        language: 'en',
        timezone: 'Asia/Karachi',
        businessDate: '2026-12-12',
        thermalWidthMm: 80,
        uomConfig: { enabledUnits: ['Pcs'], defaults: { count: 'Pcs' } } as never,
      } as never,
      showToast: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    applyDocumentLanguage('en');
  });

  it('shows 12 records per page, steps 1–12 -> 13–24 -> 25–36, preserves full totals, and resets on filter change', async () => {
    const user = userEvent.setup();
    render(<DataTableHarness total={85} />);

    const bar = screen.getByTestId('pagination-bar');
    expect(bar).toHaveTextContent('Showing 1–12 of 85');
    expect(bar).toHaveTextContent('Page 1 of 8');

    const prev = within(bar).getByRole('button', { name: 'Previous page' });
    const next = within(bar).getByRole('button', { name: 'Next page' });
    expect(prev).toBeDisabled();
    expect(next).toBeEnabled();
    expect(screen.getByText('Record 1')).toBeInTheDocument();
    expect(screen.getByText('Record 12')).toBeInTheDocument();
    expect(screen.queryByText('Record 13')).not.toBeInTheDocument();
    // Full-dataset total: 10 * (85 * 86 / 2) = 36550
    expect(screen.getByText('36550')).toBeInTheDocument();

    await user.click(next);
    expect(bar).toHaveTextContent('Showing 13–24 of 85');
    expect(bar).toHaveTextContent('Page 2 of 8');
    expect(prev).toBeEnabled();
    expect(screen.getByText('Record 13')).toBeInTheDocument();
    expect(screen.getByText('Record 24')).toBeInTheDocument();
    expect(screen.queryByText('Record 12')).not.toBeInTheDocument();
    expect(screen.getByText('36550')).toBeInTheDocument();

    await user.click(next);
    expect(bar).toHaveTextContent('Showing 25–36 of 85');
    expect(bar).toHaveTextContent('Page 3 of 8');

    // Reset to page 1 when search/filter changes
    await user.type(screen.getByLabelText('Filter rows'), 'Record 1');
    expect(bar).toHaveTextContent('Page 1 of');
    expect(bar).toHaveTextContent('Showing 1–');
    expect(prev).toBeDisabled();
  });

  it('supports keyboard navigation (ArrowRight/ArrowLeft, Home/End) and disables Next on last page in EN and Urdu RTL', () => {
    function ControlledBar() {
      const [page, setPage] = React.useState(1);
      return (
        <PaginationBar
          page={page}
          pageSize={12}
          totalCount={85}
          onPageChange={setPage}
        />
      );
    }

    const { rerender } = render(<ControlledBar />);
    const bar = screen.getByTestId('pagination-bar');
    fireEvent.keyDown(bar, { key: 'ArrowRight' });
    expect(bar).toHaveTextContent('Showing 13–24 of 85');
    fireEvent.keyDown(bar, { key: 'End' });
    expect(bar).toHaveTextContent('Showing 85–85 of 85');
    expect(bar).toHaveTextContent('Page 8 of 8');
    expect(within(bar).getByRole('button', { name: 'Next page' })).toBeDisabled();
    fireEvent.keyDown(bar, { key: 'ArrowLeft' });
    expect(bar).toHaveTextContent('Showing 73–84 of 85');
    fireEvent.keyDown(bar, { key: 'Home' });
    expect(bar).toHaveTextContent('Showing 1–12 of 85');

    act(() => applyDocumentLanguage('ur'));
    rerender(<ControlledBar />);
    expect(bar).toHaveTextContent('85');
    expect(bar).toHaveTextContent('پچھلا');
    expect(bar).toHaveTextContent('اگلا');
    fireEvent.keyDown(bar, { key: 'ArrowLeft' });
    expect(bar).toHaveTextContent('13–24');
  });

  it('preserves Balance Forward, Brought Forward on page 2, running balances, period totals, and closing balance on ledgers', async () => {
    const user = userEvent.setup();
    const rows = Array.from({ length: 14 }, (_, idx) => ({
      entryId: `j-${idx + 1}`,
      ref: `INV-${String(idx + 1).padStart(4, '0')}`,
      date: `2026-12-${String(idx + 1).padStart(2, '0')}`,
      type: 'Invoice',
      accountCode: '1100',
      description: `Sale ${idx + 1}`,
      sourceRefs: '',
      debitPaisa: 10000,
      creditPaisa: 0,
      runningReceivablePaisa: 50000 + (idx + 1) * 10000,
      runningPayablePaisa: 0,
      runningNetPositionPaisa: 50000 + (idx + 1) * 10000,
      actorName: 'owner',
    }));

    const ledgerFixture: ContactLedgerReport = {
      contact: {
        id: 'c-1',
        code: 'CUS-001',
        name: 'Ali Traders',
        nameUr: 'علی ٹریڈرز',
        phone: '03001234567',
        address: 'Lahore',
      },
      roleScope: 'client',
      opening: {
        receivablePaisa: 50000,
        payablePaisa: 0,
        netPositionPaisa: 50000,
        sides: {
          contactId: 'c-1',
          receivableArPaisa: 50000,
          payableApPaisa: 0,
          customerAdvancePaisa: 0,
          supplierAdvancePaisa: 0,
        },
      },
      closing: {
        receivablePaisa: 190000,
        payablePaisa: 0,
        netPositionPaisa: 190000,
        sides: {
          contactId: 'c-1',
          receivableArPaisa: 190000,
          payableApPaisa: 0,
          customerAdvancePaisa: 0,
          supplierAdvancePaisa: 0,
        },
      },
      rows,
    };

    vi.spyOn(erpService, 'getContactLedgerReport').mockResolvedValue({
      ok: true,
      data: ledgerFixture,
    });
    vi.spyOn(erpService, 'listAccounts').mockResolvedValue({ ok: true, data: [] });
    vi.spyOn(erpService, 'listContacts').mockResolvedValue({ ok: true, data: [] });
    vi.spyOn(erpService, 'listTradeDocuments').mockResolvedValue({ ok: true, data: [] });
    vi.spyOn(erpService, 'listJournalEntries').mockResolvedValue({ ok: true, data: [] });

    render(
      <MemoryRouter initialEntries={['/reports/customer-ledger?contactId=c-1']}>
        <ContactLedgersReportPage role="client" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getAllByText('INV-0001').length).toBeGreaterThanOrEqual(1));
    expect(screen.getByText('Balance Forward')).toBeInTheDocument();
    expect(screen.getAllByText('INV-0012').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('INV-0013')).not.toBeInTheDocument();
    const bar = screen.getByTestId('pagination-bar');
    expect(bar).toHaveTextContent('Showing 1–12 of 14');
    // Period total (all 14 rows = Rs. 1,400.00) and closing balance (Rs. 1,900.00) in tfoot
    const tfoot = document.querySelector('tfoot')!;
    expect(within(tfoot).getByText('Rs. 1,400.00')).toBeInTheDocument();
    expect(within(tfoot).getByText('Rs. 1,900.00')).toBeInTheDocument();

    await user.click(within(bar).getByRole('button', { name: 'Next page' }));
    expect(bar).toHaveTextContent('Showing 13–14 of 14');
    expect(screen.getByText('Brought forward (prior page)')).toBeInTheDocument();
    // Brought forward after 12 rows of Rs. 100 + Rs. 500 opening = Rs. 1,700.00
    expect(screen.getAllByText('Rs. 1,700.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('INV-0013').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('INV-0014').length).toBeGreaterThanOrEqual(1);
    // Period total & closing balance remain full-ledger in tfoot
    const tfootPage2 = document.querySelector('tfoot')!;
    expect(within(tfootPage2).getByText('Rs. 1,400.00')).toBeInTheDocument();
    expect(within(tfootPage2).getByText('Rs. 1,900.00')).toBeInTheDocument();
  });

  it('uses existing API pagination (pageSize=12) on Sale Summary and exports the complete filtered report', async () => {
    const user = userEvent.setup();
    const allSalesRows: SalesSummaryReport['rows'] = Array.from({ length: 25 }, (_, idx) => ({
      id: `s-${idx + 1}`,
      ref: `INV-${String(idx + 1).padStart(4, '0')}`,
      date: '2026-12-12',
      saleType: 'Retail',
      contactId: null,
      totalPaisa: 10000,
      paidPaisa: 10000,
      costPaisa: 6000,
      returnedPaisa: 0,
      actorName: 'owner',
    }));

    const apiSpy = vi
      .spyOn(erpService, 'getSalesSummaryReport')
      .mockImplementation(async (filters) => {
        const page = filters?.page ?? 1;
        const pageSize = filters?.pageSize ?? 50;
        const start = (page - 1) * pageSize;
        return {
          ok: true,
          data: {
            totalCount: allSalesRows.length,
            page,
            pageSize,
            totals: {
              grossSalesPaisa: 250000,
              discountsPaisa: 0,
              chargesPaisa: 0,
              returnsPaisa: 0,
              netSalesPaisa: 250000,
              retailSalesPaisa: 250000,
              wholesaleSalesPaisa: 0,
              cogsPaisa: 150000,
              grossProfitPaisa: 100000,
              paidPaisa: 250000,
            },
            rows: allSalesRows.slice(start, start + pageSize),
          },
        };
      });

    vi.spyOn(erpService, 'listAccounts').mockResolvedValue({ ok: true, data: [] });
    vi.spyOn(erpService, 'listContacts').mockResolvedValue({ ok: true, data: [] });
    vi.spyOn(erpService, 'listProducts').mockResolvedValue({ ok: true, data: [] });
    const csvSpy = vi.spyOn(reportExport, 'exportReportCsv').mockImplementation(() => {});

    render(
      <MemoryRouter>
        <TradingReportsPage kind="salesSummary" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('INV-0001')).toBeInTheDocument());
    expect(apiSpy).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 12 }));
    const bar = screen.getByTestId('pagination-bar');
    expect(bar).toHaveTextContent('Showing 1–12 of 25');
    expect(bar).toHaveTextContent('Page 1 of 3');

    await user.click(within(bar).getByRole('button', { name: 'Next page' }));
    await waitFor(() => expect(screen.getByText('INV-0013')).toBeInTheDocument());
    expect(apiSpy).toHaveBeenCalledWith(expect.objectContaining({ page: 2, pageSize: 12 }));
    expect(bar).toHaveTextContent('Showing 13–24 of 25');

    // Export fetches ALL 25 rows (not just the visible 12-row page)
    await user.click(screen.getByRole('button', { name: 'CSV' }));
    await waitFor(() => expect(csvSpy).toHaveBeenCalledTimes(1));
    const exportedPayload = csvSpy.mock.calls[0]?.[0];
    expect(exportedPayload?.sections[0]?.rows).toHaveLength(25);
  });
});
