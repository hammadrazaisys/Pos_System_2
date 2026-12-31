import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { Eye, Landmark, Printer } from 'lucide-react';
import {
  formatPaisa,
  isRouteAllowed,
  prepareInvoicePrintData,
  type AccountWithBalance,
  type Contact,
  type ContactBalancesReport,
  type ContactLedgerReport,
  type Employee,
  type EmployeeLedgerReport,
  type JournalEntry,
  type TradeDocument,
} from '@shared/index';
import { erpService } from '@/services/erpService';
import { buildCashMemoHtml, getCashMemoLabels } from '@/lib/cashMemo';
import {
  formatPositionPaisa,
  getPositionParts,
  printReportHtml,
  type ExportColumnDef,
  type ReportExportPayload,
} from '@/lib/reportExport';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { DateRangeFilter } from '@/components/common/DateRangeFilter';
import { ReportExportBar } from '@/components/common/ReportExportBar';
import { PaginationBar, useClientPagination } from '@/components/common/PaginationBar';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { TradeDocumentModal } from '@/features/trade/TradeDocumentModal';
import { JournalVoucherModal } from '@/features/accounts/JournalVoucherModal';
import { BankDetailsModal } from '@/features/master/BankDetailsModal';
import { LedgerPaymentModal } from './LedgerPaymentModal';
import { COMPACT_SELECT_CLASS } from '@/hooks/useKeyboardFormNav';

export interface ContactLedgersReportPageProps {
  role: 'client' | 'supplier' | 'party' | 'employee';
}

export interface ContactLedgerSummaryTotals {
  salesBillsPaisa: number;
  salesReturnsPaisa: number;
  openingArPaisa: number;
  receiptsAllocatedPaisa: number;
  arAdjustmentsPaisa: number;
  purchaseBillsPaisa: number;
  purchaseReturnsPaisa: number;
  openingApPaisa: number;
  paymentsAllocatedPaisa: number;
  apAdjustmentsPaisa: number;
  customerAdvancePaisa: number;
  supplierAdvancePaisa: number;
  receivablePaisa: number;
  payablePaisa: number;
  netPositionPaisa: number;
}

/**
 * Summarizes the selected date range strictly from control-account postings returned by the API
 * without double counting opening balances, returns, or advances.
 * - AR (1100): Invoices (Dr), Receipts Allocated (Cr), Credit Notes / Returns (Cr), Opening (Dr)
 * - AP (2000): Purchases (Cr), Payments Allocated (Dr), Debit Notes / Returns (Dr), Opening (Cr)
 * - Advances (2010 / 1110) are read from the server closing snapshot and never added into
 *   allocated receipts/payments.
 */
export function computeContactLedgerSummary(
  ledger: ContactLedgerReport,
): ContactLedgerSummaryTotals {
  let salesBillsPaisa = 0;
  let salesReturnsPaisa = 0;
  let openingArPaisa = 0;
  let receiptsAllocatedPaisa = 0;
  let arAdjustmentsPaisa = 0;

  let purchaseBillsPaisa = 0;
  let purchaseReturnsPaisa = 0;
  let openingApPaisa = 0;
  let paymentsAllocatedPaisa = 0;
  let apAdjustmentsPaisa = 0;

  for (const row of ledger.rows) {
    const kind = row.type.toLowerCase();
    if (row.accountCode === '1100') {
      if (kind === 'invoice') {
        salesBillsPaisa += row.debitPaisa;
      } else if (kind === 'receipt') {
        receiptsAllocatedPaisa += row.creditPaisa;
      } else if (kind === 'credit note') {
        salesReturnsPaisa += row.creditPaisa;
      } else if (kind === 'opening') {
        openingArPaisa += row.debitPaisa;
      } else if (kind === 'adjustment') {
        arAdjustmentsPaisa += row.debitPaisa - row.creditPaisa;
      }
    } else if (row.accountCode === '2000') {
      if (kind === 'purchase') {
        purchaseBillsPaisa += row.creditPaisa;
      } else if (kind === 'payment') {
        paymentsAllocatedPaisa += row.debitPaisa;
      } else if (kind === 'debit note') {
        purchaseReturnsPaisa += row.debitPaisa;
      } else if (kind === 'opening') {
        openingApPaisa += row.creditPaisa;
      } else if (kind === 'adjustment') {
        apAdjustmentsPaisa += row.creditPaisa - row.debitPaisa;
      }
    }
  }

  return {
    salesBillsPaisa,
    salesReturnsPaisa,
    openingArPaisa,
    receiptsAllocatedPaisa,
    arAdjustmentsPaisa,
    purchaseBillsPaisa,
    purchaseReturnsPaisa,
    openingApPaisa,
    paymentsAllocatedPaisa,
    apAdjustmentsPaisa,
    customerAdvancePaisa: ledger.closing.sides.customerAdvancePaisa,
    supplierAdvancePaisa: ledger.closing.sides.supplierAdvancePaisa,
    receivablePaisa: ledger.closing.receivablePaisa,
    payablePaisa: ledger.closing.payablePaisa,
    netPositionPaisa: ledger.closing.netPositionPaisa,
  };
}

function controlCodesForRole(role: ContactLedgersReportPageProps['role']): string[] {
  if (role === 'client') return ['1100', '2010'];
  if (role === 'supplier') return ['2000', '1110'];
  if (role === 'employee') return ['1120', '2040'];
  return ['1100', '2000', '1110', '2010'];
}

interface ResolvedTradeTarget {
  doc: TradeDocument;
  returnId?: string;
}

interface DetailRowView {
  id: string;
  entryId: string;
  date: string;
  ref: string;
  sourceRefs: string;
  description: string;
  debitPaisa: number;
  creditPaisa: number;
  runningPaisa: number;
  actorName: string;
}

