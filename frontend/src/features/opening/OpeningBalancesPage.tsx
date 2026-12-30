import * as React from 'react';
import Decimal from 'decimal.js';
import { useTranslation } from 'react-i18next';
import {
  formatPaisa,
  getUnitStep,
  isValidEntryQty,
  openingCashSchema,
  openingContactSchema,
  openingStockSchema,
  roundMoney,
  toMinorUnits,
  type AccountWithBalance,
  type Contact,
  type JournalEntry,
  type Product,
  type ProductStockSummary,
} from '@shared/index';
import { erpService } from '@/services/erpService';
import { getLocalIsoDate } from '@/lib/date';
import { createRequestId } from '@/lib/utils';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { FormField } from '@/components/common/FormField';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { SearchCombobox, type ComboboxOption } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { COMPACT_INPUT_CLASS } from '@/hooks/useKeyboardFormNav';
import { cn } from '@/lib/utils';

export type OpeningBalanceMode = 'customer' | 'supplier' | 'party' | 'stock' | 'cash';

export interface OpeningBalancesPageProps {
  mode: OpeningBalanceMode;
}

const TITLE_KEY: Record<OpeningBalanceMode, string> = {
  customer: 'routes.openCustomer',
  supplier: 'routes.openSupplier',
  party: 'routes.openParty',
  stock: 'routes.openStock',
  cash: 'routes.openCash',
};

const CALLOUT_KEY: Record<OpeningBalanceMode, string> = {
  customer: 'opening.customerCallout',
  supplier: 'opening.supplierCallout',
  party: 'opening.partyCallout',
  stock: 'opening.stockCallout',
  cash: 'opening.cashCallout',
};

const SUBMIT_KEY: Record<OpeningBalanceMode, string> = {
  customer: 'opening.postCustomer',
  supplier: 'opening.postSupplier',
  party: 'opening.postParty',
  stock: 'opening.postStock',
  cash: 'opening.postCash',
};

