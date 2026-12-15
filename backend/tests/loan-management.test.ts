import assert from 'node:assert/strict';
import express from 'express';
import { EventEmitter } from 'node:events';
import {
  addMonthsClamped,
  calculatePeriodInterest,
  diffDays,
  generateDueSchedule,
  toInr,
  toPaise,
} from '../services/interest-calculator.service';
import { computeRepaymentPreview } from '../services/repayment.service';
import { evaluateCustomerRisk } from '../services/risk.service';
import { signAuthToken } from '../utils/auth.util';

function testMonthlyInterestAndLeapYears() {
  // Case 1: ₹10,000 @ 2% for 2 months = ₹400 interest, ₹10,400 total
  const res = calculatePeriodInterest({
    principalPaise: toPaise(10000),
    outstandingPrincipalPaise: toPaise(10000),
    interestConfig: {
      method: 'monthly',
      ratePercent: 2,
      periodDays: 1,
      periodAmountPaise: 0,
      customRule: null,
      customAmountPaise: 0,
      principalBasis: 'original_principal',
    },
    repaymentConfig: {
      collectionMode: 'mandatory_monthly',
      interestMandatory: true,
      allowPrincipalInstallments: true,
      defaultAllocation: 'interest_first',
    },
    fromDate: '2026-01-10',
    asOfDate: '2026-03-10',
    startDate: '2026-01-10',
    expectedRecoveryDate: '2026-03-10',
  });

  assert.equal(res.completedMonths, 2);
  assert.equal(res.extraDays, 0);
  assert.equal(toInr(res.monthlyInterestPaise), 200);
  assert.equal(toInr(res.calculatedInterestPaise), 400);

  // Mandatory monthly due entries
  const schedule = generateDueSchedule({
    principalPaise: toPaise(10000),
    interestConfig: {
      method: 'monthly',
      ratePercent: 2,
      periodDays: 1,
      periodAmountPaise: 0,
      customRule: null,
      customAmountPaise: 0,
      principalBasis: 'original_principal',
    },
    repaymentConfig: {
      collectionMode: 'mandatory_monthly',
      interestMandatory: true,
      allowPrincipalInstallments: true,
      defaultAllocation: 'interest_first',
    },
    startDate: '2026-01-10',
    expectedRecoveryDate: '2026-03-10',
  });
  assert.equal(schedule.length, 2);
  assert.equal(schedule[0].dueDate, '2026-02-10');
  assert.equal(schedule[1].dueDate, '2026-03-10');
  assert.equal(toInr(schedule[0].expectedInterestPaise), 200);

  // Leap year and month-end clamping
  assert.equal(addMonthsClamped('2024-01-31', 1), '2024-02-29');
  assert.equal(addMonthsClamped('2025-01-31', 1), '2025-02-28');
  assert.equal(diffDays('2024-02-28', '2024-03-01'), 2);
  assert.equal(diffDays('2025-02-28', '2025-03-01'), 1);
}

function testDailyFixedPeriodAndAdjustments() {
  // Case 2: ₹20,000, ₹1,000 per 6 days
  const baseConfig = {
    method: 'daily_period' as const,
    ratePercent: 0,
    periodDays: 6,
    periodAmountPaise: toPaise(1000),
    customRule: null,
    customAmountPaise: 0,
    principalBasis: 'original_principal' as const,
  };
  const repaymentConfig = {
    collectionMode: 'mandatory_periodic' as const,
    interestMandatory: true,
    allowPrincipalInstallments: true,
    defaultAllocation: 'interest_first' as const,
  };

  // Day 6 = exact ₹1,000
  const day6 = calculatePeriodInterest({
    principalPaise: toPaise(20000),
    outstandingPrincipalPaise: toPaise(20000),
    interestConfig: baseConfig,
    repaymentConfig,
    fromDate: '2026-05-01',
    asOfDate: '2026-05-07',
    startDate: '2026-05-01',
    expectedRecoveryDate: '2026-05-07',
  });
  assert.equal(day6.chargeableDays, 6);
  assert.equal(toInr(day6.dailyInterestPaise), 166.67);
  assert.equal(toInr(day6.calculatedInterestPaise), 1000);

  // Day 7 = ₹1,166.67, then admin rounds to ₹1,200 (+33.33) and discounts ₹100 -> final ₹1,100
  const preview = computeRepaymentPreview({
    loan: {
      principalPaise: toPaise(20000),
      outstandingPrincipalPaise: toPaise(20000),
      accruedInterestSnapshotPaise: 0,
      interestPaidPaise: 0,
      startDate: '2026-05-01',
      expectedRecoveryDate: '2026-05-07',
      lastInterestCalcDate: '2026-05-01',
      interestConfig: baseConfig,
      repaymentConfig,
      status: 'active',
    },
    paymentDate: '2026-05-08',
    amountPaidPaise: toPaise(1100),
    adjustedInterestPaise: toPaise(1200),
    discountPaise: toPaise(100),
    adjustmentReason: 'Rounded up to 1200 then gave 100 discount',
  });
  assert.equal(preview.chargeableDays, 7);
  assert.equal(toInr(preview.calculatedTotalInterestDuePaise), 1166.67);
  assert.equal(toInr(preview.finalInterestDuePaise), 1100);
  assert.equal(toInr(preview.interestAllocatedPaise), 1100);
  assert.equal(toInr(preview.outstandingPrincipalAfterPaise), 20000);

  // Adjustment without reason must fail
  assert.throws(
    () =>
      computeRepaymentPreview({
        loan: {
          principalPaise: toPaise(20000),
          outstandingPrincipalPaise: toPaise(20000),
          accruedInterestSnapshotPaise: 0,
          interestPaidPaise: 0,
          startDate: '2026-05-01',
          expectedRecoveryDate: '2026-05-07',
          lastInterestCalcDate: '2026-05-01',
          interestConfig: baseConfig,
          repaymentConfig,
          status: 'active',
        },
        paymentDate: '2026-05-08',
        amountPaidPaise: toPaise(1100),
        discountPaise: toPaise(66.67),
      }),
    /adjustment reason is required/i
  );
}