export function ContactLedgersReportPage({ role }: ContactLedgersReportPageProps) {
  const { t, i18n } = useTranslation();
  const isUrdu = i18n.language === 'ur';
  const settings = useAppStore((s) => s.settings);
  const session = useAppStore((s) => s.session);
  const businessDate = settings?.businessDate ?? new Date().toISOString().slice(0, 10);

  const canReceiveMoney = React.useMemo(() => {
    if (role === 'client') return isRouteAllowed(session, 'cashReceipt');
    if (role === 'supplier') return isRouteAllowed(session, 'supplierRefund');
    if (role === 'party') return isRouteAllowed(session, 'partyReceipt');
    return false;
  }, [role, session]);

  const canPayMoney = React.useMemo(() => {
    if (role === 'client') return isRouteAllowed(session, 'customerPay');
    if (role === 'supplier') return isRouteAllowed(session, 'cashPayment');
    if (role === 'party') return isRouteAllowed(session, 'partyPayment');
    return false;
  }, [role, session]);

  const [employees, setEmployees] = React.useState<Employee[]>([]);
  const [balancesReport, setBalancesReport] = React.useState<ContactBalancesReport | null>(null);
  const [contactLedger, setContactLedger] = React.useState<ContactLedgerReport | null>(null);
  const [employeeLedger, setEmployeeLedger] = React.useState<EmployeeLedgerReport | null>(null);
  const [accounts, setAccounts] = React.useState<AccountWithBalance[]>([]);
  const [contacts, setContacts] = React.useState<Contact[]>([]);
  const [tradeDocs, setTradeDocs] = React.useState<TradeDocument[]>([]);
  const [journals, setJournals] = React.useState<JournalEntry[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [from, setFrom] = React.useState(businessDate);
  const [to, setTo] = React.useState(businessDate);
  const [search, setSearch] = React.useState('');
  const [entityFilter, setEntityFilter] = React.useState('');
  const [searchParams] = useSearchParams();
  const initialContactId = searchParams.get('contactId');
  const [selectedEntityId, setSelectedEntityId] = React.useState<string | null>(initialContactId);
  const [paymentModalDir, setPaymentModalDir] = React.useState<'receive' | 'pay' | null>(null);
  const [previewDocTarget, setPreviewDocTarget] = React.useState<ResolvedTradeTarget | null>(null);
  const [previewVoucher, setPreviewVoucher] = React.useState<JournalEntry | null>(null);
  const [bankModalOpen, setBankModalOpen] = React.useState(false);
  const [refreshTick, setRefreshTick] = React.useState(0);
  const savedDirRef = React.useRef<{ from: string; to: string; search: string } | null>(null);

  React.useEffect(() => {
    setSelectedEntityId(searchParams.get('contactId'));
    setEntityFilter('');
    setSearch('');
    setFrom(businessDate);
    setTo(businessDate);
    setPreviewDocTarget(null);
    setPreviewVoucher(null);
  }, [role, businessDate]);

  React.useEffect(() => {
    if (role !== 'employee') return;
    let active = true;
    erpService.listEmployees().then((eRes) => {
      if (active && eRes.ok) setEmployees(eRes.data);
    });
    return () => {
      active = false;
    };
  }, [role]);

  const invalidDateRange = Boolean(from && to && from > to);
  const directorySearch = !selectedEntityId ? search : '';

  React.useEffect(() => {
    if (invalidDateRange) return;
    let active = true;
    setLoading(true);
    if (role === 'employee') {
      erpService
        .getEmployeeLedgerReport({
          employeeId: selectedEntityId ?? undefined,
          fromDate: from || undefined,
          toDate: to || undefined,
        })
        .then((res) => {
          if (active && res.ok) setEmployeeLedger(res.data);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else if (selectedEntityId) {
      erpService
        .getContactLedgerReport({
          contactId: selectedEntityId,
          roleScope: role,
          fromDate: from || undefined,
          toDate: to || undefined,
        })
        .then((res) => {
          if (active && res.ok) setContactLedger(res.data);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      erpService
        .getContactBalancesReport({
          roleScope: role,
          asOfDate: to || undefined,
          search: directorySearch.trim() || undefined,
        })
        .then((res) => {
          if (active && res.ok) setBalancesReport(res.data);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [role, selectedEntityId, from, to, directorySearch, invalidDateRange, refreshTick]);

  // Load real supporting documents & journals for View / Print actions in detail mode
  React.useEffect(() => {
    if (!selectedEntityId) {
      setTradeDocs([]);
      setJournals([]);
      return;
    }
    let active = true;
    const docRequests: Array<Promise<Awaited<ReturnType<typeof erpService.listTradeDocuments>>>> = [];
    if (role === 'client' || role === 'party') {
      docRequests.push(erpService.listTradeDocuments('sale'));
    }
    if (role === 'supplier' || role === 'party') {
      docRequests.push(erpService.listTradeDocuments('purchase'));
    }

    Promise.all([
      erpService.listAccounts(),
      erpService.listJournalEntries(),
      role !== 'employee' ? erpService.listContacts() : Promise.resolve(null),
      ...docRequests,
    ]).then(([accRes, jrnRes, contactsRes, ...docResList]) => {
      if (!active) return;
      if (accRes.ok) setAccounts(accRes.data);
      if (jrnRes.ok) setJournals(jrnRes.data);
      if (contactsRes && contactsRes.ok) setContacts(contactsRes.data);
      const mergedDocs: TradeDocument[] = [];
      for (const dRes of docResList) {
        if (dRes.ok) mergedDocs.push(...dRes.data);
      }
      setTradeDocs(mergedDocs);
    });

    return () => {
      active = false;
    };
  }, [role, selectedEntityId, refreshTick]);

  const docByRef = React.useMemo(() => {
    const map = new Map<string, TradeDocument>();
    for (const d of tradeDocs) {
      map.set(d.ref, d);
    }
    return map;
  }, [tradeDocs]);

  const returnTargetByRef = React.useMemo(() => {
    const map = new Map<string, ResolvedTradeTarget>();
    for (const d of tradeDocs) {
      for (const ret of d.returns ?? []) {
        map.set(ret.returnRef, { doc: d, returnId: ret.id });
      }
    }
    return map;
  }, [tradeDocs]);

  const journalById = React.useMemo(() => {
    const map = new Map<string, JournalEntry>();
    for (const j of journals) {
      map.set(j.id, j);
    }
    return map;
  }, [journals]);

  const contactById = React.useMemo(() => {
    const map = new Map<string, Contact>();
    for (const c of contacts) {
      map.set(c.id, c);
    }
    return map;
  }, [contacts]);

  const resolveTradeTarget = React.useCallback(
    (row: DetailRowView): ResolvedTradeTarget | null => {
      const direct = docByRef.get(row.ref);
      if (direct) return { doc: direct };
      const retTarget = returnTargetByRef.get(row.ref);
      if (retTarget) return retTarget;
      return null;
    },
    [docByRef, returnTargetByRef],
  );

  const posLabels = React.useMemo(
    () => ({
      receivable: t('reports.receivable'),
      payable: t('reports.payable'),
      balanced: t('reports.balanced'),
    }),
    [t],
  );

  const cashMemoLabels = React.useMemo(() => getCashMemoLabels(t), [t]);

  const people = React.useMemo(() => {
    if (role === 'employee') {
      const empById = new Map(employees.map((e) => [e.id, e]));
      return (employeeLedger?.summaries ?? []).map((s) => {
        const emp = empById.get(s.employeeId);
        return {
          id: s.employeeId,
          code: s.code,
          name: s.name,
          nameUr: '',
          address: emp?.address ?? '',
          phone: emp?.phone ?? '',
          designation: emp?.designation ?? '',
        };
      });
    }
    return (balancesReport?.rows ?? []).map((r) => ({
      id: r.contactId,
      code: r.code,
      name: r.name,
      nameUr: r.nameUr ?? '',
      address: r.address ?? '',
      phone: r.phone,
      designation: '',
    }));
  }, [role, employees, employeeLedger, balancesReport]);

  const directoryRows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (role === 'employee') {
      const empById = new Map(employees.map((e) => [e.id, e]));
      return (employeeLedger?.summaries ?? [])
        .filter((s) => {
          if (entityFilter && s.employeeId !== entityFilter) return false;
          if (q) {
            const emp = empById.get(s.employeeId);
            const text = `${s.code} ${s.name} ${emp?.phone ?? ''} ${emp?.address ?? ''}`.toLowerCase();
            if (!text.includes(q)) return false;
          }
          return true;
        })
        .map((s) => {
          const emp = empById.get(s.employeeId);
          return {
            person: {
              id: s.employeeId,
              code: s.code,
              name: s.name,
              nameUr: '',
              address: emp?.address ?? '',
              phone: emp?.phone ?? '',
              designation: emp?.designation ?? '',
            },
            receivablePaisa: s.staffAdvancePaisa,
            payablePaisa: s.salaryPayablePaisa,
            netPositionPaisa: s.staffAdvancePaisa - s.salaryPayablePaisa,
          };
        });
    }
    return (balancesReport?.rows ?? [])
      .filter((r) => !entityFilter || r.contactId === entityFilter)
      .map((r) => ({
        person: {
          id: r.contactId,
          code: r.code,
          name: r.name,
          nameUr: r.nameUr ?? '',
          address: r.address ?? '',
          phone: r.phone,
          designation: '',
        },
        receivablePaisa: r.receivablePaisa,
        payablePaisa: r.payablePaisa,
        netPositionPaisa: r.receivablePaisa - r.payablePaisa,
      }));
  }, [role, employees, employeeLedger, balancesReport, entityFilter, search]);

  const directoryTotals = React.useMemo(
    () =>
      directoryRows.reduce(
        (acc, r) => ({
          receivablePaisa: acc.receivablePaisa + r.receivablePaisa,
          payablePaisa: acc.payablePaisa + r.payablePaisa,
          netPositionPaisa: acc.netPositionPaisa + r.netPositionPaisa,
        }),
        { receivablePaisa: 0, payablePaisa: 0, netPositionPaisa: 0 },
      ),
    [directoryRows],
  );

  const selectedPerson = React.useMemo(() => {
    if (!selectedEntityId) return null;
    if (role !== 'employee' && contactLedger && contactLedger.contact.id === selectedEntityId) {
      return {
        id: contactLedger.contact.id,
        code: contactLedger.contact.code,
        name: contactLedger.contact.name,
        nameUr: contactLedger.contact.nameUr ?? '',
        address: contactLedger.contact.address ?? '',
        phone: contactLedger.contact.phone ?? '',
        designation: '',
      };
    }
    return people.find((p) => p.id === selectedEntityId) ?? null;
  }, [selectedEntityId, role, contactLedger, people]);

  const activeContactLedger =
    role !== 'employee' && contactLedger && contactLedger.contact.id === selectedEntityId
      ? contactLedger
      : null;

  const periodSummary = React.useMemo(() => {
    if (!activeContactLedger) return null;
    return computeContactLedgerSummary(activeContactLedger);
  }, [activeContactLedger]);

  const detailStatement = React.useMemo(() => {
    if (!selectedEntityId || invalidDateRange) {
      return { openingPaisa: 0, closingPaisa: 0, periodDrPaisa: 0, periodCrPaisa: 0, rows: [] as DetailRowView[] };
    }
    const q = search.trim().toLowerCase();

    if (role === 'employee') {
      if (!employeeLedger) {
        return { openingPaisa: 0, closingPaisa: 0, periodDrPaisa: 0, periodCrPaisa: 0, rows: [] as DetailRowView[] };
      }
      const codes = controlCodesForRole('employee');
      const summary = employeeLedger.summaries.find((s) => s.employeeId === selectedEntityId);
      const closingPaisa = summary ? summary.staffAdvancePaisa - summary.salaryPayablePaisa : 0;
      const mapped = employeeLedger.entries
        .filter((j) =>
          j.lines.some(
            (l) =>
              codes.includes(l.accountCode) &&
              (l.employeeId === undefined || l.employeeId === selectedEntityId),
          ),
        )
        .map((j) => ({
          id: j.id,
          entryId: j.id,
          date: j.date,
          ref: j.ref,
          sourceRefs: j.ref,
          description: j.desc,
          debitPaisa: j.lines
            .filter(
              (l) =>
                codes.includes(l.accountCode) &&
                (l.employeeId === undefined || l.employeeId === selectedEntityId),
            )
            .reduce((acc, l) => acc + l.debitPaisa, 0),
          creditPaisa: j.lines
            .filter(
              (l) =>
                codes.includes(l.accountCode) &&
                (l.employeeId === undefined || l.employeeId === selectedEntityId),
            )
            .reduce((acc, l) => acc + l.creditPaisa, 0),
          actorName: j.actorName?.trim() || '',
        }))
        .filter((r) => !q || `${r.ref} ${r.sourceRefs} ${r.description} ${r.actorName}`.toLowerCase().includes(q));

      const periodDrPaisa = mapped.reduce((s, r) => s + r.debitPaisa, 0);
      const periodCrPaisa = mapped.reduce((s, r) => s + r.creditPaisa, 0);
      const openingPaisa = closingPaisa - (periodDrPaisa - periodCrPaisa);
      let running = openingPaisa;
      const rows: DetailRowView[] = mapped.map((r) => {
        running += r.debitPaisa - r.creditPaisa;
        return { ...r, runningPaisa: running };
      });
      return { openingPaisa, closingPaisa, periodDrPaisa, periodCrPaisa, rows };
    }

    if (!activeContactLedger) {
      return { openingPaisa: 0, closingPaisa: 0, periodDrPaisa: 0, periodCrPaisa: 0, rows: [] as DetailRowView[] };
    }
    const openingPaisa = activeContactLedger.opening.netPositionPaisa;
    const closingPaisa = activeContactLedger.closing.netPositionPaisa;
    let running = openingPaisa;
    let periodDrPaisa = 0;
    let periodCrPaisa = 0;
    const rows: DetailRowView[] = [];
    for (const r of activeContactLedger.rows) {
      running += r.debitPaisa - r.creditPaisa;
      const desc = r.returnReason
        ? `${r.description} — ${t('purchase.returnReason')}: ${r.returnReason}`
        : r.description;
      const sourceRefs =
        r.sourceRefs ||
        (/^(INV|PUR|SR|PR)-/i.test(r.ref) ? r.ref : '—');
      const actorName = r.actorName?.trim() || '';
      if (q && !`${r.ref} ${sourceRefs} ${desc} ${r.accountCode} ${actorName}`.toLowerCase().includes(q)) {
        continue;
      }
      periodDrPaisa += r.debitPaisa;
      periodCrPaisa += r.creditPaisa;
      rows.push({
        id: `${r.entryId}_${r.accountCode}_${r.debitPaisa}_${r.creditPaisa}`,
        entryId: r.entryId,
        date: r.date,
        ref: r.ref,
        sourceRefs,
        description: desc,
        debitPaisa: r.debitPaisa,
        creditPaisa: r.creditPaisa,
        runningPaisa: running,
        actorName,
      });
    }
    return { openingPaisa, closingPaisa, periodDrPaisa, periodCrPaisa, rows };
  }, [selectedEntityId, invalidDateRange, role, employeeLedger, activeContactLedger, search, t]);

  const directoryPagination = useClientPagination(
    directoryRows,
    `${role}|${from}|${to}|${search}|${entityFilter}`,
  );
  const detailPagination = useClientPagination(
    detailStatement.rows,
    `${role}|${selectedEntityId ?? ''}|${from}|${to}|${search}`,
  );

  const routeKey =
    role === 'client'
      ? 'clientLedger'
      : role === 'supplier'
        ? 'supplierLedger'
        : role === 'party'
          ? 'partyLedger'
          : 'employeeLedger24';
  const title = t(`routes.${routeKey}`);

  function openDetail(personId: string) {
    savedDirRef.current = { from, to, search };
    setFrom('');
    setTo(to || businessDate);
    setSearch('');
    setPreviewDocTarget(null);
    setPreviewVoucher(null);
    setSelectedEntityId(personId);
  }

  function backToDirectory() {
    setSelectedEntityId(null);
    setPreviewDocTarget(null);
    setPreviewVoucher(null);
    if (savedDirRef.current) {
      setFrom(savedDirRef.current.from);
      setTo(savedDirRef.current.to);
      setSearch(savedDirRef.current.search);
    }
  }

  function handlePrintTradeTarget(target: ResolvedTradeTarget) {
    if (!settings) return;
    const contactObj = target.doc.contactId ? contactById.get(target.doc.contactId) ?? null : null;
    const returnEvent = target.returnId
      ? target.doc.returns.find((r) => r.id === target.returnId)
      : undefined;
    const payload = prepareInvoicePrintData(
      target.doc,
      settings,
      contactObj,
      '80mm',
      isUrdu ? 'ur' : 'en',
      { accounts, returnEvent },
    );
    const contentHtml = buildCashMemoHtml(payload, cashMemoLabels);
    printReportHtml({
      title: returnEvent?.returnRef ?? payload.ref,
      businessName: payload.businessName,
      periodLabel: payload.date,
      filterSummary: payload.format,
      contentHtml,
      isRtl: isUrdu,
      paperSize: '80mm',
      rawDocument: true,
    });
  }

  function buildExportPayload(): ReportExportPayload {
    const businessName = settings?.businessName ?? 'iSysware ERP';
    const periodLabel = `${from || t('reports.allHistory')} — ${to || businessDate}`;
    if (!selectedPerson) {
      const cols: ExportColumnDef[] = [
        { label: t('reports.nameBusiness'), kind: 'text' },
        { label: t('contacts.address'), kind: 'text' },
        { label: t('contacts.phone'), kind: 'text' },
        { label: t('reports.receivable'), kind: 'currency', align: 'right' },
        { label: t('reports.payable'), kind: 'currency', align: 'right' },
        { label: t('reports.outstandingBalance'), kind: 'text', align: 'right' },
      ];
      return {
        title,
        businessName,
        periodLabel,
        filterSummary: search || t('reports.allRecords'),
        filenameBase: `${title.replace(/\s+/g, '_')}_Directory`,
        sections: [
          {
            columns: cols,
            rows: directoryRows.map((r) => [
              { text: `${r.person.code} · ${isUrdu && r.person.nameUr ? r.person.nameUr : r.person.name}` },
              { text: r.person.address || '—' },
              { text: r.person.phone || '—' },
              { text: formatPaisa(r.receivablePaisa), numeric: r.receivablePaisa / 100 },
              { text: formatPaisa(r.payablePaisa), numeric: r.payablePaisa / 100 },
              { text: formatPositionPaisa(r.netPositionPaisa, posLabels) },
            ]),
            totals: [
              { text: t('common.total') },
              { text: '' },
              { text: '' },
              { text: formatPaisa(directoryTotals.receivablePaisa), numeric: directoryTotals.receivablePaisa / 100 },
              { text: formatPaisa(directoryTotals.payablePaisa), numeric: directoryTotals.payablePaisa / 100 },
              { text: formatPositionPaisa(directoryTotals.netPositionPaisa, posLabels) },
            ],
          },
        ],
      };
    }

    const dirRow = directoryRows.find((r) => r.person.id === selectedPerson.id);
    const pos = activeContactLedger
      ? activeContactLedger.closing
      : {
          receivablePaisa: dirRow?.receivablePaisa ?? 0,
          payablePaisa: dirRow?.payablePaisa ?? 0,
          netPositionPaisa: dirRow?.netPositionPaisa ?? 0,
        };
    const displayName = isUrdu && selectedPerson.nameUr ? selectedPerson.nameUr : selectedPerson.name;
    const summaryCols: ExportColumnDef[] = [
      { label: t('contacts.code'), kind: 'text' },
      { label: t('reports.nameBusiness'), kind: 'text' },
      { label: t('contacts.address'), kind: 'text' },
      { label: t('contacts.phone'), kind: 'text' },
      { label: t('reports.receivable'), kind: 'currency', align: 'right' },
      { label: t('reports.payable'), kind: 'currency', align: 'right' },
      { label: t('reports.outstandingBalance'), kind: 'text', align: 'right' },
    ];
    const txCols: ExportColumnDef[] = [
      { label: t('common.date'), kind: 'text' },
      { label: t('accounts.voucherRef'), kind: 'text' },
      { label: t('accounts.narration'), kind: 'text' },
      { label: t('reports.sourceInvoiceRef'), kind: 'text' },
      { label: t('accounts.debit'), kind: 'currency', align: 'right' },
      { label: t('accounts.credit'), kind: 'currency', align: 'right' },
      { label: t('accounts.runningBalance'), kind: 'text', align: 'right' },
      { label: t('reports.createdBy'), kind: 'text' },
    ];
    return {
      title: `${title} - ${displayName}`,
      businessName,
      periodLabel,
      filterSummary: displayName,
      filenameBase: `${title.replace(/\s+/g, '_')}_${selectedPerson.code}`,
      sections: [
        {
          columns: summaryCols,
          rows: [
            [
              { text: selectedPerson.code },
              { text: displayName },
              { text: selectedPerson.address || '—' },
              { text: selectedPerson.phone || '—' },
              { text: formatPaisa(pos.receivablePaisa), numeric: pos.receivablePaisa / 100 },
              { text: formatPaisa(pos.payablePaisa), numeric: pos.payablePaisa / 100 },
              { text: formatPositionPaisa(pos.netPositionPaisa, posLabels) },
            ],
          ],
        },
        {
          title: t('payments.transactionHistory'),
          columns: txCols,
          rows: [
            [
              { text: '—' },
              { text: '—' },
              { text: t('accounts.balanceForward') },
              { text: '—' },
              { text: formatPaisa(0), numeric: 0 },
              { text: formatPaisa(0), numeric: 0 },
              { text: formatPositionPaisa(detailStatement.openingPaisa, posLabels) },
              { text: '—' },
            ],
            ...detailStatement.rows.map((r) => [
              { text: r.date },
              { text: r.ref },
              { text: r.description },
              { text: r.sourceRefs },
              { text: formatPaisa(r.debitPaisa), numeric: r.debitPaisa / 100 },
              { text: formatPaisa(r.creditPaisa), numeric: r.creditPaisa / 100 },
              { text: formatPositionPaisa(r.runningPaisa, posLabels) },
              { text: r.actorName || '—' },
            ]),
          ],
          totals: [
            { text: t('common.total') },
            { text: '' },
            { text: t('accounts.closingBalance') },
            { text: '' },
            { text: formatPaisa(detailStatement.periodDrPaisa), numeric: detailStatement.periodDrPaisa / 100 },
            { text: formatPaisa(detailStatement.periodCrPaisa), numeric: detailStatement.periodCrPaisa / 100 },
            { text: formatPositionPaisa(detailStatement.closingPaisa, posLabels) },
            { text: '' },
          ],
        },
      ],
    };
  }

  const displayName = selectedPerson
    ? isUrdu && selectedPerson.nameUr
      ? selectedPerson.nameUr
      : selectedPerson.name
    : '';

  const showBankDetailsBtn =
    Boolean(selectedPerson) && (role === 'supplier' || role === 'party');
  const showContextualActions =
    Boolean(selectedPerson) &&
    role !== 'employee' &&
    (canReceiveMoney || canPayMoney || showBankDetailsBtn);
  const payButtonLabel = role === 'supplier' ? t('reports.paySupplier') : t('payments.payMoney');
  const isSearchActive = Boolean(search.trim());
  const isDetailLoading =
    loading &&
    Boolean(selectedEntityId) &&
    (role === 'employee' ? !employeeLedger : !activeContactLedger);

  const renderSubLine = (items: Array<{ label: string; value: string }>) => {
    if (items.length === 0) return null;
    return (
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted">
        {items.map((item) => (
          <span key={item.label} className="inline-flex items-baseline gap-1">
            <span>{item.label}:</span>
            <bdi className="num-ltr font-medium text-ink">{item.value}</bdi>
          </span>
        ))}
      </div>
    );
  };

  const renderSummaryCards = () => {
    if (role === 'employee') {
      const dirRow = directoryRows.find((r) => r.person.id === selectedPerson?.id);
      const staffAdvance = dirRow?.receivablePaisa ?? 0;
      const salaryPayable = dirRow?.payablePaisa ?? 0;
      const netParts = getPositionParts(staffAdvance - salaryPayable, posLabels);
      return (
        <div className="grid gap-3 md:grid-cols-3" data-testid="ledger-summary-cards">
          <div className="rounded-[7px] border border-line bg-surface p-3.5">
            <div className="text-[11.5px] font-medium text-muted">{t('reports.staffAdvance')}</div>
            <div className="mt-1 text-[18px] font-semibold text-ink">
              <bdi className="num-ltr">{formatPaisa(staffAdvance)}</bdi>
            </div>
          </div>
          <div className="rounded-[7px] border border-line bg-surface p-3.5">
            <div className="text-[11.5px] font-medium text-muted">{t('reports.salaryPayable')}</div>
            <div className="mt-1 text-[18px] font-semibold text-ink">
              <bdi className="num-ltr">{formatPaisa(salaryPayable)}</bdi>
            </div>
          </div>
          <div className="rounded-[7px] border border-brand/25 bg-brand-tint p-3.5">
            <div className="text-[11.5px] font-medium text-muted">{t('reports.outstandingBalance')}</div>
            <div className="mt-1 flex flex-wrap items-baseline gap-1.5 text-[18px] font-semibold text-brand">
              <bdi className="num-ltr">{netParts.amountText}</bdi>
              <span className="text-[11.5px] font-medium text-muted">{netParts.statusLabel}</span>
            </div>
          </div>
        </div>
      );
    }

    const s = periodSummary;
    const netParts = getPositionParts(s?.netPositionPaisa ?? 0, posLabels);

    if (role === 'client') {
      const billSubItems: Array<{ label: string; value: string }> = [];
      if (s && s.salesReturnsPaisa > 0) {
        billSubItems.push({ label: t('reports.returnsInPeriod'), value: formatPaisa(s.salesReturnsPaisa) });
      }
      if (s && s.openingArPaisa > 0) {
        billSubItems.push({ label: t('reports.openingInPeriod'), value: formatPaisa(s.openingArPaisa) });
      }
      if (s && s.arAdjustmentsPaisa !== 0) {
        billSubItems.push({ label: t('reports.adjustmentsInPeriod'), value: formatPaisa(s.arAdjustmentsPaisa) });
      }
      const receiptSubItems: Array<{ label: string; value: string }> = [];
      if (s && s.customerAdvancePaisa > 0) {
        receiptSubItems.push({ label: t('reports.advanceCredit'), value: formatPaisa(s.customerAdvancePaisa) });
      }
      const balanceSubItems: Array<{ label: string; value: string }> = [];
      if (s && s.payablePaisa > 0) {
        balanceSubItems.push({ label: t('reports.arSide'), value: formatPaisa(s.receivablePaisa) });
        balanceSubItems.push({ label: t('reports.payable'), value: formatPaisa(s.payablePaisa) });
      }
      return (
        <div className="grid gap-3 md:grid-cols-3" data-testid="ledger-summary-cards">
          <div className="rounded-[7px] border border-line bg-surface p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-medium text-muted">{t('reports.totalBillsReceivables')}</span>
              <span className="text-[10.5px] text-muted">{t('reports.periodRangeHint')}</span>
            </div>
            <div className="mt-1 text-[18px] font-semibold text-ink">
              <bdi className="num-ltr">{formatPaisa(s?.salesBillsPaisa ?? 0)}</bdi>
            </div>
            {renderSubLine(billSubItems)}
          </div>
          <div className="rounded-[7px] border border-line bg-surface p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-medium text-muted">{t('reports.receiptsAllocated')}</span>
              <span className="text-[10.5px] text-muted">{t('reports.periodRangeHint')}</span>
            </div>
            <div className="mt-1 text-[18px] font-semibold text-ink">
              <bdi className="num-ltr">{formatPaisa(s?.receiptsAllocatedPaisa ?? 0)}</bdi>
            </div>
            {renderSubLine(receiptSubItems)}
          </div>
          <div className="rounded-[7px] border border-brand/25 bg-brand-tint p-3.5">
            <div className="text-[11.5px] font-medium text-muted">{t('reports.outstandingBalance')}</div>
            <div className="mt-1 flex flex-wrap items-baseline gap-1.5 text-[18px] font-semibold text-brand">
              <bdi className="num-ltr">{netParts.amountText}</bdi>
              <span className="text-[11.5px] font-medium text-muted">{netParts.statusLabel}</span>
            </div>
            {renderSubLine(balanceSubItems)}
          </div>
        </div>
      );
    }

    if (role === 'supplier') {
      const billSubItems: Array<{ label: string; value: string }> = [];
      if (s && s.purchaseReturnsPaisa > 0) {
        billSubItems.push({ label: t('reports.returnsInPeriod'), value: formatPaisa(s.purchaseReturnsPaisa) });
      }
      if (s && s.openingApPaisa > 0) {
        billSubItems.push({ label: t('reports.openingInPeriod'), value: formatPaisa(s.openingApPaisa) });
      }
      if (s && s.apAdjustmentsPaisa !== 0) {
        billSubItems.push({ label: t('reports.adjustmentsInPeriod'), value: formatPaisa(s.apAdjustmentsPaisa) });
      }
      const paySubItems: Array<{ label: string; value: string }> = [];
      if (s && s.supplierAdvancePaisa > 0) {
        paySubItems.push({ label: t('reports.advanceCredit'), value: formatPaisa(s.supplierAdvancePaisa) });
      }
      const balanceSubItems: Array<{ label: string; value: string }> = [];
      if (s && s.receivablePaisa > 0) {
        balanceSubItems.push({ label: t('reports.apSide'), value: formatPaisa(s.payablePaisa) });
        balanceSubItems.push({ label: t('reports.receivable'), value: formatPaisa(s.receivablePaisa) });
      }
      return (
        <div className="grid gap-3 md:grid-cols-3" data-testid="ledger-summary-cards">
          <div className="rounded-[7px] border border-line bg-surface p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-medium text-muted">{t('reports.totalBillsPayables')}</span>
              <span className="text-[10.5px] text-muted">{t('reports.periodRangeHint')}</span>
            </div>
            <div className="mt-1 text-[18px] font-semibold text-ink">
              <bdi className="num-ltr">{formatPaisa(s?.purchaseBillsPaisa ?? 0)}</bdi>
            </div>
            {renderSubLine(billSubItems)}
          </div>
          <div className="rounded-[7px] border border-line bg-surface p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-medium text-muted">{t('reports.paymentsAllocated')}</span>
              <span className="text-[10.5px] text-muted">{t('reports.periodRangeHint')}</span>
            </div>
            <div className="mt-1 text-[18px] font-semibold text-ink">
              <bdi className="num-ltr">{formatPaisa(s?.paymentsAllocatedPaisa ?? 0)}</bdi>
            </div>
            {renderSubLine(paySubItems)}
          </div>
          <div className="rounded-[7px] border border-brand/25 bg-brand-tint p-3.5">
            <div className="text-[11.5px] font-medium text-muted">{t('reports.outstandingBalance')}</div>
            <div className="mt-1 flex flex-wrap items-baseline gap-1.5 text-[18px] font-semibold text-brand">
              <bdi className="num-ltr">{netParts.amountText}</bdi>
              <span className="text-[11.5px] font-medium text-muted">{netParts.statusLabel}</span>
            </div>
            {renderSubLine(balanceSubItems)}
          </div>
        </div>
      );
    }

    // Dual-role Party: show AR and AP sides separately (no silent netting or mixing)
    const partyBillSubItems: Array<{ label: string; value: string }> = [];
    if (s && (s.salesReturnsPaisa > 0 || s.purchaseReturnsPaisa > 0)) {
      partyBillSubItems.push({
        label: t('reports.returnsInPeriod'),
        value: `${formatPaisa(s.salesReturnsPaisa)} / ${formatPaisa(s.purchaseReturnsPaisa)}`,
      });
    }
    if (s && (s.openingArPaisa > 0 || s.openingApPaisa > 0)) {
      partyBillSubItems.push({
        label: t('reports.openingInPeriod'),
        value: `${formatPaisa(s.openingArPaisa)} / ${formatPaisa(s.openingApPaisa)}`,
      });
    }
    const partyAllocSubItems: Array<{ label: string; value: string }> = [];
    if (s && s.customerAdvancePaisa > 0) {
      partyAllocSubItems.push({
        label: `${t('reports.arSide')} ${t('reports.advanceCredit')}`,
        value: formatPaisa(s.customerAdvancePaisa),
      });
    }
    if (s && s.supplierAdvancePaisa > 0) {
      partyAllocSubItems.push({
        label: `${t('reports.apSide')} ${t('reports.advanceCredit')}`,
        value: formatPaisa(s.supplierAdvancePaisa),
      });
    }

    return (
      <div className="grid gap-3 md:grid-cols-3" data-testid="ledger-summary-cards">
        <div className="rounded-[7px] border border-line bg-surface p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-medium text-muted">{t('reports.periodBills')}</span>
            <span className="text-[10.5px] text-muted">{t('reports.periodRangeHint')}</span>
          </div>
          <div className="mt-1.5 space-y-1 text-[13px]">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-muted">{t('reports.periodSales')} ({t('reports.arSide')})</span>
              <bdi className="num-ltr font-semibold text-ink">{formatPaisa(s?.salesBillsPaisa ?? 0)}</bdi>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-muted">{t('reports.periodPurchases')} ({t('reports.apSide')})</span>
              <bdi className="num-ltr font-semibold text-ink">{formatPaisa(s?.purchaseBillsPaisa ?? 0)}</bdi>
            </div>
          </div>
          {renderSubLine(partyBillSubItems)}
        </div>
        <div className="rounded-[7px] border border-line bg-surface p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-medium text-muted">{t('reports.receiptsPaymentsAllocated')}</span>
            <span className="text-[10.5px] text-muted">{t('reports.periodRangeHint')}</span>
          </div>
          <div className="mt-1.5 space-y-1 text-[13px]">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-muted">{t('reports.receiptsAllocated')} ({t('reports.arSide')})</span>
              <bdi className="num-ltr font-semibold text-ink">{formatPaisa(s?.receiptsAllocatedPaisa ?? 0)}</bdi>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-muted">{t('reports.paymentsAllocated')} ({t('reports.apSide')})</span>
              <bdi className="num-ltr font-semibold text-ink">{formatPaisa(s?.paymentsAllocatedPaisa ?? 0)}</bdi>
            </div>
          </div>
          {renderSubLine(partyAllocSubItems)}
        </div>
        <div className="rounded-[7px] border border-brand/25 bg-brand-tint p-3.5">
          <div className="text-[11.5px] font-medium text-muted">{t('reports.outstandingBalance')}</div>
          <div className="mt-1 flex flex-wrap items-baseline gap-1.5 text-[18px] font-semibold text-brand">
            <bdi className="num-ltr">{netParts.amountText}</bdi>
            <span className="text-[11.5px] font-medium text-muted">{netParts.statusLabel}</span>
          </div>
          {renderSubLine([
            { label: t('reports.receivable'), value: formatPaisa(s?.receivablePaisa ?? 0) },
            { label: t('reports.payable'), value: formatPaisa(s?.payablePaisa ?? 0) },
          ])}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col lg:h-full lg:min-h-0">
      <PageHeader
        compact
        title={title}
        subtitle={selectedPerson ? t('reports.readOnlyLedgerSubtitle') : t('reports.selectLedgerPrompt')}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedPerson ? (
              <Button type="button" size="sm" onClick={backToDirectory}>
                {t('reports.backToList')}
              </Button>
            ) : null}
            <ReportExportBar buildPayload={buildExportPayload} disabled={invalidDateRange} />
          </div>
        }
      />

      {!selectedPerson ? (
        <Panel
          compact
          title={title}
          actions={<span className="num text-[11px] font-medium text-muted">{directoryRows.length}</span>}
          className="mb-0 flex min-h-0 flex-1 flex-col"
          bodyClassName="flex min-h-0 flex-1 flex-col gap-2 p-2.5"
        >
          <div className="shrink-0">
            <DateRangeFilter
              compact
              from={from}
              to={to}
              search={search}
              asOfOnly
              onFromChange={setFrom}
              onToChange={setTo}
              onSearchChange={setSearch}
              onToday={() => {
                setFrom(businessDate);
                setTo(businessDate);
              }}
              onReset={() => {
                setFrom(businessDate);
                setTo(businessDate);
                setSearch('');
                setEntityFilter('');
              }}
              extraControls={
                <div className="flex items-center gap-1.5">
                  <Label className="shrink-0 whitespace-nowrap text-[11.5px] leading-tight">{role === 'employee' ? t('reports.employee') : t('common.contact')}</Label>
                  <Select className={`${COMPACT_SELECT_CLASS} min-w-[160px] max-w-[230px]`} value={entityFilter} onChange={(e) => setEntityFilter(e.target.value)}>
                    <option value="">{t('reports.allRecords')}</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {`${p.code} · ${isUrdu && p.nameUr ? p.nameUr : p.name}`}
                      </option>
                    ))}
                  </Select>
                </div>
              }
            />
          </div>

          {loading ? (
            <div className="py-10 text-center text-[13px] text-muted">{t('common.loading')}</div>
          ) : (
            <div className="erp-table-scroll thin-scroll rounded-[6px] border border-line">
                <table className="w-full border-collapse text-[12.5px]">
                  <thead>
                    <tr className="bg-table-head text-table-head-text">
                      <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('reports.nameBusiness')}</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('contacts.address')}</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('contacts.phone')}</th>
                      <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('reports.receivable')}</th>
                      <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('reports.payable')}</th>
                      <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('reports.outstandingBalance')}</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-center font-semibold">{t('common.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {directoryRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-3 py-6 text-center text-muted">
                          {t('common.noRecords')}
                        </td>
                      </tr>
                    ) : (
                      directoryPagination.pageRows.map((row) => {
                        const posParts = getPositionParts(row.netPositionPaisa, posLabels);
                        return (
                          <tr
                            key={row.person.id}
                            className="border-t border-line-soft even:bg-row-alt hover:bg-brand-tint/60"
                          >
                            <td className="px-3 py-2.5 align-middle font-medium text-ink">
                              <div>{isUrdu && row.person.nameUr ? row.person.nameUr : row.person.name}</div>
                              <div className="text-[11px] font-normal text-muted">
                                <bdi dir="ltr">{row.person.code}</bdi>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 align-middle text-muted">{row.person.address || '—'}</td>
                            <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                              <bdi className="num-ltr">{row.person.phone || '—'}</bdi>
                            </td>
                            <td className="num whitespace-nowrap px-3 py-2.5 text-end align-middle">
                              <bdi dir="ltr">{formatPaisa(row.receivablePaisa)}</bdi>
                            </td>
                            <td className="num whitespace-nowrap px-3 py-2.5 text-end align-middle">
                              <bdi dir="ltr">{formatPaisa(row.payablePaisa)}</bdi>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-end align-middle font-semibold">
                              <span className="inline-flex items-baseline justify-end gap-1.5">
                                <bdi className="num-ltr">{posParts.amountText}</bdi>
                                <span className="text-[11px] font-medium text-muted">
                                  {posParts.statusLabel}
                                </span>
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-center align-middle">
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => openDetail(row.person.id)}
                              >
                                {t('accounts.openLedgerBtn')}
                              </Button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  <tfoot>
                    {(() => {
                      const totParts = getPositionParts(directoryTotals.netPositionPaisa, posLabels);
                      return (
                        <tr className="border-t border-line bg-row-total font-semibold text-ink">
                          <td colSpan={3} className="px-3 py-2.5">{t('common.total')}</td>
                          <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                            <bdi dir="ltr">{formatPaisa(directoryTotals.receivablePaisa)}</bdi>
                          </td>
                          <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                            <bdi dir="ltr">{formatPaisa(directoryTotals.payablePaisa)}</bdi>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-end">
                            <span className="inline-flex items-baseline justify-end gap-1.5">
                              <bdi className="num-ltr">{totParts.amountText}</bdi>
                              <span className="text-[11px] font-medium text-muted">
                                {totParts.statusLabel}
                              </span>
                            </span>
                          </td>
                          <td />
                        </tr>
                      );
                    })()}
                  </tfoot>
                </table>
              </div>
            )}
          {!loading ? (
            <PaginationBar
              page={directoryPagination.page}
              pageSize={directoryPagination.pageSize}
              totalCount={directoryRows.length}
              onPageChange={directoryPagination.setPage}
            />
          ) : null}
        </Panel>
      ) : (
        <Panel
          compact
          title={`${selectedPerson.code} · ${displayName}`}
          className="mb-0 flex min-h-0 flex-1 flex-col"
          bodyClassName="flex min-h-0 flex-1 flex-col gap-2 p-2.5"
        >
          {/* 1. Selected Contact Details Header Card */}
          <div
            data-testid="ledger-contact-header"
            className="grid shrink-0 gap-2 rounded-[6px] border border-line bg-row-alt px-3 py-2 text-[12px] sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="min-w-0">
              <div className="text-[10.5px] text-muted">{t('reports.nameBusiness')}</div>
              <div className="truncate text-[13px] font-semibold text-ink">{displayName}</div>
            </div>
            <div className="min-w-0">
              <div className="text-[10.5px] text-muted">{t('contacts.code')}</div>
              <div className="font-medium text-ink">
                <bdi className="num-ltr">{selectedPerson.code || '—'}</bdi>
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[10.5px] text-muted">{t('contacts.phone')}</div>
              <div className="font-medium text-ink">
                <bdi className="num-ltr">{selectedPerson.phone || '—'}</bdi>
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[10.5px] text-muted">{t('contacts.address')}</div>
              <div className="truncate font-medium text-ink" title={selectedPerson.address || undefined}>
                {selectedPerson.address || '—'}
              </div>
            </div>
          </div>

          {/* 2. Three Summary Cards */}
          <div className="shrink-0">
            {isDetailLoading ? (
              <div className="rounded-[6px] border border-line bg-surface py-4 text-center text-[12.5px] text-muted">
                {t('common.loading')}
              </div>
            ) : (
              renderSummaryCards()
            )}
          </div>

          {/* 3. Contextual Action Buttons + 4. Date Filters & Search (action bar precedes filter bar in DOM order) */}
          <div className="flex shrink-0 flex-wrap items-end justify-between gap-2 border-b border-line-soft pb-2">
            {showContextualActions ? (
              <div
                data-testid="ledger-action-buttons"
                className="flex shrink-0 flex-wrap items-center gap-1.5"
              >
                {canPayMoney && role === 'supplier' ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() => setPaymentModalDir('pay')}
                  >
                    {payButtonLabel}
                  </Button>
                ) : null}
                {canReceiveMoney ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={role === 'supplier' ? 'default' : 'primary'}
                    onClick={() => setPaymentModalDir('receive')}
                  >
                    {t('payments.receiveMoney')}
                  </Button>
                ) : null}
                {canPayMoney && role !== 'supplier' ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setPaymentModalDir('pay')}
                  >
                    {payButtonLabel}
                  </Button>
                ) : null}
                {showBankDetailsBtn ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setBankModalOpen(true)}
                  >
                    <Landmark className="h-3.5 w-3.5" />
                    <span>{t('contacts.bankDetailsTitle')}</span>
                  </Button>
                ) : null}
              </div>
            ) : null}

            <div data-testid="ledger-filters-bar" className="min-w-0 flex-1">
              <DateRangeFilter
                compact
                from={from}
                to={to}
                search={search}
                onFromChange={setFrom}
                onToChange={setTo}
                onSearchChange={setSearch}
                onToday={() => {
                  setFrom(businessDate);
                  setTo(businessDate);
                }}
                onReset={() => {
                  setFrom('');
                  setTo(businessDate);
                  setSearch('');
                }}
              />
            </div>
          </div>

          {/* 5. Transaction Table */}
          {invalidDateRange ? (
            <div className="rounded-[6px] border border-danger/30 bg-[#fef2f2] p-2.5 text-[12.5px] font-medium text-danger">
              {t('reports.invalidDateRange')}
            </div>
          ) : isDetailLoading ? (
            <div className="py-10 text-center text-[13px] text-muted">{t('common.loading')}</div>
          ) : (
            <div className="erp-table-scroll thin-scroll rounded-[6px] border border-line">
                <table className="w-full border-collapse text-[12.5px]">
                  <thead>
                    <tr className="bg-table-head text-table-head-text">
                      <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('common.date')}</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.voucherRef')}</th>
                      <th className="px-3 py-2.5 text-start font-semibold">{t('accounts.narration')}</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('reports.sourceInvoiceRef')}</th>
                      <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.debit')}</th>
                      <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.credit')}</th>
                      <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.runningBalance')}</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('reports.createdBy')}</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-center font-semibold">{t('common.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const isFirstPage = detailPagination.startIndex === 0;
                      const priorBalancePaisa = isFirstPage
                        ? detailStatement.openingPaisa
                        : detailStatement.rows[detailPagination.startIndex - 1]?.runningPaisa ??
                          detailStatement.openingPaisa;
                      const openParts = getPositionParts(priorBalancePaisa, posLabels);
                      return (
                        <tr className="border-t border-line-soft bg-brand-tint/60 font-medium text-ink">
                          <td className="whitespace-nowrap px-3 py-2.5">—</td>
                          <td className="whitespace-nowrap px-3 py-2.5">—</td>
                          <td className="px-3 py-2.5">
                            {isFirstPage
                              ? t('accounts.balanceForward')
                              : t('pagination.broughtForward', 'Brought forward (prior page)')}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">—</td>
                          <td className="num whitespace-nowrap px-3 py-2.5 text-end"><bdi dir="ltr">{formatPaisa(0)}</bdi></td>
                          <td className="num whitespace-nowrap px-3 py-2.5 text-end"><bdi dir="ltr">{formatPaisa(0)}</bdi></td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-end">
                            <span className="inline-flex items-baseline justify-end gap-1.5">
                              <bdi className="num-ltr">{openParts.amountText}</bdi>
                              <span className="text-[11px] font-medium text-muted">{openParts.statusLabel}</span>
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-muted">—</td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-center text-muted">—</td>
                        </tr>
                      );
                    })()}
                    {detailStatement.rows.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-3 py-6 text-center text-muted">
                          {t('common.noRecords')}
                        </td>
                      </tr>
                    ) : (
                      detailPagination.pageRows.map((row) => {
                        const runParts = getPositionParts(row.runningPaisa, posLabels);
                        const tradeTarget = resolveTradeTarget(row);
                        const journalTarget = journalById.get(row.entryId) ?? null;
                        return (
                          <tr
                            key={row.id}
                            className="border-t border-line-soft even:bg-row-alt hover:bg-brand-tint/50"
                          >
                            <td className="num whitespace-nowrap px-3 py-2.5 align-top">
                              <bdi dir="ltr">{row.date}</bdi>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 align-top font-medium text-ink">
                              <bdi className="num-ltr">{row.ref}</bdi>
                            </td>
                            <td className="min-w-[200px] max-w-[380px] whitespace-normal px-3 py-2.5 align-top">
                              {row.description}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 align-top text-muted">
                              <bdi className="num-ltr">{row.sourceRefs}</bdi>
                            </td>
                            <td className="num whitespace-nowrap px-3 py-2.5 text-end align-top">
                              <bdi dir="ltr">{formatPaisa(row.debitPaisa)}</bdi>
                            </td>
                            <td className="num whitespace-nowrap px-3 py-2.5 text-end align-top">
                              <bdi dir="ltr">{formatPaisa(row.creditPaisa)}</bdi>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-end align-top font-medium">
                              <span className="inline-flex items-baseline justify-end gap-1.5">
                                <bdi className="num-ltr">{runParts.amountText}</bdi>
                                <span className="text-[11px] font-medium text-muted">
                                  {runParts.statusLabel}
                                </span>
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 align-top text-muted">
                              {row.actorName || '—'}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-center align-top">
                              {tradeTarget ? (
                                <div className="inline-flex items-center justify-center gap-1">
                                  <Button
                                    type="button"
                                    size="sm"
                                    aria-label={`${t('common.view')} ${row.ref}`}
                                    title={t('common.view')}
                                    onClick={() => setPreviewDocTarget(tradeTarget)}
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    <span className="hidden xl:inline">{t('common.view')}</span>
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    aria-label={`${t('reports.printAction')} ${row.ref}`}
                                    title={t('reports.printAction')}
                                    onClick={() => handlePrintTradeTarget(tradeTarget)}
                                  >
                                    <Printer className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              ) : journalTarget ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  aria-label={`${t('common.view')} ${row.ref}`}
                                  title={t('common.view')}
                                  onClick={() => setPreviewVoucher(journalTarget)}
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  <span className="hidden xl:inline">{t('common.view')}</span>
                                </Button>
                              ) : (
                                <span className="text-muted">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  <tfoot>
                    {(() => {
                      const closeParts = getPositionParts(detailStatement.closingPaisa, posLabels);
                      return (
                        <>
                          <tr className="border-t border-line bg-row-total/70 font-medium text-ink">
                            <td colSpan={4} className="px-3 py-2">
                              {isSearchActive ? t('reports.filteredTotals') : t('reports.periodTotal')}
                            </td>
                            <td className="num whitespace-nowrap px-3 py-2 text-end">
                              <bdi dir="ltr">{formatPaisa(detailStatement.periodDrPaisa)}</bdi>
                            </td>
                            <td className="num whitespace-nowrap px-3 py-2 text-end">
                              <bdi dir="ltr">{formatPaisa(detailStatement.periodCrPaisa)}</bdi>
                            </td>
                            <td colSpan={3} className="px-3 py-2" />
                          </tr>
                          <tr className="border-t border-line bg-row-total font-semibold text-ink">
                            <td colSpan={4} className="px-3 py-2.5">{t('accounts.closingBalance')}</td>
                            <td className="num whitespace-nowrap px-3 py-2.5 text-end">—</td>
                            <td className="num whitespace-nowrap px-3 py-2.5 text-end">—</td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-end">
                              <span className="inline-flex items-baseline justify-end gap-1.5">
                                <bdi className="num-ltr">{closeParts.amountText}</bdi>
                                <span className="text-[11px] font-medium text-muted">
                                  {closeParts.statusLabel}
                                </span>
                              </span>
                            </td>
                            <td colSpan={2} className="px-3 py-2.5" />
                          </tr>
                        </>
                      );
                    })()}
                  </tfoot>
                </table>
              </div>
            )}
          {!invalidDateRange && !isDetailLoading ? (
            <PaginationBar
              page={detailPagination.page}
              pageSize={detailPagination.pageSize}
              totalCount={detailStatement.rows.length}
              onPageChange={detailPagination.setPage}
            />
          ) : null}
        </Panel>
      )}

      {selectedPerson && role !== 'employee' && paymentModalDir ? (
        <LedgerPaymentModal
          open={Boolean(paymentModalDir)}
          onClose={() => setPaymentModalDir(null)}
          onSaved={() => setRefreshTick((v) => v + 1)}
          role={role}
          direction={paymentModalDir}
          contactId={selectedPerson.id}
          contactName={displayName}
          businessDate={businessDate}
        />
      ) : null}

      <TradeDocumentModal
        doc={previewDocTarget?.doc ?? null}
        contact={previewDocTarget?.doc.contactId ? contactById.get(previewDocTarget.doc.contactId) ?? null : null}
        accounts={accounts}
        open={Boolean(previewDocTarget)}
        initialReturnId={previewDocTarget?.returnId}
        onOpenChange={(open) => {
          if (!open) setPreviewDocTarget(null);
        }}
      />

      <JournalVoucherModal
        entry={previewVoucher}
        accounts={accounts}
        contactName={displayName || undefined}
        open={Boolean(previewVoucher)}
        onOpenChange={(open) => {
          if (!open) setPreviewVoucher(null);
        }}
      />

      {selectedPerson && (role === 'supplier' || role === 'party') ? (
        <BankDetailsModal
          open={bankModalOpen}
          onOpenChange={setBankModalOpen}
          contactId={selectedPerson.id}
          fallbackContact={selectedPerson}
        />
      ) : null}
    </div>
  );
}
