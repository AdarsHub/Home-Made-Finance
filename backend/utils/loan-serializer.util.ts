import crypto from 'node:crypto';
import { IAttachment } from '../models/attachment.model';
import { IAuditLog } from '../models/audit-log.model';
import { ILoanRenewal } from '../models/loan-renewal.model';
import {
  AllocationMode,
  CollectionMode,
  CustomInterestRule,
  ILoan,
  InterestMethod,
  LoanInterestConfig,
  LoanRepaymentConfig,
  LoanStatus,
  PrincipalBasis,
} from '../models/loan.model';
import { ITransaction, PaymentMethod } from '../models/transaction.model';
import {
  calculatePeriodInterest,
  parseYmd,
  signedDiffDays,
  todayYmd,
  toInr,
  toPaise,
} from '../services/interest-calculator.service';
import { CustomerRiskAssessment } from '../services/risk.service';

export type DueAlertLevel =
  | 'completed'
  | 'paid'
  | 'overdue'
  | 'due_today'
  | 'critical_1d'
  | 'warning_2_3d'
  | 'notice_4_5d'
  | 'upcoming';

export type DueStatusLabel =
  | 'Upcoming'
  | 'Due Soon'
  | 'Due Today'
  | 'Overdue'
  | 'Paid'
  | 'Completed';

