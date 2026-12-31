import { BrowserWindow, dialog, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  exportPdfSchema,
  isTrustedSenderUrl,
  printHtmlSchema,
  sanitizeFileName,
  saveBackupCopySchema,
  saveExportSchema,
} from './ipcSchemas';
import type { DesktopLogger } from './logger';
import { getBackupDestinationStatus, saveBackupDestination } from './backupDestination';
import { APP_ORIGIN, isPathProtected, type DesktopDataPaths } from './paths';

const SQLITE_MAGIC_HEADER = Buffer.from('SQLite format 3\0', 'ascii');
const MAX_RESTORE_BYTES = 512 * 1024 * 1024;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_IMPORT_BYTES = 20 * 1024 * 1024;

export interface IpcContext {
  appVersion: string;
  appRoot: string;
  dataPaths: DesktopDataPaths;
  logger: DesktopLogger;
  getApiBaseUrl: () => string;
  desktopToken: string;
  getMainWindow: () => BrowserWindow | null;
}

function assertTrustedInvoke(event: IpcMainInvokeEvent): void {
  const url = event.senderFrame?.url ?? event.sender.getURL();
  if (!isTrustedSenderUrl(url, APP_ORIGIN)) {
    throw new Error('Untrusted IPC sender origin');
  }
}

function assertTrustedSync(event: IpcMainEvent): void {
  const url = event.senderFrame?.url ?? event.sender.getURL();
  if (!isTrustedSenderUrl(url, APP_ORIGIN)) {
    throw new Error('Untrusted IPC sender origin');
  }
}

const URDU_FONT_FILE = 'jameel-noori-nastaleeq-regular.ttf';
let cachedUrduFontDataUri: string | null | undefined;

function resolveBundledUrduFontDataUri(appRoot: string): string | null {
  if (cachedUrduFontDataUri !== undefined) return cachedUrduFontDataUri;
  const candidates = [
    path.join(appRoot, 'frontend', 'dist', URDU_FONT_FILE),
    ...(process.resourcesPath ? [path.join(process.resourcesPath, 'frontend', 'dist', URDU_FONT_FILE)] : []),
    path.join(appRoot, 'frontend', 'public', URDU_FONT_FILE),
  ];
  const fontPath = candidates.find((p) => fs.existsSync(p));
  if (!fontPath) {
    cachedUrduFontDataUri = null;
    return null;
  }
  const b64 = fs.readFileSync(fontPath).toString('base64');
  cachedUrduFontDataUri = `data:font/ttf;base64,${b64}`;
  return cachedUrduFontDataUri;
}

