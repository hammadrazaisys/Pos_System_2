import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRightLeft } from 'lucide-react';
import { formatPaisa, type AccountWithBalance, type JournalEntry } from '@shared/index';
import { erpService } from '@/services/erpService';
import { createRequestId } from '@/lib/utils';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { FormField } from '@/components/common/FormField';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { JournalVoucherModal } from './JournalVoucherModal';
import { PaginationBar, useClientPagination } from '@/components/common/PaginationBar';
import { COMPACT_INPUT_CLASS, COMPACT_SELECT_CLASS } from '@/hooks/useKeyboardFormNav';

export function BankAccountsPage() {
  const { t } = useTranslation();
  const settings = useAppStore((s) => s.settings);
  const showToast = useAppStore((s) => s.showToast);
  const businessDate = settings?.businessDate ?? new Date().toISOString().slice(0, 10);

  const [accounts, setAccounts] = React.useState<AccountWithBalance[]>([]);
  const [journals, setJournals] = React.useState<JournalEntry[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [transferDate, setTransferDate] = React.useState(businessDate);
  const [fromCode, setFromCode] = React.useState('1000');
  const [toCode, setToCode] = React.useState('1010');
  const [amount, setAmount] = React.useState('');
  const [note, setNote] = React.useState('');
  const [formError, setFormError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [modalEntry, setModalEntry] = React.useState<JournalEntry | null>(null);
  const [historyAccountCode, setHistoryAccountCode] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [accRes, jrnRes] = await Promise.all([
        erpService.listAccounts(),
        erpService.listJournalEntries(),
      ]);
      if (accRes.ok) setAccounts(accRes.data);
      if (jrnRes.ok) setJournals(jrnRes.data);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const cashBankAccounts = React.useMemo(
    () => accounts.filter((a) => a.isCashBank && a.active),
    [accounts],
  );

  const transfers = React.useMemo(
    () =>
      journals
        .filter((j) => j.ref.startsWith('TRF-'))
        .slice()
        .reverse(),
    [journals],
  );

  const historyAccount = React.useMemo(
    () => (historyAccountCode ? accounts.find((a) => a.code === historyAccountCode) ?? null : null),
    [accounts, historyAccountCode],
  );

  const historyRows = React.useMemo(() => {
    if (!historyAccount) return [];
    let runningBalance = 0;
    return journals
      .filter((j) => j.lines.some((l) => l.accountCode === historyAccount.code))
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
      .map((j) => {
        const lines = j.lines.filter((l) => l.accountCode === historyAccount.code);
        const receivedPaisa = lines.reduce((sum, l) => sum + l.debitPaisa, 0);
        const paidPaisa = lines.reduce((sum, l) => sum + l.creditPaisa, 0);
        runningBalance += receivedPaisa - paidPaisa;
        return {
          id: j.id,
          date: j.date,
          ref: j.ref,
          desc: j.desc,
          receivedPaisa,
          paidPaisa,
          runningBalance,
        };
      });
  }, [historyAccount, journals]);

  const transferPagination = useClientPagination(transfers, 'transfers');
  const historyPagination = useClientPagination(historyRows, historyAccountCode ?? '');

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const res = await erpService.postAccountTransfer(
        {
          date: transferDate,
          fromAccountCode: fromCode,
          toAccountCode: toCode,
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
      <PageHeader
        compact
        title={t('routes.bankAccounts24')}
        subtitle={t('routeSummaries.bankAccounts24')}
      />

      {historyAccount ? (
        <Panel
          compact
          title={`${historyAccount.name} — ${t('accounts.transactionHistory')}`}
          className="flex min-h-0 flex-col lg:max-h-[38%]"
          bodyClassName="flex min-h-0 flex-1 flex-col p-2.5"
          actions={
            <div className="flex items-center gap-3">
              <div className="text-[12px] font-semibold text-ink">
                {t('accounts.currentBalance')}:{' '}
                <span className={historyAccount.balancePaisa < 0 ? 'text-danger' : 'text-ink'}>
                  <bdi dir="ltr">{formatPaisa(historyAccount.balancePaisa)}</bdi>
                </span>
              </div>
              <Button type="button" size="sm" onClick={() => setHistoryAccountCode(null)}>
                {t('common.close')}
              </Button>
            </div>
          }
        >
          <div className="erp-table-scroll thin-scroll rounded-[6px] border border-line">
            <table className="w-full border-collapse text-[12px]">
              <thead>
                <tr className="bg-table-head text-table-head-text">
                  <th className="whitespace-nowrap px-2.5 text-start font-semibold">{t('common.date')}</th>
                  <th className="whitespace-nowrap px-2.5 text-start font-semibold">{t('accounts.voucherRef')}</th>
                  <th className="px-2.5 text-start font-semibold">{t('accounts.narration')}</th>
                  <th className="num whitespace-nowrap px-2.5 text-end font-semibold">{t('accounts.moneyReceived')}</th>
                  <th className="num whitespace-nowrap px-2.5 text-end font-semibold">{t('accounts.moneyPaid')}</th>
                  <th className="num whitespace-nowrap px-2.5 text-end font-semibold">{t('accounts.runningBalance')}</th>
                </tr>
              </thead>
              <tbody>
                {historyPagination.pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-5 text-center text-muted">
                      {t('common.noRecords')}
                    </td>
                  </tr>
                ) : (
                  <>
                    {historyPagination.startIndex > 0 ? (
                      <tr className="border-t border-line-soft bg-brand-tint/60 font-medium text-ink">
                        <td className="px-2.5">—</td>
                        <td className="px-2.5">—</td>
                        <td className="px-2.5">{t('pagination.broughtForward', 'Brought forward (prior page)')}</td>
                        <td className="num px-2.5 text-end"><bdi dir="ltr">{formatPaisa(0)}</bdi></td>
                        <td className="num px-2.5 text-end"><bdi dir="ltr">{formatPaisa(0)}</bdi></td>
                        <td className="num px-2.5 text-end font-semibold">
                          <bdi dir="ltr">{formatPaisa(historyRows[historyPagination.startIndex - 1]?.runningBalance ?? 0)}</bdi>
                        </td>
                      </tr>
                    ) : null}
                    {historyPagination.pageRows.map((row) => (
                    <tr key={row.id} className="border-t border-line-soft even:bg-row-alt">
                      <td className="num whitespace-nowrap px-2.5"><bdi dir="ltr">{row.date}</bdi></td>
                      <td className="whitespace-nowrap px-2.5 font-medium text-ink"><bdi dir="ltr">{row.ref}</bdi></td>
                      <td className="px-2.5">{row.desc}</td>
                      <td className="num px-2.5 text-end"><bdi dir="ltr">{formatPaisa(row.receivedPaisa)}</bdi></td>
                      <td className="num px-2.5 text-end"><bdi dir="ltr">{formatPaisa(row.paidPaisa)}</bdi></td>
                      <td className={`num px-2.5 text-end font-semibold ${row.runningBalance < 0 ? 'text-danger' : 'text-ink'}`}>
                        <bdi dir="ltr">{formatPaisa(row.runningBalance)}</bdi>
                      </td>
                    </tr>
                    ))}
                  </>
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={historyPagination.page}
            pageSize={historyPagination.pageSize}
            totalCount={historyRows.length}
            onPageChange={historyPagination.setPage}
          />
        </Panel>
      ) : null}

      <div className="mb-2 grid shrink-0 gap-3 lg:grid-cols-[1.15fr_1fr]">
        <Panel
          compact
          title={t('accounts.cashBankDirectory')}
          className="mb-0 flex min-h-0 flex-col lg:max-h-[260px]"
          bodyClassName="flex min-h-0 flex-1 flex-col p-2.5"
        >
          {loading ? (
            <div className="py-6 text-center text-[12.5px] text-muted">{t('common.loading')}</div>
          ) : (
            <div className="erp-table-scroll thin-scroll rounded-[6px] border border-line">
              <table className="w-full border-collapse text-[12px]">
                <thead>
                  <tr className="bg-table-head text-table-head-text">
                    <th className="whitespace-nowrap px-2.5 text-start font-semibold">{t('accounts.accountCode')}</th>
                    <th className="whitespace-nowrap px-2.5 text-start font-semibold">{t('accounts.accountName')}</th>
                    <th className="num whitespace-nowrap px-2.5 text-end font-semibold">{t('accounts.currentBalance')}</th>
                    <th className="whitespace-nowrap px-2.5 text-center font-semibold">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {cashBankAccounts.map((a) => (
                    <tr key={a.code} className="border-t border-line-soft even:bg-row-alt hover:bg-brand-tint/50">
                      <td className="whitespace-nowrap px-2.5 font-medium text-ink">
                        <bdi className="num-ltr">{a.code}</bdi>
                      </td>
                      <td className="px-2.5">{a.name}</td>
                      <td className="num px-2.5 text-end font-semibold">
                        <div className={a.balancePaisa < 0 ? 'text-danger' : ''}>
                          <bdi dir="ltr">{formatPaisa(a.balancePaisa)}</bdi>
                        </div>
                        {a.code === '1000' && a.balancePaisa < 0 ? (
                          <div className="text-[10.5px] font-medium text-danger">
                            {t('accounts.recordedCashDeficit')}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-2.5 text-center">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => setHistoryAccountCode(a.code)}
                        >
                          {t('accounts.openLedgerBtn')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel compact title={t('accounts.transferFunds')} className="mb-0 shrink-0">
          <form onSubmit={handleTransfer} className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <FormField compact label={t('common.date')} htmlFor="trf-date" required>
              <Input
                id="trf-date"
                type="date"
                className={COMPACT_INPUT_CLASS}
                value={transferDate}
                max={businessDate}
                onChange={(e) => setTransferDate(e.target.value)}
              />
            </FormField>

            <FormField compact label={t('payments.amount')} htmlFor="trf-amt" required>
              <Input
                id="trf-amt"
                type="number"
                min="0.01"
                step="0.01"
                className={COMPACT_INPUT_CLASS}
                value={amount}
                placeholder="0.00"
                onChange={(e) => setAmount(e.target.value)}
              />
            </FormField>

            <FormField compact label={t('accounts.fromAccount')} htmlFor="trf-from" required>
              <Select
                id="trf-from"
                className={COMPACT_SELECT_CLASS}
                value={fromCode}
                onChange={(e) => setFromCode(e.target.value)}
              >
                {cashBankAccounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {`${a.code} · ${a.name} (${formatPaisa(a.balancePaisa)})`}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField compact label={t('accounts.toAccount')} htmlFor="trf-to" required>
              <Select
                id="trf-to"
                className={COMPACT_SELECT_CLASS}
                value={toCode}
                onChange={(e) => setToCode(e.target.value)}
              >
                {cashBankAccounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {`${a.code} · ${a.name} (${formatPaisa(a.balancePaisa)})`}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField compact label={t('accounts.narration')} htmlFor="trf-note" className="sm:col-span-2">
              <div className="flex items-center gap-2">
                <Input
                  id="trf-note"
                  className={COMPACT_INPUT_CLASS}
                  value={note}
                  placeholder={t('accounts.transferNotePlaceholder')}
                  onChange={(e) => setNote(e.target.value)}
                />
                <Button type="submit" size="sm" variant="primary" disabled={saving} className="shrink-0">
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  <span>{t('accounts.postTransfer')}</span>
                </Button>
              </div>
            </FormField>

            {formError ? (
              <div role="alert" className="sm:col-span-2 text-[12px] font-medium text-danger">
                {formError}
              </div>
            ) : null}
          </form>
        </Panel>
      </div>

      <Panel
        compact
        title={t('accounts.transferHistory')}
        actions={<span className="num text-[11px] font-medium text-muted">{transfers.length}</span>}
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
              {transfers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-5 text-center text-muted">
                    {t('common.noRecords')}
                  </td>
                </tr>
              ) : (
                transferPagination.pageRows.map((j) => (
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
          page={transferPagination.page}
          pageSize={transferPagination.pageSize}
          totalCount={transfers.length}
          onPageChange={transferPagination.setPage}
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
