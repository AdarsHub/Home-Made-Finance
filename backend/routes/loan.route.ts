import { Router } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest, requireAdmin } from '../middleware/auth.middleware';
import { Admin } from '../models/admin.model';
import { Attachment } from '../models/attachment.model';
import { AuditLog } from '../models/audit-log.model';
import { Customer } from '../models/customer.model';
import { DueEntry } from '../models/due-entry.model';
import { Loan } from '../models/loan.model';
import { LoanRenewal } from '../models/loan-renewal.model';
import { Transaction } from '../models/transaction.model';
import {
  addDays,
  addMonthsClamped,
  calculatePeriodInterest,
  computeNextDueDateFromAnchor,
  generateDueSchedule,
  parseYmd,
  todayYmd,
  toInr,
  toPaise,
} from '../services/interest-calculator.service';
import {
  computeCapitalizeInterestPreview,
  computeLoanRenewalPreview,
  computeMarkInterestPaidPreview,
  computeRepaymentPreview,
} from '../services/repayment.service';
import { evaluateCustomerRisk } from '../services/risk.service';
import { runInTransaction } from '../utils/db-transaction.util';
import {
  generateCode,
  parseInterestConfigInput,
  parseLoanPayload,
  parsePaymentMethod,
  serializeAttachment,
  serializeAuditLog,
  serializeLoan,
  serializeRenewal,
  serializeRisk,
  serializeTransaction,
} from '../utils/loan-serializer.util';
import {
  optionalMultipartUpload,
  removeDiskFilesSafely,
  saveUploadedTransactionAttachments,
  UploadedRequest,
} from '../utils/upload.util';

const router = Router();

router.use(requireAdmin);

async function resolveAdminActor(req: AuthenticatedRequest) {
  const adminRecord = req.admin?.sub ? await Admin.findById(req.admin.sub) : null;
  return {
    adminId: req.admin?.sub ? new mongoose.Types.ObjectId(req.admin.sub) : undefined,
    adminName: adminRecord?.name ?? 'Admin',
    adminEmail: req.admin?.email ?? adminRecord?.email ?? '',
  };
}

async function reconcileDueEntriesAndPaidThrough(params: {
  loan: any;
  interestAllocatedPaise: number;
  paymentDate: string;
  outstandingInterestAfterPaise: number;
  proposedNextDueDate: string | null;
  session?: mongoose.ClientSession | null;
}) {
  const {
    loan,
    interestAllocatedPaise,
    paymentDate,
    outstandingInterestAfterPaise,
    proposedNextDueDate,
    session,
  } = params;

  const openDues = await DueEntry.find({
    loanId: loan._id,
    status: { $in: ['pending', 'partial', 'overdue'] },
  }).sort({ sequenceNumber: 1 });

  let remaining = Math.max(0, interestAllocatedPaise);
  let lastSettledDueDate: string | null = null;

  for (const entry of openDues) {
    if (remaining <= 0) break;
    const needed = Math.max(0, entry.expectedInterestPaise - entry.paidInterestPaise);
    if (needed <= 0) continue;
    const applied = Math.min(remaining, needed);
    entry.paidInterestPaise += applied;
    remaining -= applied;
    entry.status = entry.paidInterestPaise >= entry.expectedInterestPaise ? 'paid' : 'partial';
    if (entry.status === 'paid') {
      lastSettledDueDate = entry.dueDate;
    }
    await entry.save(session ? { session } : undefined);
  }

  if (outstandingInterestAfterPaise === 0) {
    loan.interestPaidThroughDate = paymentDate;
    loan.nextDueDate = proposedNextDueDate;
    if (proposedNextDueDate) {
      const nextPending = openDues.find((d) => d.status !== 'paid');
      if (nextPending) {
        nextPending.dueDate = proposedNextDueDate;
        await nextPending.save(session ? { session } : undefined);
      }
    }
    return;
  }

  // Partial interest settlement: advance paid-through and next due date cleanly by settled cycles
  if (openDues.length > 0) {
    if (lastSettledDueDate) {
      loan.interestPaidThroughDate = lastSettledDueDate;
    }
    const nextPending = openDues.find((d) => d.status !== 'paid');
    if (nextPending) {
      loan.nextDueDate = nextPending.dueDate;
      return;
    }
  }

  // Fallback for loans without pre-generated DueEntry rows: advance paid-through proportionally by full cycles
  if (interestAllocatedPaise > 0) {
    const cfg = loan.interestConfig;
    const basePrincipal =
      cfg.principalBasis === 'outstanding_principal'
        ? loan.outstandingPrincipalPaise
        : loan.principalPaise;
    const effectiveBasis = cfg.allowCapitalizationCompound
      ? basePrincipal + Math.max(0, loan.capitalizedInterestPaise || 0)
      : basePrincipal;

    let cycleAmountPaise = 0;
    let isMonthlyCycle = false;
    let periodDays = Math.max(1, cfg.periodDays || 1);

    if (cfg.method === 'monthly') {
      cycleAmountPaise = Math.round((effectiveBasis * (cfg.ratePercent || 0)) / 100);
      isMonthlyCycle = true;
    } else if (cfg.method === 'daily_period') {
      cycleAmountPaise = Math.max(0, cfg.periodAmountPaise || 0);
    } else if (cfg.method === 'custom' && cfg.customRule === 'fixed_per_month') {
      cycleAmountPaise = Math.max(0, cfg.customAmountPaise || 0);
      isMonthlyCycle = true;
    } else if (cfg.method === 'custom' && cfg.customRule === 'fixed_per_days') {
      cycleAmountPaise = Math.max(0, cfg.customAmountPaise || 0);
    }

    if (cycleAmountPaise > 0 && interestAllocatedPaise >= cycleAmountPaise) {
      const fullCycles = Math.floor(interestAllocatedPaise / cycleAmountPaise);
      const anchor = loan.interestPaidThroughDate || loan.startDate;
      const candidatePaidThrough = isMonthlyCycle
        ? addMonthsClamped(anchor, fullCycles)
        : addDays(anchor, fullCycles * periodDays);
      const nextPaidThrough =
        candidatePaidThrough <= paymentDate ? candidatePaidThrough : paymentDate;
      loan.interestPaidThroughDate = nextPaidThrough;
      loan.nextDueDate = computeNextDueDateFromAnchor({
        anchorDate: nextPaidThrough,
        interestConfig: cfg,
        expectedRecoveryDate: loan.expectedRecoveryDate,
      });
    }
  }
}