function testCustomAndInterestFree() {
  const rep = {
    collectionMode: 'partial_anytime' as const,
    interestMandatory: false,
    allowPrincipalInstallments: true,
    defaultAllocation: 'interest_first' as const,
  };

  // ₹500 every 10 days -> day 20 = ₹1,000
  const every10Days = calculatePeriodInterest({
    principalPaise: toPaise(50000),
    outstandingPrincipalPaise: toPaise(50000),
    interestConfig: {
      method: 'custom',
      ratePercent: 0,
      periodDays: 10,
      periodAmountPaise: 0,
      customRule: 'fixed_per_days',
      customAmountPaise: toPaise(500),
      principalBasis: 'original_principal',
    },
    repaymentConfig: rep,
    fromDate: '2026-01-01',
    asOfDate: '2026-01-21',
    startDate: '2026-01-01',
    expectedRecoveryDate: null,
  });
  assert.equal(toInr(every10Days.calculatedInterestPaise), 1000);

  // ₹2,000 every month -> 2 months = ₹4,000
  const everyMonth = calculatePeriodInterest({
    principalPaise: toPaise(50000),
    outstandingPrincipalPaise: toPaise(50000),
    interestConfig: {
      method: 'custom',
      ratePercent: 0,
      periodDays: 1,
      periodAmountPaise: 0,
      customRule: 'fixed_per_month',
      customAmountPaise: toPaise(2000),
      principalBasis: 'original_principal',
    },
    repaymentConfig: rep,
    fromDate: '2026-01-01',
    asOfDate: '2026-03-01',
    startDate: '2026-01-01',
    expectedRecoveryDate: null,
  });
  assert.equal(toInr(everyMonth.calculatedInterestPaise), 4000);

  // ₹100 per day -> 15 days = ₹1,500
  const perDay = calculatePeriodInterest({
    principalPaise: toPaise(50000),
    outstandingPrincipalPaise: toPaise(50000),
    interestConfig: {
      method: 'custom',
      ratePercent: 0,
      periodDays: 1,
      periodAmountPaise: 0,
      customRule: 'per_day',
      customAmountPaise: toPaise(100),
      principalBasis: 'original_principal',
    },
    repaymentConfig: rep,
    fromDate: '2026-01-01',
    asOfDate: '2026-01-16',
    startDate: '2026-01-01',
    expectedRecoveryDate: null,
  });
  assert.equal(toInr(perDay.calculatedInterestPaise), 1500);

  // Interest-free -> ₹0
  const free = calculatePeriodInterest({
    principalPaise: toPaise(50000),
    outstandingPrincipalPaise: toPaise(50000),
    interestConfig: {
      method: 'interest_free',
      ratePercent: 0,
      periodDays: 1,
      periodAmountPaise: 0,
      customRule: null,
      customAmountPaise: 0,
      principalBasis: 'original_principal',
    },
    repaymentConfig: rep,
    fromDate: '2026-01-01',
    asOfDate: '2026-04-01',
    startDate: '2026-01-01',
    expectedRecoveryDate: null,
  });
  assert.equal(free.calculatedInterestPaise, 0);
}