export function OpeningBalancesPage({ mode }: OpeningBalancesPageProps) {
  const { t, i18n } = useTranslation();
  const businessDate = useAppStore(
    (s) => s.settings?.businessDate ?? getLocalIsoDate(s.settings?.timezone),
  );
  const showToast = useAppStore((s) => s.showToast);
  const isUrdu = i18n.language === 'ur';

  const [contacts, setContacts] = React.useState<Contact[]>([]);
  const [products, setProducts] = React.useState<Product[]>([]);
  const [stockSummaries, setStockSummaries] = React.useState<ProductStockSummary[]>([]);
  const [accounts, setAccounts] = React.useState<AccountWithBalance[]>([]);
  const [registerRows, setRegisterRows] = React.useState<JournalEntry[]>([]);
  const [registerSearch, setRegisterSearch] = React.useState('');

  // Shared form fields
  const [contactId, setContactId] = React.useState('');
  const [receivable, setReceivable] = React.useState('0');
  const [payable, setPayable] = React.useState('0');
  const [productId, setProductId] = React.useState('');
  const [qty, setQty] = React.useState('');
  const [cost, setCost] = React.useState('');
  const [accountCode, setAccountCode] = React.useState('');
  const [cashAmount, setCashAmount] = React.useState('');
  const [date, setDate] = React.useState(businessDate);
  const [note, setNote] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState('');

  const loadData = React.useCallback(async () => {
    const regRes = await erpService.listOpeningRegister();
    if (regRes.ok) {
      setRegisterRows(regRes.data);
    }

    if (mode === 'customer' || mode === 'supplier' || mode === 'party') {
      const conRes = await erpService.listContacts(mode);
      if (conRes.ok) setContacts(conRes.data);
    } else if (mode === 'stock') {
      const [prodRes, sumRes] = await Promise.all([
        erpService.listProducts(),
        erpService.listProductStockSummaries(),
      ]);
      if (prodRes.ok) setProducts(prodRes.data);
      if (sumRes.ok) setStockSummaries(sumRes.data);
    } else if (mode === 'cash') {
      const accRes = await erpService.listAccounts();
      if (accRes.ok) setAccounts(accRes.data.filter((a) => a.isCashBank && a.active));
    }
  }, [mode]);

  React.useEffect(() => {
    setContactId('');
    setReceivable('0');
    setPayable('0');
    setProductId('');
    setQty('');
    setCost('');
    setAccountCode('');
    setCashAmount('');
    setDate(businessDate);
    setNote('');
    setFormError('');
    setRegisterSearch('');
    void loadData();
  }, [businessDate, loadData, mode]);

  const contactOptions = React.useMemo<ComboboxOption[]>(() => {
    return contacts
      .filter((c) => c.active)
      .map((c) => ({
        value: c.id,
        label: isUrdu && c.nameUr ? `${c.nameUr} (${c.name})` : c.name,
        code: c.code,
        meta: c.phone || c.address || undefined,
      }));
  }, [contacts, isUrdu]);

  const stockSummaryMap = React.useMemo(() => {
    const map = new Map<string, ProductStockSummary>();
    for (const s of stockSummaries) map.set(s.productId, s);
    return map;
  }, [stockSummaries]);

  const productOptions = React.useMemo<ComboboxOption[]>(() => {
    return products
      .filter((p) => p.active)
      .map((p) => {
        const sum = stockSummaryMap.get(p.id);
        const stockText = sum ? `${sum.onHandQty} ${p.unit}` : `0 ${p.unit}`;
        return {
          value: p.id,
          label: isUrdu && p.nameUr ? `${p.nameUr} (${p.name})` : p.name,
          code: p.sku,
          meta: `${p.barcode} · ${stockText}`,
        };
      });
  }, [isUrdu, products, stockSummaryMap]);

  const accountOptions = React.useMemo<ComboboxOption[]>(() => {
    return accounts.map((a) => ({
      value: a.code,
      label: a.name,
      code: a.code,
      meta: formatPaisa(a.balancePaisa),
    }));
  }, [accounts]);

  const selectedProduct = React.useMemo(
    () => products.find((p) => p.id === productId) ?? null,
    [productId, products],
  );

  const handleSelectProduct = (nextId: string) => {
    setProductId(nextId);
    setFormError('');
    const found = products.find((p) => p.id === nextId);
    if (found) {
      setCost(found.cost);
    }
  };

  const stockTotalPreviewPaisa = React.useMemo(() => {
    try {
      if (!qty.trim() || !cost.trim()) return 0;
      const total = new Decimal(qty.trim()).mul(new Decimal(cost.trim()));
      if (!total.isFinite() || total.lte(0)) return 0;
      return toMinorUnits(roundMoney(total));
    } catch {
      return 0;
    }
  }, [cost, qty]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (mode === 'customer' || mode === 'supplier' || mode === 'party') {
      const payload = {
        contactId,
        receivable: receivable.trim() || '0',
        payable: payable.trim() || '0',
        date,
        note,
      };
      const parsed = openingContactSchema.safeParse(payload);
      if (!parsed.success) {
        setFormError(t(parsed.error.issues[0]?.message ?? 'validation.invalidAmount'));
        return;
      }
      setSubmitting(true);
      const res = await erpService.postOpeningContact(parsed.data, mode, {
        requestId: createRequestId(),
      });
      setSubmitting(false);
      if (!res.ok) {
        setFormError(t(res.error.message));
        return;
      }
      showToast(t('opening.savedSuccess'), 'success');
      setContactId('');
      setReceivable('0');
      setPayable('0');
      setNote('');
      await loadData();
      return;
    }

    if (mode === 'stock') {
      const payload = {
        productId,
        qty: qty.trim(),
        cost: cost.trim(),
        date,
        note,
      };
      const parsed = openingStockSchema.safeParse(payload);
      if (!parsed.success) {
        setFormError(t(parsed.error.issues[0]?.message ?? 'validation.invalidMeasurePrecision'));
        return;
      }
      if (!selectedProduct || !isValidEntryQty(parsed.data.qty, selectedProduct.unit, false)) {
        setFormError(t('validation.invalidMeasurePrecision'));
        return;
      }
      setSubmitting(true);
      const res = await erpService.postOpeningStock(parsed.data, {
        requestId: createRequestId(),
      });
      setSubmitting(false);
      if (!res.ok) {
        setFormError(t(res.error.message));
        return;
      }
      showToast(t('opening.savedSuccess'), 'success');
      setProductId('');
      setQty('');
      setCost('');
      setNote('');
      await loadData();
      return;
    }

    const payload = {
      accountCode,
      amount: cashAmount.trim(),
      date,
      note,
    };
    const parsed = openingCashSchema.safeParse(payload);
    if (!parsed.success) {
      setFormError(t(parsed.error.issues[0]?.message ?? 'validation.invalidAmount'));
      return;
    }
    setSubmitting(true);
    const res = await erpService.postOpeningCash(parsed.data, {
      requestId: createRequestId(),
    });
    setSubmitting(false);
    if (!res.ok) {
      setFormError(t(res.error.message));
      return;
    }
    showToast(t('opening.savedSuccess'), 'success');
    setAccountCode('');
    setCashAmount('');
    setNote('');
    await loadData();
  };

  const filteredRegister = React.useMemo(() => {
    const q = registerSearch.trim().toLowerCase();
    if (!q) return registerRows;
    return registerRows.filter(
      (r) =>
        r.ref.toLowerCase().includes(q) ||
        r.desc.toLowerCase().includes(q) ||
        r.date.includes(q),
    );
  }, [registerRows, registerSearch]);

  const columns: Array<DataTableColumn<JournalEntry>> = [
    {
      key: 'ref',
      header: t('opening.ref'),
      sortValue: (r) => r.ref,
      render: (r) => (
        <span className="font-semibold text-navy">
          <bdi dir="ltr">{r.ref}</bdi>
        </span>
      ),
    },
    {
      key: 'date',
      header: t('opening.date'),
      sortValue: (r) => r.date,
      render: (r) => (
        <span className="num text-muted">
          <bdi dir="ltr">{r.date}</bdi>
        </span>
      ),
    },
    {
      key: 'desc',
      header: t('opening.description'),
      render: (r) => <span>{r.desc}</span>,
    },
    {
      key: 'debit',
      header: t('opening.debitTotal'),
      align: 'end',
      sortValue: (r) => r.lines.reduce((acc, l) => acc + l.debitPaisa, 0),
      render: (r) => {
        const dr = r.lines.reduce((acc, l) => acc + l.debitPaisa, 0);
        return (
          <span className="num font-medium">
            <bdi dir="ltr">{formatPaisa(dr)}</bdi>
          </span>
        );
      },
    },
    {
      key: 'credit',
      header: t('opening.creditTotal'),
      align: 'end',
      sortValue: (r) => r.lines.reduce((acc, l) => acc + l.creditPaisa, 0),
      render: (r) => {
        const cr = r.lines.reduce((acc, l) => acc + l.creditPaisa, 0);
        return (
          <span className="num font-medium">
            <bdi dir="ltr">{formatPaisa(cr)}</bdi>
          </span>
        );
      },
    },
  ];

  const contactFieldLabel =
    mode === 'customer'
      ? t('opening.customer')
      : mode === 'supplier'
        ? t('opening.supplier')
        : t('opening.party');

  return (
    <div className="flex flex-col lg:h-full lg:min-h-0">
      <PageHeader compact title={t(TITLE_KEY[mode])} subtitle={t('navGroups.opening')} />

      <Panel compact title={t(TITLE_KEY[mode])} className="shrink-0">
        <form onSubmit={handleSubmit} className="space-y-2">
          {mode === 'customer' || mode === 'supplier' || mode === 'party' ? (
            <div className="grid gap-x-4 gap-y-2 md:grid-cols-2 lg:grid-cols-12">
              <FormField compact label={contactFieldLabel} required className="lg:col-span-4">
                <SearchCombobox
                  className={COMPACT_INPUT_CLASS}
                  options={contactOptions}
                  value={contactId}
                  onChange={(v) => {
                    setContactId(v);
                    setFormError('');
                  }}
                  placeholder={t('opening.selectContact')}
                  emptyText={t('common.noRecords')}
                  ariaLabel={contactFieldLabel}
                />
              </FormField>

              {mode === 'supplier' ? (
                <>
                  <FormField compact label={t('opening.payableAmount')} className="lg:col-span-3">
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      dir="ltr"
                      className={COMPACT_INPUT_CLASS}
                      value={payable}
                      onChange={(e) => setPayable(e.target.value)}
                    />
                  </FormField>
                  <FormField compact label={t('opening.receivableAmount')} className="lg:col-span-3">
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      dir="ltr"
                      className={COMPACT_INPUT_CLASS}
                      value={receivable}
                      onChange={(e) => setReceivable(e.target.value)}
                    />
                  </FormField>
                </>
              ) : (
                <>
                  <FormField compact label={t('opening.receivableAmount')} className="lg:col-span-3">
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      dir="ltr"
                      className={COMPACT_INPUT_CLASS}
                      value={receivable}
                      onChange={(e) => setReceivable(e.target.value)}
                    />
                  </FormField>
                  <FormField compact label={t('opening.payableAmount')} className="lg:col-span-3">
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      dir="ltr"
                      className={COMPACT_INPUT_CLASS}
                      value={payable}
                      onChange={(e) => setPayable(e.target.value)}
                    />
                  </FormField>
                </>
              )}

              <FormField compact label={t('opening.openingDate')} required className="lg:col-span-2">
                <Input
                  type="date"
                  max={businessDate}
                  className={COMPACT_INPUT_CLASS}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </FormField>

              <FormField compact label={t('opening.note')} required className="md:col-span-2 lg:col-span-5">
                <Input
                  type="text"
                  className={COMPACT_INPUT_CLASS}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t('opening.note')}
                />
              </FormField>

              <div className="flex items-end md:col-span-2 lg:col-span-5">
                <div className="w-full rounded-[5px] border border-[#dce6f2] bg-[#f4f8fc] px-2.5 py-1.5 text-[11px] leading-snug text-navy">
                  {t(CALLOUT_KEY[mode])}
                </div>
              </div>

              <div className="flex items-end justify-end lg:col-span-2">
                <Button type="submit" size="sm" variant="primary" disabled={submitting}>
                  {t(SUBMIT_KEY[mode])}
                </Button>
              </div>
            </div>
          ) : null}

          {mode === 'stock' ? (
            <div className="grid gap-x-4 gap-y-2 md:grid-cols-2 lg:grid-cols-12">
              <FormField compact label={t('stockEvents.product')} required className="lg:col-span-4">
                <SearchCombobox
                  className={COMPACT_INPUT_CLASS}
                  options={productOptions}
                  value={productId}
                  onChange={handleSelectProduct}
                  placeholder={t('opening.selectProduct')}
                  emptyText={t('common.noRecords')}
                  ariaLabel={t('stockEvents.product')}
                />
              </FormField>

              <FormField compact label={t('opening.stockUnit')} className="lg:col-span-2">
                <Input
                  type="text"
                  readOnly
                  className={COMPACT_INPUT_CLASS}
                  value={
                    selectedProduct
                      ? t(`units.names.${selectedProduct.unit}`, { defaultValue: selectedProduct.unit })
                      : '-'
                  }
                />
              </FormField>

              <FormField compact label={t('opening.openingMeasure')} required className="lg:col-span-2">
                <Input
                  type="number"
                  dir="ltr"
                  min="0"
                  step={selectedProduct ? getUnitStep(selectedProduct.unit) : '0.001'}
                  className={COMPACT_INPUT_CLASS}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                />
              </FormField>

              <FormField compact label={t('opening.unitCost')} required className="lg:col-span-2">
                <Input
                  type="number"
                  dir="ltr"
                  min="0"
                  step="0.01"
                  className={COMPACT_INPUT_CLASS}
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                />
              </FormField>

              <FormField compact label={t('opening.totalStockValue')} className="lg:col-span-2">
                <Input
                  type="text"
                  readOnly
                  dir="ltr"
                  value={formatPaisa(stockTotalPreviewPaisa)}
                  className={cn(COMPACT_INPUT_CLASS, 'font-semibold text-navy')}
                />
              </FormField>

              <FormField compact label={t('opening.openingDate')} required className="lg:col-span-3">
                <Input
                  type="date"
                  max={businessDate}
                  className={COMPACT_INPUT_CLASS}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </FormField>

              <FormField compact label={t('opening.note')} required className="lg:col-span-4">
                <Input
                  type="text"
                  className={COMPACT_INPUT_CLASS}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t('opening.note')}
                />
              </FormField>

              <div className="flex items-end md:col-span-2 lg:col-span-3">
                <div className="w-full rounded-[5px] border border-[#dce6f2] bg-[#f4f8fc] px-2.5 py-1.5 text-[11px] leading-snug text-navy">
                  {t(CALLOUT_KEY[mode])}
                </div>
              </div>

              <div className="flex items-end justify-end lg:col-span-2">
                <Button type="submit" size="sm" variant="primary" disabled={submitting}>
                  {t(SUBMIT_KEY[mode])}
                </Button>
              </div>
            </div>
          ) : null}

          {mode === 'cash' ? (
            <div className="grid gap-x-4 gap-y-2 md:grid-cols-2 lg:grid-cols-12">
              <FormField compact label={t('opening.account')} required className="lg:col-span-4">
                <SearchCombobox
                  className={COMPACT_INPUT_CLASS}
                  options={accountOptions}
                  value={accountCode}
                  onChange={(v) => {
                    setAccountCode(v);
                    setFormError('');
                  }}
                  placeholder={t('opening.selectAccount')}
                  emptyText={t('common.noRecords')}
                  ariaLabel={t('opening.account')}
                />
              </FormField>

              <FormField compact label={t('opening.openingAmount')} required className="lg:col-span-2">
                <Input
                  type="number"
                  dir="ltr"
                  min="0"
                  step="0.01"
                  className={COMPACT_INPUT_CLASS}
                  value={cashAmount}
                  onChange={(e) => setCashAmount(e.target.value)}
                />
              </FormField>

              <FormField compact label={t('opening.openingDate')} required className="lg:col-span-3">
                <Input
                  type="date"
                  max={businessDate}
                  className={COMPACT_INPUT_CLASS}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </FormField>

              <FormField compact label={t('opening.note')} required className="md:col-span-2 lg:col-span-3">
                <Input
                  type="text"
                  className={COMPACT_INPUT_CLASS}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t('opening.note')}
                />
              </FormField>

              <div className="flex items-end md:col-span-2 lg:col-span-10">
                <div className="w-full rounded-[5px] border border-[#dce6f2] bg-[#f4f8fc] px-2.5 py-1.5 text-[11px] leading-snug text-navy">
                  {t(CALLOUT_KEY[mode])}
                </div>
              </div>

              <div className="flex items-end justify-end lg:col-span-2">
                <Button type="submit" size="sm" variant="primary" disabled={submitting}>
                  {t(SUBMIT_KEY[mode])}
                </Button>
              </div>
            </div>
          ) : null}

          {formError ? (
            <div
              role="alert"
              className="rounded-[5px] border border-[#f5c2c7] bg-[#fef2f2] px-2.5 py-1.5 text-[12px] text-danger"
            >
              {formError}
            </div>
          ) : null}
        </form>
      </Panel>

      <Panel
        compact
        title={t('opening.registerTitle')}
        actions={
          <span className="num text-[11px] font-medium text-muted">
            {filteredRegister.length}
          </span>
        }
        className="mb-0 flex min-h-0 flex-1 flex-col"
        bodyClassName="flex min-h-0 flex-1 flex-col p-2.5"
      >
        <DataTable
          compact
          stickyHeader
          fillHeight
          columns={columns}
          rows={filteredRegister}
          getRowKey={(r) => r.id}
          emptyText={t('common.noRecords')}
          paginationResetKey={`${mode}|${registerSearch}`}
          toolbar={
            <div className="w-full max-w-[300px]">
              <Input
                type="text"
                className={COMPACT_INPUT_CLASS}
                value={registerSearch}
                onChange={(e) => setRegisterSearch(e.target.value)}
                placeholder={t('common.searchPlaceholder')}
              />
            </div>
          }
        />
      </Panel>
    </div>
  );
}