// POST /api/loans/preview
router.post('/preview', async (req, res) => {
  try {
    const parsed = parseLoanPayload(req.body);
    const asOfDate =
      typeof req.body?.asOfDate === 'string' && req.body.asOfDate.trim()
        ? req.body.asOfDate.trim()
        : parsed.expectedRecoveryDate ?? todayYmd();
    parseYmd(asOfDate);

    const calcDate = asOfDate >= parsed.startDate ? asOfDate : parsed.startDate;
    const breakdown = calculatePeriodInterest({
      principalPaise: parsed.principalPaise,
      outstandingPrincipalPaise: parsed.principalPaise,
      capitalizedInterestPaise: 0,
      interestConfig: parsed.interestConfig,
      repaymentConfig: parsed.repaymentConfig,
      fromDate: parsed.startDate,
      asOfDate: calcDate,
      startDate: parsed.startDate,
      expectedRecoveryDate: parsed.expectedRecoveryDate,
    });

    const schedule = generateDueSchedule({
      principalPaise: parsed.principalPaise,
      interestConfig: parsed.interestConfig,
      repaymentConfig: parsed.repaymentConfig,
      startDate: parsed.startDate,
      expectedRecoveryDate: parsed.expectedRecoveryDate,
    });

    const expectedTotalPayablePaise = parsed.principalPaise + breakdown.calculatedInterestPaise;

    return res.status(200).json({
      principal: toInr(parsed.principalPaise),
      dailyInterest: toInr(breakdown.dailyInterestPaise),
      monthlyInterest: toInr(breakdown.monthlyInterestPaise),
      periodInterest: toInr(breakdown.periodInterestPaise),
      accumulatedInterest: toInr(breakdown.calculatedInterestPaise),
      chargeableDays: breakdown.chargeableDays,
      completedMonths: breakdown.completedMonths,
      extraDays: breakdown.extraDays,
      expectedTotalPayable: toInr(expectedTotalPayablePaise),
      nextDueDate: schedule[0]?.dueDate ?? breakdown.nextDueDate,
      finalPayable: toInr(expectedTotalPayablePaise),
      dueEntriesPreview: schedule.map((item) => ({
        sequenceNumber: item.sequenceNumber,
        dueDate: item.dueDate,
        expectedInterest: toInr(item.expectedInterestPaise),
      })),
    });
  } catch (err: any) {
    return res.status(400).json({ message: err.message || 'Invalid loan preview parameters.' });
  }
});

// GET /api/loans
router.get('/', async (req, res) => {
  try {
    const filter: Record<string, any> = {};
    if (typeof req.query?.customerId === 'string' && mongoose.isValidObjectId(req.query.customerId)) {
      filter.customerId = new mongoose.Types.ObjectId(req.query.customerId);
    }

    const [loans, customers] = await Promise.all([
      Loan.find(filter).sort({ createdAt: -1 }).lean(),
      Customer.find().select('name phone customerCode').lean(),
    ]);

    const customerMap = new Map(customers.map((c) => [c._id.toString(), c]));
    const allLoans = filter.customerId ? await Loan.find().lean() : loans;
    const loansByCustomer = new Map<string, typeof loans>();
    for (const loan of allLoans) {
      const cid = loan.customerId.toString();
      const arr = loansByCustomer.get(cid) ?? [];
      arr.push(loan);
      loansByCustomer.set(cid, arr);
    }
    const riskByCustomer = new Map<string, ReturnType<typeof serializeRisk>>();

    const statusFilter =
      typeof req.query?.status === 'string' ? req.query.status.trim().toLowerCase() : '';
    const search =
      typeof req.query?.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const serialized = loans
      .map((loan) => {
        const base = serializeLoan(loan);
        const cust = customerMap.get(base.customerId);
        let risk = riskByCustomer.get(base.customerId);
        if (!risk) {
          const customerLoans = loansByCustomer.get(base.customerId) ?? [loan];
          risk = serializeRisk(evaluateCustomerRisk(customerLoans));
          riskByCustomer.set(base.customerId, risk);
        }
        return {
          ...base,
          customerName: cust?.name ?? 'Unknown Customer',
          customerPhone: cust?.phone ?? '',
          customerCode: cust?.customerCode ?? '',
          customerRisk: risk,
        };
      })
      .filter((item) => {
        if (statusFilter && statusFilter !== 'all' && item.status !== statusFilter) {
          return false;
        }
        if (search) {
          const matches =
            item.loanCode.toLowerCase().includes(search) ||
            item.customerName.toLowerCase().includes(search) ||
            item.customerPhone.toLowerCase().includes(search) ||
            item.purpose.toLowerCase().includes(search);
          if (!matches) return false;
        }
        return true;
      });

    return res.status(200).json({ count: serialized.length, loans: serialized });
  } catch (err: any) {
    return res.status(500).json({ message: err.message || 'Failed to fetch loans.' });
  }
});