function testPartialPaymentAllocations() {
  // Principal ₹20,000 + ₹1,000 accrued snapshot interest, pay ₹5,000
  const mockLoan = {
    principalPaise: toPaise(20000),
    outstandingPrincipalPaise: toPaise(20000),
    accruedInterestSnapshotPaise: toPaise(1000),
    interestPaidPaise: 0,
    startDate: '2026-01-01',
    expectedRecoveryDate: null,
    lastInterestCalcDate: '2026-01-01',
    interestConfig: {
      method: 'interest_free' as const,
      ratePercent: 0,
      periodDays: 1,
      periodAmountPaise: 0,
      customRule: null,
      customAmountPaise: 0,
      principalBasis: 'original_principal' as const,
    },
    repaymentConfig: {
      collectionMode: 'partial_anytime' as const,
      interestMandatory: false,
      allowPrincipalInstallments: true,
      defaultAllocation: 'interest_first' as const,
    },
    status: 'active' as const,
  };

  const intFirst = computeRepaymentPreview({
    loan: mockLoan,
    paymentDate: '2026-01-10',
    amountPaidPaise: toPaise(5000),
    allocationMode: 'interest_first',
  });
  assert.equal(toInr(intFirst.interestAllocatedPaise), 1000);
  assert.equal(toInr(intFirst.principalAllocatedPaise), 4000);
  assert.equal(toInr(intFirst.outstandingPrincipalAfterPaise), 16000);
  assert.equal(toInr(intFirst.outstandingInterestAfterPaise), 0);

  const prinFirst = computeRepaymentPreview({
    loan: mockLoan,
    paymentDate: '2026-01-10',
    amountPaidPaise: toPaise(5000),
    allocationMode: 'principal_first',
  });
  assert.equal(toInr(prinFirst.principalAllocatedPaise), 5000);
  assert.equal(toInr(prinFirst.interestAllocatedPaise), 0);
  assert.equal(toInr(prinFirst.outstandingPrincipalAfterPaise), 15000);
  assert.equal(toInr(prinFirst.outstandingInterestAfterPaise), 1000);

  const customAlloc = computeRepaymentPreview({
    loan: mockLoan,
    paymentDate: '2026-01-10',
    amountPaidPaise: toPaise(5000),
    allocationMode: 'custom',
    customInterestAllocatedPaise: toPaise(500),
    customPrincipalAllocatedPaise: toPaise(4500),
  });
  assert.equal(toInr(customAlloc.interestAllocatedPaise), 500);
  assert.equal(toInr(customAlloc.principalAllocatedPaise), 4500);
  assert.equal(toInr(customAlloc.outstandingPrincipalAfterPaise), 15500);
  assert.equal(toInr(customAlloc.outstandingInterestAfterPaise), 500);
}

function testRiskThresholdLevels() {
  const normal = evaluateCustomerRisk([
    { status: 'active', outstandingPrincipalPaise: toPaise(50000) },
    { status: 'closed', outstandingPrincipalPaise: toPaise(200000) },
  ]);
  assert.equal(normal.riskLevel, 'normal');
  assert.equal(normal.activeLoanCount, 1);

  const warning = evaluateCustomerRisk([
    { status: 'active', outstandingPrincipalPaise: toPaise(120000) },
  ]);
  assert.equal(warning.riskLevel, 'warning');

  const highRisk = evaluateCustomerRisk([
    { status: 'active', outstandingPrincipalPaise: toPaise(65000) },
    { status: 'overdue', outstandingPrincipalPaise: toPaise(100000) },
  ]);
  assert.equal(highRisk.riskLevel, 'high_risk');
  assert.equal(highRisk.activeLoanCount, 2);
  assert.equal(toInr(highRisk.totalActiveOutstandingPrincipalPaise), 165000);
  assert.equal(toInr(highRisk.excessAmountPaise), 15000);
  assert.equal(highRisk.bannerMessage, 'HIGH RISK – CUSTOMER EXCEEDED ₹1,50,000 LIMIT');
}

function invokeApp(
  app: express.Express,
  method: string,
  url: string,
  body?: any,
  headers: Record<string, string> = {},
  rawMultipartBuffer?: Buffer
): Promise<{ status: number; data: any }> {
  return new Promise((resolve, reject) => {
    const req: any = new EventEmitter();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = { 'content-type': 'application/json', ...headers };
    req.body = body;
    if (rawMultipartBuffer) {
      req.rawMultipartBuffer = rawMultipartBuffer;
    }
    req.socket = {};
    req.connection = {};

    const res: any = new EventEmitter();
    let statusCode = 200;
    const resHeaders: Record<string, any> = {};
    res.statusCode = 200;
    res.locals = {};
    res.setHeader = (k: string, v: any) => (resHeaders[k.toLowerCase()] = v);
    res.getHeader = (k: string) => resHeaders[k.toLowerCase()];
    res.removeHeader = (k: string) => delete resHeaders[k.toLowerCase()];
    res.status = (code: number) => {
      statusCode = code;
      res.statusCode = code;
      return res;
    };
    res.set = (k: string, v: any) => {
      res.setHeader(k, v);
      return res;
    };
    res.json = (payload: any) => {
      resolve({ status: statusCode, data: payload });
      return res;
    };
    res.send = (payload: any) => {
      resolve({ status: statusCode, data: typeof payload === 'string' ? JSON.parse(payload) : payload });
      return res;
    };
    res.end = () => resolve({ status: statusCode, data: null });

    app(req, res, (err: any) => {
      if (err) reject(err);
      else resolve({ status: 404, data: { message: 'Not found' } });
    });
  });
}

