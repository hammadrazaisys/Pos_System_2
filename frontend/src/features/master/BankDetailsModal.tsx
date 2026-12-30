import * as React from 'react';
import { Check, Copy, Landmark, Pencil, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Contact } from '@shared/index';
import { erpService } from '@/services/erpService';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

export interface BankDetailsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contactId: string | null;
  fallbackContact?: {
    code?: string;
    name?: string;
    nameUr?: string;
    phone?: string;
  } | null;
  /** Optional handler to jump straight into editing this contact on master screens. */
  onEditContact?: (contact: Contact) => void;
}

interface BankFieldItem {
  key: 'accountName' | 'accountTitle' | 'ibanNumber' | 'accountNo';
  label: string;
  value: string;
  ltr: boolean;
}

export function BankDetailsModal({
  open,
  onOpenChange,
  contactId,
  fallbackContact,
  onEditContact,
}: BankDetailsModalProps) {
  const { t, i18n } = useTranslation();
  const isUrdu = i18n.language === 'ur';

  const [contact, setContact] = React.useState<Contact | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);
  const copiedTimerRef = React.useRef<number | null>(null);

  const clearCopiedTimer = React.useCallback(() => {
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => clearCopiedTimer, [clearCopiedTimer]);

  const fetchLatest = React.useCallback(async (targetId: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await erpService.listContacts();
      if (!res.ok) {
        setError(t(res.error.message));
        return;
      }
      const match = res.data.find((c) => c.id === targetId) ?? null;
      if (!match) {
        setContact(null);
        setError(t('contacts.notFound'));
        return;
      }
      setContact(match);
    } finally {
      setLoading(false);
    }
  }, [t]);

  React.useEffect(() => {
    if (!open || !contactId) {
      setContact(null);
      setError('');
      setCopiedKey(null);
      clearCopiedTimer();
      return;
    }
    void fetchLatest(contactId);
  }, [open, contactId, fetchLatest, clearCopiedTimer]);

  const activeName = contact
    ? isUrdu && contact.nameUr
      ? contact.nameUr
      : contact.name
    : fallbackContact
      ? isUrdu && fallbackContact.nameUr
        ? fallbackContact.nameUr
        : fallbackContact.name ?? ''
      : '';
  const activeCode = contact?.code ?? fallbackContact?.code ?? '';
  const activePhone = contact?.phone ?? fallbackContact?.phone ?? '';

  const fields: BankFieldItem[] = React.useMemo(() => {
    const accountName = contact?.accountName?.trim() ?? '';
    const accountTitle = contact?.accountTitle?.trim() ?? '';
    const ibanNumber = contact?.ibanNumber?.trim() ?? '';
    const accountNo = contact?.accountNo?.trim() ?? '';
    return [
      { key: 'accountName', label: t('contacts.bankAccountName'), value: accountName, ltr: false },
      { key: 'accountTitle', label: t('contacts.bankAccountTitle'), value: accountTitle, ltr: false },
      { key: 'ibanNumber', label: t('contacts.bankIban'), value: ibanNumber, ltr: true },
      { key: 'accountNo', label: t('contacts.bankAccountNo'), value: accountNo, ltr: true },
    ];
  }, [contact, t]);

  const hasAnyBankDetail = fields.some((f) => Boolean(f.value));

  const copyText = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedKey(key);
      clearCopiedTimer();
      copiedTimerRef.current = window.setTimeout(() => {
        setCopiedKey(null);
        copiedTimerRef.current = null;
      }, 1600);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  };

  const handleCopyAll = async () => {
    const lines = [
      activeName ? `${activeName}${activeCode ? ` (${activeCode})` : ''}` : '',
      ...fields.filter((f) => Boolean(f.value)).map((f) => `${f.label}: ${f.value}`),
    ].filter(Boolean);
    if (lines.length === 0) return;
    await copyText('all', lines.join('\n'));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(540px,95vw)]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Landmark className="h-4 w-4 text-brand" />
            <span>{t('contacts.bankDetailsTitle')}</span>
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-3.5">
          {/* Contact summary header */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[7px] border border-line bg-brand-tint px-3.5 py-2.5 text-[12.5px]">
            <div className="min-w-0">
              <div className="truncate text-[14px] font-semibold text-ink">
                {activeName || '—'}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-muted">
                {activeCode ? (
                  <span>
                    {t('contacts.code')}: <bdi className="num-ltr font-medium text-ink">{activeCode}</bdi>
                  </span>
                ) : null}
                {activePhone ? (
                  <span>
                    {t('contacts.phone')}: <bdi className="num-ltr font-medium text-ink">{activePhone}</bdi>
                  </span>
                ) : null}
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={loading || !contactId}
              onClick={() => contactId && void fetchLatest(contactId)}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t('contacts.refreshBankDetails')}</span>
            </Button>
          </div>

          {error ? (
            <div role="alert" className="rounded-[6px] border border-danger/30 bg-[#fef2f2] px-3 py-2 text-[12.5px] font-medium text-danger">
              {error}
            </div>
          ) : loading && !contact ? (
            <div className="py-6 text-center text-[13px] text-muted">{t('common.loading')}</div>
          ) : !hasAnyBankDetail ? (
            <div className="rounded-[7px] border border-dashed border-line bg-row-alt px-4 py-6 text-center text-[13px] text-muted">
              {t('contacts.noBankDetails')}
            </div>
          ) : (
            <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2" data-testid="bank-details-fields">
              {fields.map((field) => (
                <div
                  key={field.key}
                  className="flex items-start justify-between gap-2 rounded-[6px] border border-line bg-surface px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-medium text-muted">{field.label}</div>
                    <div className="mt-0.5 break-all text-[13px] font-semibold text-ink">
                      {field.value ? (
                        field.ltr ? (
                          <bdi dir="ltr" className="num-ltr">{field.value}</bdi>
                        ) : (
                          <bdi dir="auto">{field.value}</bdi>
                        )
                      ) : (
                        <span className="font-normal text-muted">—</span>
                      )}
                    </div>
                  </div>
                  {field.value ? (
                    <Button
                      type="button"
                      size="sm"
                      aria-label={`${t('contacts.copyField')} ${field.label}`}
                      title={copiedKey === field.key ? t('contacts.copied') : t('contacts.copyField')}
                      onClick={() => void copyText(field.key, field.value)}
                      className="h-7 min-h-[28px] shrink-0 px-2"
                    >
                      {copiedKey === field.key ? (
                        <Check className="h-3.5 w-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          {hasAnyBankDetail ? (
            <Button type="button" size="sm" onClick={() => void handleCopyAll()}>
              {copiedKey === 'all' ? (
                <Check className="h-3.5 w-3.5 text-emerald-700" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedKey === 'all' ? t('contacts.copied') : t('contacts.copyAllBank')}</span>
            </Button>
          ) : null}
          {onEditContact && contact ? (
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => {
                onOpenChange(false);
                onEditContact(contact);
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>{t('master.edit')}</span>
            </Button>
          ) : null}
          <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
            {t('common.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