// POST /api/loans (supports JSON or multipart/form-data with optional paymentPhoto & transactionProof)
router.post(
  '/',
  optionalMultipartUpload,
  async (req: AuthenticatedRequest & UploadedRequest, res) => {
    const writtenPaths: string[] = [];
    try {
      const customerId = typeof req.body?.customerId === 'string' ? req.body.customerId.trim() : '';
      if (!mongoose.isValidObjectId(customerId)) {
        return res.status(400).json({ message: 'Valid customerId is required.' });
      }

      const customer = await Customer.findById(customerId);
      if (!customer) {
        return res.status(404).json({ message: 'Customer not found.' });
      }

      const parsed = parseLoanPayload(req.body);
      const paymentMethod = parsePaymentMethod(req.body?.paymentMethod);
      const schedule = generateDueSchedule({
        principalPaise: parsed.principalPaise,
        interestConfig: parsed.interestConfig,
        repaymentConfig: parsed.repaymentConfig,
        startDate: parsed.startDate,
        expectedRecoveryDate: parsed.expectedRecoveryDate,
      });

      const firstDueDate = schedule[0]?.dueDate ?? parsed.expectedRecoveryDate ?? null;
      const loanCode = generateCode('LN');
      const actor = await resolveAdminActor(req);

      const { loan, disbursementTx, attachmentMap } = await runInTransaction(async (session) => {
        const created = await Loan.create(
          [
            {
              loanCode,
              customerId: customer._id,
              purpose: parsed.purpose,
              principalPaise: parsed.principalPaise,
              outstandingPrincipalPaise: parsed.principalPaise,
              capitalizedInterestPaise: 0,
              startDate: parsed.startDate,
              expectedRecoveryDate: parsed.expectedRecoveryDate,
              lastInterestCalcDate: parsed.startDate,
              interestPaidThroughDate: parsed.startDate,
              nextDueDate: firstDueDate,
              status: 'active',
              interestConfig: parsed.interestConfig,
              repaymentConfig: parsed.repaymentConfig,
              notes: parsed.notes,
              createdByAdminId: actor.adminId,
            },
          ],
          session ? { session } : undefined
        );
        const doc = Array.isArray(created) ? created[0] : created;

        if (schedule.length > 0) {
          await DueEntry.insertMany(
            schedule.map((item) => ({
              loanId: doc._id,
              customerId: customer._id,
              sequenceNumber: item.sequenceNumber,
              dueDate: item.dueDate,
              expectedInterestPaise: item.expectedInterestPaise,
              paidInterestPaise: 0,
              status: 'pending',
            })),
            session ? { session } : {}
          );
        }

        const createdTxs = await Transaction.create(
          [
            {
              receiptNumber: generateCode('RCPT'),
              loanId: doc._id,
              loanCode: doc.loanCode,
              customerId: customer._id,
              type: 'disbursement',
              paymentDate: parsed.startDate,
              paymentMethod,
              calculatedInterestPaise: 0,
              adjustedInterestPaise: 0,
              discountPaise: 0,
              additionalChargePaise: 0,
              roundingDeltaPaise: 0,
              finalInterestPayablePaise: 0,
              amountPaidPaise: parsed.principalPaise,
              allocationMode: parsed.repaymentConfig.defaultAllocation,
              interestAllocatedPaise: 0,
              principalAllocatedPaise: parsed.principalPaise,
              outstandingPrincipalAfterPaise: parsed.principalPaise,
              outstandingInterestAfterPaise: 0,
              adminId: actor.adminId,
              adminName: actor.adminName,
              adminEmail: actor.adminEmail,
              notes: `Loan disbursed (${parsed.purpose})`,
            },
          ],
          session ? { session } : undefined
        );
        const txDoc = Array.isArray(createdTxs) ? createdTxs[0] : createdTxs;

        const savedAtts = await saveUploadedTransactionAttachments({
          files: req.uploadedFiles,
          loanId: doc._id,
          loanCode: doc.loanCode,
          customerId: customer._id,
          transaction: txDoc,
          adminId: actor.adminId,
          adminName: actor.adminName,
          adminEmail: actor.adminEmail,
          session,
          writtenPaths,
        });

        return { loan: doc, disbursementTx: txDoc, attachmentMap: savedAtts };
      });

      const allCustomerLoans = await Loan.find({ customerId: customer._id });
      const risk = serializeRisk(evaluateCustomerRisk(allCustomerLoans));

      return res.status(201).json({
        message: 'Loan created successfully.',
        loan: serializeLoan(loan),
        transaction: serializeTransaction(disbursementTx, attachmentMap),
        dueEntriesCount: schedule.length,
        risk,
      });
    } catch (err: any) {
      await removeDiskFilesSafely(writtenPaths);
      return res.status(400).json({ message: err.message || 'Failed to create loan.' });
    }
  }
);

// GET /api/loans/:id
router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid loan ID.' });
    }

    const loan = await Loan.findById(req.params.id);
    if (!loan) {
      return res.status(404).json({ message: 'Loan not found.' });
    }

    const [customer, dueEntries, transactions, renewals, auditLogs, attachments, customerLoans] =
      await Promise.all([
        Customer.findById(loan.customerId),
        DueEntry.find({ loanId: loan._id }).sort({ sequenceNumber: 1 }),
        Transaction.find({ loanId: loan._id }).sort({ paymentDate: -1, createdAt: -1 }),
        LoanRenewal.find({ loanId: loan._id }).sort({ createdAt: -1 }),
        AuditLog.find({ loanId: loan._id }).sort({ createdAt: -1 }),
        Attachment.find({ loanId: loan._id }),
        Loan.find({ customerId: loan.customerId }),
      ]);

    const attachmentMap = new Map(attachments.map((a) => [a._id.toString(), a]));

    return res.status(200).json({
      loan: serializeLoan(loan),
      customer: customer
        ? {
            id: customer._id.toString(),
            customerCode: customer.customerCode,
            name: customer.name,
            phone: customer.phone,
            address: customer.address,
          }
        : null,
      risk: serializeRisk(evaluateCustomerRisk(customerLoans)),
      dueEntries: dueEntries
        .map((d) => {
          const effectiveStatus =
            loan.status === 'closed' && ['pending', 'partial', 'overdue'].includes(d.status)
              ? 'waived'
              : d.status;
          return {
            id: d._id.toString(),
            loanCode: loan.loanCode,
            sequenceNumber: d.sequenceNumber,
            dueDate: d.dueDate,
            expectedInterest: toInr(d.expectedInterestPaise),
            paidInterest: toInr(d.paidInterestPaise),
            status: effectiveStatus,
          };
        })
        .filter((d) => !(loan.status === 'closed' && d.status === 'waived' && d.paidInterest <= 0)),
      transactions: transactions.map((t) => serializeTransaction(t, attachmentMap)),
      renewals: renewals.map(serializeRenewal),
      attachments: attachments.map(serializeAttachment),
      auditLogs: auditLogs.map(serializeAuditLog),
    });
  } catch (err: any) {
    return res.status(500).json({ message: err.message || 'Failed to fetch loan details.' });
  }
});

// PATCH /api/loans/:id/due-date
router.patch('/:id/due-date', async (req: AuthenticatedRequest, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid loan ID.' });
    }

    const loan = await Loan.findById(req.params.id);
    if (!loan) {
      return res.status(404).json({ message: 'Loan not found.' });
    }
    if (loan.status === 'closed') {
      return res.status(400).json({ message: 'Cannot update due date on a closed loan.' });
    }

    const newDueDate = typeof req.body?.nextDueDate === 'string' ? req.body.nextDueDate.trim() : '';
    const newExpectedRecoveryDate =
      typeof req.body?.expectedRecoveryDate === 'string' && req.body.expectedRecoveryDate.trim()
        ? req.body.expectedRecoveryDate.trim()
        : undefined;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

    if (!newDueDate && !newExpectedRecoveryDate) {
      return res.status(400).json({ message: 'Provide nextDueDate or expectedRecoveryDate.' });
    }
    if (newDueDate) {
      parseYmd(newDueDate);
      if (newDueDate < loan.startDate) {
        return res.status(400).json({ message: 'Due date cannot be earlier than loan start date.' });
      }
    }
    if (newExpectedRecoveryDate) {
      parseYmd(newExpectedRecoveryDate);
      if (newExpectedRecoveryDate < loan.startDate) {
        return res
          .status(400)
          .json({ message: 'Expected recovery date cannot be earlier than loan start date.' });
      }
    }
    if (!reason) {
      return res.status(400).json({ message: 'Reason for due date update is required.' });
    }

    const previousDueDate = loan.nextDueDate ?? loan.expectedRecoveryDate ?? 'None';
    const previousRecovery = loan.expectedRecoveryDate ?? 'None';
    const actor = await resolveAdminActor(req);

    const { updatedLoan, auditLog } = await runInTransaction(async (session) => {
      if (newDueDate) {
        loan.nextDueDate = newDueDate;
        const firstOpenDue = await DueEntry.findOne({
          loanId: loan._id,
          status: { $in: ['pending', 'partial', 'overdue'] },
        }).sort({ sequenceNumber: 1 });
        if (firstOpenDue) {
          firstOpenDue.dueDate = newDueDate;
          await firstOpenDue.save(session ? { session } : undefined);
        }
      }
      if (newExpectedRecoveryDate) {
        loan.expectedRecoveryDate = newExpectedRecoveryDate;
      }

      await loan.save(session ? { session } : undefined);

      const createdLogs = await AuditLog.create(
        [
          {
            loanId: loan._id,
            loanCode: loan.loanCode,
            customerId: loan.customerId,
            action: 'due_date_updated',
            previousValue: `due=${previousDueDate}, recovery=${previousRecovery}`,
            newValue: `due=${loan.nextDueDate ?? 'None'}, recovery=${loan.expectedRecoveryDate ?? 'None'}`,
            reason,
            adminId: actor.adminId,
            adminName: actor.adminName,
            adminEmail: actor.adminEmail,
          },
        ],
        session ? { session } : undefined
      );

      return {
        updatedLoan: loan,
        auditLog: Array.isArray(createdLogs) ? createdLogs[0] : createdLogs,
      };
    });

    return res.status(200).json({
      message: 'Due date updated successfully.',
      loan: serializeLoan(updatedLoan),
      auditLog: serializeAuditLog(auditLog),
    });
  } catch (err: any) {
    return res.status(400).json({ message: err.message || 'Failed to update due date.' });
  }
});