async function testRouteIntegration() {
  const { Admin } = await import('../models/admin.model');
  const { Attachment } = await import('../models/attachment.model');
  const { AuditLog } = await import('../models/audit-log.model');
  const { Customer } = await import('../models/customer.model');
  const { DueEntry } = await import('../models/due-entry.model');
  const { Loan } = await import('../models/loan.model');
  const { LoanRenewal } = await import('../models/loan-renewal.model');
  const { Transaction } = await import('../models/transaction.model');
  const attachmentRoutes = (await import('../routes/attachment.route')).default;
  const customerRoutes = (await import('../routes/customer.route')).default;
  const dashboardRoutes = (await import('../routes/dashboard.route')).default;
  const loanRoutes = (await import('../routes/loan.route')).default;
  const transactionRoutes = (await import('../routes/transaction.route')).default;
  const { parseMultipartBuffer, detectImageMime, removeDiskFilesSafely, ATTACHMENTS_ROOT_DIR } =
    await import('../utils/upload.util');

  const customers: any[] = [];
  const loans: any[] = [];
  const dues: any[] = [];
  const txs: any[] = [];
  const auditLogs: any[] = [];
  const renewals: any[] = [];
  const attachments: any[] = [];

  const oid = (n: number) => `${n}`.padStart(24, '0');
  let seq = 1;

  (Admin as any).findById = async () => ({
    _id: { toString: () => oid(99) },
    name: 'Test Admin',
    email: 'admin@test.com',
  });

  (Customer as any).create = async (data: any) => {
    const id = oid(seq++);
    const doc = { ...data, _id: { toString: () => id }, createdAt: new Date() };
    customers.push(doc);
    return doc;
  };
  (Customer as any).find = () => {
    const res: any = Promise.resolve([...customers]);
    res.sort = async () => [...customers];
    return res;
  };
  (Customer as any).findById = async (id: string) =>
    customers.find((c) => c._id.toString() === id) ?? null;
  (Customer as any).deleteOne = async (filter: any) => {
    const id = filter?._id?.toString();
    const idx = customers.findIndex((c) => c._id.toString() === id);
    if (idx !== -1) customers.splice(idx, 1);
    return { deletedCount: idx !== -1 ? 1 : 0 };
  };

  const removeByCustomerId = (arr: any[], filter: any) => {
    const cid = filter?.customerId?.toString();
    if (!cid) return { deletedCount: 0 };
    let count = 0;
    for (let i = arr.length - 1; i >= 0; i -= 1) {
      if (arr[i].customerId?.toString() === cid) {
        arr.splice(i, 1);
        count += 1;
      }
    }
    return { deletedCount: count };
  };
  (Loan as any).deleteMany = async (f: any) => removeByCustomerId(loans, f);
  (DueEntry as any).deleteMany = async (f: any) => removeByCustomerId(dues, f);
  (Transaction as any).deleteMany = async (f: any) => removeByCustomerId(txs, f);
  (AuditLog as any).deleteMany = async (f: any) => removeByCustomerId(auditLogs, f);
  (LoanRenewal as any).deleteMany = async (f: any) => removeByCustomerId(renewals, f);
  (Attachment as any).deleteMany = async (f: any) => removeByCustomerId(attachments, f);

  (Loan as any).create = async (dataOrArr: any) => {
    const isArr = Array.isArray(dataOrArr);
    const items = isArr ? dataOrArr : [dataOrArr];
    const createdDocs = items.map((data) => {
      const id = oid(seq++);
      const doc: any = {
        principalPaidPaise: 0,
        interestPaidPaise: 0,
        accruedInterestSnapshotPaise: 0,
        capitalizedInterestPaise: 0,
        totalDiscountPaise: 0,
        totalAdditionalChargePaise: 0,
        lastPaymentDate: null,
        ...data,
        _id: { toString: () => id },
        createdAt: new Date(),
        save: async () => doc,
      };
      loans.push(doc);
      return doc;
    });
    return isArr ? createdDocs : createdDocs[0];
  };
  (Loan as any).find = (filter: any = {}) => {
    const filtered = loans.filter((l) =>
      filter.customerId ? l.customerId.toString() === filter.customerId.toString() : true
    );
    const res: any = Promise.resolve(filtered);
    res.sort = async () => filtered;
    return res;
  };
  (Loan as any).findById = async (id: string) =>
    loans.find((l) => l._id.toString() === id) ?? null;

  (DueEntry as any).insertMany = async (rows: any[]) => {
    rows.forEach((r) => {
      const id = oid(seq++);
      const doc: any = { ...r, _id: { toString: () => id }, save: async () => doc };
      dues.push(doc);
    });
    return dues;
  };
  (DueEntry as any).find = (filter: any = {}) => {
    const filtered = dues.filter((d) => {
      if (filter.loanId && d.loanId.toString() !== filter.loanId.toString()) return false;
      if (filter.customerId && d.customerId.toString() !== filter.customerId.toString()) return false;
      if (filter.status?.$in && !filter.status.$in.includes(d.status)) return false;
      return true;
    });
    const res: any = Promise.resolve(filtered);
    res.sort = async () => filtered;
    return res;
  };
  (DueEntry as any).findOne = (filter: any = {}) => {
    const filtered = dues.filter((d) => {
      if (filter.loanId && d.loanId.toString() !== filter.loanId.toString()) return false;
      if (filter.customerId && d.customerId.toString() !== filter.customerId.toString()) return false;
      if (filter.status?.$in && !filter.status.$in.includes(d.status)) return false;
      return true;
    });
    const res: any = Promise.resolve(filtered[0] ?? null);
    res.sort = async () => filtered[0] ?? null;
    return res;
  };

  (Transaction as any).create = async (dataOrArr: any) => {
    const isArr = Array.isArray(dataOrArr);
    const items = isArr ? dataOrArr : [dataOrArr];
    const createdDocs = items.map((data) => {
      const id = oid(seq++);
      const doc: any = { ...data, _id: { toString: () => id }, createdAt: new Date(), save: async () => doc };
      txs.push(doc);
      return doc;
    });
    return isArr ? createdDocs : createdDocs[0];
  };
  (Transaction as any).findById = async (id: string) =>
    txs.find((t) => t._id.toString() === id) ?? null;
  (Transaction as any).findOne = async (filter: any = {}) => {
    if (filter.idempotencyKey) {
      return txs.find((t) => t.idempotencyKey === filter.idempotencyKey) ?? null;
    }
    return txs[0] ?? null;
  };
  (Transaction as any).find = (filter: any = {}) => {
    const filtered = txs.filter((t) => {
      if (filter.customerId && t.customerId.toString() !== filter.customerId.toString()) return false;
      if (filter.loanId && t.loanId.toString() !== filter.loanId.toString()) return false;
      return true;
    });
    const res: any = Promise.resolve(filtered);
    res.sort = async () => filtered;
    return res;
  };

  (AuditLog as any).create = async (dataOrArr: any) => {
    const isArr = Array.isArray(dataOrArr);
    const items = isArr ? dataOrArr : [dataOrArr];
    const createdDocs = items.map((data) => {
      const id = oid(seq++);
      const doc = { ...data, _id: { toString: () => id }, createdAt: new Date() };
      auditLogs.push(doc);
      return doc;
    });
    return isArr ? createdDocs : createdDocs[0];
  };
  (AuditLog as any).find = (filter: any = {}) => {
    const filtered = auditLogs.filter((a) => {
      if (filter.customerId && a.customerId.toString() !== filter.customerId.toString()) return false;
      if (filter.loanId && a.loanId.toString() !== filter.loanId.toString()) return false;
      return true;
    });
    const res: any = Promise.resolve(filtered);
    res.sort = async () => filtered;
    return res;
  };

  (LoanRenewal as any).create = async (dataOrArr: any) => {
    const isArr = Array.isArray(dataOrArr);
    const items = isArr ? dataOrArr : [dataOrArr];
    const createdDocs = items.map((data) => {
      const id = oid(seq++);
      const doc = { ...data, _id: { toString: () => id }, createdAt: new Date() };
      renewals.push(doc);
      return doc;
    });
    return isArr ? createdDocs : createdDocs[0];
  };
  (LoanRenewal as any).find = (filter: any = {}) => {
    const filtered = renewals.filter((r) => {
      if (filter.customerId && r.customerId.toString() !== filter.customerId.toString()) return false;
      if (filter.loanId && r.loanId.toString() !== filter.loanId.toString()) return false;
      return true;
    });
    const res: any = Promise.resolve(filtered);
    res.sort = async () => filtered;
    return res;
  };

  (Attachment as any).create = async (dataOrArr: any) => {
    const isArr = Array.isArray(dataOrArr);
    const items = isArr ? dataOrArr : [dataOrArr];
    const createdDocs = items.map((data) => {
      const id = oid(seq++);
      const doc = { ...data, _id: { toString: () => id }, createdAt: new Date() };
      attachments.push(doc);
      return doc;
    });
    return isArr ? createdDocs : createdDocs[0];
  };
  (Attachment as any).find = (filter: any = {}) => {
    const filtered = attachments.filter((a) => {
      if (filter.customerId && a.customerId.toString() !== filter.customerId.toString()) return false;
      if (filter.loanId && a.loanId.toString() !== filter.loanId.toString()) return false;
      if (filter._id?.$in) {
        const ids = filter._id.$in.map((x: any) => x.toString());
        if (!ids.includes(a._id.toString())) return false;
      }
      return true;
    });
    const res: any = Promise.resolve(filtered);
    res.sort = async () => filtered;
    return res;
  };
  (Attachment as any).findById = async (id: string) =>
    attachments.find((a) => a._id.toString() === id) ?? null;

  const app = express();
  app.use('/api/attachments', attachmentRoutes);
  app.use('/api/customers', customerRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/loans', loanRoutes);
  app.use('/api/transactions', transactionRoutes);

  // 0. Protected endpoints reject missing or invalid Bearer tokens
  const unauthRes = await invokeApp(app, 'GET', '/api/loans');
  assert.equal(unauthRes.status, 401);
  assert.equal(unauthRes.data.message, 'Authorization token required');

  const badTokenRes = await invokeApp(
    app,
    'GET',
    '/api/customers',
    undefined,
    { authorization: 'Bearer invalid.jwt.token' }
  );
  assert.equal(badTokenRes.status, 401);

  const token = signAuthToken({ sub: oid(99), email: 'admin@test.com', role: 'admin' });
  const authHeaders = { authorization: `Bearer ${token}` };

  // 1. Register Customer A
  const custRes = await invokeApp(
    app,
    'POST',
    '/api/customers',
    { name: 'Customer A', phone: '9876543210', address: 'Hyderabad' },
    authHeaders
  );
  assert.equal(custRes.status, 201);
  const customerId = custRes.data.customer.id;

  // 2. Create 2 independent loans totaling ₹1,65,000 -> verify high risk warning does NOT block
  const loan1Res = await invokeApp(
    app,
    'POST',
    '/api/loans',
    {
      customerId,
      principal: 100000,
      startDate: '2026-01-10',
      expectedRecoveryDate: '2026-03-10',
      interestConfig: { method: 'monthly', ratePercent: 2, principalBasis: 'original_principal' },
      repaymentConfig: { collectionMode: 'mandatory_monthly', interestMandatory: true },
    },
    authHeaders
  );
  assert.equal(loan1Res.status, 201);
  assert.equal(loan1Res.data.dueEntriesCount, 2);
  assert.equal(loan1Res.data.risk.riskLevel, 'warning');

  const loan2Res = await invokeApp(
    app,
    'POST',
    '/api/loans',
    {
      customerId,
      principal: 65000,
      startDate: '2026-01-10',
      interestConfig: { method: 'daily_period', periodDays: 6, periodAmount: 1000 },
      repaymentConfig: { collectionMode: 'partial_anytime' },
    },
    authHeaders
  );
  assert.equal(loan2Res.status, 201);
  assert.equal(loan2Res.data.risk.riskLevel, 'high_risk');
  assert.equal(loan2Res.data.risk.excessAmount, 15000);

  // 3. Record payment on Loan 1
  const payRes = await invokeApp(
    app,
    'POST',
    `/api/loans/${loan1Res.data.loan.id}/payments`,
    {
      paymentDate: '2026-02-10',
      amountPaid: 5000,
      allocationMode: 'interest_first',
    },
    authHeaders
  );
  assert.equal(payRes.status, 201);
  assert.equal(payRes.data.transaction.interestAllocated, 2000);
  assert.equal(payRes.data.transaction.principalAllocated, 3000);
  assert.equal(payRes.data.loan.outstandingPrincipal, 97000);

  // 4. Customer dashboard reflects independent loans & recalculated risk
  const dashRes = await invokeApp(app, 'GET', `/api/customers/${customerId}`, undefined, authHeaders);
  assert.equal(dashRes.status, 200);
  assert.equal(dashRes.data.summary.totalLoans, 2);
  assert.equal(dashRes.data.summary.totalOutstandingPrincipal, 162000);
  assert.equal(dashRes.data.risk.riskLevel, 'high_risk');
  assert.equal(dashRes.data.risk.excessAmount, 12000);

  // 5. Immutable transaction ledger includes 2 disbursements + 1 repayment
  const txRes = await invokeApp(app, 'GET', '/api/transactions', undefined, authHeaders);
  assert.equal(txRes.status, 200);
  assert.equal(txRes.data.count, 3);

  // 6. PATCH /api/loans/:id/due-date updates due date + records audit log without changing paymentDate
  const dueUpdateBad = await invokeApp(
    app,
    'PATCH',
    `/api/loans/${loan1Res.data.loan.id}/due-date`,
    { nextDueDate: '2026-03-20', reason: '' },
    authHeaders
  );
  assert.equal(dueUpdateBad.status, 400);

  const dueUpdateRes = await invokeApp(
    app,
    'PATCH',
    `/api/loans/${loan1Res.data.loan.id}/due-date`,
    { nextDueDate: '2026-03-25', reason: 'Customer requested 15-day extension' },
    authHeaders
  );
  assert.equal(dueUpdateRes.status, 200);
  assert.equal(dueUpdateRes.data.loan.nextDueDate, '2026-03-25');
  assert.equal(dueUpdateRes.data.loan.lastPaymentDate, '2026-02-10');
  assert.equal(dueUpdateRes.data.auditLog.action, 'due_date_updated');

  // 7. Option A: Mark Interest as Paid + Duplicate prevention + Next period from actual payment date
  const dailyLoanRes = await invokeApp(
    app,
    'POST',
    '/api/loans',
    {
      customerId,
      principal: 20000,
      startDate: '2026-12-04',
      expectedRecoveryDate: '2026-12-10',
      interestConfig: { method: 'daily_period', periodDays: 6, periodAmount: 1000 },
      repaymentConfig: { collectionMode: 'mandatory_periodic', interestMandatory: true },
    },
    authHeaders
  );
  assert.equal(dailyLoanRes.status, 201);
  const dailyLoanId = dailyLoanRes.data.loan.id;

  const markPaidRes = await invokeApp(
    app,
    'POST',
    `/api/loans/${dailyLoanId}/interest/mark-paid`,
    {
      paymentDate: '2026-12-12',
      amountPaid: 1333.33,
      idempotencyKey: 'mark-paid-key-1',
    },
    authHeaders
  );
  assert.equal(markPaidRes.status, 201);
  assert.equal(markPaidRes.data.loan.outstandingPrincipal, 20000);
  assert.equal(markPaidRes.data.loan.lastInterestCalcDate, '2026-12-12');
  assert.equal(markPaidRes.data.loan.nextDueDate, '2026-12-18');
  assert.equal(markPaidRes.data.loan.outstandingInterest, 0);

  // Duplicate idempotencyKey must prevent duplicate submission
  const dupRes = await invokeApp(
    app,
    'POST',
    `/api/loans/${dailyLoanId}/interest/mark-paid`,
    {
      paymentDate: '2026-12-12',
      amountPaid: 1333.33,
      idempotencyKey: 'mark-paid-key-1',
    },
    authHeaders
  );
  assert.equal(dupRes.status, 200);
  assert.equal(dupRes.data.duplicatePrevented, true);

  // Partial interest payment retains unpaid interest balance
  const partialMarkPaidRes = await invokeApp(
    app,
    'POST',
    `/api/loans/${dailyLoanId}/interest/mark-paid`,
    {
      paymentDate: '2026-12-18',
      amountPaid: 400,
      idempotencyKey: 'mark-paid-key-2',
    },
    authHeaders
  );
  assert.equal(partialMarkPaidRes.status, 201);
  assert.equal(partialMarkPaidRes.data.loan.outstandingPrincipal, 20000);
  assert.equal(partialMarkPaidRes.data.loan.outstandingInterest, 600);
  assert.equal(partialMarkPaidRes.data.loan.lastInterestCalcDate, '2026-12-18');

  // 8. Option B: Capitalize unpaid interest (non-compound vs compound)
  const capRes = await invokeApp(
    app,
    'POST',
    `/api/loans/${dailyLoanId}/interest/capitalize`,
    {
      asOfDate: '2026-12-18',
      reason: 'Customer deferred ₹600 unpaid interest',
    },
    authHeaders
  );
  assert.equal(capRes.status, 201);
  assert.equal(capRes.data.loan.outstandingPrincipal, 20000);
  assert.equal(capRes.data.loan.capitalizedInterest, 600);
  assert.equal(capRes.data.loan.totalOutstanding, 20600);
  assert.equal(capRes.data.transaction.type, 'capitalization');
  assert.equal(capRes.data.transaction.amountPaid, 0);

  // Verify compound capitalization increases principal base when allowCapitalizationCompound = true
  const compoundPreview = calculatePeriodInterest({
    principalPaise: toPaise(20000),
    outstandingPrincipalPaise: toPaise(20000),
    capitalizedInterestPaise: toPaise(1000),
    interestConfig: {
      method: 'monthly',
      ratePercent: 10,
      periodDays: 1,
      periodAmountPaise: 0,
      customRule: null,
      customAmountPaise: 0,
      principalBasis: 'outstanding_principal',
      allowCapitalizationCompound: true,
    },
    repaymentConfig: {
      collectionMode: 'mandatory_monthly',
      interestMandatory: true,
      allowPrincipalInstallments: true,
      defaultAllocation: 'interest_first',
    },
    fromDate: '2026-01-01',
    asOfDate: '2026-02-01',
    startDate: '2026-01-01',
    expectedRecoveryDate: '2026-03-01',
  });
  assert.equal(toInr(compoundPreview.calculatedInterestPaise), 2100);

  // 9. GET /api/dashboard/summary returns live aggregated backend metrics
  const summaryRes = await invokeApp(app, 'GET', '/api/dashboard/summary', undefined, authHeaders);
  assert.equal(summaryRes.status, 200);
  assert.equal(summaryRes.data.summary.totalLoans, 3);
  assert.equal(summaryRes.data.summary.activeLoansCount, 3);
  assert.equal(summaryRes.data.summary.totalPrincipalLent, 185000);
  assert.ok(summaryRes.data.summary.totalOutstanding >= 182600);
  assert.equal(summaryRes.data.chartActivity.length, 6);

  // 10. Multipart photo upload + Loan Renewal + Attachment association
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);
  const jpgHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x02, 0x03]);
  assert.equal(detectImageMime(pngHeader), 'image/png');
  assert.equal(detectImageMime(jpgHeader), 'image/jpeg');
  assert.equal(detectImageMime(Buffer.from('not-an-image')), null);

  const boundary = '----TestBoundary123';
  const renewPayloadJson = JSON.stringify({
    renewalDate: '2026-12-20',
    newExpectedRecoveryDate: '2026-12-30',
    interestPaid: 1000,
    principalAdjustment: 0,
    paymentMethod: 'upi',
    notes: 'Renewed for 10 more days',
    newInterestConfig: {
      method: 'daily_period',
      periodDays: 10,
      periodAmount: 1000,
      principalBasis: 'original_principal',
    },
  });
  const multipartBody = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="payload"\r\n\r\n${renewPayloadJson}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="paymentPhoto"; filename="cash.png"\r\nContent-Type: image/png\r\n\r\n`),
    pngHeader,
    Buffer.from(`\r\n--${boundary}\r\nContent-Disposition: form-data; name="transactionProof"; filename="upi.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
    jpgHeader,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);

  const parsedMulti = parseMultipartBuffer(multipartBody, `multipart/form-data; boundary=${boundary}`);
  assert.equal(parsedMulti.files.length, 2);

  // Create Ravi loan ₹10,000 for 10 days with ₹1,000 interest
  const raviLoanRes = await invokeApp(
    app,
    'POST',
    '/api/loans',
    {
      customerId,
      principal: 10000,
      startDate: '2026-12-10',
      expectedRecoveryDate: '2026-12-20',
      interestConfig: { method: 'daily_period', periodDays: 10, periodAmount: 1000 },
      repaymentConfig: { collectionMode: 'mandatory_periodic', interestMandatory: true, renewalAllowed: true },
    },
    authHeaders
  );
  assert.equal(raviLoanRes.status, 201);
  const raviLoanId = raviLoanRes.data.loan.id;

  const renewRes = await invokeApp(
    app,
    'POST',
    `/api/loans/${raviLoanId}/renew`,
    undefined,
    {
      ...authHeaders,
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
    multipartBody
  );
  assert.equal(renewRes.status, 201);
  assert.equal(renewRes.data.loan.outstandingPrincipal, 10000);
  assert.equal(renewRes.data.loan.expectedRecoveryDate, '2026-12-30');
  assert.equal(renewRes.data.renewal.interestReceived, 1000);
  assert.equal(renewRes.data.transaction.type, 'renewal');
  assert.equal(renewRes.data.transaction.paymentMethod, 'upi');
  assert.ok(renewRes.data.transaction.paymentPhoto?.id);
  assert.ok(renewRes.data.transaction.transactionProof?.id);

  // Cleanup test attachment files written to disk
  const pathMod = await import('node:path');
  await removeDiskFilesSafely(
    attachments.map((a) => pathMod.resolve(ATTACHMENTS_ROOT_DIR, a.storagePath))
  );

  // 11. Partial payment advances interestPaidThroughDate & nextDueDate by settled cycle + preview recalculates for future date
  const monthlyLoanRes = await invokeApp(
    app,
    'POST',
    '/api/loans',
    {
      customerId,
      principal: 20000,
      startDate: '2026-10-11',
      interestConfig: { method: 'monthly', ratePercent: 2, principalBasis: 'original_principal' },
      repaymentConfig: { collectionMode: 'mandatory_monthly', interestMandatory: true },
    },
    authHeaders
  );
  assert.equal(monthlyLoanRes.status, 201);
  assert.equal(monthlyLoanRes.data.loan.interestPaidThroughDate, '2026-10-11');
  assert.equal(monthlyLoanRes.data.loan.nextDueDate, '2026-11-11');

  const monthlyLoanId = monthlyLoanRes.data.loan.id;
  const partial1MonthRes = await invokeApp(
    app,
    'POST',
    `/api/loans/${monthlyLoanId}/interest/mark-paid`,
    { paymentDate: '2026-12-11', amountPaid: 400 },
    authHeaders
  );
  assert.equal(partial1MonthRes.status, 201);
  assert.equal(partial1MonthRes.data.loan.outstandingPrincipal, 20000);
  assert.equal(partial1MonthRes.data.loan.outstandingInterest, 400);
  assert.equal(partial1MonthRes.data.loan.interestPaidThroughDate, '2026-11-11');
  assert.equal(partial1MonthRes.data.loan.nextDueDate, '2026-12-11');
  assert.equal(partial1MonthRes.data.loan.lastInterestCalcDate, '2026-12-11');

  const futurePreviewRes = await invokeApp(
    app,
    'POST',
    `/api/loans/${monthlyLoanId}/payments/preview`,
    { paymentDate: '2026-12-15', amountPaid: 0 },
    authHeaders
  );
  assert.equal(futurePreviewRes.status, 200);
  assert.equal(futurePreviewRes.data.preview.calculatedTotalInterestDue, 451.61);

  // 12. Borrower deletion guardrail + full settlement waives future DueEntry rows + cascade delete
  const delCustRes = await invokeApp(
    app,
    'POST',
    '/api/customers',
    { name: 'Settled Borrower', phone: '9000011111', address: 'Vizag' },
    authHeaders
  );
  assert.equal(delCustRes.status, 201);
  const delCustId = delCustRes.data.customer.id;

  const tempLoanRes = await invokeApp(
    app,
    'POST',
    '/api/loans',
    {
      customerId: delCustId,
      principal: 10000,
      startDate: '2026-10-11',
      interestConfig: { method: 'monthly', ratePercent: 2, principalBasis: 'original_principal' },
      repaymentConfig: { collectionMode: 'mandatory_monthly', interestMandatory: true },
    },
    authHeaders
  );
  assert.equal(tempLoanRes.status, 201);
  const tempLoanId = tempLoanRes.data.loan.id;

  // Cannot delete borrower while active loan exists (409)
  const blockedDelete = await invokeApp(
    app,
    'DELETE',
    `/api/customers/${delCustId}`,
    undefined,
    authHeaders
  );
  assert.equal(blockedDelete.status, 409);

  // Settle full loan -> remaining future Pending DueEntry rows must be waived and excluded from Customer Dashboard
  const settleRes = await invokeApp(
    app,
    'POST',
    `/api/loans/${tempLoanId}/payments`,
    { paymentDate: '2026-12-11', amountPaid: 10400, allocationMode: 'interest_first' },
    authHeaders
  );
  assert.equal(settleRes.status, 201);
  assert.equal(settleRes.data.loan.status, 'closed');

  const settledDash = await invokeApp(
    app,
    'GET',
    `/api/customers/${delCustId}`,
    undefined,
    authHeaders
  );
  assert.equal(settledDash.status, 200);
  assert.equal(
    settledDash.data.dueEntries.filter((d: any) => d.status === 'pending').length,
    0
  );

  // Now deleting settled borrower succeeds and removes all associated records
  const allowedDelete = await invokeApp(
    app,
    'DELETE',
    `/api/customers/${delCustId}`,
    undefined,
    authHeaders
  );
  assert.equal(allowedDelete.status, 200);
  assert.equal(allowedDelete.data.deletedCustomerId, delCustId);

  const afterDeleteDash = await invokeApp(
    app,
    'GET',
    `/api/customers/${delCustId}`,
    undefined,
    authHeaders
  );
  assert.equal(afterDeleteDash.status, 404);
}

async function main() {
  testMonthlyInterestAndLeapYears();
  testDailyFixedPeriodAndAdjustments();
  testCustomAndInterestFree();
  testPartialPaymentAllocations();
  testRiskThresholdLevels();
  await testRouteIntegration();
  console.log('ALL_LOAN_MANAGEMENT_BACKEND_TESTS_PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
