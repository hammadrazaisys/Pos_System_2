import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Landmark } from 'lucide-react';
import {
  contactUpsertSchema,
  formatPaisa,
  type Contact,
  type ContactBalancesReport,
  type ContactRoleView,
  type ContactUpsertInput,
} from '@shared/index';
import { erpService } from '@/services/erpService';
import { createRequestId } from '@/lib/utils';
import { useAppStore } from '@/store/useAppStore';
import {
  COMPACT_INPUT_CLASS,
  useKeyboardFormNav,
} from '@/hooks/useKeyboardFormNav';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { FormField } from '@/components/common/FormField';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { BankDetailsModal } from '@/features/master/BankDetailsModal';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export interface ContactsPageProps {
  roleView: ContactRoleView;
}

const TITLE_KEY_BY_VIEW: Record<ContactRoleView, string> = {
  customer: 'routes.customers',
  supplier: 'routes.suppliers',
  party: 'routes.parties',
};

const PROFILE_KEY_BY_VIEW: Record<ContactRoleView, string> = {
  customer: 'contacts.customerProfile',
  supplier: 'contacts.supplierProfile',
  party: 'contacts.partyProfile',
};

const LEDGER_PATH_BY_VIEW: Record<ContactRoleView, string> = {
  customer: '/reports/customer-ledger',
  supplier: '/reports/supplier-ledger',
  party: '/reports/party-ledger',
};