// POST /api/loans/:id/interest/mark-paid (Option A)
router.post(
  '/:id/interest/mark-paid',
  optionalMultipartUpload,
  async (req: AuthenticatedRequest & UploadedRequest, res) => {
    const writtenPaths: string[] = [];
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: 'Invalid loan ID.' });
      }

      const idempotencyKey =
        typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()
          ? req.body.idempotencyKey.trim()
          : undefined;

      if (idempotencyKey) {
        const existingTx = await Transaction.findOne({ idempotencyKey });
        if (existingTx) {
          const existingLoan = await Loan.findById(req.params.id);
          return res.status(200).json({
            message: 'Interest payment already recorded (duplicate prevented).',
            duplicatePrevented: true,
            loan: existingLoan ? serializeLoan(existingLoan) : null,
            transaction: serializeTransaction(existingTx),
          });
        }
      }

      const loan = await Loan.findById(req.params.id);
      if (!loan) {
        return res.status(404).json({ message: 'Loan not found.' });
      }

      const paymentDate =
        typeof req.body?.paymentDate === 'string' && req.body.paymentDate.trim()
          ? req.body.paymentDate.trim()
          : todayYmd();
      parseYmd(paymentDate);
      const paymentMethod = parsePaymentMethod(req.body?.paymentMethod);

      const preview = computeMarkInterestPaidPreview({
        loan,
        paymentDate,
        amountPaidPaise:
          req.body?.amountPaid !== undefined && req.body?.amountPaid !== ''
            ? toPaise(Number(req.body.amountPaid))
            : undefined,
        adjustedInterestPaise:
          req.body?.adjustedInterest !== undefined && req.body?.adjustedInterest !== ''
            ? toPaise(Number(req.body.adjustedInterest))
            : undefined,
        discountPaise:
          req.body?.discount !== undefined && req.body?.discount !== ''
            ? toPaise(Number(req.body.discount))
            : 0,
        additionalChargePaise:
          req.body?.additionalCharge !== undefined && req.body?.additionalCharge !== ''
            ? toPaise(Number(req.body.additionalCharge))
            : 0,
        roundingDeltaPaise:
          req.body?.roundingDelta !== undefined && req.body?.roundingDelta !== ''
            ? toPaise(Number(req.body.roundingDelta))
            : 0,
        adjustmentReason:
          typeof req.body?.adjustmentReason === 'string' ? req.body.adjustmentReason.trim() : '',
      });

      const actor = await resolveAdminActor(req);

      const { updatedLoan, transaction, attachmentMap } = await runInTransaction(async (session) => {
        loan.interestPaidPaise += preview.amountPaidPaise;
        loan.accruedInterestSnapshotPaise = preview.outstandingInterestAfterPaise;
        loan.totalDiscountPaise += preview.discountPaise;
        loan.totalAdditionalChargePaise += preview.additionalChargePaise;
        loan.lastInterestCalcDate = preview.nextInterestCalcDate;
        loan.lastPaymentDate = preview.paymentDate;
        await reconcileDueEntriesAndPaidThrough({
          loan,
          interestAllocatedPaise: preview.amountPaidPaise + preview.discountPaise,
          paymentDate: preview.paymentDate,
          outstandingInterestAfterPaise: preview.outstandingInterestAfterPaise,
          proposedNextDueDate: preview.nextDueDate,
          session,
        });
        await loan.save(session ? { session } : undefined);

        const createdTxs = await Transaction.create(
          [
            {
              receiptNumber: generateCode('RCPT'),
              ...(idempotencyKey ? { idempotencyKey } : {}),
              loanId: loan._id,
              loanCode: loan.loanCode,
              customerId: loan.customerId,
              type: 'repayment',
              paymentDate: preview.paymentDate,
              paymentMethod,
              calculatedInterestPaise: preview.calculatedTotalInterestDuePaise,
              adjustedInterestPaise: preview.adjustedInterestPaise,
              discountPaise: preview.discountPaise,
              additionalChargePaise: preview.additionalChargePaise,
              roundingDeltaPaise: preview.roundingDeltaPaise,
              finalInterestPayablePaise: preview.finalInterestDuePaise,
              amountPaidPaise: preview.amountPaidPaise,
              allocationMode: 'interest_first',
              interestAllocatedPaise: preview.amountPaidPaise,
              principalAllocatedPaise: 0,
              outstandingPrincipalAfterPaise: loan.outstandingPrincipalPaise,
              outstandingInterestAfterPaise: preview.outstandingInterestAfterPaise,
              adjustmentReason:
                typeof req.body?.adjustmentReason === 'string' && req.body.adjustmentReason.trim()
                  ? req.body.adjustmentReason.trim()
                  : undefined,
              adminId: actor.adminId,
              adminName: actor.adminName,
              adminEmail: actor.adminEmail,
              notes:
                typeof req.body?.notes === 'string' && req.body.notes.trim()
                  ? req.body.notes.trim()
                  : preview.isPartialInterestPayment
                    ? 'Partial interest payment recorded'
                    : `Interest marked paid; next cycle starts ${preview.nextInterestCalcDate}`,
            },
          ],
          session ? { session } : undefined
        );
        const txDoc = Array.isArray(createdTxs) ? createdTxs[0] : createdTxs;

        const savedAtts = await saveUploadedTransactionAttachments({
          files: req.uploadedFiles,
          loanId: loan._id,
          loanCode: loan.loanCode,
          customerId: loan.customerId,
          transaction: txDoc,
          adminId: actor.adminId,
          adminName: actor.adminName,
          adminEmail: actor.adminEmail,
          session,
          writtenPaths,
        });

        await AuditLog.create(
          [
            {
              loanId: loan._id,
              loanCode: loan.loanCode,
              customerId: loan.customerId,
              action: 'interest_marked_paid',
              previousValue: `accrued=${toInr(preview.calculatedTotalInterestDuePaise)}`,
              newValue: `paid=${toInr(preview.amountPaidPaise)}, nextCalcStart=${preview.nextInterestCalcDate}, nextDue=${preview.nextDueDate ?? 'None'}`,
              reason:
                typeof req.body?.adjustmentReason === 'string' && req.body.adjustmentReason.trim()
                  ? req.body.adjustmentReason.trim()
                  : 'Interest marked as paid',
              adminId: actor.adminId,
              adminName: actor.adminName,
              adminEmail: actor.adminEmail,
            },
          ],
          session ? { session } : undefined
        );

        return {
          updatedLoan: loan,
          transaction: txDoc,
          attachmentMap: savedAtts,
        };
      });

      return res.status(201).json({
        message: preview.isPartialInterestPayment
          ? 'Partial interest payment recorded.'
          : 'Interest marked as paid. Next period starts from payment date.',
        loan: serializeLoan(updatedLoan, preview.paymentDate),
        transaction: serializeTransaction(transaction, attachmentMap),
      });
    } catch (err: any) {
      await removeDiskFilesSafely(writtenPaths);
      return res.status(400).json({ message: err.message || 'Failed to mark interest as paid.' });
    }
  }
);