function wrapPrintDocumentHtml(
  bodyHtml: string,
  params: {
    paperSize: 'A4' | 'A5' | '80mm';
    thermalHeightMm?: number;
    landscape?: boolean;
    title?: string;
  },
  appRoot?: string,
): string {
  const pageRule =
    params.paperSize === '80mm'
      ? `@page { size: 80mm ${Math.max(80, Math.round(params.thermalHeightMm ?? 210))}mm; margin: 0; }`
      : `@page { size: ${params.paperSize} ${params.landscape ? 'landscape' : 'portrait'}; margin: 8mm; }`;
  const urduFontDataUri = appRoot ? resolveBundledUrduFontDataUri(appRoot) : null;
  const urduFontSrc = urduFontDataUri
    ? `url('${urduFontDataUri}') format('truetype'), local('Jameel Noori Nastaleeq'), local('Jameel Noori Nastaleeq Regular')`
    : `local('Jameel Noori Nastaleeq'), local('Jameel Noori Nastaleeq Regular')`;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:;" />
<title>${(params.title ?? 'Print').replace(/</g, '&lt;')}</title>
<style>
  ${pageRule}
  @font-face {
    font-family: 'Jameel Noori Nastaleeq';
    src: ${urduFontSrc};
    unicode-range: U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF;
    font-display: block;
  }
  @font-face {
    font-family: 'Jameel Noori Nastaleeq Kasheeda';
    src: local('Jameel Noori Nastaleeq Kasheeda');
    unicode-range: U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF;
    font-display: swap;
  }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 0; font-family: 'Inter', 'Jameel Noori Nastaleeq', 'Jameel Noori Nastaleeq Kasheeda', Arial, sans-serif; color: #262626; background: #fff; }
  [dir='rtl'], [dir='rtl'] .erp-cash-memo, .erp-cash-memo[dir='rtl'] { font-family: 'Inter', 'Jameel Noori Nastaleeq', 'Jameel Noori Nastaleeq Kasheeda', serif; font-synthesis: none; }
  [dir='rtl'] .erp-print-doc { line-height: 1.8; }
  [dir='rtl'] .erp-print-head h2, [dir='rtl'] .erp-print-title, [dir='rtl'] .erp-print-sec-title, [dir='rtl'] .erp-cm-biz-name, [dir='rtl'] .erp-cm-heading { letter-spacing: 0; }
  [dir='rtl'] .erp-cash-memo--80mm, .erp-cash-memo[dir='rtl'].erp-cash-memo--80mm { line-height: 1.7; }
  [dir='rtl'] .erp-cash-memo--A5, .erp-cash-memo[dir='rtl'].erp-cash-memo--A5 { line-height: 1.75; }
  [dir='rtl'] .erp-cash-memo--A4, .erp-cash-memo[dir='rtl'].erp-cash-memo--A4 { line-height: 1.8; }
  table { border-collapse: collapse; width: 100%; }
  .erp-print-head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #892426; padding-bottom: 8px; margin-bottom: 12px; }
  .erp-print-head h2 { margin: 0; font-size: 16px; color: #892426; }
  .erp-print-title { font-size: 13px; font-weight: 600; color: #B33132; margin-top: 2px; }
  .erp-print-meta { font-size: 11px; color: #665B59; text-align: end; }
  .erp-print-sec-title { font-size: 12px; font-weight: 600; color: #892426; margin: 10px 0 4px; }
  .erp-print-table th, .erp-print-table td { border: 1px solid #E5DAD8; padding: 4px 6px; font-size: 11px; }
  .erp-print-table th { background: #F9E9E6; color: #731E20; text-align: start; }
  .erp-print-table td.num, .erp-print-table th.num { text-align: right; font-variant-numeric: tabular-nums; }
  .erp-print-table tfoot td { background: #F5E8E5; font-weight: 700; }
  .erp-print-table tr { break-inside: avoid; page-break-inside: avoid; }
  .erp-print-table thead { display: table-header-group; }

  /* Monochrome Cash Memo Invoice (80mm, A5, A4) */
  .erp-cash-memo { background: #ffffff; color: #000000; border: none; border-radius: 0; box-sizing: border-box; font-variant-numeric: tabular-nums; }
  .erp-cash-memo--80mm { width: 78mm; max-width: 78mm; margin: 0; padding: 2mm; font-size: 9.5px; line-height: 1.25; overflow: hidden; }
  .erp-cash-memo--A5 { width: 100%; max-width: 100%; margin: 0 auto; padding: 4mm; font-size: 11px; line-height: 1.35; }
  .erp-cash-memo--A4 { width: 100%; max-width: 100%; margin: 0 auto; padding: 5mm; font-size: 12px; line-height: 1.4; }
  .erp-cm-header { display: grid; grid-template-columns: 56px 1fr 56px; align-items: center; gap: 6px; padding-bottom: 4px; }
  .erp-cash-memo--80mm .erp-cm-header { grid-template-columns: 1fr; gap: 2px; padding-bottom: 2px; }
  .erp-cash-memo--80mm .erp-cm-header:has(.erp-cm-logo) { grid-template-columns: 36px 1fr 36px; gap: 4px; }
  .erp-cash-memo--80mm .erp-cm-header:not(:has(.erp-cm-logo)) > div:first-child,
  .erp-cash-memo--80mm .erp-cm-header:not(:has(.erp-cm-logo)) > div:last-child { display: none; }
  .erp-cm-logo { max-height: 44px; max-width: 56px; object-fit: contain; display: block; }
  .erp-cash-memo--80mm .erp-cm-logo { max-height: 34px; max-width: 36px; }
  .erp-cm-center { text-align: center; }
  .erp-cm-biz-name { font-weight: 700; font-size: 1.35em; letter-spacing: 0.03em; color: #000000; }
  .erp-cm-biz-meta { font-size: 0.88em; color: #000000; }
  .erp-cm-heading-row { position: relative; display: flex; justify-content: center; align-items: baseline; border-bottom: 1.5px solid #000000; padding: 2px 0 3px; margin-bottom: 5px; }
  .erp-cm-heading { font-weight: 700; font-size: 1.35em; letter-spacing: 0.06em; text-transform: uppercase; color: #000000; }
  .erp-cm-date-right { position: absolute; inset-inline-end: 0; bottom: 3px; font-size: 0.92em; color: #000000; }
  .erp-cm-meta-list { display: flex; flex-direction: column; gap: 3px; margin-bottom: 6px; font-size: 0.96em; }
  .erp-cm-meta-row { display: flex; align-items: center; gap: 8px; }
  .erp-cm-meta-label { min-width: 58px; font-weight: 700; color: #000000; }
  .erp-cm-digit-boxes { display: inline-flex; border: 1px solid #000000; }
  .erp-cm-digit-box { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 3px; border-inline-end: 1px solid #000000; font-weight: 600; font-size: 0.95em; }
  .erp-cm-digit-box:last-child { border-inline-end: none; }
  .erp-cm-table { width: 100%; border-collapse: collapse; margin: 4px 0 8px; font-variant-numeric: tabular-nums; }
  .erp-cm-table thead { display: table-header-group; }
  .erp-cm-table tr { break-inside: avoid; page-break-inside: avoid; }
  .erp-cm-table th { border-top: 1.5px solid #000000; border-bottom: 1.5px solid #000000; border-inline-end: 1px solid #000000; padding: 3px 4px; background: #ffffff; color: #000000; font-weight: 700; text-align: start; }
  .erp-cm-table th:last-child { border-inline-end: none; }
  .erp-cm-table td { border-bottom: 1px solid #999999; padding: 3px 4px; color: #000000; vertical-align: top; word-break: break-word; }
  .erp-cm-table th.num, .erp-cm-table td.num { text-align: end; }
  .erp-cm-table td.num { direction: ltr; unicode-bidi: isolate; }
  .erp-cm-bottom { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; margin-top: 6px; break-inside: avoid; page-break-inside: avoid; }
  .erp-cm-left-summary { flex: 0 0 auto; font-size: 0.92em; }
  .erp-cm-qty-table { border-collapse: collapse; }
  .erp-cm-qty-table td { border: 1px solid #000000; padding: 2px 6px; color: #000000; }
  .erp-cm-right-summary { flex: 1 1 auto; max-width: 240px; margin-inline-start: auto; border-top: 1.5px solid #000000; border-bottom: 1.5px solid #000000; font-size: 0.96em; }
  .erp-cash-memo--80mm .erp-cm-heading-row { margin-bottom: 3px; padding: 1px 0 2px; }
  .erp-cash-memo--80mm .erp-cm-meta-list { gap: 2px; margin-bottom: 3px; font-size: 0.94em; }
  .erp-cash-memo--80mm .erp-cm-digit-box { min-width: 14px; height: 15px; padding: 0 2px; font-size: 0.9em; }
  .erp-cash-memo--80mm .erp-cm-table { width: 100%; margin: 2px 0 4px; font-size: 0.94em; }
  .erp-cash-memo--80mm .erp-cm-table th, .erp-cash-memo--80mm .erp-cm-table td { padding: 2px 2.5px; }
  .erp-cash-memo--80mm .erp-cm-table th.num, .erp-cash-memo--80mm .erp-cm-table td.num { white-space: nowrap; }
  .erp-cash-memo--80mm .erp-cm-bottom { display: flex; flex-direction: column; width: 100%; gap: 3px; margin-top: 3px; }
  .erp-cash-memo--80mm .erp-cm-left-summary { flex: 0 0 auto; width: 100%; }
  .erp-cash-memo--80mm .erp-cm-qty-table { width: 100%; table-layout: fixed; border-collapse: collapse; }
  .erp-cash-memo--80mm .erp-cm-qty-table td { width: 50%; border: 1px solid #000000; padding: 2px 4px; font-size: 0.95em; }
  .erp-cash-memo--80mm .erp-cm-qty-table td:first-child { text-align: start; }
  .erp-cash-memo--80mm .erp-cm-qty-table td:last-child { text-align: end; white-space: nowrap; font-weight: 700; }
  .erp-cash-memo--80mm .erp-cm-right-summary { flex: 0 0 auto; width: 100%; max-width: 100%; margin-inline-start: 0; border-top: 1px solid #000000; border-bottom: 1.5px solid #000000; }
  .erp-cash-memo--80mm .erp-cm-sum-row { display: flex; justify-content: space-between; align-items: baseline; padding: 1.5px 0; gap: 6px; }
  .erp-cash-memo--80mm .erp-cm-sum-row span:first-child { min-width: 0; text-align: start; }
  .erp-cash-memo--80mm .erp-cm-sum-row span:last-child { white-space: nowrap; text-align: end; }
  .erp-cash-memo--80mm .erp-cm-thanks { margin-top: 4px; }
  .erp-cash-memo--80mm .erp-cm-footer { margin-top: 3px; padding-top: 3px; }
  .erp-cm-sum-row { display: flex; justify-content: space-between; gap: 8px; padding: 2px 0; }
  .erp-cm-sum-row--total { border-top: 1px solid #000000; border-bottom: 1px solid #000000; margin: 2px 0; padding: 2.5px 0; font-weight: 700; }
  .erp-cm-sum-row--strong { border-top: 1px solid #000000; margin-top: 2px; padding-top: 2.5px; font-weight: 700; }
  .erp-cm-thanks { margin-top: 8px; text-align: center; font-family: 'Inter', 'Jameel Noori Nastaleeq', 'Jameel Noori Nastaleeq Kasheeda', serif; font-size: 0.98em; line-height: 1.9; letter-spacing: 0; font-synthesis: none; color: #000000; }
  .erp-cm-footer { margin-top: 6px; border-top: 1px solid #000000; padding-top: 4px; text-align: center; font-size: 0.86em; color: #000000; break-inside: avoid; page-break-inside: avoid; }
</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

async function withPrintWindow<T>(
  wrappedHtml: string,
  fn: (printWin: BrowserWindow) => Promise<T>,
): Promise<T> {
  const printWin = new BrowserWindow({
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      javascript: false,
      webSecurity: true,
    },
  });

  // Load via a temporary HTML file so an embedded offline Urdu TTF (~14 MB base64)
  // never hits Chromium's 2 MB data: URL limit.
  const tempHtmlPath = path.join(os.tmpdir(), `isysware-print-${crypto.randomBytes(6).toString('hex')}.html`);
  try {
    await fs.promises.writeFile(tempHtmlPath, wrappedHtml, 'utf8');
    await printWin.loadFile(tempHtmlPath);
    return await fn(printWin);
  } finally {
    if (!printWin.isDestroyed()) {
      printWin.close();
    }
    fs.promises.rm(tempHtmlPath, { force: true }).catch(() => undefined);
  }
}

export function registerIpcHandlers(ctx: IpcContext): void {
  ipcMain.on('desktop:get-api-config', (event) => {
    assertTrustedSync(event);
    event.returnValue = {
      apiBaseUrl: ctx.getApiBaseUrl(),
      desktopToken: ctx.desktopToken,
    };
  });

  ipcMain.handle('desktop:get-info', (event) => {
    assertTrustedInvoke(event);
    return {
      appVersion: ctx.appVersion,
      dataDir: ctx.dataPaths.dataDir,
      databasePath: ctx.dataPaths.databasePath,
      backupDirectory: ctx.dataPaths.backupDir,
      logDirectory: ctx.dataPaths.logsDir,
      platform: process.platform,
    };
  });

  ipcMain.handle('desktop:save-export-file', async (event, rawInput: unknown) => {
    assertTrustedInvoke(event);
    const input = saveExportSchema.parse(rawInput);
    const fileName = sanitizeFileName(input.defaultFileName, input.kind);
    const parentWin = ctx.getMainWindow() ?? undefined;

    const filterLabel =
      input.kind === 'xlsx' ? 'Excel Workbook' : input.kind === 'csv' ? 'CSV File' : 'PDF Document';

    const dialogRes = await dialog.showSaveDialog(parentWin as BrowserWindow, {
      title: `Save ${filterLabel}`,
      defaultPath: fileName,
      filters: [{ name: filterLabel, extensions: [input.kind] }],
    });

    if (dialogRes.canceled || !dialogRes.filePath) {
      return { canceled: true };
    }

    if (isPathProtected(dialogRes.filePath, ctx.dataPaths, ctx.appRoot)) {
      throw new Error('Cannot overwrite protected database or application files.');
    }

    const buf = Buffer.from(input.base64Data, 'base64');
    await fs.promises.writeFile(dialogRes.filePath, buf);
    ctx.logger.info('Exported report file', { kind: input.kind, fileName: path.basename(dialogRes.filePath) });
    return { canceled: false, filePath: dialogRes.filePath };
  });

  ipcMain.handle('desktop:save-backup-copy', async (event, rawInput: unknown) => {
    assertTrustedInvoke(event);
    const input = saveBackupCopySchema.parse(rawInput);
    const fileName = sanitizeFileName(input.defaultFileName, 'db');
    const parentWin = ctx.getMainWindow() ?? undefined;

    const dialogRes = await dialog.showSaveDialog(parentWin as BrowserWindow, {
      title: 'Save SQLite Backup Copy',
      defaultPath: fileName,
      filters: [{ name: 'SQLite Database Backup', extensions: ['db'] }],
    });

    if (dialogRes.canceled || !dialogRes.filePath) {
      return { canceled: true };
    }

    if (isPathProtected(dialogRes.filePath, ctx.dataPaths, ctx.appRoot)) {
      throw new Error('Cannot overwrite the active database or application files.');
    }

    const buf = Buffer.from(input.base64Data, 'base64');
    if (buf.length < SQLITE_MAGIC_HEADER.length || !buf.subarray(0, 16).equals(SQLITE_MAGIC_HEADER)) {
      throw new Error('Invalid SQLite backup payload.');
    }

    await fs.promises.writeFile(dialogRes.filePath, buf);
    ctx.logger.info('Saved backup copy via native dialog', { fileName: path.basename(dialogRes.filePath) });
    return { canceled: false, filePath: dialogRes.filePath };
  });

  ipcMain.handle('desktop:get-backup-destination', async (event) => {
    assertTrustedInvoke(event);
    return getBackupDestinationStatus(ctx.dataPaths.appConfigPath);
  });

  ipcMain.handle('desktop:browse-backup-destination', async (event) => {
    assertTrustedInvoke(event);
    const parentWin = ctx.getMainWindow() ?? undefined;
    const current = getBackupDestinationStatus(ctx.dataPaths.appConfigPath);
    const dialogRes = await dialog.showOpenDialog(parentWin as BrowserWindow, {
      title: 'Select External Backup Folder',
      properties: ['openDirectory'],
      ...(current.configuredPath && fs.existsSync(current.configuredPath)
        ? { defaultPath: current.configuredPath }
        : {}),
    });

    if (dialogRes.canceled || dialogRes.filePaths.length === 0) {
      return { canceled: true, ...current };
    }

    const chosen = dialogRes.filePaths[0];
    if (isPathProtected(chosen, ctx.dataPaths, ctx.appRoot)) {
      throw new Error('Cannot select the protected application or live database directory as backup destination.');
    }

    const status = saveBackupDestination(ctx.dataPaths.appConfigPath, chosen);
    ctx.logger.info('Updated external backup destination', {
      configuredPath: status.configuredPath,
      available: status.available,
      writable: status.writable,
    });
    return { canceled: false, ...status };
  });

  ipcMain.handle('desktop:open-restore-file', async (event) => {
    assertTrustedInvoke(event);
    const parentWin = ctx.getMainWindow() ?? undefined;
    const dest = getBackupDestinationStatus(ctx.dataPaths.appConfigPath);
    const defaultDir =
      dest.configuredPath && fs.existsSync(dest.configuredPath)
        ? dest.configuredPath
        : ctx.dataPaths.backupDir;
    const dialogRes = await dialog.showOpenDialog(parentWin as BrowserWindow, {
      title: 'Select SQLite Backup File to Restore',
      defaultPath: defaultDir,
      properties: ['openFile'],
      filters: [{ name: 'SQLite Database Backup', extensions: ['db', 'sqlite'] }],
    });

    if (dialogRes.canceled || dialogRes.filePaths.length === 0) {
      return { canceled: true };
    }

    const chosen = dialogRes.filePaths[0];
    if (isPathProtected(chosen, ctx.dataPaths, ctx.appRoot)) {
      throw new Error('Cannot select the active live database file for restore.');
    }

    const stat = await fs.promises.lstat(chosen);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      throw new Error('Selected restore path is not a regular file.');
    }
    if (stat.size > MAX_RESTORE_BYTES || stat.size < 16) {
      throw new Error('Selected backup file size is invalid.');
    }

    const buf = await fs.promises.readFile(chosen);
    if (!buf.subarray(0, 16).equals(SQLITE_MAGIC_HEADER)) {
      throw new Error('Selected file is not a valid SQLite database.');
    }

    return {
      canceled: false,
      fileName: path.basename(chosen),
      base64Data: buf.toString('base64'),
    };
  });

  ipcMain.handle('desktop:open-image-file', async (event) => {
    assertTrustedInvoke(event);
    const parentWin = ctx.getMainWindow() ?? undefined;
    const dialogRes = await dialog.showOpenDialog(parentWin as BrowserWindow, {
      title: 'Select Image',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });

    if (dialogRes.canceled || dialogRes.filePaths.length === 0) {
      return { canceled: true };
    }

    const chosen = dialogRes.filePaths[0];
    const stat = await fs.promises.lstat(chosen);
    if (stat.isSymbolicLink() || !stat.isFile() || stat.size > MAX_IMAGE_BYTES) {
      throw new Error('Selected image must be a regular file under 2 MB.');
    }

    const ext = path.extname(chosen).toLowerCase().replace('.', '');
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
    const buf = await fs.promises.readFile(chosen);
    return {
      canceled: false,
      fileName: path.basename(chosen),
      dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
    };
  });

  ipcMain.handle('desktop:open-import-file', async (event) => {
    assertTrustedInvoke(event);
    const parentWin = ctx.getMainWindow() ?? undefined;
    const dialogRes = await dialog.showOpenDialog(parentWin as BrowserWindow, {
      title: 'Select Bulk Import Spreadsheet',
      properties: ['openFile'],
      filters: [{ name: 'Spreadsheets', extensions: ['xlsx', 'csv'] }],
    });

    if (dialogRes.canceled || dialogRes.filePaths.length === 0) {
      return { canceled: true };
    }

    const chosen = dialogRes.filePaths[0];
    const stat = await fs.promises.lstat(chosen);
    if (stat.isSymbolicLink() || !stat.isFile() || stat.size > MAX_IMPORT_BYTES) {
      throw new Error('Selected import file must be a regular file under 20 MB.');
    }

    const buf = await fs.promises.readFile(chosen);
    return {
      canceled: false,
      fileName: path.basename(chosen),
      base64Data: buf.toString('base64'),
    };
  });

  ipcMain.handle('desktop:list-printers', async (event) => {
    assertTrustedInvoke(event);
    const win = ctx.getMainWindow();
    if (!win) return [];
    const printers = await win.webContents.getPrintersAsync();
    // Current Electron no longer reports the default-printer flag or a status code; both stay in the
    // bridge contract and are filled only when the runtime provides them.
    return printers.map((p) => {
      const legacy = p as unknown as { isDefault?: boolean; status?: number };
      return {
        name: p.name,
        displayName: p.displayName || p.name,
        isDefault: legacy.isDefault === true,
        status: typeof legacy.status === 'number' ? legacy.status : 0,
      };
    });
  });

  ipcMain.handle('desktop:print-html', async (event, rawInput: unknown) => {
    assertTrustedInvoke(event);
    const input = printHtmlSchema.parse(rawInput);
    const wrapped = wrapPrintDocumentHtml(input.html, input, ctx.appRoot);

    return withPrintWindow(wrapped, (printWin) => {
      return new Promise<{ ok: boolean; cancelled?: boolean; error?: string }>((resolve) => {
        const pageSize =
          input.paperSize === '80mm'
            ? { width: 80_000, height: Math.max(80, Math.round(input.thermalHeightMm ?? 210)) * 1000 }
            : input.paperSize;

        printWin.webContents.print(
          {
            silent: Boolean(input.silent && input.deviceName),
            deviceName: input.deviceName || undefined,
            printBackground: true,
            copies: input.copies ?? 1,
            landscape: Boolean(input.landscape),
            pageSize,
          },
          (success, failureReason) => {
            if (success) {
              resolve({ ok: true });
            } else if (failureReason === 'cancelled') {
              resolve({ ok: false, cancelled: true });
            } else {
              resolve({ ok: false, error: failureReason || 'Print failed' });
            }
          },
        );
      });
    });
  });

  ipcMain.handle('desktop:export-html-pdf', async (event, rawInput: unknown) => {
    assertTrustedInvoke(event);
    const input = exportPdfSchema.parse(rawInput);
    const fileName = sanitizeFileName(input.defaultFileName, 'pdf');
    const parentWin = ctx.getMainWindow() ?? undefined;

    const dialogRes = await dialog.showSaveDialog(parentWin as BrowserWindow, {
      title: 'Save PDF Document',
      defaultPath: fileName,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });

    if (dialogRes.canceled || !dialogRes.filePath) {
      return { canceled: true };
    }

    if (isPathProtected(dialogRes.filePath, ctx.dataPaths, ctx.appRoot)) {
      throw new Error('Cannot overwrite protected database or application files.');
    }

    const wrapped = wrapPrintDocumentHtml(input.html, input, ctx.appRoot);
    const pdfBuffer = await withPrintWindow(wrapped, async (printWin) => {
      const pageSize =
        input.paperSize === '80mm'
          ? { width: 80 / 25.4, height: Math.max(80, input.thermalHeightMm ?? 210) / 25.4 }
          : input.paperSize;

      return printWin.webContents.printToPDF({
        printBackground: true,
        landscape: Boolean(input.landscape),
        pageSize,
        margins:
          input.paperSize === '80mm'
            ? { top: 0.08, bottom: 0.08, left: 0.08, right: 0.08 }
            : { top: 0.3, bottom: 0.3, left: 0.3, right: 0.3 },
      });
    });

    await fs.promises.writeFile(dialogRes.filePath, pdfBuffer);
    ctx.logger.info('Exported PDF document', { fileName: path.basename(dialogRes.filePath) });
    return { canceled: false, filePath: dialogRes.filePath };
  });
}
