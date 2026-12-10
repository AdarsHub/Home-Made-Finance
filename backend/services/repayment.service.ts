import { AllocationMode, ILoan, LoanInterestConfig, LoanStatus } from '../models/loan.model';
import {
  calculatePeriodInterest,
  computeNextDueDateFromAnchor,
} from './interest-calculator.service';

type LoanSnapshotSource = Pick<
  ILoan,
  | 'principalPaise'
  | 'outstandingPrincipalPaise'
  | 'accruedInterestSnapshotPaise'
  | 'interestPaidPaise'
  | 'startDate'
  | 'expectedRecoveryDate'
  | 'lastInterestCalcDate'
  | 'interestConfig'
  | 'repaymentConfig'
  | 'status'
> & {
  capitalizedInterestPaise?: number;
  nextDueDate?: string | null;
};

export interface RepaymentPreviewInput {
  loan: LoanSnapshotSource;
  paymentDate: string;
  amountPaidPaise: number;
  allocationMode?: AllocationMode;
  customInterestAllocatedPaise?: number;
  customPrincipalAllocatedPaise?: number;
  adjustedInterestPaise?: number;
  discountPaise?: number;
  additionalChargePaise?: number;
  roundingDeltaPaise?: number;
  adjustmentReason?: string;
}

export interface RepaymentPreviewResult {
  paymentDate: string;
  chargeableDays: number;
  calculatedNewInterestPaise: number;
  previousSnapshotInterestPaise: number;
  calculatedTotalInterestDuePaise: number;
  adjustedInterestPaise: number;
  discountPaise: number;
  additionalChargePaise: number;
  roundingDeltaPaise: number;
  finalInterestDuePaise: number;
  outstandingPrincipalBeforePaise: number;
  capitalizedInterestBeforePaise: number;
  totalPayableBeforePaymentPaise: number;
  amountPaidPaise: number;
  allocationMode: AllocationMode;
  interestAllocatedPaise: number;
  capitalizedAllocatedPaise: number;
  principalAllocatedPaise: number;
  outstandingPrincipalAfterPaise: number;
  capitalizedInterestAfterPaise: number;
  outstandingInterestAfterPaise: number;
  totalOutstandingAfterPaise: number;
  nextStatus: LoanStatus;
  nextDueDate: string | null;
  nextInterestCalcDate: string;
  hasAdminAdjustment: boolean;
}

export interface MarkInterestPaidPreviewResult {
  paymentDate: string;
  chargeableDays: number;
  calculatedTotalInterestDuePaise: number;
  adjustedInterestPaise: number;
  discountPaise: number;
  additionalChargePaise: number;
  roundingDeltaPaise: number;
  finalInterestDuePaise: number;
  amountPaidPaise: number;
  outstandingInterestAfterPaise: number;
  outstandingPrincipalAfterPaise: number;
  capitalizedInterestAfterPaise: number;
  isPartialInterestPayment: boolean;
  nextInterestCalcDate: string;
  nextDueDate: string | null;
  hasAdminAdjustment: boolean;
}

export interface CapitalizeInterestPreviewResult {
  asOfDate: string;
  chargeableDays: number;
  previousPrincipalPaise: number;
  previousCapitalizedInterestPaise: number;
  calculatedTotalInterestDuePaise: number;
  interestAddedPaise: number;
  newCapitalizedInterestPaise: number;
  newTotalOutstandingPaise: number;
  compoundsFutureInterest: boolean;
  nextInterestCalcDate: string;
  nextDueDate: string | null;
}

function getAccruedBreakdown(loan: LoanSnapshotSource, asOfDate: string) {
  const alreadyChargedOneTime =
    loan.interestConfig.method === 'custom' &&
    loan.interestConfig.customRule === 'one_time_fixed' &&
    (loan.lastInterestCalcDate > loan.startDate ||
      loan.accruedInterestSnapshotPaise > 0 ||
      loan.interestPaidPaise > 0 ||
      (loan.capitalizedInterestPaise || 0) > 0);

  return calculatePeriodInterest({
    principalPaise: loan.principalPaise,
    outstandingPrincipalPaise: loan.outstandingPrincipalPaise,
    capitalizedInterestPaise: loan.capitalizedInterestPaise || 0,
    interestConfig: loan.interestConfig,
    repaymentConfig: loan.repaymentConfig,
    fromDate: loan.lastInterestCalcDate,
    asOfDate,
    startDate: loan.startDate,
    expectedRecoveryDate: loan.expectedRecoveryDate,
    alreadyChargedOneTime,
  });
}