// POST /api/loans/:id/interest/capitalize (Option B: Add Interest to Total Outstanding)
router.post(
  '/:id/interest/capitalize',
  optionalMultipartUpload,
  async (req: AuthenticatedRequest & UploadedRequest, res) => {
    const writtenPaths: string[] = [];
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: 'Invalid loan ID.' });
      }

      const idempotencyKey =
        typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()
          ? req.body.idempotencyKey.trim()
          : undefined;

      if (idempotencyKey) {
        const existingTx = await Transaction.findOne({ idempotencyKey });
        if (existingTx) {
          const existingLoan = await Loan.findById(req.params.id);
          return res.status(200).json({
            message: 'Interest capitalization already recorded (duplicate prevented).',
            duplicatePrevented: true,
            loan: existingLoan ? serializeLoan(existingLoan) : null,
            transaction: serializeTransaction(existingTx),
          });
        }
      }

      const loan = await Loan.findById(req.params.id);
      if (!loan) {
        return res.status(404).json({ message: 'Loan not found.' });
      }

      const asOfDate =
        typeof req.body?.asOfDate === 'string' && req.body.asOfDate.trim()
          ? req.body.asOfDate.trim()
          : todayYmd();
      parseYmd(asOfDate);

      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      if (!reason) {
        return res.status(400).json({
          message: 'Reason is required when adding unpaid interest to total outstanding.',
        });
      }

      const preview = computeCapitalizeInterestPreview({
        loan,
        asOfDate,
        interestToAddPaise:
          req.body?.interestAmount !== undefined && req.body?.interestAmount !== ''
            ? toPaise(Number(req.body.interestAmount))
            : undefined,
      });

      const actor = await resolveAdminActor(req);

      const { updatedLoan, transaction, attachmentMap } = await runInTransaction(async (session) => {
        loan.capitalizedInterestPaise = preview.newCapitalizedInterestPaise;
        loan.accruedInterestSnapshotPaise =
          preview.calculatedTotalInterestDuePaise - preview.interestAddedPaise;
        loan.lastInterestCalcDate = preview.nextInterestCalcDate;
        if (preview.nextDueDate) {
          loan.nextDueDate = preview.nextDueDate;
        }
        await loan.save(session ? { session } : undefined);

        const createdTxs = await Transaction.create(
          [
            {
              receiptNumber: generateCode('CAP'),
              ...(idempotencyKey ? { idempotencyKey } : {}),
              loanId: loan._id,
              loanCode: loan.loanCode,
              customerId: loan.customerId,
              type: 'capitalization',
              paymentDate: preview.asOfDate,
              paymentMethod: 'other',
              calculatedInterestPaise: preview.calculatedTotalInterestDuePaise,
              adjustedInterestPaise: preview.calculatedTotalInterestDuePaise,
              discountPaise: 0,
              additionalChargePaise: 0,
              roundingDeltaPaise: 0,
              finalInterestPayablePaise: preview.interestAddedPaise,
              amountPaidPaise: 0,
              allocationMode: 'interest_first',
              interestAllocatedPaise: 0,
              principalAllocatedPaise: 0,
              previousPrincipalPaise: preview.previousPrincipalPaise,
              interestCapitalizedPaise: preview.interestAddedPaise,
              newTotalOutstandingPaise: preview.newTotalOutstandingPaise,
              outstandingPrincipalAfterPaise: loan.outstandingPrincipalPaise,
              outstandingInterestAfterPaise: loan.accruedInterestSnapshotPaise,
              adjustmentReason: reason,
              adminId: actor.adminId,
              adminName: actor.adminName,
              adminEmail: actor.adminEmail,
              notes: `Unpaid interest added to total outstanding (${preview.compoundsFutureInterest ? 'Compound enabled' : 'Original principal basis preserved'})`,
            },
          ],
          session ? { session } : undefined
        );
        const txDoc = Array.isArray(createdTxs) ? createdTxs[0] : createdTxs;

        const savedAtts = await saveUploadedTransactionAttachments({
          files: req.uploadedFiles,
          loanId: loan._id,
          loanCode: loan.loanCode,
          customerId: loan.customerId,
          transaction: txDoc,
          adminId: actor.adminId,
          adminName: actor.adminName,
          adminEmail: actor.adminEmail,
          session,
          writtenPaths,
        });

        await AuditLog.create(
          [
            {
              loanId: loan._id,
              loanCode: loan.loanCode,
              customerId: loan.customerId,
              action: 'interest_capitalized',
              previousValue: `principal=${toInr(preview.previousPrincipalPaise)}, capitalized=${toInr(preview.previousCapitalizedInterestPaise)}`,
              newValue: `addedInterest=${toInr(preview.interestAddedPaise)}, newTotalOutstanding=${toInr(preview.newTotalOutstandingPaise)}`,
              reason,
              adminId: actor.adminId,
              adminName: actor.adminName,
              adminEmail: actor.adminEmail,
            },
          ],
          session ? { session } : undefined
        );

        return {
          updatedLoan: loan,
          transaction: txDoc,
          attachmentMap: savedAtts,
        };
      });

      return res.status(201).json({
        message: 'Accrued interest added to total outstanding without marking as paid.',
        loan: serializeLoan(updatedLoan, preview.asOfDate),
        transaction: serializeTransaction(transaction, attachmentMap),
      });
    } catch (err: any) {
      await removeDiskFilesSafely(writtenPaths);
      return res
        .status(400)
        .json({ message: err.message || 'Failed to add interest to total outstanding.' });
    }
  }
);

