import * as React from 'react';
import { useTranslation } from 'react-i18next';
import {
  PROTECTED_CONTROL_CODES,
  formatPaisa,
  type AccountWithBalance,
  type Contact,
  type JournalEntry,
} from '@shared/index';
import { erpService } from '@/services/erpService';
import { createRequestId } from '@/lib/utils';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { FormField } from '@/components/common/FormField';
import { SearchCombobox, type ComboboxOption } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { JournalVoucherModal } from './JournalVoucherModal';
import { PaginationBar, useClientPagination } from '@/components/common/PaginationBar';
import { COMPACT_INPUT_CLASS, COMPACT_SELECT_CLASS } from '@/hooks/useKeyboardFormNav';

export function OtherIncomePage() {
  const { t } = useTranslation();
  const settings = useAppStore((s) => s.settings);
  const showToast = useAppStore((s) => s.showToast);
  const businessDate = settings?.businessDate ?? new Date().toISOString().slice(0, 10);

  const [accounts, setAccounts] = React.useState<AccountWithBalance[]>([]);
  const [contacts, setContacts] = React.useState<Contact[]>([]);
  const [journals, setJournals] = React.useState<JournalEntry[]>([]);

  const [date, setDate] = React.useState(businessDate);
  const [incomeAccountCode, setIncomeAccountCode] = React.useState('4100');
  const [receiptMode, setReceiptMode] = React.useState<'cash_bank' | 'receivable'>('cash_bank');
  const [cashBankAccountCode, setCashBankAccountCode] = React.useState('1000');
  const [contactId, setContactId] = React.useState('');
  const [amount, setAmount] = React.useState('');
  const [note, setNote] = React.useState('');
  const [formError, setFormError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [modalEntry, setModalEntry] = React.useState<JournalEntry | null>(null);

  const loadData = React.useCallback(async () => {
    const [accRes, conRes, jrnRes] = await Promise.all([
      erpService.listAccounts(),
      erpService.listContacts('customer'),
      erpService.listJournalEntries(),
    ]);
    if (accRes.ok) setAccounts(accRes.data);
    if (conRes.ok) setContacts(conRes.data);
    if (jrnRes.ok) setJournals(jrnRes.data);
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const incomeAccounts = React.useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.active &&
          a.type === 'Income' &&
          !a.isProtectedControl &&
          !PROTECTED_CONTROL_CODES.has(a.code),
      ),
    [accounts],
  );

  const cashBankAccounts = React.useMemo(
    () => accounts.filter((a) => a.active && a.isCashBank),
    [accounts],
  );

  const customerOptions: ComboboxOption[] = React.useMemo(
    () =>
      contacts
        .filter((c) => c.active && c.isCustomer)
        .map((c) => ({
          value: c.id,
          label: `${c.code} · ${c.name}`,
          code: c.code,
          meta: c.phone,
        })),
    [contacts],
  );

  const incomeHistory = React.useMemo(
    () =>
      journals
        .filter((j) => j.ref.startsWith('INC-'))
        .slice()
        .reverse(),
    [journals],
  );

  const historyPagination = useClientPagination(incomeHistory, 'income');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const res = await erpService.postOtherIncome(
        {
          date,
          incomeAccountCode,
          receiptMode,
          cashBankAccountCode: receiptMode === 'cash_bank' ? cashBankAccountCode : undefined,
          contactId: receiptMode === 'receivable' ? contactId : undefined,
          amount,
          note: note.trim(),
        },
        { requestId: createRequestId() },
      );
      if (!res.ok) {
        setFormError(t(res.error.message, res.error.message));
        return;
      }
      showToast(`${t('common.savedSuccess')} · ${res.data.ref}`, 'success');
      setAmount('');
      setNote('');
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col lg:h-full lg:min-h-0">
      <PageHeader compact title={t('routes.otherIncome')} subtitle={t('routeSummaries.otherIncome')} />

      <Panel compact title={t('routes.otherIncome')} className="shrink-0">
        <form onSubmit={handleSubmit} className="grid gap-x-4 gap-y-2 md:grid-cols-2 lg:grid-cols-12">
          <FormField compact label={t('common.date')} htmlFor="inc-date" required className="lg:col-span-2">
            <Input
              id="inc-date"
              type="date"
              className={COMPACT_INPUT_CLASS}
              value={date}
              max={businessDate}
              onChange={(e) => setDate(e.target.value)}
            />
          </FormField>

          <FormField compact label={t('accounts.incomeAccount')} htmlFor="inc-acc" required className="lg:col-span-3">
            <Select
              id="inc-acc"
              className={COMPACT_SELECT_CLASS}
              value={incomeAccountCode}
              onChange={(e) => setIncomeAccountCode(e.target.value)}
            >
              {incomeAccounts.map((a) => (
                <option key={a.code} value={a.code}>
                  {`${a.code} · ${a.name}`}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField compact label={t('accounts.receiptMode')} htmlFor="inc-mode" required className="lg:col-span-3">
            <Select
              id="inc-mode"
              className={COMPACT_SELECT_CLASS}
              value={receiptMode}
              onChange={(e) => setReceiptMode(e.target.value as 'cash_bank' | 'receivable')}
            >
              <option value="cash_bank">{t('accounts.directCashBank')}</option>
              <option value="receivable">{t('accounts.customerReceivableMode')}</option>
            </Select>
          </FormField>

          {receiptMode === 'cash_bank' ? (
            <FormField compact label={t('purchase.paymentAccount')} htmlFor="inc-cash" required className="lg:col-span-4">
              <Select
                id="inc-cash"
                className={COMPACT_SELECT_CLASS}
                value={cashBankAccountCode}
                onChange={(e) => setCashBankAccountCode(e.target.value)}
              >
                {cashBankAccounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {`${a.code} · ${a.name} (${formatPaisa(a.balancePaisa)})`}
                  </option>
                ))}
              </Select>
            </FormField>
          ) : (
            <FormField compact label={t('sale.customer')} htmlFor="inc-customer" required className="lg:col-span-4">
              <SearchCombobox
                className={COMPACT_INPUT_CLASS}
                options={customerOptions}
                value={contactId}
                placeholder={t('payments.selectContactPlaceholder')}
                emptyText={t('common.noRecords')}
                onChange={setContactId}
              />
            </FormField>
          )}

          <FormField compact label={t('payments.amount')} htmlFor="inc-amt" required className="lg:col-span-3">
            <Input
              id="inc-amt"
              type="number"
              min="0.01"
              step="0.01"
              className={COMPACT_INPUT_CLASS}
              value={amount}
              placeholder="0.00"
              onChange={(e) => setAmount(e.target.value)}
            />
          </FormField>

          <FormField compact label={t('accounts.narration')} htmlFor="inc-note" required className="lg:col-span-7">
            <Input
              id="inc-note"
              className={COMPACT_INPUT_CLASS}
              value={note}
              placeholder={t('accounts.narration')}
              onChange={(e) => setNote(e.target.value)}
            />
          </FormField>

          <div className="flex items-end justify-end lg:col-span-2">
            <Button type="submit" size="sm" variant="primary" disabled={saving}>
              {t('common.save')}
            </Button>
          </div>

          {formError ? (
            <div role="alert" className="md:col-span-2 lg:col-span-12 text-[12px] font-medium text-danger">
              {formError}
            </div>
          ) : null}
        </form>
      </Panel>

      <Panel
        compact
        title={t('accounts.otherIncomeHistory')}
        actions={<span className="num text-[11px] font-medium text-muted">{incomeHistory.length}</span>}
        className="mb-0 flex min-h-0 flex-1 flex-col"
        bodyClassName="flex min-h-0 flex-1 flex-col p-2.5"
      >
        <div className="erp-table-scroll thin-scroll rounded-[6px] border border-line">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="bg-table-head text-table-head-text">
                <th className="whitespace-nowrap px-2.5 text-start font-semibold">{t('common.date')}</th>
                <th className="whitespace-nowrap px-2.5 text-start font-semibold">{t('accounts.voucherRef')}</th>
                <th className="px-2.5 text-start font-semibold">{t('accounts.narration')}</th>
                <th className="num whitespace-nowrap px-2.5 text-end font-semibold">{t('payments.amount')}</th>
                <th className="whitespace-nowrap px-2.5 text-center font-semibold">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {incomeHistory.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-5 text-center text-muted">
                    {t('common.noRecords')}
                  </td>
                </tr>
              ) : (
                historyPagination.pageRows.map((j) => (
                  <tr key={j.id} className="border-t border-line-soft even:bg-row-alt hover:bg-brand-tint/50">
                    <td className="num whitespace-nowrap px-2.5"><bdi dir="ltr">{j.date}</bdi></td>
                    <td className="whitespace-nowrap px-2.5 font-medium text-ink"><bdi dir="ltr">{j.ref}</bdi></td>
                    <td className="px-2.5">{j.desc}</td>
                    <td className="num px-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(j.lines.reduce((acc, l) => acc + l.debitPaisa, 0))}</bdi>
                    </td>
                    <td className="px-2.5 text-center">
                      <Button type="button" size="sm" onClick={() => setModalEntry(j)}>
                        {t('common.view')}
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar
          page={historyPagination.page}
          pageSize={historyPagination.pageSize}
          totalCount={incomeHistory.length}
          onPageChange={historyPagination.setPage}
        />
      </Panel>

      <JournalVoucherModal
        entry={modalEntry}
        accounts={accounts}
        open={Boolean(modalEntry)}
        onOpenChange={(open) => {
          if (!open) setModalEntry(null);
        }}
      />
    </div>
  );
}
