import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { KeyRound, ShieldCheck, UserPlus } from 'lucide-react';
import type { DemoUser, Employee } from '@shared/index';
import { erpService } from '@/services/erpService';
import { createRequestId } from '@/lib/utils';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { FormField } from '@/components/common/FormField';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PaginationBar, useClientPagination } from '@/components/common/PaginationBar';
import { COMPACT_INPUT_CLASS, COMPACT_SELECT_CLASS } from '@/hooks/useKeyboardFormNav';

export function UsersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const showToast = useAppStore((s) => s.showToast);

  const [users, setUsers] = React.useState<DemoUser[]>([]);
  const usersPagination = useClientPagination(users, 'users');
  const [employees, setEmployees] = React.useState<Employee[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [editId, setEditId] = React.useState<string>('');
  const [displayName, setDisplayName] = React.useState('');
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [linkedEmployeeId, setLinkedEmployeeId] = React.useState('');
  const [active, setActive] = React.useState(true);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [recentlyCreatedUser, setRecentlyCreatedUser] = React.useState<DemoUser | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newOwnPassword, setNewOwnPassword] = React.useState('');
  const [confirmOwnPassword, setConfirmOwnPassword] = React.useState('');
  const [ownPassError, setOwnPassError] = React.useState<string | null>(null);
  const [changingOwnPass, setChangingOwnPass] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, eRes] = await Promise.all([erpService.listUsers(), erpService.listEmployees()]);
      if (uRes.ok) setUsers(uRes.data);
      if (eRes.ok) setEmployees(eRes.data);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  function resetForm() {
    setEditId('');
    setDisplayName('');
    setUsername('');
    setPassword('');
    setConfirmPassword('');
    setLinkedEmployeeId('');
    setActive(true);
    setFormError(null);
  }

  function startEdit(user: DemoUser) {
    if (user.isProtectedOwner) return;
    setRecentlyCreatedUser(null);
    setEditId(user.id);
    setDisplayName(user.displayName);
    setUsername(user.username);
    setPassword('');
    setConfirmPassword('');
    setLinkedEmployeeId(user.linkedEmployeeId ?? '');
    setActive(user.active);
    setFormError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setRecentlyCreatedUser(null);
    setSaving(true);
    try {
      const isCreate = !editId;
      const res = await erpService.upsertUser(
        {
          id: editId || undefined,
          displayName: displayName.trim(),
          username: username.trim().toLowerCase(),
          password,
          confirmPassword,
          active,
          linkedEmployeeId,
        },
        { requestId: createRequestId() },
      );
      if (!res.ok) {
        setFormError(t(res.error.message, res.error.message));
        return;
      }
      showToast(t('common.savedSuccess'), 'success');
      if (isCreate) {
        setRecentlyCreatedUser(res.data);
      }
      resetForm();
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleChangeOwnPassword(e: React.FormEvent) {
    e.preventDefault();
    setOwnPassError(null);
    setChangingOwnPass(true);
    try {
      const res = await erpService.changePassword(
        {
          currentPassword,
          newPassword: newOwnPassword,
          confirmPassword: confirmOwnPassword,
        },
        { requestId: createRequestId() },
      );
      if (!res.ok) {
        setOwnPassError(t(res.error.message, res.error.message));
        return;
      }
      setCurrentPassword('');
      setNewOwnPassword('');
      setConfirmOwnPassword('');
      showToast(t('utilities.passwordChangedSuccess'), 'success');
    } finally {
      setChangingOwnPass(false);
    }
  }

  return (
    <div className="flex flex-col lg:h-full lg:min-h-0">
      <PageHeader compact title={t('routes.users')} subtitle={t('utilities.usersSubtitle')} />

      <div className="mb-2 grid shrink-0 gap-3 lg:grid-cols-[1fr_1.65fr]">
        <Panel compact title={t('utilities.changeMyPassword')} className="mb-0 shrink-0">
          <form onSubmit={handleChangeOwnPassword} className="space-y-2">
            <div className="rounded-[5px] border border-brand-border bg-brand-tint px-2.5 py-1.5 text-[11px] leading-snug text-table-head-text">
              {t('utilities.changeOwnPasswordBanner')}
            </div>

            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <FormField compact label={t('utilities.currentPassword')} htmlFor="own-cur-pass" required className="sm:col-span-2 lg:col-span-1 xl:col-span-2">
                <Input
                  id="own-cur-pass"
                  type="password"
                  autoComplete="current-password"
                  className={COMPACT_INPUT_CLASS}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </FormField>

              <FormField compact label={t('utilities.newPassword')} htmlFor="own-new-pass" required>
                <Input
                  id="own-new-pass"
                  type="password"
                  autoComplete="new-password"
                  className={COMPACT_INPUT_CLASS}
                  value={newOwnPassword}
                  placeholder={t('utilities.passwordMinHint')}
                  onChange={(e) => setNewOwnPassword(e.target.value)}
                  required
                />
              </FormField>

              <FormField compact label={t('utilities.confirmNewPassword')} htmlFor="own-confirm-pass" required>
                <Input
                  id="own-confirm-pass"
                  type="password"
                  autoComplete="new-password"
                  className={COMPACT_INPUT_CLASS}
                  value={confirmOwnPassword}
                  onChange={(e) => setConfirmOwnPassword(e.target.value)}
                  required
                />
              </FormField>
            </div>

            {ownPassError ? (
              <div role="alert" className="text-[12px] font-medium text-danger">
                {ownPassError}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" size="sm" variant="primary" disabled={changingOwnPass}>
                <KeyRound className="h-3.5 w-3.5" />
                <span>{t('utilities.changePasswordBtn')}</span>
              </Button>
            </div>
          </form>
        </Panel>

        <Panel compact title={editId ? t('utilities.editUser') : t('utilities.createNewUser')} className="mb-0 shrink-0">
          <form onSubmit={handleSubmit} className="space-y-2">
            <div className="rounded-[5px] border border-brand-border bg-brand-tint px-2.5 py-1.5 text-[11px] leading-snug text-table-head-text">
              {t('utilities.demoUsersBanner')}
            </div>

            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2 md:grid-cols-3">
              <FormField compact label={t('utilities.userDisplayName')} htmlFor="usr-name" required>
                <Input
                  id="usr-name"
                  className={COMPACT_INPUT_CLASS}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </FormField>

              <FormField compact label={t('login.username')} htmlFor="usr-username" required>
                <Input
                  id="usr-username"
                  className={COMPACT_INPUT_CLASS}
                  value={username}
                  data-ltr="true"
                  onChange={(e) => setUsername(e.target.value)}
                  required
                />
              </FormField>

              <FormField compact label={t('utilities.linkedStaff')} htmlFor="usr-staff">
                <Select
                  id="usr-staff"
                  className={COMPACT_SELECT_CLASS}
                  value={linkedEmployeeId}
                  onChange={(e) => setLinkedEmployeeId(e.target.value)}
                >
                  <option value="">{t('utilities.noLinkedStaff')}</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {`${emp.code} · ${emp.name}`}
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField compact label={t('login.password')} htmlFor="usr-pass" required={!editId}>
                <Input
                  id="usr-pass"
                  type="password"
                  autoComplete="new-password"
                  className={COMPACT_INPUT_CLASS}
                  value={password}
                  placeholder={
                    editId ? t('utilities.passwordLeaveBlank') : t('utilities.passwordMinHint')
                  }
                  onChange={(e) => setPassword(e.target.value)}
                  required={!editId}
                />
              </FormField>

              <FormField compact label={t('utilities.confirmPassword')} htmlFor="usr-pass-confirm" required={!editId || Boolean(password)}>
                <Input
                  id="usr-pass-confirm"
                  type="password"
                  autoComplete="new-password"
                  className={COMPACT_INPUT_CLASS}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required={!editId || Boolean(password)}
                />
              </FormField>

              <FormField compact label={t('purchase.status')} htmlFor="usr-active">
                <Select
                  id="usr-active"
                  className={COMPACT_SELECT_CLASS}
                  value={active ? 'yes' : 'no'}
                  onChange={(e) => setActive(e.target.value === 'yes')}
                >
                  <option value="yes">{t('common.active')}</option>
                  <option value="no">{t('utilities.inactive')}</option>
                </Select>
              </FormField>
            </div>

            {formError ? (
              <div role="alert" className="text-[12px] font-medium text-danger">
                {formError}
              </div>
            ) : null}

            {recentlyCreatedUser ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#bbf7d0] bg-[#f0fdf4] px-2.5 py-1.5 text-[11.5px] text-[#166534]"
              >
                <span>
                  {t('utilities.userCreatedNoPrivileges', {
                    name: `${recentlyCreatedUser.displayName} (@${recentlyCreatedUser.username})`,
                  })}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() =>
                    navigate(`/utilities/privileges?userId=${encodeURIComponent(recentlyCreatedUser.id)}`)
                  }
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>{t('utilities.assignPrivilegesNow')}</span>
                </Button>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" onClick={resetForm}>
                <UserPlus className="h-3.5 w-3.5" />
                <span>{t('master.addNew')}</span>
              </Button>
              <Button type="submit" size="sm" variant="primary" disabled={saving}>
                {t('common.save')}
              </Button>
            </div>
          </form>
        </Panel>
      </div>

      <Panel
        compact
        title={t('utilities.usersList')}
        actions={<span className="num text-[11px] font-medium text-muted">{users.length}</span>}
        className="mb-0 flex min-h-0 flex-1 flex-col"
        bodyClassName="flex min-h-0 flex-1 flex-col p-2.5"
      >
        {loading ? (
          <div className="py-6 text-center text-[12.5px] text-muted">{t('common.loading')}</div>
        ) : (
          <div className="erp-table-scroll thin-scroll rounded-[6px] border border-line">
            <table className="w-full border-collapse text-[12px]">
              <thead>
                <tr className="bg-table-head text-table-head-text">
                  <th className="whitespace-nowrap px-2.5 text-start font-semibold">{t('utilities.userDisplayName')}</th>
                  <th className="whitespace-nowrap px-2.5 text-start font-semibold">{t('login.username')}</th>
                  <th className="whitespace-nowrap px-2.5 text-start font-semibold">{t('utilities.linkedStaff')}</th>
                  <th className="whitespace-nowrap px-2.5 text-start font-semibold">{t('purchase.status')}</th>
                  <th className="num whitespace-nowrap px-2.5 text-end font-semibold">{t('utilities.pageAccess')}</th>
                  <th className="whitespace-nowrap px-2.5 text-center font-semibold">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {usersPagination.pageRows.map((u) => {
                  const staff = u.linkedEmployeeId
                    ? employees.find((e) => e.id === u.linkedEmployeeId)
                    : undefined;
                  return (
                    <tr key={u.id} className="border-t border-line-soft even:bg-row-alt">
                      <td className="px-2.5 font-medium text-navy">{u.displayName}</td>
                      <td className="px-2.5"><bdi dir="ltr">{u.username}</bdi></td>
                      <td className="px-2.5 text-muted">{staff ? `${staff.code} · ${staff.name}` : '—'}</td>
                      <td className="px-2.5">
                        <Badge variant={u.active ? 'paid' : 'void'}>
                          {u.active ? t('common.active') : t('utilities.inactive')}
                        </Badge>
                      </td>
                      <td className="num px-2.5 text-end">
                        {u.isProtectedOwner ? (
                          t('utilities.allPages')
                        ) : (
                          <bdi dir="ltr">{u.privileges.length}</bdi>
                        )}
                      </td>
                      <td className="px-2.5 text-center">
                        {u.isProtectedOwner ? (
                          <Badge variant="due">
                            <ShieldCheck className="h-3 w-3" />
                            <span>{t('utilities.protectedAdmin')}</span>
                          </Badge>
                        ) : (
                          <div className="inline-flex items-center justify-center gap-1.5">
                            <Button type="button" size="sm" onClick={() => startEdit(u)}>
                              {t('utilities.editBtn')}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() =>
                                navigate(`/utilities/privileges?userId=${encodeURIComponent(u.id)}`)
                              }
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              <span>{t('utilities.assignPrivilegesBtn')}</span>
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loading ? (
          <PaginationBar
            page={usersPagination.page}
            pageSize={usersPagination.pageSize}
            totalCount={users.length}
            onPageChange={usersPagination.setPage}
          />
        ) : null}
      </Panel>
    </div>
  );
}