// POST /api/loans/:id/renew (Renew loan with new return date, period/interest config, interest collected, and attachments)
router.post(
  '/:id/renew',
  optionalMultipartUpload,
  async (req: AuthenticatedRequest & UploadedRequest, res) => {
    const writtenPaths: string[] = [];
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: 'Invalid loan ID.' });
      }

      const idempotencyKey =
        typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()
          ? req.body.idempotencyKey.trim()
          : undefined;

      if (idempotencyKey) {
        const existingTx = await Transaction.findOne({ idempotencyKey });
        if (existingTx) {
          const existingLoan = await Loan.findById(req.params.id);
          return res.status(200).json({
            message: 'Loan renewal already recorded (duplicate prevented).',
            duplicatePrevented: true,
            loan: existingLoan ? serializeLoan(existingLoan) : null,
            transaction: serializeTransaction(existingTx),
          });
        }
      }

      const loan = await Loan.findById(req.params.id);
      if (!loan) {
        return res.status(404).json({ message: 'Loan not found.' });
      }

      const renewalDate =
        typeof req.body?.renewalDate === 'string' && req.body.renewalDate.trim()
          ? req.body.renewalDate.trim()
          : todayYmd();
      parseYmd(renewalDate);

      const newExpectedRecoveryDate =
        typeof req.body?.newExpectedRecoveryDate === 'string' &&
        req.body.newExpectedRecoveryDate.trim()
          ? req.body.newExpectedRecoveryDate.trim()
          : '';
      if (!newExpectedRecoveryDate) {
        return res.status(400).json({ message: 'New expected return date is required for renewal.' });
      }
      parseYmd(newExpectedRecoveryDate);

      const newInterestConfig = parseInterestConfigInput(
        req.body?.newInterestConfig ?? req.body?.interestConfig,
        loan.interestConfig
      );
      const paymentMethod = parsePaymentMethod(req.body?.paymentMethod);
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

      const preview = computeLoanRenewalPreview({
        loan,
        renewalDate,
        newExpectedRecoveryDate,
        newInterestConfig,
        interestReceivedPaise:
          req.body?.interestPaid !== undefined && req.body?.interestPaid !== ''
            ? toPaise(Number(req.body.interestPaid))
            : undefined,
        principalAdjustmentPaise:
          req.body?.principalAdjustment !== undefined && req.body?.principalAdjustment !== ''
            ? toPaise(Number(req.body.principalAdjustment))
            : 0,
        discountPaise:
          req.body?.discount !== undefined && req.body?.discount !== ''
            ? toPaise(Number(req.body.discount))
            : 0,
        adjustmentReason:
          typeof req.body?.adjustmentReason === 'string' ? req.body.adjustmentReason.trim() : '',
      });

      const actor = await resolveAdminActor(req);
      const previousInterestConfig = { ...loan.interestConfig };
      const previousDueDate = loan.nextDueDate;
      const previousExpectedRecoveryDate = loan.expectedRecoveryDate;

      const { updatedLoan, transaction, renewal, attachmentMap } = await runInTransaction(
        async (session) => {
          loan.interestPaidPaise += preview.interestReceivedPaise;
          loan.principalPaidPaise += preview.principalAdjustmentPaise;
          loan.outstandingPrincipalPaise = preview.outstandingPrincipalAfterPaise;
          loan.accruedInterestSnapshotPaise = preview.outstandingInterestAfterPaise;
          loan.totalDiscountPaise += preview.discountPaise;
          loan.lastInterestCalcDate = preview.nextInterestCalcDate;
          if (preview.outstandingInterestAfterPaise === 0) {
            loan.interestPaidThroughDate = preview.renewalDate;
          }
          if (preview.interestReceivedPaise + preview.principalAdjustmentPaise > 0) {
            loan.lastPaymentDate = preview.renewalDate;
          }
          loan.expectedRecoveryDate = preview.newExpectedRecoveryDate;
          loan.nextDueDate = preview.nextDueDate;
          loan.interestConfig = newInterestConfig;
          if (loan.outstandingPrincipalPaise === 0 && loan.accruedInterestSnapshotPaise === 0) {
            loan.status = 'closed';
          } else {
            loan.status = 'active';
          }
          await loan.save(session ? { session } : undefined);

          const totalPaidInRenewal =
            preview.interestReceivedPaise + preview.principalAdjustmentPaise;

          const createdTxs = await Transaction.create(
            [
              {
                receiptNumber: generateCode('REN'),
                ...(idempotencyKey ? { idempotencyKey } : {}),
                loanId: loan._id,
                loanCode: loan.loanCode,
                customerId: loan.customerId,
                type: 'renewal',
                paymentDate: preview.renewalDate,
                paymentMethod,
                calculatedInterestPaise: preview.calculatedTotalInterestDuePaise,
                adjustedInterestPaise: preview.finalInterestDuePaise + preview.discountPaise,
                discountPaise: preview.discountPaise,
                additionalChargePaise: 0,
                roundingDeltaPaise: 0,
                finalInterestPayablePaise: preview.finalInterestDuePaise,
                amountPaidPaise: totalPaidInRenewal,
                allocationMode: 'interest_first',
                interestAllocatedPaise: preview.interestReceivedPaise,
                principalAllocatedPaise: preview.principalAdjustmentPaise,
                outstandingPrincipalAfterPaise: loan.outstandingPrincipalPaise,
                outstandingInterestAfterPaise: preview.outstandingInterestAfterPaise,
                adjustmentReason:
                  typeof req.body?.adjustmentReason === 'string' && req.body.adjustmentReason.trim()
                    ? req.body.adjustmentReason.trim()
                    : undefined,
                adminId: actor.adminId,
                adminName: actor.adminName,
                adminEmail: actor.adminEmail,
                notes:
                  notes ||
                  `Loan renewed until ${preview.newExpectedRecoveryDate} (interest received: ₹${toInr(preview.interestReceivedPaise)})`,
              },
            ],
            session ? { session } : undefined
          );
          const txDoc = Array.isArray(createdTxs) ? createdTxs[0] : createdTxs;

          const savedAtts = await saveUploadedTransactionAttachments({
            files: req.uploadedFiles,
            loanId: loan._id,
            loanCode: loan.loanCode,
            customerId: loan.customerId,
            transaction: txDoc,
            adminId: actor.adminId,
            adminName: actor.adminName,
            adminEmail: actor.adminEmail,
            session,
            writtenPaths,
          });

          const createdRenewals = await LoanRenewal.create(
            [
              {
                loanId: loan._id,
                loanCode: loan.loanCode,
                customerId: loan.customerId,
                transactionId: txDoc._id,
                originalLoanDate: loan.startDate,
                previousDueDate,
                previousExpectedRecoveryDate,
                renewalDate: preview.renewalDate,
                newExpectedRecoveryDate: preview.newExpectedRecoveryDate,
                newNextDueDate: preview.nextDueDate,
                previousInterestConfig,
                newInterestConfig,
                interestReceivedPaise: preview.interestReceivedPaise,
                principalAdjustmentPaise: preview.principalAdjustmentPaise,
                notes,
                adminId: actor.adminId,
                adminName: actor.adminName,
                adminEmail: actor.adminEmail,
              },
            ],
            session ? { session } : undefined
          );
          const renewalDoc = Array.isArray(createdRenewals) ? createdRenewals[0] : createdRenewals;

          await AuditLog.create(
            [
              {
                loanId: loan._id,
                loanCode: loan.loanCode,
                customerId: loan.customerId,
                action: 'loan_renewed',
                previousValue: `due=${previousDueDate ?? 'None'}, recovery=${previousExpectedRecoveryDate ?? 'None'}`,
                newValue: `renewalDate=${preview.renewalDate}, newRecovery=${preview.newExpectedRecoveryDate}, interestReceived=${toInr(preview.interestReceivedPaise)}`,
                reason: notes || 'Loan renewed by admin',
                adminId: actor.adminId,
                adminName: actor.adminName,
                adminEmail: actor.adminEmail,
              },
            ],
            session ? { session } : undefined
          );

          return {
            updatedLoan: loan,
            transaction: txDoc,
            renewal: renewalDoc,
            attachmentMap: savedAtts,
          };
        }
      );

      return res.status(201).json({
        message: 'Loan renewed successfully.',
        loan: serializeLoan(updatedLoan, preview.renewalDate),
        transaction: serializeTransaction(transaction, attachmentMap),
        renewal: serializeRenewal(renewal),
      });
    } catch (err: any) {
      await removeDiskFilesSafely(writtenPaths);
      return res.status(400).json({ message: err.message || 'Failed to renew loan.' });
    }
  }
);

