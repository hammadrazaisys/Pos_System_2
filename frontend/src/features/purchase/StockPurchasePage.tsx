import * as React from 'react';
import Decimal from 'decimal.js';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  computeTradeBillTotals,
  convertBaseRateToEntryRate,
  editPurchaseSchema,
  formatPaisa,
  fromMinorUnits,
  getCompatibleUnits,
  getUnitStep,
  isValidEntryQty,
  postPurchaseSchema,
  roundMoney,
  toMinorUnits,
  type AccountWithBalance,
  type Contact,
  type Product,
  type ProductStockSummary,
  type SupplierPurchaseReferencesPayload,
  type TradeDocument,
} from '@shared/index';
import { erpService } from '@/services/erpService';
import { getLocalIsoDate } from '@/lib/date';
import { createRequestId } from '@/lib/utils';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { FormField } from '@/components/common/FormField';
import { EditableGrid, type EditableGridColumn } from '@/components/common/EditableGrid';
import { SearchCombobox, SearchInputCombobox, type ComboboxOption } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { PurchaseDocumentModal } from '@/features/purchase/PurchaseDocumentModal';
import { COMPACT_INPUT_CLASS, selectElementText } from '@/hooks/useKeyboardFormNav';

interface PurchaseDraftLine {
  rowKey: string;
  productId: string;
  entryUnit: string;
  ratePerEnteredUnit: string;
  paidQty: string;
  bonusQty: string;
  discountPct: string;
  discountAmount: string;
}

function safeDecimal(val: string, fallback = '0'): Decimal {
  try {
    const trimmed = String(val ?? '').trim();
    if (!trimmed) return new Decimal(fallback);
    const d = new Decimal(trimmed);
    return d.isFinite() ? d : new Decimal(fallback);
  } catch {
    return new Decimal(fallback);
  }
}