export function ContactsPage({ roleView }: ContactsPageProps) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const showToast = useAppStore((s) => s.showToast);
  const [contacts, setContacts] = React.useState<Contact[]>([]);
  const [balancesById, setBalancesById] = React.useState<Record<string, ContactBalancesReport['rows'][number]>>({});
  const [editingContact, setEditingContact] = React.useState<Contact | null>(null);
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'active' | 'all' | 'inactive'>('active');
  const [submitError, setSubmitError] = React.useState('');
  const [dualRolePrompt, setDualRolePrompt] = React.useState<{
    pendingValues: ContactUpsertInput;
    existing: Contact;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<Contact | null>(null);
  const [bankTarget, setBankTarget] = React.useState<Contact | null>(null);
  const formRef = React.useRef<HTMLFormElement>(null);
  const saveButtonRef = React.useRef<HTMLButtonElement>(null);
  const { focusFirstField, handleFocusCapture, handleKeyDown } = useKeyboardFormNav({
    formRef,
    saveButtonRef,
    firstFieldSelector: '#contact-name',
  });

  const isUrdu = i18n.language === 'ur';

  const loadContacts = React.useCallback(async () => {
    const [res, balRes] = await Promise.all([
      erpService.listContacts(roleView),
      erpService.getContactBalancesReport({
        roleScope: roleView === 'customer' ? 'client' : roleView,
      }),
    ]);
    if (res.ok) {
      setContacts(res.data);
    } else {
      showToast(t(res.error.message), 'error');
    }
    if (balRes.ok) {
      const map: Record<string, ContactBalancesReport['rows'][number]> = {};
      for (const row of balRes.data.rows) {
        map[row.contactId] = row;
      }
      setBalancesById(map);
    }
  }, [roleView, showToast, t]);

  React.useEffect(() => {
    setEditingContact(null);
    setSearch('');
    setSubmitError('');
    void loadContacts();
  }, [loadContacts]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ContactUpsertInput>({
    resolver: zodResolver(contactUpsertSchema),
    defaultValues: {
      roleView,
      name: '',
      nameUr: '',
      phone: '',
      address: '',
      email: '',
      accountName: '',
      accountTitle: '',
      ibanNumber: '',
      accountNo: '',
    },
  });

  React.useEffect(() => {
    if (editingContact) {
      reset({
        id: editingContact.id,
        roleView,
        name: editingContact.name,
        nameUr: editingContact.nameUr,
        phone: editingContact.phone,
        address: editingContact.address,
        email: editingContact.email,
        accountName: (editingContact as Contact & { accountName?: string }).accountName ?? '',
        accountTitle: (editingContact as Contact & { accountTitle?: string }).accountTitle ?? '',
        ibanNumber: (editingContact as Contact & { ibanNumber?: string }).ibanNumber ?? '',
        accountNo: (editingContact as Contact & { accountNo?: string }).accountNo ?? '',
      });
    } else {
      reset({
        id: undefined,
        roleView,
        name: '',
        nameUr: '',
        phone: '',
        address: '',
        email: '',
        accountName: '',
        accountTitle: '',
        ibanNumber: '',
        accountNo: '',
      });
    }
    focusFirstField();
  }, [editingContact, focusFirstField, reset, roleView]);

  const previewCode = React.useMemo(() => {
    if (editingContact) return editingContact.code;
    const maxNum = contacts.reduce((max, c) => {
      const m = /^C-(\d+)$/.exec(c.code);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    return `C-${String(maxNum + 1).padStart(3, '0')} (Auto)`;
  }, [contacts, editingContact]);

  const submitSave = async (values: ContactUpsertInput) => {
    setSubmitError('');
    const res = await erpService.upsertContact(values, { requestId: createRequestId() });
    if (!res.ok) {
      setSubmitError(t(res.error.message));
      return;
    }

    if (res.data.status === 'needs_dual_role_confirmation') {
      setDualRolePrompt({
        pendingValues: values,
        existing: res.data.existingContact,
      });
      return;
    }

    setEditingContact(null);
    reset({
      id: undefined,
      roleView,
      name: '',
      nameUr: '',
      phone: '',
      address: '',
      email: '',
      accountName: '',
      accountTitle: '',
      ibanNumber: '',
      accountNo: '',
    });
    await loadContacts();
    showToast(t('master.saved'), 'success');
    focusFirstField();
  };

  const confirmDualRoleUpgrade = async () => {
    if (!dualRolePrompt) return;
    await submitSave({ ...dualRolePrompt.pendingValues, confirmDualRole: true });
    setDualRolePrompt(null);
  };

  const handleToggleActive = async (row: Contact) => {
    const res = await erpService.setContactActive(row.id, !row.active, {
      requestId: createRequestId(),
    });
    if (!res.ok) {
      showToast(t(res.error.message), 'error');
      return;
    }
    await loadContacts();
    showToast(t(row.active ? 'master.deactivated' : 'master.activated'), 'success');
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    const res = await erpService.deleteContact(deleteTarget.id, {
      requestId: createRequestId(),
    });
    if (!res.ok) {
      showToast(t(res.error.message), 'error');
      return;
    }
    if (editingContact?.id === deleteTarget.id) {
      setEditingContact(null);
    }
    await loadContacts();
    showToast(t('master.deleted'), 'success');
  };

  const filteredContacts = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (statusFilter === 'active' && !c.active) return false;
      if (statusFilter === 'inactive' && c.active) return false;
      if (!q) return true;
      return [c.code, c.name, c.nameUr, c.phone, c.normalizedPhone, c.address, c.email]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [contacts, search, statusFilter]);

  const roleLabel = (c: Contact) => {
    if (c.isCustomer && c.isSupplier) return t('contacts.roleParty');
    if (c.isCustomer) return t('contacts.roleCustomer');
    return t('contacts.roleSupplier');
  };

  const columns: Array<DataTableColumn<Contact>> = [
    {
      key: 'code',
      header: t('contacts.code'),
      sortValue: (r) => r.code,
      render: (r) => <bdi className="num-ltr font-medium text-navy">{r.code}</bdi>,
    },
    {
      key: 'name',
      header: t('contacts.name'),
      sortValue: (r) => (isUrdu ? r.nameUr || r.name : r.name),
      render: (r) => {
        const display = isUrdu ? r.nameUr || r.name : r.name;
        return (
          <div className="min-w-0">
            <bdi dir="auto" className="font-medium text-ink">
              {display}
            </bdi>
            {r.nameUr && !isUrdu ? (
              <div className="text-[11px] text-muted">
                <bdi dir="rtl">{r.nameUr}</bdi>
              </div>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'address',
      header: t('contacts.address'),
      render: (r) => <bdi dir="auto">{r.address || '—'}</bdi>,
    },
    {
      key: 'phone',
      header: t('contacts.phone'),
      render: (r) => <bdi className="num-ltr">{r.phone || '—'}</bdi>,
    },
    {
      key: 'email',
      header: t('contacts.email'),
      render: (r) => <bdi dir="ltr">{r.email || '—'}</bdi>,
    },
    {
      key: 'role',
      header: t('contacts.role'),
      render: (r) => (
        <Badge variant={r.isCustomer && r.isSupplier ? 'default' : 'void'}>
          {roleLabel(r)}
        </Badge>
      ),
    },
    {
      key: 'status',
      header: t('master.status'),
      render: (r) => (
        <Badge variant={r.active ? 'paid' : 'void'}>
          {r.active ? t('master.active') : t('master.inactive')}
        </Badge>
      ),
    },
    {
      key: 'receivable',
      header: 'Receivable',
      render: (r) => {
        const bal = balancesById[r.id];
        return <bdi dir="ltr" className="num">{formatPaisa(bal?.receivablePaisa ?? 0)}</bdi>;
      },
    },
    {
      key: 'payable',
      header: 'Payable',
      render: (r) => {
        const bal = balancesById[r.id];
        return <bdi dir="ltr" className="num">{formatPaisa(bal?.payablePaisa ?? 0)}</bdi>;
      },
    },
    {
      key: 'outstanding',
      header: 'Outstanding',
      render: (r) => {
        const bal = balancesById[r.id];
        const net = (bal?.receivablePaisa ?? 0) - (bal?.payablePaisa ?? 0);
        const label = net > 0 ? 'Receivable' : net < 0 ? 'Payable' : 'Balanced';
        return (
          <span className={net > 0 ? 'font-semibold text-emerald-700' : net < 0 ? 'font-semibold text-danger' : 'text-muted'}>
            <bdi dir="ltr" className="num">{formatPaisa(Math.abs(net))}</bdi>{' '}
            <span className="text-[11px] font-normal">{label}</span>
          </span>
        );
      },
    },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (r) => (
        <div className="flex flex-nowrap items-center gap-1">
          <Button size="sm" onClick={() => setEditingContact(r)}>
            {t('master.edit')}
          </Button>
          <Button
            size="sm"
            onClick={() => navigate(`${LEDGER_PATH_BY_VIEW[roleView]}?contactId=${encodeURIComponent(r.id)}`)}
          >
            {t('master.ledger')}
          </Button>
          {roleView === 'supplier' || roleView === 'party' ? (
            <Button
              size="sm"
              aria-label={`${t('contacts.bankDetailsTitle')} ${r.code}`}
              title={t('contacts.bankDetailsTitle')}
              onClick={() => setBankTarget(r)}
              className="px-1.5"
            >
              <Landmark className="h-3.5 w-3.5" />
            </Button>
          ) : null}
          <Button size="sm" onClick={() => void handleToggleActive(r)}>
            {r.active ? t('master.deactivate') : t('master.activate')}
          </Button>
          {!r.hasActivity ? (
            <Button size="sm" variant="danger" onClick={() => setDeleteTarget(r)}>
              {t('master.delete')}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const isExtendedContact = roleView === 'supplier' || roleView === 'party';

  return (
    <div className="flex flex-col lg:h-full lg:min-h-0">
      <PageHeader compact title={t(TITLE_KEY_BY_VIEW[roleView])} subtitle={t('navGroups.master')} />

      <Panel
        compact
        title={t(PROFILE_KEY_BY_VIEW[roleView])}
        className="mb-2 shrink-0 lg:max-h-[45%] lg:overflow-y-auto"
        bodyClassName="p-2.5"
      >
        <form
          ref={formRef}
          onSubmit={handleSubmit(submitSave)}
          onFocusCapture={handleFocusCapture}
          onKeyDown={handleKeyDown}
          className="w-full"
          noValidate
        >
          <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-12">
            <FormField compact className="lg:col-span-2" label={t('contacts.code')} htmlFor="contact-code">
              <Input id="contact-code" className={COMPACT_INPUT_CLASS} value={previewCode} readOnly forceLtr />
            </FormField>

            <FormField
              compact
              className="lg:col-span-3"
              label={t('contacts.name')}
              htmlFor="contact-name"
              required
              error={errors.name?.message ? t(errors.name.message) : undefined}
            >
              <Input id="contact-name" className={COMPACT_INPUT_CLASS} {...register('name')} />
            </FormField>

            <FormField
              compact
              className="lg:col-span-2"
              label={t('contacts.nameUr')}
              htmlFor="contact-name-ur"
              error={errors.nameUr?.message ? t(errors.nameUr.message) : undefined}
            >
              <Input id="contact-name-ur" className={COMPACT_INPUT_CLASS} dir="rtl" {...register('nameUr')} />
            </FormField>

            <FormField
              compact
              className="lg:col-span-2"
              label={t('contacts.phone')}
              htmlFor="contact-phone"
              error={errors.phone?.message ? t(errors.phone.message) : undefined}
            >
              <Input
                id="contact-phone"
                type="tel"
                className={COMPACT_INPUT_CLASS}
                placeholder="0300 0000000"
                {...register('phone')}
              />
            </FormField>

            <FormField
              compact
              className="sm:col-span-2 lg:col-span-3"
              label={t('contacts.address')}
              htmlFor="contact-address"
              error={errors.address?.message ? t(errors.address.message) : undefined}
            >
              <Input id="contact-address" className={COMPACT_INPUT_CLASS} {...register('address')} />
            </FormField>

            <FormField
              compact
              className={isExtendedContact ? 'lg:col-span-2' : 'sm:col-span-2 lg:col-span-4'}
              label={t('contacts.email')}
              htmlFor="contact-email"
              error={errors.email?.message ? t(errors.email.message) : undefined}
            >
              <Input id="contact-email" type="email" className={COMPACT_INPUT_CLASS} {...register('email')} />
            </FormField>

            {isExtendedContact ? (
              <>
                <FormField compact className="lg:col-span-2" label="Account Name" htmlFor="contact-account-name">
                  <Input id="contact-account-name" className={COMPACT_INPUT_CLASS} placeholder="e.g. Meezan Bank" {...register('accountName')} />
                </FormField>
                <FormField compact className="lg:col-span-2" label="Account Title" htmlFor="contact-account-title">
                  <Input id="contact-account-title" className={COMPACT_INPUT_CLASS} placeholder="e.g. Ahmed Traders" {...register('accountTitle')} />
                </FormField>
                <FormField compact className="lg:col-span-3" label="IBAN Number" htmlFor="contact-iban-number">
                  <Input id="contact-iban-number" className={COMPACT_INPUT_CLASS} forceLtr placeholder="e.g. PK36MEZN0002..." {...register('ibanNumber')} />
                </FormField>
                <FormField compact className="lg:col-span-3" label="Account No" htmlFor="contact-account-no">
                  <Input id="contact-account-no" className={COMPACT_INPUT_CLASS} forceLtr placeholder="e.g. 0201010456789" {...register('accountNo')} />
                </FormField>
              </>
            ) : (
              <div className="flex flex-wrap items-end gap-3 sm:col-span-2 lg:col-span-8">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setEditingContact(null);
                    setSubmitError('');
                    reset({
                      id: undefined,
                      roleView,
                      name: '',
                      nameUr: '',
                      phone: '',
                      address: '',
                      email: '',
                      accountName: '',
                      accountTitle: '',
                      ibanNumber: '',
                      accountNo: '',
                    });
                    focusFirstField();
                  }}
                >
                  {t('master.addNew')}
                </Button>
                <Button ref={saveButtonRef} type="submit" size="sm" variant="primary" disabled={isSubmitting}>
                  {t('common.save')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setEditingContact(null);
                    setSubmitError('');
                    focusFirstField();
                  }}
                >
                  {t('common.cancel')}
                </Button>
              </div>
            )}
          </div>

          {submitError ? (
            <div role="alert" className="mt-1.5 text-[12px] font-medium text-danger">
              {submitError}
            </div>
          ) : null}

          {isExtendedContact ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditingContact(null);
                  setSubmitError('');
                  reset({
                    id: undefined,
                    roleView,
                    name: '',
                    nameUr: '',
                    phone: '',
                    address: '',
                    email: '',
                    accountName: '',
                    accountTitle: '',
                    ibanNumber: '',
                    accountNo: '',
                  });
                  focusFirstField();
                }}
              >
                {t('master.addNew')}
              </Button>
              <Button ref={saveButtonRef} type="submit" size="sm" variant="primary" disabled={isSubmitting}>
                {t('common.save')}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditingContact(null);
                  setSubmitError('');
                  focusFirstField();
                }}
              >
                {t('common.cancel')}
              </Button>
            </div>
          ) : null}
        </form>
      </Panel>

      <Panel
        compact
        title={t(TITLE_KEY_BY_VIEW[roleView])}
        className="mb-0 flex min-h-0 flex-1 flex-col"
        bodyClassName="flex min-h-0 flex-1 flex-col p-2.5"
      >
        <DataTable
          compact
          stickyHeader
          fillHeight
          columns={columns}
          rows={filteredContacts}
          getRowKey={(r) => r.id}
          emptyText={t('common.noRecords')}
          paginationResetKey={`${roleView}|${search}|${statusFilter}`}
          toolbar={
            <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2">
              <div className="flex w-full min-w-[200px] items-center gap-1.5 sm:w-[270px]">
                <label className="shrink-0 text-[11.5px] font-medium text-muted">
                  {t('common.search')}
                </label>
                <Input
                  className={COMPACT_INPUT_CLASS}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('common.searchPlaceholder')}
                />
              </div>
              <div className="flex items-center gap-1.5">
                <label className="shrink-0 text-[11.5px] font-medium text-muted">
                  {t('master.status')}
                </label>
                <Select
                  className={`${COMPACT_INPUT_CLASS} min-w-[130px]`}
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'active' | 'all' | 'inactive')
                  }
                >
                  <option value="active">{t('master.active')}</option>
                  <option value="all">{t('master.allStatuses')}</option>
                  <option value="inactive">{t('master.inactive')}</option>
                </Select>
              </div>
              <span className="ms-auto text-[11.5px] text-muted">
                <bdi className="num-ltr font-medium text-ink">{filteredContacts.length}</bdi>
              </span>
            </div>
          }
        />
      </Panel>

      <ConfirmDialog
        open={Boolean(dualRolePrompt)}
        onOpenChange={(open) => {
          if (!open) setDualRolePrompt(null);
        }}
        title={t('contacts.dualRoleTitle')}
        description={
          dualRolePrompt
            ? t('contacts.dualRoleConfirm', { name: dualRolePrompt.existing.name })
            : ''
        }
        confirmLabel={t('contacts.dualRoleButton')}
        cancelLabel={t('common.cancel')}
        onConfirm={confirmDualRoleUpgrade}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={t('master.confirmDeleteTitle')}
        description={t('master.confirmDeleteDesc')}
        confirmLabel={t('master.delete')}
        cancelLabel={t('common.cancel')}
        variant="danger"
        onConfirm={handleDeleteConfirm}
      />

      <BankDetailsModal
        open={Boolean(bankTarget)}
        onOpenChange={(open) => {
          if (!open) setBankTarget(null);
        }}
        contactId={bankTarget?.id ?? null}
        fallbackContact={bankTarget}
        onEditContact={(freshContact) => setEditingContact(freshContact)}
      />
    </div>
  );
}