function buildRepaymentInput(loan: any, body: any) {
  const paymentDate =
    typeof body?.paymentDate === 'string' && body.paymentDate.trim()
      ? body.paymentDate.trim()
      : todayYmd();
  parseYmd(paymentDate);

  const amountPaidInr = Number(body?.amountPaid ?? 0);
  if (!Number.isFinite(amountPaidInr) || amountPaidInr < 0) {
    throw new Error('Payment amount must be 0 or greater.');
  }

  return {
    loan,
    paymentDate,
    amountPaidPaise: toPaise(amountPaidInr),
    allocationMode: body?.allocationMode,
    customInterestAllocatedPaise:
      body?.customInterestAllocated !== undefined
        ? toPaise(Number(body.customInterestAllocated))
        : undefined,
    customPrincipalAllocatedPaise:
      body?.customPrincipalAllocated !== undefined
        ? toPaise(Number(body.customPrincipalAllocated))
        : undefined,
    adjustedInterestPaise:
      body?.adjustedInterest !== undefined && body?.adjustedInterest !== ''
        ? toPaise(Number(body.adjustedInterest))
        : undefined,
    discountPaise:
      body?.discount !== undefined && body?.discount !== '' ? toPaise(Number(body.discount)) : 0,
    additionalChargePaise:
      body?.additionalCharge !== undefined && body?.additionalCharge !== ''
        ? toPaise(Number(body.additionalCharge))
        : 0,
    roundingDeltaPaise:
      body?.roundingDelta !== undefined && body?.roundingDelta !== ''
        ? toPaise(Number(body.roundingDelta))
        : 0,
    adjustmentReason: typeof body?.adjustmentReason === 'string' ? body.adjustmentReason.trim() : '',
  };
}

function serializePreview(preview: ReturnType<typeof computeRepaymentPreview>) {
  return {
    paymentDate: preview.paymentDate,
    chargeableDays: preview.chargeableDays,
    calculatedNewInterest: toInr(preview.calculatedNewInterestPaise),
    previousSnapshotInterest: toInr(preview.previousSnapshotInterestPaise),
    calculatedTotalInterestDue: toInr(preview.calculatedTotalInterestDuePaise),
    adjustedInterest: toInr(preview.adjustedInterestPaise),
    discount: toInr(preview.discountPaise),
    additionalCharge: toInr(preview.additionalChargePaise),
    roundingDelta: toInr(preview.roundingDeltaPaise),
    finalInterestDue: toInr(preview.finalInterestDuePaise),
    outstandingPrincipalBefore: toInr(preview.outstandingPrincipalBeforePaise),
    capitalizedInterestBefore: toInr(preview.capitalizedInterestBeforePaise),
    totalPayableBeforePayment: toInr(preview.totalPayableBeforePaymentPaise),
    amountPaid: toInr(preview.amountPaidPaise),
    allocationMode: preview.allocationMode,
    interestAllocated: toInr(preview.interestAllocatedPaise),
    capitalizedAllocated: toInr(preview.capitalizedAllocatedPaise),
    principalAllocated: toInr(preview.principalAllocatedPaise),
    outstandingPrincipalAfter: toInr(preview.outstandingPrincipalAfterPaise),
    capitalizedInterestAfter: toInr(preview.capitalizedInterestAfterPaise),
    outstandingInterestAfter: toInr(preview.outstandingInterestAfterPaise),
    totalOutstandingAfter: toInr(preview.totalOutstandingAfterPaise),
    nextStatus: preview.nextStatus,
    nextDueDate: preview.nextDueDate,
    hasAdminAdjustment: preview.hasAdminAdjustment,
  };
}

// POST /api/loans/:id/payments/preview
router.post('/:id/payments/preview', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid loan ID.' });
    }
    const loan = await Loan.findById(req.params.id);
    if (!loan) {
      return res.status(404).json({ message: 'Loan not found.' });
    }

    const input = buildRepaymentInput(loan, {
      ...req.body,
      adjustmentReason: req.body?.adjustmentReason?.trim() || 'Preview',
    });
    const preview = computeRepaymentPreview(input);
    return res.status(200).json({ preview: serializePreview(preview) });
  } catch (err: any) {
    return res.status(400).json({ message: err.message || 'Failed to compute payment preview.' });
  }
});

