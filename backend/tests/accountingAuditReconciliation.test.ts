import request from 'supertest';
import { app } from '../src/app';
import { disconnectPrisma, prisma } from '../src/lib/prisma';
import { resetIsolatedTestDb } from './helpers/testDb';

jest.setTimeout(30000);

async function provisionOwnerAndLogin(): Promise<string> {
  await request(app).post('/api/auth/setup-owner').send({
    displayName: 'Store Owner',
    username: 'owner',
    password: 'OwnerPass#2026',
    confirmPassword: 'OwnerPass#2026',
  });
  const res = await request(app).post('/api/auth/login').send({
    username: 'owner',
    password: 'OwnerPass#2026',
  });
  return res.body.token as string;
}

describe('Client02 Deep Accounting & Reporting Audit Reconciliation', () => {
  beforeEach(async () => {
    await resetIsolatedTestDb();
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it('ATS exact scenario: opening payable 20,835,190 + purchases 470,000 - payments 2,094,500 = 19,210,690 Payable (both new & legacy NULL header contactId)', async () => {
    const token = await provisionOwnerAndLogin();

    // Seed sufficient bank balance to pay 2,094,500
    await request(app)
      .post('/api/opening-balances/cash')
      .set('Authorization', `Bearer ${token}`)
      .send({ accountCode: '1010', amount: '5000000.00', date: '2026-12-01', note: 'Opening bank' })
      .expect(201);

    const supRes = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({ roleView: 'supplier', name: 'ATS', phone: '03001234567' })
      .expect(201);
    const supId = supRes.body.contact.id as string;

    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'ATS Cement',
        nameUr: 'اے ٹی ایس سیمنٹ',
        category: 'Building',
        measureCategory: 'Count',
        unit: 'Piece',
        minStock: '10',
        cost: '1000.00',
        wholesale: '1100.00',
        retail: '1200.00',
      })
      .expect(201);
    const prodId = prodRes.body.product.id as string;

    // 1. Opening Payable Rs. 20,835,190.00
    const openRes = await request(app)
      .post('/api/opening-balances/contact')
      .set('Authorization', `Bearer ${token}`)
      .send({
        roleView: 'supplier',
        contactId: supId,
        receivable: '0',
        payable: '20835190.00',
        date: '2026-12-01',
        note: 'ATS opening payable',
      })
      .expect(201);
    const openingJournalId = openRes.body.journalIds[0] as string;

    // Verify new posting carries header contactId
    const savedOpenJv = await prisma.journalEntry.findUniqueOrThrow({
      where: { id: openingJournalId },
    });
    expect(savedOpenJv.contactId).toBe(supId);

    // 2. Purchase Rs. 470,000.00
    await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${token}`)
      .send({
        contactId: supId,
        supplierRef: 'ATS-PUR-1',
        date: '2026-12-02',
        paymentAccountCode: '1010',
        paidAmount: '0',
        items: [{ productId: prodId, entryUnit: 'Piece', paidQty: '470', ratePerEnteredUnit: '1000.00' }],
      })
      .expect(201);

    // 3. Payment Rs. 2,094,500.00 (allocated oldest-first against Opening Payable)
    await request(app)
      .post('/api/payments/batch')
      .set('Authorization', `Bearer ${token}`)
      .send({
        routeKind: 'cashPayment',
        date: '2026-12-03',
        paymentAccountCode: '1010',
        rows: [{ targetId: supId, transactionType: 'purchase', amount: '2094500.00', narration: 'ATS payment' }],
      })
      .expect(201);

    const expectedPayablePaisa = 1_921_069_000; // Rs. 19,210,690.00

    const verifyAllViews = async () => {
      const [ledgerAll, ledgerAfterOpen, balancesRep, sideBal, glAp, tb, bs] = await Promise.all([
        request(app)
          .get(`/api/reports/contact-ledger?contactId=${supId}&roleScope=supplier&toDate=2026-12-03`)
          .set('Authorization', `Bearer ${token}`),
        request(app)
          .get(`/api/reports/contact-ledger?contactId=${supId}&roleScope=supplier&fromDate=2026-12-02&toDate=2026-12-03`)
          .set('Authorization', `Bearer ${token}`),
        request(app)
          .get('/api/reports/contact-balances?roleScope=supplier&asOfDate=2026-12-03')
          .set('Authorization', `Bearer ${token}`),
        request(app)
          .get(`/api/payments/contact-balances?contactId=${supId}`)
          .set('Authorization', `Bearer ${token}`),
        request(app)
          .get('/api/reports/general-ledger?accountCode=2000&toDate=2026-12-03')
          .set('Authorization', `Bearer ${token}`),
        request(app).get('/api/reports/trial-balance').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/reports/balance-sheet').set('Authorization', `Bearer ${token}`),
      ]);

      expect(ledgerAll.status).toBe(200);
      expect(ledgerAll.body.opening.netPositionPaisa).toBe(0);
      expect(ledgerAll.body.closing.payablePaisa).toBe(expectedPayablePaisa);
      expect(ledgerAll.body.closing.receivablePaisa).toBe(0);
      expect(ledgerAll.body.closing.netPositionPaisa).toBe(-expectedPayablePaisa);

      const openingRows = (ledgerAll.body.rows as Array<{ type: string; creditPaisa: number; sourceRefs?: string }>).filter(
        (r) => r.type === 'Opening',
      );
      expect(openingRows).toHaveLength(1);
      expect(openingRows[0]!.creditPaisa).toBe(2_083_519_000);
      expect(openingRows[0]!.sourceRefs).toMatch(/^OB-/);

      // Mid-period date range must carry opening in Balance Forward exactly once
      expect(ledgerAfterOpen.body.opening.payablePaisa).toBe(2_083_519_000);
      expect(ledgerAfterOpen.body.closing.payablePaisa).toBe(expectedPayablePaisa);
      expect(
        (ledgerAfterOpen.body.rows as Array<{ type: string }>).filter((r) => r.type === 'Opening'),
      ).toHaveLength(0);

      // All Supplier Balances & Payment Contact Balances & GL 2000 must match
      const atsRow = (balancesRep.body.rows as Array<{ contactId: string; payablePaisa: number; receivablePaisa: number }>).find(
        (r) => r.contactId === supId,
      );
      expect(atsRow?.payablePaisa).toBe(expectedPayablePaisa);
      expect(atsRow?.receivablePaisa).toBe(0);
      expect(balancesRep.body.totals.payableApPaisa).toBe(expectedPayablePaisa);

      expect(sideBal.body.balances[0].payableApPaisa).toBe(expectedPayablePaisa);
      expect(glAp.body.closingSignedPaisa).toBe(-expectedPayablePaisa);

      expect(tb.body.isBalanced).toBe(true);
      expect(bs.body.isBalanced).toBe(true);
      expect(bs.body.balanceDifferencePaisa).toBe(0);
    };

    // First verify with fixed header contactId
    await verifyAllViews();

    // Simulate legacy Client02 DB row where JournalEntry.contactId was NULL (ONLY inside isolated test DB)
    const triggerRow = await prisma.$queryRawUnsafe<Array<{ sql: string }>>(
      `SELECT sql FROM sqlite_master WHERE type='trigger' AND name='JournalEntry_prevent_posted_mutation'`,
    );
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS JournalEntry_prevent_posted_mutation`);
    try {
      await prisma.$executeRawUnsafe(
        `UPDATE "JournalEntry" SET "contactId" = NULL WHERE "id" = ?`,
        openingJournalId,
      );
    } finally {
      if (triggerRow[0]?.sql) {
        await prisma.$executeRawUnsafe(triggerRow[0].sql);
      }
    }

    const legacyOpen = await prisma.journalEntry.findUniqueOrThrow({ where: { id: openingJournalId } });
    expect(legacyOpen.contactId).toBeNull();

    // Even with NULL header contactId, ALL ledger & balance reports must still show 19,210,690 Payable!
    await verifyAllViews();
  });

  it('DANIAL MATERIAL scenario: opening receivable 500,000 + sales + partial receipts (paisa-exact reconciliation)', async () => {
    const token = await provisionOwnerAndLogin();

    const custRes = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({ roleView: 'customer', name: 'DANIAL MATERIAL', phone: '03005556677' })
      .expect(201);
    const custId = custRes.body.contact.id as string;

    await request(app)
      .post('/api/opening-balances/contact')
      .set('Authorization', `Bearer ${token}`)
      .send({
        roleView: 'customer',
        contactId: custId,
        receivable: '500000.00',
        payable: '0',
        date: '2026-12-01',
        note: 'DANIAL opening receivable',
      })
      .expect(201);

    // Receipt Rs. 198,999.88 against opening -> remaining Rs. 301,000.12
    await request(app)
      .post('/api/payments/batch')
      .set('Authorization', `Bearer ${token}`)
      .send({
        routeKind: 'cashReceipt',
        date: '2026-12-02',
        paymentAccountCode: '1000',
        rows: [{ targetId: custId, transactionType: 'sale', amount: '198999.88', narration: 'Partial receipt' }],
      })
      .expect(201);

    const [ledgerAll, ledgerMid, custBal, sideBal, glAr] = await Promise.all([
      request(app)
        .get(`/api/reports/contact-ledger?contactId=${custId}&roleScope=client&toDate=2026-12-02`)
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .get(`/api/reports/contact-ledger?contactId=${custId}&roleScope=client&fromDate=2026-12-02&toDate=2026-12-02`)
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .get('/api/reports/contact-balances?roleScope=client&asOfDate=2026-12-02')
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .get(`/api/payments/contact-balances?contactId=${custId}`)
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .get('/api/reports/general-ledger?accountCode=1100&toDate=2026-12-02')
        .set('Authorization', `Bearer ${token}`),
    ]);

    expect(ledgerAll.body.closing.receivablePaisa).toBe(30_100_012); // Rs. 301,000.12
    expect(ledgerAll.body.closing.netPositionPaisa).toBe(30_100_012);
    expect(ledgerMid.body.opening.receivablePaisa).toBe(50_000_000);
    expect(ledgerMid.body.closing.receivablePaisa).toBe(30_100_012);
    expect(custBal.body.totals.receivableArPaisa).toBe(30_100_012);
    expect(sideBal.body.balances[0].receivableArPaisa).toBe(30_100_012);
    expect(glAr.body.closingSignedPaisa).toBe(30_100_012);

    // Confirm legacy NULL header contactId on customer opening still yields exact 301,000.12
    const openJv = await prisma.journalEntry.findFirstOrThrow({ where: { entryType: 'Opening', contactId: custId } });
    const triggerRow = await prisma.$queryRawUnsafe<Array<{ sql: string }>>(
      `SELECT sql FROM sqlite_master WHERE type='trigger' AND name='JournalEntry_prevent_posted_mutation'`,
    );
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS JournalEntry_prevent_posted_mutation`);
    try {
      await prisma.$executeRawUnsafe(`UPDATE "JournalEntry" SET "contactId" = NULL WHERE "id" = ?`, openJv.id);
    } finally {
      if (triggerRow[0]?.sql) await prisma.$executeRawUnsafe(triggerRow[0].sql);
    }

    const legacyLedger = await request(app)
      .get(`/api/reports/contact-ledger?contactId=${custId}&roleScope=client&toDate=2026-12-02`)
      .set('Authorization', `Bearer ${token}`);
    expect(legacyLedger.body.closing.receivablePaisa).toBe(30_100_012);
    expect(
      (legacyLedger.body.rows as Array<{ type: string }>).filter((r) => r.type === 'Opening'),
    ).toHaveLength(1);
  });

  it('reconciles dual-role party opening balances, advances (1110/2010), multi-contact JV attribution, and legacy adjustment type filter', async () => {
    const token = await provisionOwnerAndLogin();

    await request(app)
      .post('/api/opening-balances/cash')
      .set('Authorization', `Bearer ${token}`)
      .send({ accountCode: '1000', amount: '100000.00', date: '2026-12-01', note: 'Cash' })
      .expect(201);

    const partyRes = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({ roleView: 'party', name: 'Dual Party Co', phone: '03009998811' })
      .expect(201);
    const partyId = partyRes.body.contact.id as string;

    const custBRes = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({ roleView: 'customer', name: 'Customer B', phone: '03009998822' })
      .expect(201);
    const custBId = custBRes.body.contact.id as string;

    // Opening AR 12,000 + Opening AP 5,000 on dual party
    await request(app)
      .post('/api/opening-balances/contact')
      .set('Authorization', `Bearer ${token}`)
      .send({
        roleView: 'party',
        contactId: partyId,
        receivable: '12000.00',
        payable: '5000.00',
        date: '2026-12-01',
        note: 'Party dual opening',
      })
      .expect(201);

    // Agreed set-off 3,000 -> AR 9,000, AP 2,000, Net 7,000 Receivable
    await request(app)
      .post('/api/payments/party-setoff')
      .set('Authorization', `Bearer ${token}`)
      .send({ contactId: partyId, date: '2026-12-02', amount: '3000.00', note: 'Setoff' })
      .expect(201);

    // Customer advance 1,000 (2010 Cr) & Supplier advance 400 (1110 Dr)
    await request(app)
      .post('/api/payments/batch')
      .set('Authorization', `Bearer ${token}`)
      .send({
        routeKind: 'partyReceipt',
        date: '2026-12-02',
        paymentAccountCode: '1000',
        rows: [{ targetId: partyId, transactionType: 'clientAdvance', amount: '1000.00' }],
      })
      .expect(201);
    await request(app)
      .post('/api/payments/batch')
      .set('Authorization', `Bearer ${token}`)
      .send({
        routeKind: 'partyPayment',
        date: '2026-12-02',
        paymentAccountCode: '1000',
        rows: [{ targetId: partyId, transactionType: 'supplierAdvance', amount: '400.00' }],
      })
      .expect(201);

    // Insert a balanced multi-contact adjustment JV (header contactId = NULL) to verify strict per-line attribution
    const owner = await prisma.user.findUniqueOrThrow({ where: { username: 'owner' } });
    const draft = await prisma.journalEntry.create({
      data: {
        ref: 'JV-MULTI-01',
        businessDate: '2026-12-02',
        entryType: 'adjustment', // legacy lowercase casing
        status: 'DRAFT',
        description: 'Reclassify AR from Dual Party to Customer B',
        contactId: null,
        actorUserId: owner.id,
        actorName: owner.displayName,
      },
    });
    await prisma.journalLine.createMany({
      data: [
        {
          entryId: draft.id,
          lineIndex: 0,
          accountCode: '1100',
          debitPaisa: 50000n, // Rs. 500 -> Customer B
          creditPaisa: 0n,
          contactId: custBId,
          note: 'Transfer to B',
        },
        {
          entryId: draft.id,
          lineIndex: 1,
          accountCode: '1100',
          debitPaisa: 0n,
          creditPaisa: 50000n, // Rs. 500 -> Party
          contactId: partyId,
          note: 'Transfer from Party',
        },
      ],
    });
    await prisma.journalEntry.update({ where: { id: draft.id }, data: { status: 'POSTED' } });

    const [partyLedger, custBLedger, dailyAdj] = await Promise.all([
      request(app)
        .get(`/api/reports/contact-ledger?contactId=${partyId}&roleScope=party&toDate=2026-12-02`)
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .get(`/api/reports/contact-ledger?contactId=${custBId}&roleScope=client&toDate=2026-12-02`)
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .get('/api/reports/daily-transactions?entryType=Adjustment&toDate=2026-12-02')
        .set('Authorization', `Bearer ${token}`),
    ]);

    // Party: AR = 9,000 - 500 = 8,500; AP = 2,000; SA = 400; CA = 1,000 -> Net = 8,500 + 400 - 2,000 - 1,000 = 5,900
    expect(partyLedger.body.closing.sides.receivableArPaisa).toBe(850_000);
    expect(partyLedger.body.closing.sides.payableApPaisa).toBe(200_000);
    expect(partyLedger.body.closing.sides.supplierAdvancePaisa).toBe(40_000);
    expect(partyLedger.body.closing.sides.customerAdvancePaisa).toBe(100_000);
    expect(partyLedger.body.closing.netPositionPaisa).toBe(590_000);

    // Customer B MUST only see its own Rs. 500 Dr line, NOT Party's Rs. 500 Cr line!
    expect(custBLedger.body.closing.receivablePaisa).toBe(50_000);
    expect(custBLedger.body.rows).toHaveLength(1);
    expect(custBLedger.body.rows[0].debitPaisa).toBe(50_000);

    // Daily transactions 'Adjustment' filter matches legacy lowercase 'adjustment'
    expect(
      (dailyAdj.body.rows as Array<{ ref: string }>).some((r) => r.ref === 'JV-MULTI-01'),
    ).toBe(true);
  });

  it('reconciles Sale Summary item names, charges + returns across P&L, Product Profitability, and Sale Summary (with FIFO COGS & category filter)', async () => {
    const token = await provisionOwnerAndLogin();

    await request(app)
      .post('/api/opening-balances/cash')
      .set('Authorization', `Bearer ${token}`)
      .send({ accountCode: '1000', amount: '50000.00', date: '2026-12-01', note: 'Open cash' })
      .expect(201);

    const sup = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({ roleView: 'supplier', name: 'Profit Sup', phone: '03001119900' })
      .expect(201);
    const cust = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${token}`)
      .send({ roleView: 'customer', name: 'Profit Cust', phone: '03001119901' })
      .expect(201);

    const prodA = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Steel Kettle',
        nameUr: 'اسٹیل کیتلی',
        category: 'Kitchen',
        measureCategory: 'Count',
        unit: 'Piece',
        minStock: '1',
        cost: '100.00',
        wholesale: '200.00',
        retail: '250.00',
      })
      .expect(201);
    const prodB = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Glass Mug',
        nameUr: 'شیشے کا مگ',
        category: 'Glassware',
        measureCategory: 'Count',
        unit: 'Piece',
        minStock: '1',
        cost: '50.00',
        wholesale: '90.00',
        retail: '100.00',
      })
      .expect(201);

    const prodAId = prodA.body.product.id as string;
    const prodBId = prodB.body.product.id as string;

    // FIFO layers for Steel Kettle: 10 @ 100 then 10 @ 150; Glass Mug: 10 @ 50
    await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${token}`)
      .send({
        contactId: sup.body.contact.id,
        supplierRef: 'P-FIFO-1',
        date: '2026-12-01',
        paymentAccountCode: '1000',
        paidAmount: '1500.00',
        items: [
          { productId: prodAId, entryUnit: 'Piece', paidQty: '10', ratePerEnteredUnit: '100.00' },
          { productId: prodBId, entryUnit: 'Piece', paidQty: '10', ratePerEnteredUnit: '50.00' },
        ],
      })
      .expect(201);
    await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${token}`)
      .send({
        contactId: sup.body.contact.id,
        supplierRef: 'P-FIFO-2',
        date: '2026-12-01',
        paymentAccountCode: '1000',
        paidAmount: '1500.00',
        items: [{ productId: prodAId, entryUnit: 'Piece', paidQty: '10', ratePerEnteredUnit: '150.00' }],
      })
      .expect(201);

    // Sale with billDiscountPct 10% AND delivery charges Rs. 200 (4100 Other Operating Income)
    const saleRes = await request(app)
      .post('/api/sales')
      .set('Authorization', `Bearer ${token}`)
      .send({
        mode: 'credit',
        saleType: 'Retail',
        contactId: cust.body.contact.id,
        date: '2026-12-02',
        paymentAccountCode: '1000',
        tenderAmount: '0',
        billDiscountPct: '10',
        charges: '200.00',
        chargesReason: 'Delivery Charges',
        items: [
          { productId: prodAId, entryUnit: 'Piece', paidQty: '12', ratePerEnteredUnit: '250.00' },
          { productId: prodBId, entryUnit: 'Piece', paidQty: '4', ratePerEnteredUnit: '100.00' },
        ],
      })
      .expect(201);
    const saleId = saleRes.body.sale.id as string;

    // Partial resellable return of 2 Steel Kettles
    await request(app)
      .post('/api/sales/returns')
      .set('Authorization', `Bearer ${token}`)
      .send({
        saleDocId: saleId,
        date: '2026-12-02',
        reason: 'Customer returned 2 kettles',
        disposition: 'resellable',
        refundMode: 'credit_only',
        items: [{ lineIndex: 0, returnEntryQty: '2' }],
      })
      .expect(201);

    // Operating expense Rs. 250
    await request(app)
      .post('/api/payments/batch')
      .set('Authorization', `Bearer ${token}`)
      .send({
        routeKind: 'expenses',
        date: '2026-12-02',
        paymentAccountCode: '1000',
        rows: [{ targetId: '6-001', transactionType: 'expense', amount: '250.00', narration: 'Rent' }],
      })
      .expect(201);

    const [pnl, prodAll, prodKitchen, salesSum, salesPage1, salesSearch, purSum, expDet, tb, bs] =
      await Promise.all([
        request(app).get('/api/reports/profit-loss?fromDate=2026-12-02&toDate=2026-12-02').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/reports/product-profitability?fromDate=2026-12-02&toDate=2026-12-02').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/reports/product-profitability?fromDate=2026-12-02&toDate=2026-12-02&category=Kitchen').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/reports/sales-summary?fromDate=2026-12-02&toDate=2026-12-02').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/reports/sales-summary?fromDate=2026-12-02&toDate=2026-12-02&page=1&pageSize=1').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/reports/sales-summary?fromDate=2026-12-02&toDate=2026-12-02&search=Kettle').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/reports/purchase-summary?fromDate=2026-12-01&toDate=2026-12-01').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/reports/expenses-detail?fromDate=2026-12-02&toDate=2026-12-02').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/reports/trial-balance').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/reports/balance-sheet').set('Authorization', `Bearer ${token}`),
      ]);

    // ExpensesDetailReportRow contract matches shared ExpensesDetailReportRow (accountName & description)
    expect(expDet.status).toBe(200);
    expect(expDet.body.operatingExpensesPaisa).toBe(25_000);
    expect(expDet.body.rows).toHaveLength(1);
    expect(expDet.body.rows[0]).toMatchObject({
      accountCode: '6-001',
      accountName: expect.any(String),
      description: 'Rent',
      paymentAccountCode: '1000',
      amountPaisa: 25_000,
      actorName: 'Store Owner',
    });
    expect(expDet.body.rows[0]).not.toHaveProperty('note');

    // Product Profitability MUST reconcile EXACTLY with P&L Net Sales (4000+4010), COGS (5000), and Gross Profit!
    expect(prodAll.body.totals.netSalesPaisa).toBe(pnl.body.netSalesPaisa);
    expect(prodAll.body.totals.fifoCogsPaisa).toBe(pnl.body.cogsPaisa);
    expect(prodAll.body.totals.grossProfitPaisa).toBe(pnl.body.grossProfitPaisa);

    // Sale Summary MUST also reconcile Net Sales, COGS, Gross Profit to the exact paisa despite charges + partial returns!
    expect(salesSum.body.totals.netSalesPaisa).toBe(pnl.body.netSalesPaisa);
    expect(salesSum.body.totals.cogsPaisa).toBe(pnl.body.cogsPaisa);
    expect(salesSum.body.totals.grossProfitPaisa).toBe(pnl.body.grossProfitPaisa);

    // Sale Summary & Purchase Summary MUST expose real item names and support product-name search
    expect(salesSum.body.rows[0].lines).toHaveLength(2);
    expect(salesSum.body.rows[0].lines[0].productName).toBe('Steel Kettle');
    expect(salesSum.body.rows[0].lines[0].productNameUr).toBe('اسٹیل کیتلی');
    expect(salesSum.body.rows[0].lines[1].productName).toBe('Glass Mug');
    expect(salesSearch.body.totalCount).toBe(1);
    expect(salesPage1.body.rows).toHaveLength(1);
    expect(salesPage1.body.totals.netSalesPaisa).toBe(pnl.body.netSalesPaisa);

    const p1With2Items = (purSum.body.rows as Array<{ lines: Array<{ productName: string }> }>).find(
      (r) => r.lines.length === 2,
    );
    expect(p1With2Items?.lines.map((l) => l.productName)).toEqual(['Steel Kettle', 'Glass Mug']);

    // Category filter scopes ONLY Product Profitability; P&L keeps full workspace operating income/expenses
    expect(prodKitchen.body.rows).toHaveLength(1);
    expect(prodKitchen.body.rows[0].name).toBe('Steel Kettle');
    expect(prodKitchen.body.totals.netSalesPaisa).toBeLessThan(pnl.body.netSalesPaisa);
    expect(pnl.body.otherOperatingIncomePaisa).toBeGreaterThan(0);
    expect(pnl.body.operatingExpensesPaisa).toBe(25_000);

    // Trial Balance & Balance Sheet MUST remain exact
    expect(tb.body.isBalanced).toBe(true);
    expect(bs.body.isBalanced).toBe(true);
    expect(bs.body.balanceDifferencePaisa).toBe(0);
  });
});
