import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import {
  employeeUpsertSchema,
  formatMoney,
  type Employee,
  type EmployeeUpsertInput,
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
import { ImageUploadBox } from '@/components/common/ImageUploadBox';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function EmployeesPage() {
  const { t } = useTranslation();
  const showToast = useAppStore((s) => s.showToast);

  const [employees, setEmployees] = React.useState<Employee[]>([]);
  const [editing, setEditing] = React.useState<Employee | null>(null);
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'active' | 'all' | 'inactive'>('active');
  const [submitError, setSubmitError] = React.useState('');
  const [deleteTarget, setDeleteTarget] = React.useState<Employee | null>(null);
  const formRef = React.useRef<HTMLFormElement>(null);
  const saveButtonRef = React.useRef<HTMLButtonElement>(null);
  const { focusFirstField, handleFocusCapture, handleKeyDown } = useKeyboardFormNav({
    formRef,
    saveButtonRef,
    firstFieldSelector: '#emp-name',
  });

  const loadEmployees = React.useCallback(async () => {
    const res = await erpService.listEmployees();
    if (res.ok) {
      setEmployees(res.data);
    } else {
      showToast(t(res.error.message), 'error');
    }
  }, [showToast, t]);

  React.useEffect(() => {
    void loadEmployees();
  }, [loadEmployees]);

  const {
    register,
    watch,
    setValue,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<EmployeeUpsertInput>({
    resolver: zodResolver(employeeUpsertSchema),
    defaultValues: {
      name: '',
      designation: '',
      phone: '',
      email: '',
      address: '',
      salary: '0',
      pictureDataUrl: '',
    },
  });

  React.useEffect(() => {
    if (editing) {
      reset({
        id: editing.id,
        name: editing.name,
        designation: editing.designation,
        phone: editing.phone,
        email: editing.email,
        address: editing.address,
        salary: editing.salary,
        pictureDataUrl: editing.pictureDataUrl,
      });
    } else {
      reset({
        id: undefined,
        name: '',
        designation: '',
        phone: '',
        email: '',
        address: '',
        salary: '0',
        pictureDataUrl: '',
      });
    }
    focusFirstField();
  }, [editing, focusFirstField, reset]);

  const currentPicture = watch('pictureDataUrl');
  const previewCode = editing ? editing.code : `EMP-${String(employees.length + 1).padStart(3, '0')} (Auto)`;

  const onSubmit = async (values: EmployeeUpsertInput) => {
    setSubmitError('');
    const res = await erpService.upsertEmployee(values, { requestId: createRequestId() });
    if (!res.ok) {
      setSubmitError(t(res.error.message));
      return;
    }
    setEditing(null);
    reset({
      id: undefined,
      name: '',
      designation: '',
      phone: '',
      email: '',
      address: '',
      salary: '0',
      pictureDataUrl: '',
    });
    await loadEmployees();
    showToast(t('master.saved'), 'success');
    focusFirstField();
  };

  const handleToggleActive = async (row: Employee) => {
    const res = await erpService.setEmployeeActive(row.id, !row.active, {
      requestId: createRequestId(),
    });
    if (!res.ok) {
      showToast(t(res.error.message), 'error');
      return;
    }
    await loadEmployees();
    showToast(t(row.active ? 'master.deactivated' : 'master.activated'), 'success');
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    const res = await erpService.deleteEmployee(deleteTarget.id, {
      requestId: createRequestId(),
    });
    if (!res.ok) {
      showToast(t(res.error.message), 'error');
      return;
    }
    if (editing?.id === deleteTarget.id) setEditing(null);
    await loadEmployees();
    showToast(t('master.deleted'), 'success');
  };

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (statusFilter === 'active' && !e.active) return false;
      if (statusFilter === 'inactive' && e.active) return false;
      if (!q) return true;
      return [e.code, e.name, e.designation, e.phone, e.address, e.email]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [employees, search, statusFilter]);

  const columns: Array<DataTableColumn<Employee>> = [
    {
      key: 'code',
      header: t('contacts.code'),
      sortValue: (r) => r.code,
      render: (r) => <bdi className="num-ltr font-medium text-navy">{r.code}</bdi>,
    },
    {
      key: 'name',
      header: t('employees.name'),
      sortValue: (r) => r.name,
      render: (r) => <bdi dir="auto">{r.name}</bdi>,
    },
    {
      key: 'designation',
      header: t('employees.designation'),
      render: (r) => <bdi dir="auto">{r.designation || '—'}</bdi>,
    },
    {
      key: 'address',
      header: t('employees.address'),
      render: (r) => <bdi dir="auto">{r.address || '—'}</bdi>,
    },
    {
      key: 'phone',
      header: t('employees.phone'),
      render: (r) => <bdi className="num-ltr">{r.phone || '—'}</bdi>,
    },
    {
      key: 'email',
      header: t('employees.email'),
      render: (r) => <bdi dir="ltr">{r.email || '—'}</bdi>,
    },
    {
      key: 'salary',
      header: t('employees.salary'),
      align: 'end',
      sortValue: (r) => Number(r.salary),
      render: (r) => <span className="num-ltr">{formatMoney(r.salary)}</span>,
    },
    {
      key: 'picture',
      header: t('employees.picture'),
      render: (r) =>
        r.pictureDataUrl ? (
          <img
            src={r.pictureDataUrl}
            alt={r.name}
            className="erp-logo-unframed max-h-[34px] max-w-[38px]"
          />
        ) : (
          '—'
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
      key: 'actions',
      header: t('common.actions'),
      render: (r) => (
        <div className="flex flex-nowrap items-center gap-1.5">
          <Button size="sm" onClick={() => setEditing(r)}>
            {t('master.edit')}
          </Button>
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

  return (
    <div className="flex flex-col lg:h-full lg:min-h-0">
      <PageHeader compact title={t('routes.employees')} subtitle={t('navGroups.master')} />

      <Panel
        compact
        title={t('employees.profileTitle')}
        className="mb-2 shrink-0 lg:max-h-[45%] lg:overflow-y-auto"
        bodyClassName="p-2.5"
      >
        <form
          ref={formRef}
          onSubmit={handleSubmit(onSubmit)}
          onFocusCapture={handleFocusCapture}
          onKeyDown={handleKeyDown}
          className="w-full"
          noValidate
        >
          <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_152px]">
            <div className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2 lg:grid-cols-12">
              <FormField compact className="lg:col-span-3" label={t('master.codeAuto')} htmlFor="emp-code">
                <Input id="emp-code" className={COMPACT_INPUT_CLASS} value={previewCode} readOnly forceLtr />
              </FormField>

              <FormField
                compact
                className="lg:col-span-3"
                label={t('employees.name')}
                htmlFor="emp-name"
                required
                error={errors.name?.message ? t(errors.name.message) : undefined}
              >
                <Input id="emp-name" className={COMPACT_INPUT_CLASS} {...register('name')} />
              </FormField>

              <FormField
                compact
                className="lg:col-span-3"
                label={t('employees.designation')}
                htmlFor="emp-designation"
                error={errors.designation?.message ? t(errors.designation.message) : undefined}
              >
                <Input id="emp-designation" className={COMPACT_INPUT_CLASS} {...register('designation')} />
              </FormField>

              <FormField
                compact
                className="lg:col-span-3"
                label={t('employees.phone')}
                htmlFor="emp-phone"
                error={errors.phone?.message ? t(errors.phone.message) : undefined}
              >
                <Input id="emp-phone" type="tel" className={COMPACT_INPUT_CLASS} {...register('phone')} />
              </FormField>

              <FormField
                compact
                className="lg:col-span-3"
                label={t('employees.email')}
                htmlFor="emp-email"
                error={errors.email?.message ? t(errors.email.message) : undefined}
              >
                <Input id="emp-email" type="email" className={COMPACT_INPUT_CLASS} {...register('email')} />
              </FormField>

              <FormField
                compact
                className="sm:col-span-2 lg:col-span-6"
                label={t('employees.address')}
                htmlFor="emp-address"
                error={errors.address?.message ? t(errors.address.message) : undefined}
              >
                <Input id="emp-address" className={COMPACT_INPUT_CLASS} {...register('address')} />
              </FormField>

              <FormField
                compact
                className="lg:col-span-3"
                label={t('employees.salary')}
                htmlFor="emp-salary"
                error={errors.salary?.message ? t(errors.salary.message) : undefined}
              >
                <Input
                  id="emp-salary"
                  type="number"
                  min="0"
                  step="0.01"
                  className={COMPACT_INPUT_CLASS}
                  {...register('salary')}
                />
              </FormField>
            </div>

            <ImageUploadBox
              compact
              label={t('employees.picture')}
              value={currentPicture}
              onChange={(dataUrl) => setValue('pictureDataUrl', dataUrl, { shouldDirty: true })}
            />
          </div>

          {submitError ? (
            <div role="alert" className="mt-1 text-[12px] font-medium text-danger">
              {submitError}
            </div>
          ) : null}

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditing(null);
                  setSubmitError('');
                  reset({
                    id: undefined,
                    name: '',
                    designation: '',
                    phone: '',
                    email: '',
                    address: '',
                    salary: '0',
                    pictureDataUrl: '',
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
                  setEditing(null);
                  setSubmitError('');
                  focusFirstField();
                }}
              >
                {t('common.cancel')}
              </Button>
            </div>
            <p className="text-[11px] text-muted">{t('employees.note')}</p>
          </div>
        </form>
      </Panel>

      <Panel
        compact
        title={t('employees.directoryTitle')}
        className="mb-0 flex min-h-0 flex-1 flex-col"
        bodyClassName="flex min-h-0 flex-1 flex-col p-2.5"
      >
        <DataTable
          compact
          stickyHeader
          fillHeight
          columns={columns}
          rows={filtered}
          getRowKey={(r) => r.id}
          emptyText={t('common.noRecords')}
          paginationResetKey={`${search}|${statusFilter}`}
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
                <bdi className="num-ltr font-medium text-ink">{filtered.length}</bdi>
              </span>
            </div>
          }
        />
      </Panel>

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
    </div>
  );
}