// POST /api/loans/:id/payments
router.post(
  '/:id/payments',
  optionalMultipartUpload,
  async (req: AuthenticatedRequest & UploadedRequest, res) => {
    const writtenPaths: string[] = [];
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: 'Invalid loan ID.' });
      }

      const idempotencyKey =
        typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()
          ? req.body.idempotencyKey.trim()
          : undefined;

      if (idempotencyKey) {
        const existingTx = await Transaction.findOne({ idempotencyKey });
        if (existingTx) {
          const existingLoan = await Loan.findById(req.params.id);
          const allLoans = existingLoan ? await Loan.find({ customerId: existingLoan.customerId }) : [];
          return res.status(200).json({
            message: 'Payment already recorded (duplicate prevented).',
            duplicatePrevented: true,
            loan: existingLoan ? serializeLoan(existingLoan) : null,
            transaction: serializeTransaction(existingTx),
            risk: serializeRisk(evaluateCustomerRisk(allLoans)),
          });
        }
      }

      const loan = await Loan.findById(req.params.id);
      if (!loan) {
        return res.status(404).json({ message: 'Loan not found.' });
      }

      const input = buildRepaymentInput(loan, req.body);
      if (input.amountPaidPaise <= 0 && !input.adjustmentReason) {
        return res.status(400).json({
          message: 'Enter a payment amount greater than 0 or an adjustment reason.',
        });
      }

      const preview = computeRepaymentPreview(input);
      const paymentMethod = parsePaymentMethod(req.body?.paymentMethod);
      const actor = await resolveAdminActor(req);

      const { updatedLoan, transaction, attachmentMap } = await runInTransaction(async (session) => {
        loan.outstandingPrincipalPaise = preview.outstandingPrincipalAfterPaise;
        loan.capitalizedInterestPaise = preview.capitalizedInterestAfterPaise;
        loan.principalPaidPaise += preview.principalAllocatedPaise;
        loan.interestPaidPaise += preview.interestAllocatedPaise + preview.capitalizedAllocatedPaise;
        loan.accruedInterestSnapshotPaise = preview.outstandingInterestAfterPaise;
        loan.totalDiscountPaise += preview.discountPaise;
        loan.totalAdditionalChargePaise += preview.additionalChargePaise;
        loan.lastInterestCalcDate = preview.nextInterestCalcDate;
        if (preview.amountPaidPaise > 0) {
          loan.lastPaymentDate = preview.paymentDate;
        }
        loan.status = preview.nextStatus;
        if (preview.nextStatus === 'closed') {
          loan.interestPaidThroughDate = preview.paymentDate;
          loan.nextDueDate = null;
          const remainingOpenDues = await DueEntry.find({
            loanId: loan._id,
            status: { $in: ['pending', 'partial', 'overdue'] },
          }).sort({ sequenceNumber: 1 });
          for (const entry of remainingOpenDues) {
            entry.status =
              entry.paidInterestPaise >= entry.expectedInterestPaise ? 'paid' : 'waived';
            await entry.save(session ? { session } : undefined);
          }
        } else if (preview.interestAllocatedPaise > 0 || preview.discountPaise > 0) {
          await reconcileDueEntriesAndPaidThrough({
            loan,
            interestAllocatedPaise: preview.interestAllocatedPaise + preview.discountPaise,
            paymentDate: preview.paymentDate,
            outstandingInterestAfterPaise: preview.outstandingInterestAfterPaise,
            proposedNextDueDate: preview.nextDueDate,
            session,
          });
        } else {
          loan.nextDueDate = preview.nextDueDate;
        }
        await loan.save(session ? { session } : undefined);

        const txType =
          preview.amountPaidPaise === 0 && preview.hasAdminAdjustment ? 'adjustment' : 'repayment';

        const createdTxs = await Transaction.create(
          [
            {
              receiptNumber: generateCode('RCPT'),
              ...(idempotencyKey ? { idempotencyKey } : {}),
              loanId: loan._id,
              loanCode: loan.loanCode,
              customerId: loan.customerId,
              type: txType,
              paymentDate: preview.paymentDate,
              paymentMethod,
              calculatedInterestPaise: preview.calculatedTotalInterestDuePaise,
              adjustedInterestPaise: preview.adjustedInterestPaise,
              discountPaise: preview.discountPaise,
              additionalChargePaise: preview.additionalChargePaise,
              roundingDeltaPaise: preview.roundingDeltaPaise,
              finalInterestPayablePaise: preview.finalInterestDuePaise,
              amountPaidPaise: preview.amountPaidPaise,
              allocationMode: preview.allocationMode,
              interestAllocatedPaise: preview.interestAllocatedPaise,
              principalAllocatedPaise:
                preview.principalAllocatedPaise + preview.capitalizedAllocatedPaise,
              outstandingPrincipalAfterPaise: preview.outstandingPrincipalAfterPaise,
              outstandingInterestAfterPaise: preview.outstandingInterestAfterPaise,
              adjustmentReason: input.adjustmentReason || undefined,
              adminId: actor.adminId,
              adminName: actor.adminName,
              adminEmail: actor.adminEmail,
              notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : undefined,
            },
          ],
          session ? { session } : undefined
        );
        const txDoc = Array.isArray(createdTxs) ? createdTxs[0] : createdTxs;

        const savedAtts = await saveUploadedTransactionAttachments({
          files: req.uploadedFiles,
          loanId: loan._id,
          loanCode: loan.loanCode,
          customerId: loan.customerId,
          transaction: txDoc,
          adminId: actor.adminId,
          adminName: actor.adminName,
          adminEmail: actor.adminEmail,
          session,
          writtenPaths,
        });

        await AuditLog.create(
          [
            {
              loanId: loan._id,
              loanCode: loan.loanCode,
              customerId: loan.customerId,
              action: 'payment_recorded',
              previousValue: `principal=${toInr(preview.outstandingPrincipalBeforePaise)}`,
              newValue: `paid=${toInr(preview.amountPaidPaise)}, remainingPrincipal=${toInr(preview.outstandingPrincipalAfterPaise)}`,
              reason: input.adjustmentReason || 'Payment recorded',
              adminId: actor.adminId,
              adminName: actor.adminName,
              adminEmail: actor.adminEmail,
            },
          ],
          session ? { session } : undefined
        );

        return {
          updatedLoan: loan,
          transaction: txDoc,
          attachmentMap: savedAtts,
        };
      });

      const allCustomerLoans = await Loan.find({ customerId: loan.customerId });
      const risk = serializeRisk(evaluateCustomerRisk(allCustomerLoans));

      return res.status(201).json({
        message: 'Payment recorded successfully.',
        loan: serializeLoan(updatedLoan, preview.paymentDate),
        transaction: serializeTransaction(transaction, attachmentMap),
        risk,
      });
    } catch (err: any) {
      await removeDiskFilesSafely(writtenPaths);
      return res.status(400).json({ message: err.message || 'Failed to record payment.' });
    }
  }
);

export default router;