export function computeRepaymentPreview(input: RepaymentPreviewInput): RepaymentPreviewResult {
  const { loan, paymentDate, amountPaidPaise } = input;

  if (loan.status === 'closed') {
    throw new Error('Cannot record payment on a closed loan.');
  }
  if (!Number.isInteger(amountPaidPaise) || amountPaidPaise < 0) {
    throw new Error('Payment amount must be a non-negative integer in paise.');
  }
  if (paymentDate < loan.lastInterestCalcDate) {
    throw new Error(
      `Payment date (${paymentDate}) cannot be earlier than last calculation date (${loan.lastInterestCalcDate}).`
    );
  }

  const periodCalc = getAccruedBreakdown(loan, paymentDate);
  const previousSnapshotInterestPaise = Math.max(0, loan.accruedInterestSnapshotPaise || 0);
  const calculatedNewInterestPaise = periodCalc.calculatedInterestPaise;
  const calculatedTotalInterestDuePaise =
    previousSnapshotInterestPaise + calculatedNewInterestPaise;

  const adjustedInterestPaise =
    input.adjustedInterestPaise !== undefined
      ? Math.max(0, Math.round(input.adjustedInterestPaise))
      : calculatedTotalInterestDuePaise;

  const discountPaise = Math.max(0, Math.round(input.discountPaise ?? 0));
  const additionalChargePaise = Math.max(0, Math.round(input.additionalChargePaise ?? 0));
  const roundingDeltaPaise = Math.round(input.roundingDeltaPaise ?? 0);

  const finalInterestDuePaise = Math.max(
    0,
    adjustedInterestPaise + additionalChargePaise - discountPaise + roundingDeltaPaise
  );

  const hasAdminAdjustment =
    adjustedInterestPaise !== calculatedTotalInterestDuePaise ||
    discountPaise > 0 ||
    additionalChargePaise > 0 ||
    roundingDeltaPaise !== 0;

  if (hasAdminAdjustment && !input.adjustmentReason?.trim()) {
    throw new Error(
      'An adjustment reason is required whenever interest is manually adjusted, discounted, charged, or rounded.'
    );
  }

  const outstandingPrincipalBeforePaise = loan.outstandingPrincipalPaise;
  const capitalizedInterestBeforePaise = Math.max(0, loan.capitalizedInterestPaise || 0);
  const principalPlusCapitalizedBefore =
    outstandingPrincipalBeforePaise + capitalizedInterestBeforePaise;
  const totalPayableBeforePaymentPaise = principalPlusCapitalizedBefore + finalInterestDuePaise;

  if (amountPaidPaise > totalPayableBeforePaymentPaise) {
    throw new Error(
      'Payment amount cannot exceed total outstanding payable (principal + capitalized + interest).'
    );
  }

  const allocationMode: AllocationMode =
    input.allocationMode ?? loan.repaymentConfig.defaultAllocation ?? 'interest_first';

  let interestAllocatedPaise = 0;
  let principalLikeAllocated = 0;

  if (allocationMode === 'interest_first') {
    interestAllocatedPaise = Math.min(amountPaidPaise, finalInterestDuePaise);
    principalLikeAllocated = Math.min(
      amountPaidPaise - interestAllocatedPaise,
      principalPlusCapitalizedBefore
    );
  } else if (allocationMode === 'principal_first') {
    principalLikeAllocated = Math.min(amountPaidPaise, principalPlusCapitalizedBefore);
    interestAllocatedPaise = Math.min(
      amountPaidPaise - principalLikeAllocated,
      finalInterestDuePaise
    );
  } else {
    const customInt = Math.round(input.customInterestAllocatedPaise ?? 0);
    const customPrin = Math.round(input.customPrincipalAllocatedPaise ?? 0);
    if (customInt < 0 || customPrin < 0 || customInt + customPrin !== amountPaidPaise) {
      throw new Error(
        'Custom allocation interest and principal amounts must be non-negative and sum to payment amount.'
      );
    }
    if (customInt > finalInterestDuePaise) {
      throw new Error('Custom interest allocation exceeds final interest due.');
    }
    if (customPrin > principalPlusCapitalizedBefore) {
      throw new Error('Custom principal allocation exceeds outstanding principal.');
    }
    interestAllocatedPaise = customInt;
    principalLikeAllocated = customPrin;
  }

  // Clear capitalized interest before base principal when principal-side funds arrive
  const capitalizedAllocatedPaise = Math.min(principalLikeAllocated, capitalizedInterestBeforePaise);
  const principalAllocatedPaise = principalLikeAllocated - capitalizedAllocatedPaise;

  if (
    principalAllocatedPaise > 0 &&
    !loan.repaymentConfig.allowPrincipalInstallments &&
    principalAllocatedPaise < outstandingPrincipalBeforePaise
  ) {
    throw new Error(
      'Partial principal installments are disabled on this loan; full outstanding principal must be cleared together.'
    );
  }

  const outstandingPrincipalAfterPaise =
    outstandingPrincipalBeforePaise - principalAllocatedPaise;
  const capitalizedInterestAfterPaise =
    capitalizedInterestBeforePaise - capitalizedAllocatedPaise;
  const outstandingInterestAfterPaise = finalInterestDuePaise - interestAllocatedPaise;
  const totalOutstandingAfterPaise =
    outstandingPrincipalAfterPaise + capitalizedInterestAfterPaise + outstandingInterestAfterPaise;

  let nextStatus: LoanStatus = 'active';
  if (totalOutstandingAfterPaise === 0) {
    nextStatus = 'closed';
  } else if (loan.expectedRecoveryDate && paymentDate > loan.expectedRecoveryDate) {
    nextStatus = 'overdue';
  }

  // Scenario 1 vs Scenario 2 vs Scenario 4:
  // If full interest is paid, start next due cycle from actual payment date; if unpaid, keep existing next due date
  let nextDueDate: string | null = null;
  let nextInterestCalcDate = loan.lastInterestCalcDate;

  if (nextStatus !== 'closed') {
    if (interestAllocatedPaise > 0 && outstandingInterestAfterPaise === 0) {
      nextInterestCalcDate = paymentDate;
      nextDueDate = computeNextDueDateFromAnchor({
        anchorDate: paymentDate,
        interestConfig: loan.interestConfig,
        expectedRecoveryDate: loan.expectedRecoveryDate,
      });
    } else if (amountPaidPaise > 0 || hasAdminAdjustment) {
      // Partial interest or principal payment freezes accrued snapshot at paymentDate without losing unpaid interest
      nextInterestCalcDate = paymentDate;
      nextDueDate = loan.nextDueDate ?? periodCalc.nextDueDate;
    } else {
      nextDueDate = loan.nextDueDate ?? periodCalc.nextDueDate;
    }
  }

  return {
    paymentDate,
    chargeableDays: periodCalc.chargeableDays,
    calculatedNewInterestPaise,
    previousSnapshotInterestPaise,
    calculatedTotalInterestDuePaise,
    adjustedInterestPaise,
    discountPaise,
    additionalChargePaise,
    roundingDeltaPaise,
    finalInterestDuePaise,
    outstandingPrincipalBeforePaise,
    capitalizedInterestBeforePaise,
    totalPayableBeforePaymentPaise,
    amountPaidPaise,
    allocationMode,
    interestAllocatedPaise,
    capitalizedAllocatedPaise,
    principalAllocatedPaise,
    outstandingPrincipalAfterPaise,
    capitalizedInterestAfterPaise,
    outstandingInterestAfterPaise,
    totalOutstandingAfterPaise,
    nextStatus,
    nextDueDate,
    nextInterestCalcDate,
    hasAdminAdjustment,
  };
}

