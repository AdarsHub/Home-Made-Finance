import path from 'node:path';
import { Router } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest, requireAdmin } from '../middleware/auth.middleware';
import { Attachment } from '../models/attachment.model';
import { AuditLog } from '../models/audit-log.model';
import { Customer } from '../models/customer.model';
import { DueEntry } from '../models/due-entry.model';
import { Loan } from '../models/loan.model';
import { LoanRenewal } from '../models/loan-renewal.model';
import { Transaction } from '../models/transaction.model';
import { toInr } from '../services/interest-calculator.service';
import { evaluateCustomerRisk } from '../services/risk.service';
import { isValidEmail, isValidPhone, normalizeEmail, normalizePhone } from '../utils/auth.util';
import { runInTransaction } from '../utils/db-transaction.util';
import {
  generateCode,
  serializeAuditLog,
  serializeLoan,
  serializeRenewal,
  serializeRisk,
  serializeTransaction,
} from '../utils/loan-serializer.util';
import { ATTACHMENTS_ROOT_DIR, removeDiskFilesSafely } from '../utils/upload.util';

const router = Router();

router.use(requireAdmin);

function serializeCustomerSummary(
  customer: any,
  customerLoans: any[]
) {
  const serializedLoans = customerLoans.map((loan) => serializeLoan(loan));
  const risk = evaluateCustomerRisk(customerLoans);

  const totalPrincipalBorrowedPaise = serializedLoans.reduce(
    (sum, loan) => sum + loan.principalPaise,
    0
  );
  const totalOutstandingPrincipalPaise = serializedLoans.reduce(
    (sum, loan) => sum + loan.outstandingPrincipalPaise + loan.capitalizedInterestPaise,
    0
  );
  const totalInterestOutstandingPaise = serializedLoans.reduce(
    (sum, loan) => sum + loan.outstandingInterestPaise,
    0
  );
  const totalPaidPaise = customerLoans.reduce(
    (sum, loan) => sum + loan.principalPaidPaise + loan.interestPaidPaise,
    0
  );
  const totalCurrentPayablePaise = serializedLoans.reduce(
    (sum, loan) => sum + loan.totalPayablePaise,
    0
  );

  const activeLoansCount = serializedLoans.filter((l) => l.status === 'active').length;
  const overdueLoansCount = serializedLoans.filter((l) => l.status === 'overdue').length;
  const closedLoansCount = serializedLoans.filter((l) => l.status === 'closed').length;

  return {
    customer: {
      id: customer._id.toString(),
      customerCode: customer.customerCode,
      name: customer.name,
      phone: customer.phone,
      alternatePhone: customer.alternatePhone ?? '',
      email: customer.email ?? '',
      address: customer.address ?? '',
      notes: customer.notes ?? '',
      createdAt: customer.createdAt,
    },
    summary: {
      totalLoans: serializedLoans.length,
      activeLoansCount,
      overdueLoansCount,
      closedLoansCount,
      totalPrincipalBorrowed: toInr(totalPrincipalBorrowedPaise),
      totalOutstandingPrincipal: toInr(totalOutstandingPrincipalPaise),
      totalInterestOutstanding: toInr(totalInterestOutstandingPaise),
      totalPaid: toInr(totalPaidPaise),
      totalCurrentPayable: toInr(totalCurrentPayablePaise),
    },
    risk: serializeRisk(risk),
    loans: serializedLoans,
  };
}

// GET /api/customers
router.get('/', async (_req, res) => {
  try {
    const [customers, loans] = await Promise.all([
      Customer.find().sort({ createdAt: -1 }).lean(),
      Loan.find().sort({ createdAt: -1 }).lean(),
    ]);

    const loansByCustomer = new Map<string, any[]>();
    for (const loan of loans) {
      const key = loan.customerId.toString();
      const list = loansByCustomer.get(key) ?? [];
      list.push(loan);
      loansByCustomer.set(key, list);
    }

    const result = customers.map((customer) => {
      const entry = serializeCustomerSummary(
        customer,
        loansByCustomer.get(customer._id.toString()) ?? []
      );
      return {
        ...entry.customer,
        summary: entry.summary,
        risk: entry.risk,
      };
    });

    return res.status(200).json({ count: result.length, customers: result });
  } catch (err: any) {
    return res.status(500).json({ message: err.message || 'Failed to fetch customers.' });
  }
});