export function generateCode(prefix: string): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${suffix}`;
}

export function formatInterestRuleLabel(config: LoanInterestConfig): string {
  switch (config.method) {
    case 'monthly':
      return `${config.ratePercent}% / month (${config.principalBasis === 'outstanding_principal' ? 'Outstanding' : 'Original'} principal)`;
    case 'daily_period':
      return `₹${toInr(config.periodAmountPaise).toLocaleString('en-IN')} per ${config.periodDays} days`;
    case 'custom': {
      const amount = toInr(config.customAmountPaise).toLocaleString('en-IN');
      switch (config.customRule) {
        case 'fixed_per_days':
          return `₹${amount} every ${config.periodDays} days`;
        case 'fixed_per_month':
          return `₹${amount} every month`;
        case 'per_day':
          return `₹${amount} per day`;
        case 'one_time_fixed':
          return `₹${amount} fixed interest`;
        default:
          return `Custom ₹${amount}`;
      }
    }
    case 'interest_free':
      return 'Interest-free (0%)';
  }
}

export function computeDynamicDueDisplay(params: {
  status: LoanStatus;
  expectedDueDate: string | null;
  outstandingInterestPaise: number;
  totalOutstandingPaise: number;
  asOfDate: string;
}): {
  daysRemaining: number | null;
  dueAlertLevel: DueAlertLevel;
  dueStatusLabel: DueStatusLabel;
} {
  const { status, expectedDueDate, outstandingInterestPaise, totalOutstandingPaise, asOfDate } =
    params;

  if (status === 'closed' || totalOutstandingPaise <= 0) {
    return {
      daysRemaining: null,
      dueAlertLevel: 'completed',
      dueStatusLabel: 'Completed',
    };
  }

  if (!expectedDueDate) {
    return {
      daysRemaining: null,
      dueAlertLevel: outstandingInterestPaise === 0 ? 'paid' : 'upcoming',
      dueStatusLabel: outstandingInterestPaise === 0 ? 'Paid' : 'Upcoming',
    };
  }

  const daysRemaining = signedDiffDays(asOfDate, expectedDueDate);

  // Paid records must never show overdue red
  if (outstandingInterestPaise === 0 && daysRemaining <= 0) {
    return {
      daysRemaining,
      dueAlertLevel: 'paid',
      dueStatusLabel: 'Paid',
    };
  }

  if (daysRemaining < 0) {
    return { daysRemaining, dueAlertLevel: 'overdue', dueStatusLabel: 'Overdue' };
  }
  if (daysRemaining === 0) {
    return { daysRemaining, dueAlertLevel: 'due_today', dueStatusLabel: 'Due Today' };
  }
  if (daysRemaining === 1) {
    return { daysRemaining, dueAlertLevel: 'critical_1d', dueStatusLabel: 'Due Soon' };
  }
  if (daysRemaining === 2 || daysRemaining === 3) {
    return { daysRemaining, dueAlertLevel: 'warning_2_3d', dueStatusLabel: 'Due Soon' };
  }
  if (daysRemaining === 4 || daysRemaining === 5) {
    return { daysRemaining, dueAlertLevel: 'notice_4_5d', dueStatusLabel: 'Due Soon' };
  }

  return { daysRemaining, dueAlertLevel: 'upcoming', dueStatusLabel: 'Upcoming' };
}

export function serializeLoan(loan: ILoan, asOfDate = todayYmd()) {
  const capitalizedInterestPaise = Math.max(0, loan.capitalizedInterestPaise || 0);
  const isClosed =
    loan.status === 'closed' ||
    (loan.outstandingPrincipalPaise === 0 &&
      capitalizedInterestPaise === 0 &&
      loan.accruedInterestSnapshotPaise === 0);

  const calcDate = asOfDate >= loan.lastInterestCalcDate ? asOfDate : loan.lastInterestCalcDate;

  const alreadyChargedOneTime =
    loan.interestConfig.method === 'custom' &&
    loan.interestConfig.customRule === 'one_time_fixed' &&
    (loan.lastInterestCalcDate > loan.startDate ||
      loan.accruedInterestSnapshotPaise > 0 ||
      loan.interestPaidPaise > 0 ||
      capitalizedInterestPaise > 0);

  const accrued = isClosed
    ? {
        chargeableDays: 0,
        dailyInterestPaise: 0,
        monthlyInterestPaise: 0,
        periodInterestPaise: 0,
        calculatedInterestPaise: 0,
        nextDueDate: null,
      }
    : calculatePeriodInterest({
        principalPaise: loan.principalPaise,
        outstandingPrincipalPaise: loan.outstandingPrincipalPaise,
        capitalizedInterestPaise,
        interestConfig: loan.interestConfig,
        repaymentConfig: loan.repaymentConfig,
        fromDate: loan.lastInterestCalcDate,
        asOfDate: calcDate,
        startDate: loan.startDate,
        expectedRecoveryDate: loan.expectedRecoveryDate,
        alreadyChargedOneTime,
      });

  const outstandingInterestPaise = isClosed
    ? 0
    : Math.max(0, loan.accruedInterestSnapshotPaise + accrued.calculatedInterestPaise);

  const totalPayablePaise =
    loan.outstandingPrincipalPaise + capitalizedInterestPaise + outstandingInterestPaise;

  const expectedDueDate = isClosed ? null : loan.nextDueDate ?? accrued.nextDueDate;

  const dueDisplay = computeDynamicDueDisplay({
    status: isClosed ? 'closed' : loan.status,
    expectedDueDate,
    outstandingInterestPaise,
    totalOutstandingPaise: totalPayablePaise,
    asOfDate,
  });

  let effectiveStatus: LoanStatus = isClosed ? 'closed' : 'active';
  if (!isClosed && dueDisplay.dueAlertLevel === 'overdue') {
    effectiveStatus = 'overdue';
  }

  return {
    id: loan._id.toString(),
    loanCode: loan.loanCode,
    customerId: loan.customerId.toString(),
    purpose: loan.purpose,
    principal: toInr(loan.principalPaise),
    principalPaise: loan.principalPaise,
    outstandingPrincipal: toInr(loan.outstandingPrincipalPaise),
    outstandingPrincipalPaise: loan.outstandingPrincipalPaise,
    capitalizedInterest: toInr(capitalizedInterestPaise),
    capitalizedInterestPaise,
    principalPaid: toInr(loan.principalPaidPaise),
    interestPaid: toInr(loan.interestPaidPaise),
    outstandingInterest: toInr(outstandingInterestPaise),
    outstandingInterestPaise,
    totalPayable: toInr(totalPayablePaise),
    totalPayablePaise,
    totalOutstanding: toInr(totalPayablePaise),
    dailyInterest: toInr(accrued.dailyInterestPaise),
    monthlyInterest: toInr(accrued.monthlyInterestPaise),
    periodInterest: toInr(accrued.periodInterestPaise),
    chargeableDays: accrued.chargeableDays,
    startDate: loan.startDate,
    expectedRecoveryDate: loan.expectedRecoveryDate,
    lastInterestCalcDate: loan.lastInterestCalcDate,
    interestPaidThroughDate:
      loan.interestPaidThroughDate ??
      (loan.interestPaidPaise > 0 ? loan.lastInterestCalcDate : loan.startDate),
    lastPaymentDate: loan.lastPaymentDate,
    nextDueDate: expectedDueDate,
    expectedDueDate,
    daysRemaining: dueDisplay.daysRemaining,
    dueAlertLevel: dueDisplay.dueAlertLevel,
    dueStatusLabel: dueDisplay.dueStatusLabel,
    status: effectiveStatus,
    interestRuleLabel: formatInterestRuleLabel(loan.interestConfig),
    interestConfig: {
      method: loan.interestConfig.method,
      ratePercent: loan.interestConfig.ratePercent,
      periodDays: loan.interestConfig.periodDays,
      periodAmount: toInr(loan.interestConfig.periodAmountPaise),
      customRule: loan.interestConfig.customRule,
      customAmount: toInr(loan.interestConfig.customAmountPaise),
      principalBasis: loan.interestConfig.principalBasis,
      allowCapitalizationCompound: Boolean(loan.interestConfig.allowCapitalizationCompound),
    },
    repaymentConfig: {
      collectionMode: loan.repaymentConfig.collectionMode,
      interestMandatory: loan.repaymentConfig.interestMandatory,
      allowPrincipalInstallments: loan.repaymentConfig.allowPrincipalInstallments,
      defaultAllocation: loan.repaymentConfig.defaultAllocation,
      renewalAllowed: loan.repaymentConfig.renewalAllowed !== false,
    },
    renewalAllowed: loan.repaymentConfig.renewalAllowed !== false,
    notes: loan.notes ?? '',
    createdAt: loan.createdAt,
  };
}

export function serializeRisk(risk: CustomerRiskAssessment) {
  return {
    riskLevel: risk.riskLevel,
    activeLoanCount: risk.activeLoanCount,
    totalActiveOutstandingPrincipal: toInr(risk.totalActiveOutstandingPrincipalPaise),
    totalActiveOutstandingPrincipalPaise: risk.totalActiveOutstandingPrincipalPaise,
    threshold: toInr(risk.thresholdPaise),
    excessAmount: toInr(risk.excessAmountPaise),
    bannerMessage: risk.bannerMessage,
  };
}

export function parsePaymentMethod(raw: any): PaymentMethod {
  const valid: PaymentMethod[] = ['cash', 'upi', 'bank_transfer', 'cheque', 'other'];
  return typeof raw === 'string' && valid.includes(raw as PaymentMethod)
    ? (raw as PaymentMethod)
    : 'cash';
}

export function serializeAttachment(att: IAttachment | null | undefined) {
  if (!att) return null;
  const id = att._id.toString();
  return {
    id,
    loanId: att.loanId.toString(),
    loanCode: att.loanCode,
    transactionId: att.transactionId?.toString() ?? null,
    customerId: att.customerId.toString(),
    category: att.category,
    originalName: att.originalName,
    mimeType: att.mimeType,
    sizeBytes: att.sizeBytes,
    viewUrl: `/api/attachments/${id}`,
    downloadUrl: `/api/attachments/${id}/download`,
    uploadedByAdminName: att.uploadedByAdminName,
    uploadedByAdminEmail: att.uploadedByAdminEmail,
    createdAt: att.createdAt,
  };
}

export function serializeTransaction(
  tx: ITransaction,
  attachmentMap?: Map<string, IAttachment>
) {
  const paymentPhotoId = tx.paymentPhotoAttachmentId?.toString();
  const transactionProofId = tx.transactionProofAttachmentId?.toString();
  return {
    id: tx._id.toString(),
    receiptNumber: tx.receiptNumber,
    idempotencyKey: tx.idempotencyKey ?? '',
    loanId: tx.loanId.toString(),
    loanCode: tx.loanCode,
    customerId: tx.customerId.toString(),
    type: tx.type,
    paymentDate: tx.paymentDate,
    paymentMethod: tx.paymentMethod ?? 'cash',
    calculatedInterest: toInr(tx.calculatedInterestPaise),
    adjustedInterest: toInr(tx.adjustedInterestPaise),
    discount: toInr(tx.discountPaise),
    additionalCharge: toInr(tx.additionalChargePaise),
    roundingDelta: toInr(tx.roundingDeltaPaise),
    finalInterestPayable: toInr(tx.finalInterestPayablePaise),
    amountPaid: toInr(tx.amountPaidPaise),
    allocationMode: tx.allocationMode,
    interestAllocated: toInr(tx.interestAllocatedPaise),
    principalAllocated: toInr(tx.principalAllocatedPaise),
    previousPrincipal:
      tx.previousPrincipalPaise !== undefined ? toInr(tx.previousPrincipalPaise) : undefined,
    interestCapitalized:
      tx.interestCapitalizedPaise !== undefined ? toInr(tx.interestCapitalizedPaise) : undefined,
    newTotalOutstanding:
      tx.newTotalOutstandingPaise !== undefined ? toInr(tx.newTotalOutstandingPaise) : undefined,
    outstandingPrincipalAfter: toInr(tx.outstandingPrincipalAfterPaise),
    outstandingInterestAfter: toInr(tx.outstandingInterestAfterPaise),
    adjustmentReason: tx.adjustmentReason ?? '',
    paymentPhoto: paymentPhotoId
      ? serializeAttachment(attachmentMap?.get(paymentPhotoId))
      : null,
    transactionProof: transactionProofId
      ? serializeAttachment(attachmentMap?.get(transactionProofId))
      : null,
    paymentPhotoAttachmentId: paymentPhotoId ?? null,
    transactionProofAttachmentId: transactionProofId ?? null,
    adminId: tx.adminId?.toString() ?? null,
    adminName: tx.adminName,
    adminEmail: tx.adminEmail,
    notes: tx.notes ?? '',
    createdAt: tx.createdAt,
  };
}

export function serializeRenewal(r: ILoanRenewal) {
  return {
    id: r._id.toString(),
    loanId: r.loanId.toString(),
    loanCode: r.loanCode,
    customerId: r.customerId.toString(),
    transactionId: r.transactionId?.toString() ?? null,
    originalLoanDate: r.originalLoanDate,
    previousDueDate: r.previousDueDate,
    previousExpectedRecoveryDate: r.previousExpectedRecoveryDate,
    renewalDate: r.renewalDate,
    newExpectedRecoveryDate: r.newExpectedRecoveryDate,
    newNextDueDate: r.newNextDueDate,
    previousInterestRuleLabel: formatInterestRuleLabel(r.previousInterestConfig),
    newInterestRuleLabel: formatInterestRuleLabel(r.newInterestConfig),
    previousInterestConfig: {
      method: r.previousInterestConfig.method,
      ratePercent: r.previousInterestConfig.ratePercent,
      periodDays: r.previousInterestConfig.periodDays,
      periodAmount: toInr(r.previousInterestConfig.periodAmountPaise),
      customRule: r.previousInterestConfig.customRule,
      customAmount: toInr(r.previousInterestConfig.customAmountPaise),
      principalBasis: r.previousInterestConfig.principalBasis,
      allowCapitalizationCompound: Boolean(r.previousInterestConfig.allowCapitalizationCompound),
    },
    newInterestConfig: {
      method: r.newInterestConfig.method,
      ratePercent: r.newInterestConfig.ratePercent,
      periodDays: r.newInterestConfig.periodDays,
      periodAmount: toInr(r.newInterestConfig.periodAmountPaise),
      customRule: r.newInterestConfig.customRule,
      customAmount: toInr(r.newInterestConfig.customAmountPaise),
      principalBasis: r.newInterestConfig.principalBasis,
      allowCapitalizationCompound: Boolean(r.newInterestConfig.allowCapitalizationCompound),
    },
    interestReceived: toInr(r.interestReceivedPaise),
    principalAdjustment: toInr(r.principalAdjustmentPaise),
    notes: r.notes ?? '',
    adminName: r.adminName,
    adminEmail: r.adminEmail,
    createdAt: r.createdAt,
  };
}

export function serializeAuditLog(log: IAuditLog) {
  return {
    id: log._id.toString(),
    loanId: log.loanId.toString(),
    loanCode: log.loanCode,
    customerId: log.customerId.toString(),
    action: log.action,
    previousValue: log.previousValue,
    newValue: log.newValue,
    reason: log.reason,
    adminName: log.adminName,
    adminEmail: log.adminEmail,
    createdAt: log.createdAt,
  };
}

export function parseInterestConfigInput(
  raw: any,
  fallback?: LoanInterestConfig
): LoanInterestConfig {
  const rawMethod = raw?.method ?? fallback?.method ?? 'monthly';
  const validMethods: InterestMethod[] = ['monthly', 'daily_period', 'custom', 'interest_free'];
  if (!validMethods.includes(rawMethod)) {
    throw new Error('Invalid interest calculation method.');
  }
  const method = rawMethod as InterestMethod;

  const principalBasis: PrincipalBasis =
    raw?.principalBasis === 'outstanding_principal'
      ? 'outstanding_principal'
      : raw?.principalBasis === 'original_principal'
        ? 'original_principal'
        : fallback?.principalBasis ?? 'original_principal';

  const allowCapitalizationCompound = Boolean(
    raw?.allowCapitalizationCompound ?? fallback?.allowCapitalizationCompound ?? false
  );

  const ratePercent = Number(raw?.ratePercent ?? fallback?.ratePercent ?? 0);
  const periodDays = Math.round(Number(raw?.periodDays ?? fallback?.periodDays ?? 1));
  const periodAmountInr = Number(
    raw?.periodAmount ?? (fallback ? toInr(fallback.periodAmountPaise) : 0)
  );
  const customRule: CustomInterestRule | null =
    raw?.customRule !== undefined ? raw.customRule : fallback?.customRule ?? null;
  const customAmountInr = Number(
    raw?.customAmount ?? (fallback ? toInr(fallback.customAmountPaise) : 0)
  );

  if (method === 'monthly' && (!Number.isFinite(ratePercent) || ratePercent < 0)) {
    throw new Error('Monthly interest rate must be 0 or greater.');
  }
  if (method === 'daily_period') {
    if (!Number.isInteger(periodDays) || periodDays < 1) {
      throw new Error('Agreed period days must be an integer >= 1.');
    }
    if (!Number.isFinite(periodAmountInr) || periodAmountInr < 0) {
      throw new Error('Agreed period interest amount must be 0 or greater.');
    }
  }
  if (method === 'custom') {
    const validCustomRules: CustomInterestRule[] = [
      'fixed_per_days',
      'fixed_per_month',
      'per_day',
      'one_time_fixed',
    ];
    if (!customRule || !validCustomRules.includes(customRule)) {
      throw new Error('A valid custom interest rule is required.');
    }
    if (customRule === 'fixed_per_days' && (!Number.isInteger(periodDays) || periodDays < 1)) {
      throw new Error('Interval days for custom fixed-per-days rule must be >= 1.');
    }
    if (!Number.isFinite(customAmountInr) || customAmountInr < 0) {
      throw new Error('Custom interest amount must be 0 or greater.');
    }
  }

  return {
    method,
    ratePercent: method === 'monthly' ? ratePercent : 0,
    periodDays: method === 'daily_period' || customRule === 'fixed_per_days' ? periodDays : 1,
    periodAmountPaise: method === 'daily_period' ? toPaise(periodAmountInr) : 0,
    customRule: method === 'custom' ? customRule : null,
    customAmountPaise: method === 'custom' ? toPaise(customAmountInr) : 0,
    principalBasis,
    allowCapitalizationCompound,
  };
}

export function parseLoanPayload(body: any): {
  principalPaise: number;
  startDate: string;
  expectedRecoveryDate: string | null;
  purpose: string;
  notes: string;
  interestConfig: LoanInterestConfig;
  repaymentConfig: LoanRepaymentConfig;
} {
  const principalInr = Number(body?.principal);
  if (!Number.isFinite(principalInr) || principalInr <= 0) {
    throw new Error('Principal amount must be greater than 0.');
  }
  const principalPaise = toPaise(principalInr);

  const startDate =
    typeof body?.startDate === 'string' && body.startDate.trim()
      ? body.startDate.trim()
      : todayYmd();
  parseYmd(startDate);

  const expectedRecoveryDate =
    typeof body?.expectedRecoveryDate === 'string' && body.expectedRecoveryDate.trim()
      ? body.expectedRecoveryDate.trim()
      : null;
  if (expectedRecoveryDate) {
    parseYmd(expectedRecoveryDate);
    if (expectedRecoveryDate < startDate) {
      throw new Error('Expected recovery date cannot be earlier than start date.');
    }
  }

  const interestConfig = parseInterestConfigInput({
    method: body?.interestConfig?.method ?? body?.interestType,
    ratePercent: body?.interestConfig?.ratePercent ?? body?.interestRate,
    periodDays: body?.interestConfig?.periodDays ?? body?.periodDays,
    periodAmount: body?.interestConfig?.periodAmount ?? body?.periodAmount,
    customRule: body?.interestConfig?.customRule ?? body?.customRule,
    customAmount: body?.interestConfig?.customAmount ?? body?.customAmount,
    principalBasis: body?.interestConfig?.principalBasis ?? body?.principalBasis,
    allowCapitalizationCompound:
      body?.interestConfig?.allowCapitalizationCompound ?? body?.allowCapitalizationCompound,
  });

  const validCollectionModes: CollectionMode[] = [
    'mandatory_monthly',
    'mandatory_periodic',
    'optional_accumulating',
    'lump_sum_at_recovery',
    'partial_anytime',
    'open_ended',
  ];
  const rawCollectionMode =
    body?.repaymentConfig?.collectionMode ?? body?.collectionMode ?? 'partial_anytime';
  const collectionMode: CollectionMode = validCollectionModes.includes(rawCollectionMode)
    ? rawCollectionMode
    : 'partial_anytime';

  const interestMandatory = Boolean(
    body?.repaymentConfig?.interestMandatory ??
      body?.interestMandatory ??
      (collectionMode === 'mandatory_monthly' || collectionMode === 'mandatory_periodic')
  );

  const allowPrincipalInstallments =
    body?.repaymentConfig?.allowPrincipalInstallments !== undefined
      ? Boolean(body.repaymentConfig.allowPrincipalInstallments)
      : body?.allowPrincipalInstallments !== undefined
        ? Boolean(body.allowPrincipalInstallments)
        : collectionMode !== 'lump_sum_at_recovery';

  const rawAlloc =
    body?.repaymentConfig?.defaultAllocation ?? body?.defaultAllocation ?? 'interest_first';
  const defaultAllocation: AllocationMode =
    rawAlloc === 'principal_first' || rawAlloc === 'custom' ? rawAlloc : 'interest_first';

  const renewalAllowed =
    body?.repaymentConfig?.renewalAllowed !== undefined
      ? Boolean(body.repaymentConfig.renewalAllowed)
      : body?.renewalAllowed !== undefined
        ? Boolean(body.renewalAllowed)
        : true;

  const repaymentConfig: LoanRepaymentConfig = {
    collectionMode,
    interestMandatory,
    allowPrincipalInstallments,
    defaultAllocation,
    renewalAllowed,
  };

  return {
    principalPaise,
    startDate,
    expectedRecoveryDate,
    purpose:
      typeof body?.purpose === 'string' && body.purpose.trim()
        ? body.purpose.trim()
        : 'Personal loan',
    notes: typeof body?.notes === 'string' ? body.notes.trim() : '',
    interestConfig,
    repaymentConfig,
  };
}
