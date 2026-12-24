import { Router } from 'express';
import { requireAdmin } from '../middleware/auth.middleware';
import { Customer } from '../models/customer.model';
import { Loan } from '../models/loan.model';
import { Transaction } from '../models/transaction.model';
import { todayYmd, toInr } from '../services/interest-calculator.service';
import { evaluateCustomerRisk } from '../services/risk.service';
import { serializeLoan, serializeRisk } from '../utils/loan-serializer.util';

const router = Router();

router.use(requireAdmin);

// GET /api/dashboard/summary
router.get('/summary', async (_req, res) => {
  try {
    const today = todayYmd();
    const currentMonthPrefix = today.slice(0, 7);

    const [customers, loans, transactions] = await Promise.all([
      Customer.find().select('name phone customerCode').lean(),
      Loan.find().sort({ createdAt: -1 }).lean(),
      Transaction.find()
        .sort({ paymentDate: -1, createdAt: -1 })
        .select('type paymentDate principalAllocatedPaise interestAllocatedPaise')
        .lean(),
    ]);

    const customerMap = new Map(customers.map((c) => [c._id.toString(), c]));
    const loansByCustomer = new Map<string, typeof loans>();
    for (const loan of loans) {
      const cid = loan.customerId.toString();
      const arr = loansByCustomer.get(cid) ?? [];
      arr.push(loan);
      loansByCustomer.set(cid, arr);
    }

    const serializedLoans = loans.map((loan) => {
      const s = serializeLoan(loan, today);
      const cust = customerMap.get(s.customerId);
      return {
        ...s,
        customerName: cust?.name ?? 'Unknown Customer',
        customerPhone: cust?.phone ?? '',
        customerCode: cust?.customerCode ?? '',
      };
    });

    const activeOrOverdue = serializedLoans.filter((l) => l.status !== 'closed');
    const totalPrincipalLentPaise = loans.reduce((sum, l) => sum + l.principalPaise, 0);
    const interestCollectedPaise = loans.reduce((sum, l) => sum + l.interestPaidPaise, 0);
    const totalOutstandingPaise = activeOrOverdue.reduce(
      (sum, l) => sum + l.totalPayablePaise,
      0
    );

    const dueThisMonthLoans = activeOrOverdue.filter(
      (l) => l.expectedDueDate && l.expectedDueDate.startsWith(currentMonthPrefix)
    );
    const dueThisMonthAmountPaise = dueThisMonthLoans.reduce(
      (sum, l) => sum + l.outstandingInterestPaise,
      0
    );

    // Aggregate monthly activity from real transactions (last 6 calendar months)
    const monthBuckets = new Map<
      string,
      { label: string; principalRepaidPaise: number; interestCollectedPaise: number }
    >();
    const [yr, mo] = currentMonthPrefix.split('-').map(Number);
    for (let offset = 5; offset >= 0; offset -= 1) {
      const d = new Date(Date.UTC(yr, mo - 1 - offset, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
      monthBuckets.set(key, { label, principalRepaidPaise: 0, interestCollectedPaise: 0 });
    }

    for (const tx of transactions) {
      if (tx.type !== 'repayment') continue;
      const monthKey = tx.paymentDate.slice(0, 7);
      const bucket = monthBuckets.get(monthKey);
      if (bucket) {
        bucket.principalRepaidPaise += tx.principalAllocatedPaise;
        bucket.interestCollectedPaise += tx.interestAllocatedPaise;
      }
    }

    const highRiskCustomers = customers
      .map((c) => {
        const custLoans = loansByCustomer.get(c._id.toString()) ?? [];
        const risk = serializeRisk(evaluateCustomerRisk(custLoans));
        return {
          id: c._id.toString(),
          name: c.name,
          phone: c.phone,
          customerCode: c.customerCode,
          risk,
        };
      })
      .filter((item) => item.risk.riskLevel === 'high_risk');

    const upcomingReminders = [...activeOrOverdue]
      .filter((l) => l.expectedDueDate !== null)
      .sort((a, b) => (a.daysRemaining ?? 999) - (b.daysRemaining ?? 999))
      .slice(0, 5);

    return res.status(200).json({
      businessDate: today,
      summary: {
        totalCustomers: customers.length,
        totalLoans: loans.length,
        activeLoansCount: activeOrOverdue.length,
        overdueLoansCount: activeOrOverdue.filter((l) => l.status === 'overdue').length,
        closedLoansCount: serializedLoans.filter((l) => l.status === 'closed').length,
        totalPrincipalLent: toInr(totalPrincipalLentPaise),
        interestCollected: toInr(interestCollectedPaise),
        totalOutstanding: toInr(totalOutstandingPaise),
        dueThisMonthAmount: toInr(dueThisMonthAmountPaise),
        dueThisMonthCount: dueThisMonthLoans.length,
      },
      chartActivity: Array.from(monthBuckets.values()).map((b) => ({
        label: b.label,
        principal: toInr(b.principalRepaidPaise),
        interest: toInr(b.interestCollectedPaise),
      })),
      highRiskCustomers,
      recentLoans: serializedLoans.slice(0, 10),
      upcomingReminders,
    });
  } catch (err: any) {
    return res.status(500).json({ message: err.message || 'Failed to compute dashboard summary.' });
  }
});

export default router;