// POST /api/customers
router.post('/', async (req: AuthenticatedRequest, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const phone = typeof req.body?.phone === 'string' ? normalizePhone(req.body.phone) : '';
    const alternatePhone =
      typeof req.body?.alternatePhone === 'string' && req.body.alternatePhone.trim()
        ? normalizePhone(req.body.alternatePhone)
        : '';
    const email =
      typeof req.body?.email === 'string' && req.body.email.trim()
        ? normalizeEmail(req.body.email)
        : '';
    const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

    if (name.length < 2) {
      return res.status(400).json({ message: 'Customer name (at least 2 characters) is required.' });
    }
    if (!phone || !isValidPhone(phone)) {
      return res.status(400).json({ message: 'Valid mobile number (10-15 digits) is required.' });
    }
    if (alternatePhone && !isValidPhone(alternatePhone)) {
      return res.status(400).json({ message: 'Alternate mobile number must be 10-15 digits.' });
    }
    if (email && !isValidEmail(email)) {
      return res.status(400).json({ message: 'Email address is invalid.' });
    }
    if (!address) {
      return res.status(400).json({ message: 'Customer address is required.' });
    }

    const customer = await Customer.create({
      customerCode: generateCode('CUST'),
      name,
      phone,
      ...(alternatePhone ? { alternatePhone } : {}),
      ...(email ? { email } : {}),
      address,
      ...(notes ? { notes } : {}),
      createdByAdminId: req.admin?.sub ? new mongoose.Types.ObjectId(req.admin.sub) : undefined,
    });

    const summary = serializeCustomerSummary(customer, []);
    return res.status(201).json({
      message: 'Customer registered successfully.',
      customer: {
        ...summary.customer,
        summary: summary.summary,
        risk: summary.risk,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ message: err.message || 'Failed to register customer.' });
  }
});

// GET /api/customers/:id
router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid customer ID.' });
    }

    const customer = await Customer.findById(req.params.id);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found.' });
    }

    const [loans, dueEntries, transactions, auditLogs, renewals, attachments] = await Promise.all([
      Loan.find({ customerId: customer._id }).sort({ createdAt: -1 }),
      DueEntry.find({ customerId: customer._id }).sort({ dueDate: 1, sequenceNumber: 1 }),
      Transaction.find({ customerId: customer._id }).sort({ paymentDate: -1, createdAt: -1 }),
      AuditLog.find({ customerId: customer._id }).sort({ createdAt: -1 }),
      LoanRenewal.find({ customerId: customer._id }).sort({ createdAt: -1 }),
      Attachment.find({ customerId: customer._id }),
    ]);

    const attachmentMap = new Map(attachments.map((a) => [a._id.toString(), a]));
    const loanMap = new Map(loans.map((l) => [l._id.toString(), l]));

    const filteredDueEntries = dueEntries
      .map((d) => {
        const parentLoan = loanMap.get(d.loanId.toString());
        const isClosedLoan = parentLoan?.status === 'closed';
        const effectiveStatus =
          isClosedLoan && ['pending', 'partial', 'overdue'].includes(d.status)
            ? 'waived'
            : d.status;
        return {
          id: d._id.toString(),
          loanId: d.loanId.toString(),
          loanCode: parentLoan?.loanCode ?? '',
          sequenceNumber: d.sequenceNumber,
          dueDate: d.dueDate,
          expectedInterest: toInr(d.expectedInterestPaise),
          paidInterest: toInr(d.paidInterestPaise),
          status: effectiveStatus,
          isClosedLoan,
        };
      })
      .filter((d) => !(d.isClosedLoan && d.status === 'waived' && d.paidInterest <= 0))
      .map(({ isClosedLoan: _ignored, ...rest }) => rest);

    const dashboard = serializeCustomerSummary(customer, loans);
    return res.status(200).json({
      ...dashboard,
      dueEntries: filteredDueEntries,
      transactions: transactions.map((t) => serializeTransaction(t, attachmentMap)),
      renewals: renewals.map(serializeRenewal),
      auditLogs: auditLogs.map(serializeAuditLog),
    });
  } catch (err: any) {
    return res.status(500).json({ message: err.message || 'Failed to fetch customer details.' });
  }
});

