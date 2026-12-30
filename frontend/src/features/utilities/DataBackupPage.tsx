import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Download, FolderOpen, RefreshCw, RotateCcw, Upload } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { BackupRestoreSource, DemoBackupMeta } from '@shared/index';
import { erpService } from '@/services/erpService';
import { base64ToBlob, blobToBase64, getElectronDesktop } from '@/lib/desktopBridge';
import { createRequestId } from '@/lib/utils';
import { formatLocalDateTime, resolveTimezone } from '@/lib/date';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PaginationBar, useClientPagination } from '@/components/common/PaginationBar';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface DirectoryHandleLike {
  name: string;
  queryPermission: (opts: { mode: 'readwrite' }) => Promise<string>;
  getFileHandle: (
    name: string,
    opts: { create: boolean },
  ) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

function triggerFileDownload(fileName: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export function DataBackupPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const settings = useAppStore((s) => s.settings);
  const storageBackend = useAppStore((s) => s.storageBackend);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const endSession = useAppStore((s) => s.endSession);
  const showToast = useAppStore((s) => s.showToast);
  const tz = resolveTimezone(settings?.timezone);

  const [history, setHistory] = React.useState<DemoBackupMeta[]>([]);
  const historyPagination = useClientPagination(history, 'backups');
  const [autoBackupEnabled, setAutoBackupEnabled] = React.useState(true);
  const [lastSavedAt, setLastSavedAt] = React.useState('');
  const [storagePaths, setStoragePaths] = React.useState<{ db: string; backups: string }>({
    db: '',
    backups: '',
  });
  const [folderHandle, setFolderHandle] = React.useState<DirectoryHandleLike | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [destStatus, setDestStatus] = React.useState<{
    configuredPath: string | null;
    available: boolean;
    writable: boolean;
    reason?: string;
  } | null>(null);
  const [statusNotice, setStatusNotice] = React.useState<{
    tone: 'success' | 'warning';
    text: string;
  } | null>(null);
  const [pendingRestore, setPendingRestore] = React.useState<{
    label: string;
    source: BackupRestoreSource;
    metaType?: string;
    metaDay?: string;
    metaAt?: string;
    validating: boolean;
    verifiedDay?: string;
    validationError?: string;
  } | null>(null);
  const validateSeqRef = React.useRef(0);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const openRestorePreview = React.useCallback(
    (label: string, source: BackupRestoreSource, meta?: DemoBackupMeta) => {
      const seq = validateSeqRef.current + 1;
      validateSeqRef.current = seq;
      const canValidate = typeof erpService.validateRestoreBackup === 'function';
      setErrorMsg(null);
      setPendingRestore({
        label,
        source,
        metaType: meta?.type,
        metaDay: meta?.day,
        metaAt: meta?.at,
        validating: canValidate,
      });
      if (!canValidate) return;
      void erpService.validateRestoreBackup!(source).then((res) => {
        if (validateSeqRef.current !== seq) return;
        setPendingRestore((prev) => {
          if (!prev) return prev;
          if (!res.ok) {
            return {
              ...prev,
              validating: false,
              validationError: t(res.error.message, res.error.message),
            };
          }
          return {
            ...prev,
            validating: false,
            verifiedDay: res.data.inspection.businessDate,
          };
        });
      });
    },
    [t],
  );

  const loadData = React.useCallback(async () => {
    const [histRes, prefRes] = await Promise.all([
      erpService.listBackupHistory(),
      erpService.getBackupPreferences(),
    ]);
    if (histRes.ok) setHistory(histRes.data);
    else setErrorMsg(t(histRes.error.message, histRes.error.message));
    if (prefRes.ok) {
      setAutoBackupEnabled(prefRes.data.autoBackupEnabled);
      setLastSavedAt(prefRes.data.lastSavedAt);
      setStoragePaths({
        db: prefRes.data.databasePath ?? '',
        backups: prefRes.data.backupDirectory ?? '',
      });
    } else {
      setErrorMsg(t(prefRes.error.message, prefRes.error.message));
    }
    const desktop = getElectronDesktop();
    if (desktop) {
      try {
        const dest = await desktop.getBackupDestination();
        setDestStatus(dest);
      } catch {
        // Ignore if desktop bridge is unavailable
      }
    }
  }, [t]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleChooseFolder() {
    setErrorMsg(null);
    const desktop = getElectronDesktop();
    if (desktop) {
      try {
        const res = await desktop.browseBackupDestination();
        if (!res.canceled) {
          setDestStatus({
            configuredPath: res.configuredPath,
            available: res.available,
            writable: res.writable,
            reason: res.reason,
          });
          if (res.configuredPath) {
            showToast(t('utilities.folderSelected', { name: res.configuredPath }), res.writable ? 'success' : 'error');
          }
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : t('utilities.backupDownloadFailed'));
      }
      return;
    }
    const picker = (window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: 'readwrite' }) => Promise<DirectoryHandleLike>;
    }).showDirectoryPicker;
    if (typeof picker !== 'function') {
      showToast(t('utilities.folderPickerUnsupported'), 'info');
      return;
    }
    try {
      const dir = await picker({ mode: 'readwrite' });
      setFolderHandle(dir);
      showToast(t('utilities.folderSelected', { name: dir.name }), 'success');
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        setErrorMsg(err.message);
      }
    }
  }

  async function handleBackupNow() {
    setBusy(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await erpService.createBackupSnapshot('Manual', { requestId: createRequestId() });
      if (!res.ok) {
        setErrorMsg(t(res.error.message, res.error.message));
        return;
      }

      const created = res.data.meta;
      if (!created) {
        setErrorMsg(t('utilities.backupDownloadFailed'));
        return;
      }

      const desktop = getElectronDesktop();
      if (desktop) {
        const ext = created.externalCopy;
        if (ext?.status === 'SUCCESS') {
          const msg = t('utilities.backupInternalAndExternalSuccess', {
            path: ext.filePath ?? ext.destinationDir ?? '',
          });
          setStatusNotice({ tone: 'success', text: msg });
          showToast(msg, 'success');
        } else if (ext?.status === 'FAILED') {
          const msg = t('utilities.backupInternalOnlyExternalFailed', {
            reason: ext.error ?? t('utilities.destinationUnavailable'),
          });
          setStatusNotice({ tone: 'warning', text: msg });
          showToast(msg, 'error');
        } else {
          const msg = t('utilities.backupInternalOnlyNoExternal');
          setStatusNotice({ tone: 'success', text: msg });
          showToast(msg, 'success');
        }
        try {
          setDestStatus(await desktop.getBackupDestination());
        } catch {
          // Ignore refresh failure
        }
        await loadData();
        return;
      }

      // Browser fallback: download a copy
      const file = await erpService.downloadBackupFile(created.id);
      if (!file.ok) {
        await loadData();
        setErrorMsg(t(file.error.message, file.error.message));
        return;
      }
      const fileName = file.data.fileName || created.fileName;

      let savedToFolder = false;
      if (folderHandle) {
        try {
          const perm = await folderHandle.queryPermission({ mode: 'readwrite' });
          if (perm === 'granted') {
            const fh = await folderHandle.getFileHandle(fileName, { create: true });
            const writable = await fh.createWritable();
            await writable.write(file.data.blob);
            await writable.close();
            savedToFolder = true;
          }
        } catch {
          setFolderHandle(null);
        }
      }

      if (!savedToFolder) {
        triggerFileDownload(fileName, file.data.blob);
      }

      showToast(
        savedToFolder ? t('utilities.backupSavedToFolder') : t('utilities.backupCreatedDownload'),
        'success',
      );
      await loadData();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleAuto(checked: boolean) {
    const res = await erpService.setAutoBackupEnabled(checked);
    if (res.ok) {
      setAutoBackupEnabled(res.data.autoBackupEnabled);
      await loadData();
    } else {
      setErrorMsg(t(res.error.message, res.error.message));
    }
  }

  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    openRestorePreview(file.name, { kind: 'file', fileName: file.name, blob: file });
  }

  function handleRestorePreviousSafety() {
    const target = history.find((b) => b.status !== 'FAILED' && b.type === 'Before Restore');
    if (!target) {
      setErrorMsg(t('utilities.noSafetyCopyToRestore'));
      return;
    }
    openRestorePreview(target.fileName, { kind: 'history', backupId: target.id }, target);
  }

  function handleRestoreArchived(meta: DemoBackupMeta) {
    openRestorePreview(meta.fileName, { kind: 'history', backupId: meta.id }, meta);
  }

  async function handleDownloadArchived(meta: DemoBackupMeta) {
    setErrorMsg(null);
    const res = await erpService.downloadBackupFile(meta.id);
    if (!res.ok) {
      setErrorMsg(t(res.error.message, res.error.message));
      return;
    }
    const fileName = res.data.fileName || meta.fileName;
    const desktop = getElectronDesktop();
    if (desktop) {
      const base64Data = await blobToBase64(res.data.blob);
      await desktop.saveBackupCopy({ defaultFileName: fileName, base64Data });
      return;
    }
    triggerFileDownload(fileName, res.data.blob);
  }

  async function confirmRestore() {
    if (!pendingRestore) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await erpService.restoreBackup(pendingRestore.source, {
        requestId: createRequestId(),
      });
      if (!res.ok) {
        setErrorMsg(t(res.error.message, res.error.message));
        setPendingRestore(null);
        return;
      }
      setPendingRestore(null);
      if (res.data.requiresReauth) {
        // The restored database has its own users and every session was revoked.
        endSession('utilities.restoreSuccessSignIn');
        await bootstrap();
        navigate('/login', { replace: true });
        return;
      }
      await bootstrap();
      await loadData();
      showToast(t('utilities.restoreSuccess'), 'success');
    } finally {
      setBusy(false);
    }
  }

  const lastBackup = history.find((b) => b.status !== 'FAILED') ?? null;
  const lastSafetyBackup =
    history.find((b) => b.status !== 'FAILED' && b.type === 'Before Restore') ?? null;

  return (
    <div className="flex flex-col lg:h-full lg:min-h-0">
      <PageHeader compact title={t('routes.backup')} subtitle={t('routeSummaries.backup')} />

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[1fr_1.15fr]">
        <div className="flex min-h-0 flex-col gap-2">
          <Panel compact title={t('utilities.databaseBackupRestore')} className="mb-0 shrink-0">
            <div className="space-y-2.5">
              <div className="grid gap-3 rounded-[6px] border border-line bg-brand-tint p-2.5 text-[12px] md:grid-cols-2">
                <div>
                  <div className="text-[10.5px] text-muted">{t('utilities.liveStorageDemo')}</div>
                  <div className="font-semibold text-navy">
                    {storageBackend === 'sqlite'
                      ? t('utilities.localSqliteDatabase')
                      : storageBackend === 'indexeddb'
                        ? t('utilities.localBrowserIndexedDb')
                        : t('utilities.memoryFallbackStorage')}
                  </div>
                  <div className="text-[11px] text-muted">
                    {t('utilities.lastSaved')}:{' '}
                    <bdi dir="ltr">
                      {lastSavedAt ? formatLocalDateTime(tz, new Date(lastSavedAt)) : '—'}
                    </bdi>
                  </div>
                </div>

                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10.5px] text-muted">{t('utilities.backupFolderDemo')}</div>
                    <div className="flex flex-wrap items-center gap-1.5 font-semibold text-navy">
                      <span className="truncate">
                        {destStatus
                          ? destStatus.configuredPath ?? t('utilities.noExternalDestination')
                          : folderHandle?.name ?? t('utilities.browserArchiveDownloads')}
                      </span>
                      {destStatus ? (
                        <Badge variant={destStatus.available && destStatus.writable ? 'paid' : 'due'}>
                          {destStatus.available && destStatus.writable
                            ? t('utilities.destinationAvailable')
                            : t('utilities.destinationUnavailable')}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="text-[10.5px] text-muted">{t('utilities.folderSessionHint')}</div>
                  </div>
                  <Button type="button" size="sm" onClick={() => void handleChooseFolder()}>
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>{t('utilities.browseBtn')}</span>
                  </Button>
                </div>
              </div>

              <div className="grid gap-2 md:grid-cols-2">
                <div className="rounded-[6px] border border-line p-2.5">
                  <label className="flex cursor-pointer items-center gap-1.5 text-[12.5px] font-medium text-navy">
                    <input
                      type="checkbox"
                      checked={autoBackupEnabled}
                      onChange={(e) => void handleToggleAuto(e.target.checked)}
                    />
                    <span>{t('utilities.automaticBackup')}</span>
                  </label>
                  <p className="mt-0.5 text-[11px] leading-snug text-muted">{t('utilities.automaticBackupHint')}</p>
                </div>

                <div className="rounded-[6px] border border-line p-2.5">
                  <div className="text-[11px] text-muted">{t('utilities.lastSuccessfulBackup')}</div>
                  <div className="mt-0.5 text-[12.5px] font-semibold text-navy">
                    {lastBackup ? (
                      <bdi dir="ltr">{formatLocalDateTime(tz, new Date(lastBackup.at))}</bdi>
                    ) : (
                      t('utilities.noBackupsYet')
                    )}
                  </div>
                  {lastBackup ? (
                    <div className="text-[11px] text-muted">{lastBackup.type}</div>
                  ) : null}
                </div>
              </div>

              {statusNotice ? (
                <div
                  role="status"
                  className={`rounded-[6px] border px-2.5 py-1.5 text-[12px] font-medium ${
                    statusNotice.tone === 'warning'
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  {statusNotice.text}
                </div>
              ) : null}

              {errorMsg ? (
                <div role="alert" className="text-[12px] font-medium text-danger">
                  {errorMsg}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-1.5">
                <Button type="button" size="sm" variant="primary" disabled={busy} onClick={() => void handleBackupNow()}>
                  {busy ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>{busy ? t('utilities.backupInProgress') : t('utilities.backupNow')}</span>
                </Button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".db,.sqlite,.sqlite3,application/x-sqlite3,application/octet-stream"
                  className="hidden"
                  onChange={handleFileSelected}
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={async () => {
                    const desktop = getElectronDesktop();
                    if (desktop) {
                      setErrorMsg(null);
                      try {
                        const picked = await desktop.openRestoreFile();
                        if (picked.canceled || !picked.base64Data || !picked.fileName) return;
                        const blob = base64ToBlob(picked.base64Data, 'application/x-sqlite3');
                        openRestorePreview(picked.fileName, {
                          kind: 'file',
                          fileName: picked.fileName,
                          blob,
                        });
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Invalid backup file');
                      }
                      return;
                    }
                    fileInputRef.current?.click();
                  }}
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{t('utilities.restoreBackup')}</span>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !lastSafetyBackup}
                  onClick={() => handleRestorePreviousSafety()}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{t('utilities.restorePreviousCopy')}</span>
                </Button>
              </div>

              <p className="text-[11px] leading-snug text-muted">{t('utilities.demoBackupRetentionNote')}</p>
            </div>
          </Panel>

          <Panel
            compact
            title={t('utilities.desktopStoragePreview')}
            className="mb-0 flex min-h-0 flex-1 flex-col"
            bodyClassName="thin-scroll min-h-0 flex-1 overflow-y-auto p-2.5"
          >
            <div className="grid gap-2 text-[11.5px]">
              {storagePaths.db ? (
                <div>
                  <div className="text-[10.5px] text-muted">{t('utilities.plannedDbPath')}</div>
                  <code
                    className="mt-0.5 block break-all rounded bg-canvas px-2 py-1 font-mono text-[11px] text-ink"
                    dir="ltr"
                  >
                    {storagePaths.db}
                  </code>
                </div>
              ) : null}
              {storagePaths.backups ? (
                <div>
                  <div className="text-[10.5px] text-muted">{t('utilities.plannedBackupPath')}</div>
                  <code
                    className="mt-0.5 block break-all rounded bg-canvas px-2 py-1 font-mono text-[11px] text-ink"
                    dir="ltr"
                  >
                    {storagePaths.backups}
                  </code>
                </div>
              ) : null}
              <p className="text-[11.5px] leading-snug text-ink">
                {t('utilities.nativeSqliteDeferredNote')}
              </p>
            </div>
          </Panel>
        </div>

        <Panel
          compact
          title={t('utilities.recentBackups')}
          actions={<span className="num text-[11px] font-medium text-muted">{history.length}</span>}
          className="mb-0 flex min-h-0 flex-1 flex-col"
          bodyClassName="flex min-h-0 flex-1 flex-col p-2.5"
        >
          <div className="erp-table-scroll thin-scroll rounded-[6px] border border-line">
            <table className="w-full border-collapse text-[12px]">
              <thead>
                <tr className="bg-table-head text-table-head-text">
                  <th className="whitespace-nowrap px-2.5 text-start font-semibold">{t('utilities.backupDate')}</th>
                  <th className="whitespace-nowrap px-2.5 text-start font-semibold">{t('accounts.entryType')}</th>
                  <th className="whitespace-nowrap px-2.5 text-start font-semibold">{t('utilities.fileName')}</th>
                  <th className="whitespace-nowrap px-2.5 text-center font-semibold">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-5 text-center text-muted">
                      {t('utilities.noBackupsYet')}
                    </td>
                  </tr>
                ) : (
                  historyPagination.pageRows.map((b) => (
                    <tr key={b.id} className="border-t border-line-soft even:bg-row-alt">
                      <td className="num whitespace-nowrap px-2.5">
                        <bdi dir="ltr">{formatLocalDateTime(tz, new Date(b.at))}</bdi>
                      </td>
                      <td className="whitespace-nowrap px-2.5">
                        <Badge variant={b.type === 'Before Restore' ? 'due' : 'default'}>{b.type}</Badge>
                        {b.status === 'FAILED' ? (
                          <Badge variant="due" className="ms-1.5">
                            {t('utilities.backupFailedStatus')}
                          </Badge>
                        ) : null}
                      </td>
                      <td className="px-2.5 font-mono text-[11px]">
                        <bdi dir="ltr">{b.fileName}</bdi>
                      </td>
                      <td className="px-2.5 text-center">
                        <div className="flex justify-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy || b.status === 'FAILED'}
                            onClick={() => void handleDownloadArchived(b)}
                          >
                            {t('utilities.downloadBtn')}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy || b.status === 'FAILED'}
                            onClick={() => handleRestoreArchived(b)}
                          >
                            {t('utilities.restoreBtn')}
                          </Button>
                        </div>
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
            totalCount={history.length}
            onPageChange={historyPagination.setPage}
          />
        </Panel>
      </div>

      <Dialog
        open={Boolean(pendingRestore)}
        onOpenChange={(o) => {
          if (!o) {
            validateSeqRef.current += 1;
            setPendingRestore(null);
          }
        }}
      >
        <DialogContent className="w-[min(480px,95vw)]">
          <DialogHeader>
            <DialogTitle>{t('utilities.restoreBackup')}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-2 text-[13px] text-ink">
            <p>{t('utilities.restoreConfirmWarning')}</p>
            {pendingRestore ? (
              <div className="space-y-1.5 rounded bg-brand-tint px-2.5 py-2 text-[12px] text-ink">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-muted">{t('utilities.backupDate')}:</span>
                  <span className="font-medium" dir="ltr">
                    {pendingRestore.verifiedDay ??
                      pendingRestore.metaDay ??
                      (pendingRestore.metaAt ? formatLocalDateTime(tz, new Date(pendingRestore.metaAt)) : '—')}
                  </span>
                </div>
                {pendingRestore.metaType ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-muted">{t('accounts.entryType')}:</span>
                    <Badge variant={pendingRestore.metaType === 'Before Restore' ? 'due' : 'default'}>
                      {pendingRestore.metaType}
                    </Badge>
                  </div>
                ) : null}
                <div className="break-all font-mono text-[11.5px]" dir="ltr">
                  {pendingRestore.label}
                </div>
                {pendingRestore.validating ? (
                  <div className="flex items-center gap-1.5 pt-0.5 text-[11.5px] text-muted">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    <span>{t('utilities.validatingBackup')}</span>
                  </div>
                ) : pendingRestore.validationError ? (
                  <div role="alert" className="pt-0.5 text-[11.5px] font-medium text-danger">
                    {pendingRestore.validationError}
                  </div>
                ) : pendingRestore.verifiedDay ? (
                  <div className="pt-0.5 text-[11.5px] font-medium text-emerald-800">
                    {t('utilities.backupVerifiedReady')}
                  </div>
                ) : null}
              </div>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              onClick={() => {
                validateSeqRef.current += 1;
                setPendingRestore(null);
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={busy || Boolean(pendingRestore?.validating) || Boolean(pendingRestore?.validationError)}
              onClick={() => void confirmRestore()}
            >
              {t('utilities.restoreBtn')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