export function computeMarkInterestPaidPreview(params: {
  loan: LoanSnapshotSource;
  paymentDate: string;
  amountPaidPaise?: number;
  adjustedInterestPaise?: number;
  discountPaise?: number;
  additionalChargePaise?: number;
  roundingDeltaPaise?: number;
  adjustmentReason?: string;
}): MarkInterestPaidPreviewResult {
  const { loan, paymentDate } = params;

  if (loan.status === 'closed') {
    throw new Error('Cannot mark interest paid on a closed loan.');
  }
  if (paymentDate < loan.lastInterestCalcDate) {
    throw new Error(
      `Payment date (${paymentDate}) cannot be earlier than last calculation date (${loan.lastInterestCalcDate}).`
    );
  }

  const periodCalc = getAccruedBreakdown(loan, paymentDate);
  const previousSnapshot = Math.max(0, loan.accruedInterestSnapshotPaise || 0);
  const calculatedTotalInterestDuePaise = previousSnapshot + periodCalc.calculatedInterestPaise;

  const adjustedInterestPaise =
    params.adjustedInterestPaise !== undefined
      ? Math.max(0, Math.round(params.adjustedInterestPaise))
      : calculatedTotalInterestDuePaise;
  const discountPaise = Math.max(0, Math.round(params.discountPaise ?? 0));
  const additionalChargePaise = Math.max(0, Math.round(params.additionalChargePaise ?? 0));
  const roundingDeltaPaise = Math.round(params.roundingDeltaPaise ?? 0);

  const finalInterestDuePaise = Math.max(
    0,
    adjustedInterestPaise + additionalChargePaise - discountPaise + roundingDeltaPaise
  );

  const hasAdminAdjustment =
    adjustedInterestPaise !== calculatedTotalInterestDuePaise ||
    discountPaise > 0 ||
    additionalChargePaise > 0 ||
    roundingDeltaPaise !== 0;

  if (hasAdminAdjustment && !params.adjustmentReason?.trim()) {
    throw new Error(
      'An adjustment reason is required whenever interest is manually adjusted, discounted, charged, or rounded.'
    );
  }

  const amountPaidPaise =
    params.amountPaidPaise !== undefined
      ? Math.round(params.amountPaidPaise)
      : finalInterestDuePaise;

  if (!Number.isInteger(amountPaidPaise) || amountPaidPaise <= 0) {
    throw new Error('Interest payment amount must be greater than 0.');
  }
  if (amountPaidPaise > finalInterestDuePaise) {
    throw new Error(
      'Option A only pays interest and does not reduce principal. Use Collect Payment for principal repayment.'
    );
  }

  const outstandingInterestAfterPaise = finalInterestDuePaise - amountPaidPaise;
  const isPartialInterestPayment = outstandingInterestAfterPaise > 0;

  // Scenario 1 & 4: reset calculation anchor to paymentDate; if fully paid, generate next due date from paymentDate
  const nextDueDate = isPartialInterestPayment
    ? loan.nextDueDate ?? periodCalc.nextDueDate
    : computeNextDueDateFromAnchor({
        anchorDate: paymentDate,
        interestConfig: loan.interestConfig,
        expectedRecoveryDate: loan.expectedRecoveryDate,
      });

  return {
    paymentDate,
    chargeableDays: periodCalc.chargeableDays,
    calculatedTotalInterestDuePaise,
    adjustedInterestPaise,
    discountPaise,
    additionalChargePaise,
    roundingDeltaPaise,
    finalInterestDuePaise,
    amountPaidPaise,
    outstandingInterestAfterPaise,
    outstandingPrincipalAfterPaise: loan.outstandingPrincipalPaise,
    capitalizedInterestAfterPaise: Math.max(0, loan.capitalizedInterestPaise || 0),
    isPartialInterestPayment,
    nextInterestCalcDate: paymentDate,
    nextDueDate,
    hasAdminAdjustment,
  };
}