// PUT /api/customers/:id
router.put('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid customer ID.' });
    }

    const updates: Record<string, any> = {};
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      updates.name = req.body.name.trim();
    }
    if (typeof req.body?.phone === 'string' && req.body.phone.trim()) {
      const normalized = normalizePhone(req.body.phone);
      if (!isValidPhone(normalized)) {
        return res.status(400).json({ message: 'Valid mobile number (10-15 digits) is required.' });
      }
      updates.phone = normalized;
    }
    if (typeof req.body?.alternatePhone === 'string') {
      const alt = req.body.alternatePhone.trim() ? normalizePhone(req.body.alternatePhone) : '';
      if (alt && !isValidPhone(alt)) {
        return res.status(400).json({ message: 'Alternate mobile number must be 10-15 digits.' });
      }
      updates.alternatePhone = alt;
    }
    if (typeof req.body?.email === 'string') {
      const email = req.body.email.trim() ? normalizeEmail(req.body.email) : '';
      if (email && !isValidEmail(email)) {
        return res.status(400).json({ message: 'Email address is invalid.' });
      }
      updates.email = email;
    }
    if (typeof req.body?.address === 'string') {
      updates.address = req.body.address.trim();
    }
    if (typeof req.body?.notes === 'string') {
      updates.notes = req.body.notes.trim();
    }

    const updated = await Customer.findByIdAndUpdate(req.params.id, updates, { new: true });
    if (!updated) {
      return res.status(404).json({ message: 'Customer not found.' });
    }

    const loans = await Loan.find({ customerId: updated._id });
    const summary = serializeCustomerSummary(updated, loans);
    return res.status(200).json({
      message: 'Customer updated successfully.',
      customer: {
        ...summary.customer,
        summary: summary.summary,
        risk: summary.risk,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ message: err.message || 'Failed to update customer.' });
  }
});

// DELETE /api/customers/:id (Admin-only: cascade delete borrower only when all loans are closed/settled)
router.delete('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid customer ID.' });
    }

    const customer = await Customer.findById(req.params.id);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found.' });
    }

    const loans = await Loan.find({ customerId: customer._id });
    const hasUnsettledLoans = loans.some(
      (l) =>
        l.status !== 'closed' ||
        l.outstandingPrincipalPaise > 0 ||
        (l.capitalizedInterestPaise || 0) > 0 ||
        l.accruedInterestSnapshotPaise > 0
    );

    if (hasUnsettledLoans) {
      return res.status(409).json({
        message:
          'Cannot delete borrower while active or unsettled loans exist. Settle or close all loans first.',
      });
    }

    const attachments = await Attachment.find({ customerId: customer._id });
    const diskPaths = attachments.map((a) =>
      path.resolve(ATTACHMENTS_ROOT_DIR, path.basename(a.storagePath))
    );

    await runInTransaction(async (session) => {
      const opts = session ? { session } : {};
      await DueEntry.deleteMany({ customerId: customer._id }, opts);
      await LoanRenewal.deleteMany({ customerId: customer._id }, opts);
      await AuditLog.deleteMany({ customerId: customer._id }, opts);
      await Attachment.deleteMany({ customerId: customer._id }, opts);
      await Transaction.deleteMany({ customerId: customer._id }, opts);
      await Loan.deleteMany({ customerId: customer._id }, opts);
      await Customer.deleteOne({ _id: customer._id }, opts);
    });

    await removeDiskFilesSafely(diskPaths);

    return res.status(200).json({
      message: `Borrower ${customer.name} and all settled records deleted successfully.`,
      deletedCustomerId: customer._id.toString(),
    });
  } catch (err: any) {
    return res.status(500).json({ message: err.message || 'Failed to delete borrower.' });
  }
});

export default router;