export function StockPurchasePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editDocId = searchParams.get('edit') ?? '';
  const businessDate = useAppStore(
    (s) => s.settings?.businessDate ?? getLocalIsoDate(s.settings?.timezone),
  );
  const unitSettings = useAppStore((s) => s.unitSettings);
  const showToast = useAppStore((s) => s.showToast);
  const setUnsavedDraft = useAppStore((s) => s.setUnsavedDraft);
  const isUrdu = i18n.language === 'ur';

  const [contacts, setContacts] = React.useState<Contact[]>([]);
  const [purchaseDocs, setPurchaseDocs] = React.useState<TradeDocument[]>([]);
  const [products, setProducts] = React.useState<Product[]>([]);
  const [summaries, setSummaries] = React.useState<ProductStockSummary[]>([]);
  const [accounts, setAccounts] = React.useState<AccountWithBalance[]>([]);

  const [contactId, setContactId] = React.useState('');
  const [date, setDate] = React.useState(businessDate);
  const [supplierRef, setSupplierRef] = React.useState('');
  const [supplierRefsData, setSupplierRefsData] = React.useState<SupplierPurchaseReferencesPayload | null>(null);
  const supplierReqSeqRef = React.useRef(0);
  const [pickerProductId, setPickerProductId] = React.useState('');
  const [focusedProductId, setFocusedProductId] = React.useState('');
  const [lines, setLines] = React.useState<PurchaseDraftLine[]>([]);

  const [note, setNote] = React.useState('');
  const [billDiscountPct, setBillDiscountPct] = React.useState('0');
  const [charges, setCharges] = React.useState('0');
  const [chargesReason, setChargesReason] = React.useState('');
  const [paymentAccountCode, setPaymentAccountCode] = React.useState('1000');
  const [paidAmount, setPaidAmount] = React.useState('0');

  const [formError, setFormError] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [savedModalDoc, setSavedModalDoc] = React.useState<TradeDocument | null>(null);
  const [editingDoc, setEditingDoc] = React.useState<TradeDocument | null>(null);
  const loadedEditIdRef = React.useRef('');
  const pendingFocusRowKeyRef = React.useRef<string | null>(null);

  const loadSupplierReferences = React.useCallback(
    async (targetContactId: string, applySuggested: boolean) => {
      const reqSeq = ++supplierReqSeqRef.current;
      if (!targetContactId) {
        setSupplierRefsData(null);
        if (applySuggested) setSupplierRef('');
        return;
      }
      const res = await erpService.getSupplierPurchaseReferences(targetContactId);
      if (reqSeq !== supplierReqSeqRef.current) return;
      if (res.ok) {
        setSupplierRefsData(res.data);
        if (applySuggested) {
          setSupplierRef(res.data.suggestedRef);
        }
      } else {
        setSupplierRefsData(null);
        if (applySuggested) setSupplierRef('');
      }
    },
    [],
  );

  const supplierInvoiceOptions = React.useMemo<ComboboxOption[]>(() => {
    if (!contactId || !supplierRefsData) return [];
    const options: ComboboxOption[] = [
      {
        value: supplierRefsData.suggestedRef,
        label: supplierRefsData.suggestedRef,
        code: t('purchase.suggestedTag'),
        badge: t('purchase.systemRefTag'),
        badgeVariant: 'brand',
        meta: t('purchase.suggestedRefMeta'),
      },
    ];
    for (const entry of supplierRefsData.previousRefs) {
      options.push({
        value: entry.refValue,
        label: entry.refValue,
        code: entry.invoiceRef,
        badge:
          entry.refKind === 'external'
            ? t('purchase.externalUsedTag')
            : t('purchase.systemUsedTag'),
        badgeVariant: 'warn',
        meta: `${entry.date} · ${formatPaisa(entry.totalPaisa)}`,
      });
    }
    return options;
  }, [contactId, supplierRefsData, t]);

  const trimmedSupplierRef = supplierRef.trim();
  const isSuggestedExactMatch = Boolean(
    contactId &&
      supplierRefsData &&
      trimmedSupplierRef.toLowerCase() === supplierRefsData.suggestedRef.toLowerCase(),
  );
  const useAutoSupplierRef = Boolean(
    contactId && supplierRefsData && (trimmedSupplierRef === '' || isSuggestedExactMatch),
  );

  const duplicateRefEntry = React.useMemo(() => {
    if (!contactId || !supplierRefsData || !trimmedSupplierRef || useAutoSupplierRef) return null;
    const norm = trimmedSupplierRef.toLowerCase();
    return (
      supplierRefsData.previousRefs.find(
        (entry) => entry.docId !== editingDoc?.id && entry.refValue.trim().toLowerCase() === norm,
      ) ?? null
    );
  }, [contactId, editingDoc?.id, supplierRefsData, trimmedSupplierRef, useAutoSupplierRef]);

  const duplicateSupplierDoc = React.useMemo(() => {
    if (!duplicateRefEntry) return null;
    return purchaseDocs.find((d) => d.id === duplicateRefEntry.docId) ?? null;
  }, [duplicateRefEntry, purchaseDocs]);

  const duplicateRefError = React.useMemo(() => {
    if (!duplicateRefEntry) return '';
    return t('purchase.duplicateSupplierRefDetail', {
      supplierRef: duplicateRefEntry.refValue,
      ref: duplicateRefEntry.invoiceRef,
      date: duplicateRefEntry.date,
    });
  }, [duplicateRefEntry, t]);

  const lineRateErrors = React.useMemo(() => {
    const map = new Map<string, 'negative' | 'zero'>();
    for (const line of lines) {
      const raw = line.ratePerEnteredUnit.trim();
      let rateDec: Decimal;
      try {
        rateDec = raw === '' ? new Decimal(0) : new Decimal(raw);
      } catch {
        map.set(line.rowKey, 'negative');
        continue;
      }
      if (!rateDec.isFinite() || rateDec.lt(0)) {
        map.set(line.rowKey, 'negative');
      } else if (safeDecimal(line.paidQty, '0').gt(0) && rateDec.lte(0)) {
        map.set(line.rowKey, 'zero');
      }
    }
    return map;
  }, [lines]);

  const liveRateError = React.useMemo(() => {
    for (const err of lineRateErrors.values()) {
      if (err === 'negative') return t('purchase.invalidRateAmount');
    }
    for (const err of lineRateErrors.values()) {
      if (err === 'zero') return t('purchase.ratePositiveRequired');
    }
    return '';
  }, [lineRateErrors, t]);

  const visibleError = liveRateError || duplicateRefError || formError;

  const loadData = React.useCallback(async () => {
    const [conRes, docRes, prodRes, sumRes, accRes] = await Promise.all([
      erpService.listContacts('supplier'),
      erpService.listTradeDocuments('purchase', { includeOpening: false }),
      erpService.listProducts(),
      erpService.listProductStockSummaries(),
      erpService.listAccounts(),
    ]);
    if (conRes.ok) setContacts(conRes.data);
    if (docRes.ok) setPurchaseDocs(docRes.data);
    if (prodRes.ok) setProducts(prodRes.data);
    if (sumRes.ok) setSummaries(sumRes.data);
    if (accRes.ok) {
      const cashBank = accRes.data.filter((a) => a.isCashBank && a.active);
      setAccounts(cashBank);
      if (cashBank.length > 0 && !cashBank.some((a) => a.code === paymentAccountCode)) {
        setPaymentAccountCode(cashBank[0]!.code);
      }
    }
  }, [paymentAccountCode]);

  React.useEffect(() => {
    setDate(businessDate);
    void loadData();
  }, [businessDate, loadData]);

  React.useEffect(() => {
    setUnsavedDraft(lines.length > 0);
    return () => setUnsavedDraft(false);
  }, [lines.length, setUnsavedDraft]);

  const productMap = React.useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const summaryMap = React.useMemo(() => {
    const map = new Map<string, ProductStockSummary>();
    for (const s of summaries) map.set(s.productId, s);
    return map;
  }, [summaries]);

  const contactMap = React.useMemo(() => {
    const map = new Map<string, Contact>();
    for (const c of contacts) map.set(c.id, c);
    return map;
  }, [contacts]);

  const supplierOptions = React.useMemo<ComboboxOption[]>(() => {
    return contacts
      .filter((c) => c.active)
      .map((c) => ({
        value: c.id,
        label: isUrdu && c.nameUr ? `${c.nameUr} (${c.name})` : c.name,
        code: c.code,
        meta: c.phone || c.address || undefined,
      }));
  }, [contacts, isUrdu]);

  const productOptions = React.useMemo<ComboboxOption[]>(() => {
    return products
      .filter((p) => p.active)
      .map((p) => {
        const sum = summaryMap.get(p.id);
        return {
          value: p.id,
          label: isUrdu && p.nameUr ? `${p.nameUr} (${p.name})` : p.name,
          code: p.sku,
          meta: `${p.barcode} · ${sum?.onHandQty ?? '0'} ${p.unit} · PKR ${p.cost}`,
        };
      });
  }, [isUrdu, products, summaryMap]);

  const selectedSupplier = contactId ? (contactMap.get(contactId) ?? null) : null;

  const appendProductRow = React.useCallback((product: Product, options?: { focusRate?: boolean }) => {
    const rowKey = createRequestId();
    if (options?.focusRate) {
      pendingFocusRowKeyRef.current = rowKey;
    }
    setLines((prev) => [
      ...prev,
      {
        rowKey,
        productId: product.id,
        entryUnit: product.unit,
        ratePerEnteredUnit: product.cost,
        paidQty: '1',
        bonusQty: '0',
        discountPct: '0',
        discountAmount: '0',
      },
    ]);
    setFocusedProductId(product.id);
    setFormError('');
  }, []);

  React.useEffect(() => {
    const rowKey = pendingFocusRowKeyRef.current;
    if (!rowKey) return;
    const rateInput = document.getElementById(`purchase-rate-${rowKey}`);
    if (rateInput instanceof HTMLElement) {
      pendingFocusRowKeyRef.current = null;
      rateInput.focus();
      selectElementText(rateInput);
    }
  }, [lines]);

  const handlePickProduct = (nextProductId: string) => {
    const product = productMap.get(nextProductId);
    if (product) {
      appendProductRow(product, { focusRate: true });
    }
    setPickerProductId('');
  };

  const updateLine = (
    index: number,
    updater: (prev: PurchaseDraftLine, product: Product | undefined) => PurchaseDraftLine,
  ) => {
    setLines((prev) =>
      prev.map((row, idx) => (idx === index ? updater(row, productMap.get(row.productId)) : row)),
    );
    setFormError('');
  };

  const billTotals = React.useMemo(() => {
    const calcInput = lines.map((line) => {
      const qtyDec = safeDecimal(line.paidQty, '0');
      const rateDec = safeDecimal(line.ratePerEnteredUnit, '0');
      const discAmt = safeDecimal(line.discountAmount, '0');
      return {
        id: line.rowKey,
        paidQty: qtyDec.lt(0) ? 0 : qtyDec,
        ratePerEnteredUnit: rateDec.lt(0) ? 0 : rateDec,
        discountPaisa: Math.max(0, toMinorUnits(discAmt)),
      };
    });
    const bDisc = safeDecimal(billDiscountPct, '0');
    const chg = safeDecimal(charges, '0');
    return computeTradeBillTotals(
      calcInput,
      bDisc.lt(0) ? 0 : bDisc.gt(100) ? 100 : bDisc,
      chg.lt(0) ? 0 : chg,
    );
  }, [billDiscountPct, charges, lines]);

  const paidPaisaPreview = React.useMemo(() => {
    const p = safeDecimal(paidAmount, '0');
    return p.gt(0) ? toMinorUnits(p) : 0;
  }, [paidAmount]);

  const outstandingPreviewPaisa = Math.max(0, billTotals.invoiceTotalPaisa - paidPaisaPreview);

  const resetBill = () => {
    supplierReqSeqRef.current += 1;
    setEditingDoc(null);
    loadedEditIdRef.current = '';
    setContactId('');
    setDate(businessDate);
    setSupplierRef('');
    setSupplierRefsData(null);
    setPickerProductId('');
    setFocusedProductId('');
    setLines([]);
    setNote('');
    setBillDiscountPct('0');
    setCharges('0');
    setChargesReason('');
    setPaidAmount('0');
    setFormError('');
    if (editDocId) {
      navigate('/purchase/new', { replace: true });
    }
  };

  React.useEffect(() => {
    if (!editDocId || purchaseDocs.length === 0 || loadedEditIdRef.current === editDocId) return;
    const found = purchaseDocs.find((d) => d.id === editDocId);
    if (!found) return;
    loadedEditIdRef.current = editDocId;
    setEditingDoc(found);
    setContactId(found.contactId);
    setDate(found.date);
    setSupplierRef(found.supplierRef || found.supplierPurchaseRef || '');
    void loadSupplierReferences(found.contactId, false);
    setBillDiscountPct(found.billDiscountPct || '0');
    setCharges(fromMinorUnits(found.chargesPaisa).toFixed(2));
    setChargesReason(found.chargesReason ?? '');
    setPaidAmount(fromMinorUnits(found.paidPaisa).toFixed(2));
    setPaymentAccountCode(found.paymentAccountCode || '1000');
    setNote(found.note || '');
    setLines(
      found.lines.map((l, idx) => ({
        rowKey: `${l.productId}_edit_${idx}`,
        productId: l.productId,
        entryUnit: l.entryUnit,
        ratePerEnteredUnit: l.ratePerEnteredUnit,
        paidQty: l.paidEntryQty,
        bonusQty: '0',
        discountPct: '0',
        discountAmount: '0',
      })),
    );
    setFormError('');
  }, [editDocId, loadSupplierReferences, purchaseDocs]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!contactId) {
      setFormError(t('purchase.supplierRequired'));
      return;
    }
    if (duplicateRefError) {
      setFormError(duplicateRefError);
      return;
    }
    if (lines.length === 0) {
      setFormError(t('purchase.itemsRequired'));
      return;
    }

    if (liveRateError) {
      setFormError(liveRateError);
      return;
    }

    for (const line of lines) {
      if (
        !isValidEntryQty(line.paidQty, line.entryUnit, false) ||
        !isValidEntryQty(line.bonusQty || '0', line.entryUnit, true)
      ) {
        setFormError(t('validation.invalidMeasurePrecision'));
        return;
      }
    }

    if (editingDoc) {
      // Backend/shared Zod schemas require a non-empty editReason for audit trails and journal notes.
      // Automatically attach a clear system label because the mandatory UI input was removed.
      const effectiveEditReason = 'Purchase invoice updated';
      const unchangedAutoPurchaseRef =
        !editingDoc.supplierRef &&
        trimmedSupplierRef === (editingDoc.supplierPurchaseRef ?? '').trim();
      const editPayload = {
        editReason: effectiveEditReason,
        expectedRevision: editingDoc.currentRevision ?? 1,
        contactId,
        supplierRef:
          useAutoSupplierRef || unchangedAutoPurchaseRef ? '' : trimmedSupplierRef,
        date,
        billDiscountPct: billDiscountPct.trim() || '0',
        charges: charges.trim() || '0',
        chargesReason: chargesReason.trim(),
        note: note.trim(),
        items: lines.map((l) => ({
          productId: l.productId,
          entryUnit: l.entryUnit,
          paidQty: l.paidQty.trim(),
          bonusQty: '0',
          ratePerEnteredUnit: l.ratePerEnteredUnit.trim() || '0',
          discountPct: '0',
          discountAmount: '0',
        })),
      };
      const parsedEdit = editPurchaseSchema.safeParse(editPayload);
      if (!parsedEdit.success) {
        setFormError(t(parsedEdit.error.issues[0]?.message ?? 'purchase.invalidBill'));
        return;
      }
      setSubmitting(true);
      const res = await erpService.editPurchaseInvoice(editingDoc.id, parsedEdit.data, {
        requestId: createRequestId(),
      });
      setSubmitting(false);
      if (!res.ok) {
        setFormError(t(res.error.message));
        return;
      }
      showToast(t('trade.editedSuccess', { defaultValue: 'Invoice {{ref}} updated.', ref: res.data.ref }), 'success');
      setSavedModalDoc(res.data);
      resetBill();
      await loadData();
      return;
    }

    const payload = {
      contactId,
      supplierRef: useAutoSupplierRef ? '' : trimmedSupplierRef,
      useAutoSupplierRef,
      date,
      paymentAccountCode,
      billDiscountPct: billDiscountPct.trim() || '0',
      charges: charges.trim() || '0',
      chargesReason: chargesReason.trim(),
      paidAmount: paidAmount.trim() || '0',
      addOwnCash: false,
      ownCashAmount: '0',
      ownCashNarration: '',
      note: note.trim(),
      items: lines.map((l) => ({
        productId: l.productId,
        entryUnit: l.entryUnit,
        paidQty: l.paidQty.trim(),
        bonusQty: '0',
        ratePerEnteredUnit: l.ratePerEnteredUnit.trim() || '0',
        discountPct: '0',
        discountAmount: '0',
      })),
    };

    const parsed = postPurchaseSchema.safeParse(payload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = issue?.path?.[0];
      let msgKey = issue?.message ?? 'purchase.invalidBill';
      if (msgKey === 'validation.invalidAmount') {
        if (field === 'paidAmount') msgKey = 'purchase.invalidPaidAmount';
        else if (field === 'ownCashAmount') msgKey = 'purchase.invalidOwnCashAmount';
        else if (field === 'charges') msgKey = 'purchase.invalidChargesAmount';
        else if (field === 'billDiscountPct') msgKey = 'purchase.invalidBillDiscount';
        else if (field === 'items') msgKey = 'purchase.invalidRateAmount';
      }
      setFormError(t(msgKey));
      return;
    }

    setSubmitting(true);
    const res = await erpService.postPurchase(parsed.data, {
      requestId: createRequestId(),
    });
    setSubmitting(false);

    if (!res.ok) {
      setFormError(t(res.error.message));
      return;
    }

    showToast(t('purchase.savedSuccess', { ref: res.data.ref }), 'success');
    setSavedModalDoc(res.data);
    resetBill();
    await loadData();
  };

  const columns: Array<EditableGridColumn<PurchaseDraftLine>> = [
    {
      key: 'item',
      header: t('purchase.itemCol'),
      width: '20%',
      renderCell: (row) => {
        const product = productMap.get(row.productId);
        return (
          <div onClick={() => setFocusedProductId(row.productId)}>
            <div className="truncate font-medium text-ink">
              {product ? (isUrdu && product.nameUr ? product.nameUr : product.name) : row.productId}
            </div>
            {product ? (
              <div className="text-[11px] text-muted">
                <bdi dir="ltr">{product.sku}</bdi>
              </div>
            ) : null}
          </div>
        );
      },
      footer: t('common.total'),
    },
    {
      key: 'packing',
      header: t('purchase.packingCol'),
      width: '8%',
      renderCell: (row) => {
        const product = productMap.get(row.productId);
        return <span className="text-[11.5px] text-muted">{product?.packing || '-'}</span>;
      },
    },
    {
      key: 'rate',
      header: t('purchase.rateCol'),
      width: '13%',
      align: 'end',
      renderCell: (row, idx) => {
        const rateErr = lineRateErrors.get(row.rowKey);
        const rateInvalid = Boolean(rateErr);
        const errId = `purchase-rate-err-${row.rowKey}`;
        return (
          <div>
            <Input
              id={`purchase-rate-${row.rowKey}`}
              type="number"
              dir="ltr"
              step="0.01"
              min="0"
              aria-label={`${t('purchase.rateCol')} ${idx + 1}`}
              aria-invalid={rateInvalid}
              aria-describedby={rateInvalid ? errId : undefined}
              className={
                rateInvalid
                  ? 'border-danger ring-1 ring-danger/40 focus:border-danger focus:ring-danger/30'
                  : undefined
              }
              value={row.ratePerEnteredUnit}
              onFocus={() => setFocusedProductId(row.productId)}
              onChange={(e) => {
                const nextRate = e.target.value;
                setFormError('');
                updateLine(idx, (prev) => {
                  const gross = safeDecimal(prev.paidQty).mul(safeDecimal(nextRate));
                  const pct = safeDecimal(prev.discountPct);
                  const nextDiscAmt = pct.gt(0)
                    ? roundMoney(gross.mul(pct).div(100)).toFixed(2)
                    : prev.discountAmount;
                  return { ...prev, ratePerEnteredUnit: nextRate, discountAmount: nextDiscAmt };
                });
              }}
            />
            {rateErr ? (
              <div
                id={errId}
                className="mt-1 text-start text-[11px] font-medium leading-tight text-danger"
              >
                {rateErr === 'negative'
                  ? t('purchase.invalidRateAmount')
                  : t('purchase.rateGreaterZeroShort')}
              </div>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'unitQty',
      header: t('purchase.unitCol'),
      width: '18%',
      renderCell: (row, idx) => {
        const product = productMap.get(row.productId);
        const compatibleUnits = product
          ? getCompatibleUnits(product.unit, unitSettings?.enabledUnits, product.packRatios)
          : [row.entryUnit];

        return (
          <div className="flex items-center gap-1">
            <Select
              value={row.entryUnit}
              className="w-[84px] shrink-0 px-1.5 text-[11.5px]"
              onChange={(e) => {
                const nextUnit = e.target.value;
                updateLine(idx, (prev, prod) => {
                  const convertedRate = prod
                    ? convertBaseRateToEntryRate(
                        prod.unit,
                        prod.cost,
                        nextUnit,
                        prod.packRatios,
                      )
                    : null;
                  const nextRate = convertedRate
                    ? convertedRate.toFixed(2)
                    : prev.ratePerEnteredUnit;
                  const gross = safeDecimal(prev.paidQty).mul(safeDecimal(nextRate));
                  const pct = safeDecimal(prev.discountPct);
                  const nextDiscAmt = pct.gt(0)
                    ? roundMoney(gross.mul(pct).div(100)).toFixed(2)
                    : '0';
                  return {
                    ...prev,
                    entryUnit: nextUnit,
                    ratePerEnteredUnit: nextRate,
                    discountAmount: nextDiscAmt,
                  };
                });
              }}
            >
              {compatibleUnits.map((u) => (
                <option key={u} value={u}>
                  {t(`units.names.${u}`, { defaultValue: u })}
                </option>
              ))}
            </Select>
            <Input
              type="number"
              dir="ltr"
              min="0"
              step={getUnitStep(row.entryUnit)}
              data-kb-enter-target="#purchase-item-picker"
              aria-label={`${t('purchase.qtyCol', 'Quantity')} ${idx + 1}`}
              value={row.paidQty}
              onFocus={() => setFocusedProductId(row.productId)}
              onChange={(e) => {
                const nextQty = e.target.value;
                updateLine(idx, (prev) => {
                  const gross = safeDecimal(nextQty).mul(safeDecimal(prev.ratePerEnteredUnit));
                  const pct = safeDecimal(prev.discountPct);
                  const nextDiscAmt = pct.gt(0)
                    ? roundMoney(gross.mul(pct).div(100)).toFixed(2)
                    : prev.discountAmount;
                  return { ...prev, paidQty: nextQty, discountAmount: nextDiscAmt };
                });
              }}
            />
          </div>
        );
      },
    },
    {
      key: 'gross',
      header: t('purchase.grossCol'),
      width: '10%',
      align: 'end',
      renderCell: (_row, idx) => (
        <span className="num">
          <bdi dir="ltr">{formatPaisa(billTotals.lines[idx]?.grossPaisa ?? 0)}</bdi>
        </span>
      ),
      footer: <bdi dir="ltr">{formatPaisa(billTotals.grossTotalPaisa)}</bdi>,
    },
    {
      key: 'total',
      header: t('purchase.totalCol'),
      width: '11%',
      align: 'end',
      renderCell: (_row, idx) => (
        <span className="num font-semibold text-navy">
          <bdi dir="ltr">{formatPaisa(billTotals.lines[idx]?.netBeforeBillPaisa ?? 0)}</bdi>
        </span>
      ),
      footer: <bdi dir="ltr">{formatPaisa(billTotals.subtotalPaisa)}</bdi>,
    },
  ];

  const focusedProduct = focusedProductId ? (productMap.get(focusedProductId) ?? null) : null;
  const focusedSummary = focusedProductId ? (summaryMap.get(focusedProductId) ?? null) : null;

  return (
    <div className="flex flex-col lg:h-full lg:min-h-0">
      <PageHeader
        compact
        title={
          editingDoc
            ? t('trade.editPurchaseTitle', {
                defaultValue: 'Edit Purchase Invoice {{ref}} (Rev #{{rev}})',
                ref: editingDoc.ref,
                rev: editingDoc.currentRevision ?? 1,
              })
            : t('purchase.title')
        }
        subtitle={t('purchase.subtitle')}
        actions={
          <Button type="button" size="sm" onClick={resetBill}>
            {editingDoc ? t('common.cancel') : t('purchase.newBill')}
          </Button>
        }
      />

      {editingDoc ? (
        <div className="mb-2 shrink-0 rounded-[6px] border border-brand/30 bg-brand-tint px-3 py-1.5 text-[12px] text-ink">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Editing {editingDoc.ref}</strong> · Original Total:{' '}
              <bdi dir="ltr">{formatPaisa(editingDoc.totalPaisa)}</bdi> · Already Paid (preserved):{' '}
              <bdi dir="ltr">{formatPaisa(editingDoc.paidPaisa)}</bdi>
            </span>
            <span className="font-semibold text-navy">
              Net Difference:{' '}
              <bdi dir="ltr">
                {billTotals.invoiceTotalPaisa - editingDoc.totalPaisa >= 0 ? '+' : ''}
                {formatPaisa(billTotals.invoiceTotalPaisa - editingDoc.totalPaisa)}
              </bdi>
            </span>
          </div>
        </div>
      ) : null}

      <form noValidate onSubmit={handleSave} className="flex flex-col lg:min-h-0 lg:flex-1">
        <Panel compact className="shrink-0">
          <div className="grid gap-x-4 gap-y-2 md:grid-cols-2 lg:grid-cols-12">
            <FormField
              compact
              label={t('purchase.supplier')}
              required
              className="min-w-0 lg:col-span-3"
            >
              <SearchCombobox
                className={COMPACT_INPUT_CLASS}
                options={supplierOptions}
                value={contactId}
                onChange={(v) => {
                  const changed = v !== contactId;
                  setContactId(v);
                  setFormError('');
                  if (changed) {
                    setSupplierRef('');
                    void loadSupplierReferences(v, true);
                  }
                }}
                placeholder={t('purchase.selectSupplier')}
                emptyText={t('common.noRecords')}
                ariaLabel={t('purchase.supplier')}
              />
            </FormField>

            <FormField compact label={t('purchase.invoiceNo')} className="min-w-0 lg:col-span-2">
              <Input
                type="text"
                readOnly
                className={COMPACT_INPUT_CLASS}
                value={t('purchase.autoNumber')}
              />
            </FormField>

            <FormField
              compact
              label={t('purchase.date')}
              required
              className="min-w-0 lg:col-span-3"
            >
              <Input
                type="date"
                max={businessDate}
                className={COMPACT_INPUT_CLASS}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </FormField>

            <FormField
              compact
              label={t('purchase.supplierRef')}
              htmlFor="purchase-supplier-ref"
              className="min-w-0 lg:col-span-4"
            >
              <SearchInputCombobox
                id="purchase-supplier-ref"
                className={COMPACT_INPUT_CLASS}
                options={supplierInvoiceOptions}
                value={supplierRef}
                onChange={(val) => {
                  setSupplierRef(val);
                  setFormError('');
                }}
                placeholder={t('purchase.supplierRefPlaceholder')}
                emptyText={
                  contactId
                    ? t('purchase.noSupplierRefs')
                    : t('purchase.selectSupplierForRefs')
                }
                customHintText={
                  contactId && !useAutoSupplierRef && !duplicateRefEntry
                    ? (query) => t('purchase.useNewSupplierRef', { value: query })
                    : undefined
                }
                activeBadge={isSuggestedExactMatch ? t('purchase.systemBadge') : undefined}
                selectOnAutoFocus={isSuggestedExactMatch}
                invalid={Boolean(duplicateRefEntry)}
                ariaLabel={t('purchase.supplierRef')}
                ariaDescribedBy={duplicateRefEntry ? 'purchase-supplier-ref-err' : undefined}
                clearLabel={t('purchase.clearRef')}
                toggleLabel={t('purchase.toggleRefs')}
                forceLtr
              />
              {duplicateRefEntry ? (
                <div
                  id="purchase-supplier-ref-err"
                  className="mt-0.5 flex flex-wrap items-center justify-between gap-1 text-[10.5px] font-medium leading-tight text-danger"
                >
                  <span>
                    {t('purchase.duplicateSupplierRefShort', {
                      ref: duplicateRefEntry.invoiceRef,
                    })}
                  </span>
                  {duplicateSupplierDoc ? (
                    <button
                      type="button"
                      onClick={() => setSavedModalDoc(duplicateSupplierDoc)}
                      className="underline hover:text-brand-hover"
                    >
                      {t('purchase.viewInvoice')} ({duplicateRefEntry.invoiceRef})
                    </button>
                  ) : null}
                </div>
              ) : contactId && supplierRefsData ? (
                <div className="mt-0.5 text-[10.5px] leading-tight text-muted">
                  {useAutoSupplierRef
                    ? t('purchase.autoRefActiveHint')
                    : t('purchase.externalRefActiveHint')}
                </div>
              ) : null}
            </FormField>
          </div>

          {selectedSupplier ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[11px] text-muted">
              <span>
                {t('purchase.phone')}:{' '}
                <strong className="text-ink">
                  <bdi dir="ltr">{selectedSupplier.phone || '-'}</bdi>
                </strong>
              </span>
              <span>
                {t('purchase.address')}:{' '}
                <strong className="text-ink">{selectedSupplier.address || '-'}</strong>
              </span>
            </div>
          ) : null}

          <div className="mt-2 border-t border-line-soft pt-2">
            <FormField compact label={t('purchase.addItemLabel')}>
              <SearchCombobox
                id="purchase-item-picker"
                className={COMPACT_INPUT_CLASS}
                options={productOptions}
                value={pickerProductId}
                onChange={handlePickProduct}
                onAfterSelect={() => {}}
                placeholder={t('purchase.selectProductPlaceholder')}
                emptyText={t('common.noRecords')}
                ariaLabel={t('purchase.addItemLabel')}
              />
            </FormField>
          </div>
        </Panel>

        <Panel
          compact
          padded={false}
          className="flex min-h-0 flex-1 flex-col"
          bodyClassName="flex min-h-0 flex-1 flex-col p-2"
        >
          <EditableGrid
            compact
            fillHeight
            columns={columns}
            rows={lines}
            getRowKey={(r) => r.rowKey}
            onRemoveRow={(idx) =>
              setLines((prev) => prev.filter((_, itemIdx) => itemIdx !== idx))
            }
            removeRowLabel={t('common.remove')}
            minHeightClass="min-h-[140px]"
            tableMinWidthClass="min-w-[820px]"
          />

          <div className="mt-1.5 flex shrink-0 flex-wrap items-center justify-between gap-2 text-[11.5px]">
            <div className="text-muted">
              {focusedProduct ? (
                <span>
                  <strong className="text-navy">
                    {isUrdu && focusedProduct.nameUr
                      ? focusedProduct.nameUr
                      : focusedProduct.name}
                  </strong>{' '}
                  · {t('purchase.availableStock')}:{' '}
                  <strong className="text-ink">
                    <bdi dir="ltr">
                      {focusedSummary?.onHandQty ?? '0'} {focusedProduct.unit}
                    </bdi>
                  </strong>{' '}
                  · {t('purchase.lastPurchaseRate')}:{' '}
                  <strong className="text-ink">
                    <bdi dir="ltr">
                      {focusedSummary?.lastPurchaseRate ?? focusedProduct.cost}
                    </bdi>
                  </strong>
                </span>
              ) : (
                <span>{t('purchase.itemsRequired')}</span>
              )}
            </div>
            <span className="num text-[11px] font-medium text-muted">
              {t('common.itemsCount', { count: lines.length, defaultValue: '{{count}} items' })}
            </span>
          </div>

          {visibleError ? (
            <div
              role="alert"
              className="mt-1.5 shrink-0 rounded-[5px] border border-[#f5c2c7] bg-[#fef2f2] px-2.5 py-1.5 text-[12px] font-medium text-danger"
            >
              {visibleError}
            </div>
          ) : null}
        </Panel>

        <Panel compact className="mb-0 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 rounded-[6px] border border-line bg-brand-tint px-3 py-2 text-[12px] tabular-nums">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <div className="flex items-center gap-2">
                <span className="text-muted">{t('purchase.grossTotal')}</span>
                <span className="num whitespace-nowrap font-medium text-ink">
                  <bdi dir="ltr">{formatPaisa(billTotals.grossTotalPaisa)}</bdi>
                </span>
              </div>
              {billTotals.billDiscountPaisa > 0 ? (
                <div className="flex items-center gap-2">
                  <span className="text-muted">{t('purchase.billDiscount')}</span>
                  <span className="num whitespace-nowrap text-ink">
                    <bdi dir="ltr">{formatPaisa(billTotals.billDiscountPaisa)}</bdi>
                  </span>
                </div>
              ) : null}
              {billTotals.chargesPaisa > 0 ? (
                <div className="flex items-center gap-2">
                  <span className="text-muted">Charges</span>
                  <span className="num whitespace-nowrap text-ink">
                    <bdi dir="ltr">{formatPaisa(billTotals.chargesPaisa)}</bdi>
                  </span>
                </div>
              ) : null}
              {paidPaisaPreview > 0 ? (
                <div className="flex items-center gap-2">
                  <span className="text-muted">{t('purchase.paidAmount')}</span>
                  <span className="num whitespace-nowrap text-ink">
                    <bdi dir="ltr">{formatPaisa(paidPaisaPreview)}</bdi>
                  </span>
                </div>
              ) : null}
              <div className="flex items-center gap-2 border-s border-line ps-4 text-[13.5px] font-semibold text-navy">
                <span>{t('purchase.netTotal')}</span>
                <span className="num whitespace-nowrap">
                  <bdi dir="ltr">{formatPaisa(billTotals.invoiceTotalPaisa)}</bdi>
                </span>
              </div>
              <div className="flex items-center gap-2 font-semibold text-brand">
                <span className="whitespace-nowrap">{t('purchase.outstanding')}</span>
                <span className="num whitespace-nowrap">
                  <bdi dir="ltr">{formatPaisa(outstandingPreviewPaisa)}</bdi>
                </span>
              </div>
            </div>

            <div className="ms-auto flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                onClick={() => (editingDoc ? navigate('/purchase/history') : resetBill())}
              >
                {t('common.cancel')}
              </Button>
              <Button type="submit" size="sm" variant="primary" disabled={submitting}>
                {editingDoc ? t('trade.saveChanges', 'Save Changes') : t('purchase.saveBill')}
              </Button>
            </div>
          </div>
        </Panel>
      </form>

      <PurchaseDocumentModal
        doc={savedModalDoc}
        contact={savedModalDoc ? contactMap.get(savedModalDoc.contactId) : undefined}
        accounts={accounts}
        open={!!savedModalDoc}
        onOpenChange={(open) => {
          if (!open) setSavedModalDoc(null);
        }}
      />
    </div>
  );
}