export interface LoanRenewalPreviewResult {
  renewalDate: string;
  newExpectedRecoveryDate: string;
  chargeableDays: number;
  calculatedTotalInterestDuePaise: number;
  discountPaise: number;
  finalInterestDuePaise: number;
  interestReceivedPaise: number;
  principalAdjustmentPaise: number;
  outstandingPrincipalAfterPaise: number;
  outstandingInterestAfterPaise: number;
  nextInterestCalcDate: string;
  nextDueDate: string | null;
  hasAdminAdjustment: boolean;
}

export function computeLoanRenewalPreview(params: {
  loan: LoanSnapshotSource;
  renewalDate: string;
  newExpectedRecoveryDate: string;
  newInterestConfig: LoanInterestConfig;
  interestReceivedPaise?: number;
  principalAdjustmentPaise?: number;
  discountPaise?: number;
  adjustmentReason?: string;
}): LoanRenewalPreviewResult {
  const { loan, renewalDate, newExpectedRecoveryDate, newInterestConfig } = params;

  if (loan.status === 'closed') {
    throw new Error('Cannot renew a closed loan.');
  }
  if (loan.repaymentConfig?.renewalAllowed === false) {
    throw new Error('Renewal is disabled for this loan configuration.');
  }
  if (renewalDate < loan.lastInterestCalcDate) {
    throw new Error(
      `Renewal date (${renewalDate}) cannot be earlier than last calculation date (${loan.lastInterestCalcDate}).`
    );
  }
  if (newExpectedRecoveryDate < renewalDate) {
    throw new Error('New expected return date cannot be earlier than the renewal date.');
  }

  const periodCalc = getAccruedBreakdown(loan, renewalDate);
  const previousSnapshot = Math.max(0, loan.accruedInterestSnapshotPaise || 0);
  const calculatedTotalInterestDuePaise = previousSnapshot + periodCalc.calculatedInterestPaise;
  const discountPaise = Math.max(0, Math.round(params.discountPaise ?? 0));
  const finalInterestDuePaise = Math.max(0, calculatedTotalInterestDuePaise - discountPaise);

  const hasAdminAdjustment = discountPaise > 0;
  if (hasAdminAdjustment && !params.adjustmentReason?.trim()) {
    throw new Error('Adjustment reason is required when discounting interest during renewal.');
  }

  const interestReceivedPaise = Math.max(
    0,
    Math.round(params.interestReceivedPaise ?? finalInterestDuePaise)
  );
  if (interestReceivedPaise > finalInterestDuePaise) {
    throw new Error(
      'Interest received during renewal cannot exceed interest due. Enter principal adjustments separately.'
    );
  }

  const principalAdjustmentPaise = Math.max(
    0,
    Math.round(params.principalAdjustmentPaise ?? 0)
  );
  if (principalAdjustmentPaise > loan.outstandingPrincipalPaise) {
    throw new Error('Principal adjustment cannot exceed outstanding principal.');
  }

  const outstandingPrincipalAfterPaise = loan.outstandingPrincipalPaise - principalAdjustmentPaise;
  const outstandingInterestAfterPaise = finalInterestDuePaise - interestReceivedPaise;

  const computedDue = computeNextDueDateFromAnchor({
    anchorDate: renewalDate,
    interestConfig: newInterestConfig,
    expectedRecoveryDate: newExpectedRecoveryDate,
  });

  return {
    renewalDate,
    newExpectedRecoveryDate,
    chargeableDays: periodCalc.chargeableDays,
    calculatedTotalInterestDuePaise,
    discountPaise,
    finalInterestDuePaise,
    interestReceivedPaise,
    principalAdjustmentPaise,
    outstandingPrincipalAfterPaise,
    outstandingInterestAfterPaise,
    nextInterestCalcDate: renewalDate,
    nextDueDate: computedDue ?? newExpectedRecoveryDate,
    hasAdminAdjustment,
  };
}

export function computeCapitalizeInterestPreview(params: {
  loan: LoanSnapshotSource;
  asOfDate: string;
  interestToAddPaise?: number;
}): CapitalizeInterestPreviewResult {
  const { loan, asOfDate } = params;

  if (loan.status === 'closed') {
    throw new Error('Cannot capitalize interest on a closed loan.');
  }
  if (asOfDate < loan.lastInterestCalcDate) {
    throw new Error(
      `Capitalization date (${asOfDate}) cannot be earlier than last calculation date (${loan.lastInterestCalcDate}).`
    );
  }

  const periodCalc = getAccruedBreakdown(loan, asOfDate);
  const previousSnapshot = Math.max(0, loan.accruedInterestSnapshotPaise || 0);
  const calculatedTotalInterestDuePaise = previousSnapshot + periodCalc.calculatedInterestPaise;

  const interestAddedPaise =
    params.interestToAddPaise !== undefined
      ? Math.round(params.interestToAddPaise)
      : calculatedTotalInterestDuePaise;

  if (!Number.isInteger(interestAddedPaise) || interestAddedPaise <= 0) {
    throw new Error('Accrued interest to add to outstanding must be greater than 0.');
  }
  if (interestAddedPaise > calculatedTotalInterestDuePaise) {
    throw new Error('Cannot capitalize more interest than is currently accrued.');
  }

  const previousPrincipalPaise = loan.outstandingPrincipalPaise;
  const previousCapitalizedInterestPaise = Math.max(0, loan.capitalizedInterestPaise || 0);
  const newCapitalizedInterestPaise = previousCapitalizedInterestPaise + interestAddedPaise;
  const remainingUncapitalizedInterest = calculatedTotalInterestDuePaise - interestAddedPaise;
  const newTotalOutstandingPaise =
    previousPrincipalPaise + newCapitalizedInterestPaise + remainingUncapitalizedInterest;

  const nextDueDate = computeNextDueDateFromAnchor({
    anchorDate: asOfDate,
    interestConfig: loan.interestConfig,
    expectedRecoveryDate: loan.expectedRecoveryDate,
  });

  return {
    asOfDate,
    chargeableDays: periodCalc.chargeableDays,
    previousPrincipalPaise,
    previousCapitalizedInterestPaise,
    calculatedTotalInterestDuePaise,
    interestAddedPaise,
    newCapitalizedInterestPaise,
    newTotalOutstandingPaise,
    compoundsFutureInterest: Boolean(loan.interestConfig.allowCapitalizationCompound),
    nextInterestCalcDate: asOfDate,
    nextDueDate,
  };
}
