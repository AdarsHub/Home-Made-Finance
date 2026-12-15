export type InterestMethod = 'monthly' | 'daily_period' | 'custom' | 'interest_free';
export type CustomInterestRule =
  | 'fixed_per_days'
  | 'fixed_per_month'
  | 'per_day'
  | 'one_time_fixed';
export type PrincipalBasis = 'original_principal' | 'outstanding_principal';
export type CollectionMode =
  | 'mandatory_monthly'
  | 'mandatory_periodic'
  | 'optional_accumulating'
  | 'lump_sum_at_recovery'
  | 'partial_anytime'
  | 'open_ended';
export type AllocationMode = 'interest_first' | 'principal_first' | 'custom';
export type RiskLevel = 'normal' | 'warning' | 'high_risk';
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

export interface LiveLoanCalcInput {
  principal: number;
  startDate: string;
  expectedRecoveryDate: string | null;
  asOfDate?: string;
  method: InterestMethod;
  ratePercent: number;
  periodDays: number;
  periodAmount: number;
  customRule: CustomInterestRule | null;
  customAmount: number;
  principalBasis: PrincipalBasis;
  allowCapitalizationCompound?: boolean;
  interestMandatory: boolean;
}

export interface LiveLoanCalcOutput {
  principal: number;
  dailyInterest: number;
  monthlyInterest: number;
  accumulatedInterest: number;
  chargeableDays: number;
  completedMonths: number;
  extraDays: number;
  expectedTotalPayable: number;
  nextDueDate: string | null;
  finalPayable: number;
}

export function toPaise(amountInr: number): number {
  return Number.isFinite(amountInr) ? Math.round(amountInr * 100) : 0;
}

export function toInr(paise: number): number {
  return Math.round(paise) / 100;
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatAllocationLabel(mode?: AllocationMode | string | null): string {
  switch (mode) {
    case 'interest_first':
      return 'Interest First';
    case 'principal_first':
      return 'Principal First';
    case 'custom':
      return 'Custom Allocation';
    default:
      return mode || 'Interest First';
  }
}

export function formatInterestMethodLabel(method?: InterestMethod | string | null): string {
  switch (method) {
    case 'monthly':
      return 'Monthly Interest';
    case 'daily_period':
      return 'Daily / Period Fixed';
    case 'custom':
      return 'Custom Rule';
    case 'interest_free':
      return 'Interest-Free';
    default:
      return method || 'Custom';
  }
}

export function formatPaymentMethodLabel(method?: string | null): string {
  switch (method) {
    case 'cash':
      return 'Cash';
    case 'upi':
      return 'UPI';
    case 'bank_transfer':
      return 'Bank Transfer';
    case 'cheque':
      return 'Cheque';
    case 'other':
      return 'Other';
    default:
      return 'Cash';
  }
}

export function formatTransactionTypeLabel(type?: string | null): string {
  switch (type) {
    case 'disbursement':
      return 'Disbursement';
    case 'repayment':
      return 'Repayment';
    case 'adjustment':
      return 'Adjustment';
    case 'capitalization':
      return 'Capitalization';
    case 'renewal':
      return 'Loan Renewal';
    default:
      return type || 'Transaction';
  }
}

export const BUSINESS_TIMEZONE = 'Asia/Kolkata';

export function todayYmd(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: BUSINESS_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const now = new Date();
    return [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-');
  }
}

function parseYmdSafe(ymd: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, monthIndex, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== monthIndex ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

function formatUtcYmd(date: Date): string {
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, '0'),
    String(date.getUTCDate()).padStart(2, '0'),
  ].join('-');
}

export function diffDaysSafe(fromYmd: string, toYmd: string): number {
  const from = parseYmdSafe(fromYmd);
  const to = parseYmdSafe(toYmd);
  if (!from || !to) return 0;
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / 86_400_000));
}

export function signedDiffDaysSafe(fromYmd: string, toYmd: string): number {
  const from = parseYmdSafe(fromYmd);
  const to = parseYmdSafe(toYmd);
  if (!from || !to) return 0;
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

export function dueAlertRowClass(level?: DueAlertLevel | null): string {
  switch (level) {
    case 'completed':
    case 'paid':
      return 'due-paid';
    case 'overdue':
    case 'due_today':
    case 'critical_1d':
      return 'due-red';
    case 'warning_2_3d':
      return 'due-bright-orange';
    case 'notice_4_5d':
      return 'due-light-orange';
    case 'upcoming':
    default:
      return 'due-normal';
  }
}

export function computeDynamicDueStatus(params: {
  status: 'active' | 'overdue' | 'closed';
  expectedDueDate: string | null;
  outstandingInterest: number;
  totalOutstanding: number;
  referenceDate?: string;
}): {
  daysRemaining: number | null;
  dueAlertLevel: DueAlertLevel;
  dueStatusLabel: DueStatusLabel;
  rowClass: string;
} {
  const { status, expectedDueDate, outstandingInterest, totalOutstanding } = params;
  const refDate = params.referenceDate ?? todayYmd();

  if (status === 'closed' || totalOutstanding <= 0) {
    return {
      daysRemaining: null,
      dueAlertLevel: 'completed',
      dueStatusLabel: 'Completed',
      rowClass: 'due-paid',
    };
  }

  if (!expectedDueDate) {
    const level: DueAlertLevel = outstandingInterest <= 0 ? 'paid' : 'upcoming';
    return {
      daysRemaining: null,
      dueAlertLevel: level,
      dueStatusLabel: outstandingInterest <= 0 ? 'Paid' : 'Upcoming',
      rowClass: dueAlertRowClass(level),
    };
  }

  const daysRemaining = signedDiffDaysSafe(refDate, expectedDueDate);

  if (daysRemaining > 5) {
    return {
      daysRemaining,
      dueAlertLevel: outstandingInterest <= 0 ? 'paid' : 'upcoming',
      dueStatusLabel: outstandingInterest <= 0 ? 'Paid' : 'Upcoming',
      rowClass: outstandingInterest <= 0 ? 'due-paid' : 'due-normal',
    };
  }
  if (daysRemaining >= 4) {
    return {
      daysRemaining,
      dueAlertLevel: 'notice_4_5d',
      dueStatusLabel: 'Due Soon',
      rowClass: 'due-light-orange',
    };
  }
  if (daysRemaining >= 2) {
    return {
      daysRemaining,
      dueAlertLevel: 'warning_2_3d',
      dueStatusLabel: 'Due Soon',
      rowClass: 'due-bright-orange',
    };
  }
  if (daysRemaining === 1) {
    return {
      daysRemaining,
      dueAlertLevel: 'critical_1d',
      dueStatusLabel: 'Due Soon',
      rowClass: 'due-red',
    };
  }
  if (daysRemaining === 0) {
    return {
      daysRemaining,
      dueAlertLevel: 'due_today',
      dueStatusLabel: 'Due Today',
      rowClass: 'due-red',
    };
  }
  return {
    daysRemaining,
    dueAlertLevel: 'overdue',
    dueStatusLabel: 'Overdue',
    rowClass: 'due-red',
  };
}

export function addDaysSafe(ymd: string, days: number): string {
  const base = parseYmdSafe(ymd);
  if (!base) return ymd;
  base.setUTCDate(base.getUTCDate() + days);
  return formatUtcYmd(base);
}

export function addMonthsClamped(ymd: string, monthsToAdd: number): string {
  const base = parseYmdSafe(ymd);
  if (!base) return ymd;
  const year = base.getUTCFullYear();
  const month = base.getUTCMonth();
  const day = base.getUTCDate();
  const totalMonths = year * 12 + month + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return formatUtcYmd(new Date(Date.UTC(targetYear, targetMonth, Math.min(day, maxDay))));
}

export function calculateLiveLoanPreview(input: LiveLoanCalcInput): LiveLoanCalcOutput {
  const principalPaise = Math.max(0, toPaise(input.principal));
  const hasValidStart = Boolean(parseYmdSafe(input.startDate));
  const rawTarget =
    input.asOfDate !== undefined
      ? input.asOfDate
      : input.expectedRecoveryDate || (hasValidStart ? addMonthsClamped(input.startDate, 1) : '');
  const hasValidEnd = Boolean(parseYmdSafe(rawTarget));
  const effectiveEnd =
    hasValidStart && hasValidEnd && rawTarget >= input.startDate ? rawTarget : input.startDate;
  const chargeableDays =
    hasValidStart && hasValidEnd ? diffDaysSafe(input.startDate, effectiveEnd) : 0;

  let completedMonths = 0;
  if (chargeableDays > 0 && hasValidStart) {
    while (completedMonths < 240) {
      const nextDate = addMonthsClamped(input.startDate, completedMonths + 1);
      if (nextDate <= effectiveEnd) {
        completedMonths += 1;
      } else {
        break;
      }
    }
  }
  const anchor =
    completedMonths > 0 && hasValidStart
      ? addMonthsClamped(input.startDate, completedMonths)
      : input.startDate;
  const nextBoundary = hasValidStart ? addMonthsClamped(input.startDate, completedMonths + 1) : '';
  const cycleDays = hasValidStart ? diffDaysSafe(anchor, nextBoundary) || 30 : 30;
  const extraDays = hasValidStart && hasValidEnd ? diffDaysSafe(anchor, effectiveEnd) : 0;

  let dailyInterestPaise = 0;
  let monthlyInterestPaise = 0;
  let accumulatedInterestPaise = 0;

  if (input.method === 'monthly') {
    const rate = Math.max(0, Number(input.ratePercent) || 0);
    monthlyInterestPaise = Math.round((principalPaise * rate) / 100);
    if (chargeableDays > 0) {
      dailyInterestPaise = Math.round(monthlyInterestPaise / cycleDays);
      accumulatedInterestPaise =
        monthlyInterestPaise * completedMonths +
        (extraDays > 0 ? Math.round((monthlyInterestPaise * extraDays) / cycleDays) : 0);
    }
  } else if (input.method === 'daily_period') {
    const periodDays = Math.max(1, Math.round(Number(input.periodDays) || 1));
    const periodAmountPaise = Math.max(0, toPaise(input.periodAmount));
    monthlyInterestPaise = Math.round((periodAmountPaise * 30) / periodDays);
    if (chargeableDays > 0) {
      dailyInterestPaise = Math.round(periodAmountPaise / periodDays);
      accumulatedInterestPaise = Math.round((periodAmountPaise * chargeableDays) / periodDays);
    }
  } else if (input.method === 'custom') {
    const amountPaise = Math.max(0, toPaise(input.customAmount));
    if (input.customRule === 'fixed_per_days') {
      const interval = Math.max(1, Math.round(Number(input.periodDays) || 1));
      monthlyInterestPaise = Math.round((amountPaise * 30) / interval);
      if (chargeableDays > 0) {
        dailyInterestPaise = Math.round(amountPaise / interval);
        accumulatedInterestPaise = Math.round((amountPaise * chargeableDays) / interval);
      }
    } else if (input.customRule === 'fixed_per_month') {
      monthlyInterestPaise = amountPaise;
      if (chargeableDays > 0) {
        dailyInterestPaise = Math.round(amountPaise / cycleDays);
        accumulatedInterestPaise =
          amountPaise * completedMonths +
          (extraDays > 0 ? Math.round((amountPaise * extraDays) / cycleDays) : 0);
      }
    } else if (input.customRule === 'per_day') {
      monthlyInterestPaise = amountPaise * 30;
      if (chargeableDays > 0) {
        dailyInterestPaise = amountPaise;
        accumulatedInterestPaise = amountPaise * chargeableDays;
      }
    } else if (input.customRule === 'one_time_fixed') {
      accumulatedInterestPaise = hasValidStart && hasValidEnd ? amountPaise : 0;
    }
  }

  let nextDueDate: string | null = input.expectedRecoveryDate || null;
  if (input.interestMandatory && parseYmdSafe(input.startDate)) {
    if (
      input.method === 'monthly' ||
      (input.method === 'custom' && input.customRule === 'fixed_per_month')
    ) {
      const candidate = addMonthsClamped(input.startDate, 1);
      nextDueDate =
        input.expectedRecoveryDate && candidate > input.expectedRecoveryDate
          ? input.expectedRecoveryDate
          : candidate;
    } else if (
      input.method === 'daily_period' ||
      (input.method === 'custom' && input.customRule === 'fixed_per_days')
    ) {
      const interval = Math.max(1, Math.round(Number(input.periodDays) || 1));
      const candidate = addDaysSafe(input.startDate, interval);
      nextDueDate =
        input.expectedRecoveryDate && candidate > input.expectedRecoveryDate
          ? input.expectedRecoveryDate
          : candidate;
    }
  }

  const totalPayablePaise = principalPaise + accumulatedInterestPaise;

  return {
    principal: toInr(principalPaise),
    dailyInterest: toInr(dailyInterestPaise),
    monthlyInterest: toInr(monthlyInterestPaise),
    accumulatedInterest: toInr(accumulatedInterestPaise),
    chargeableDays,
    completedMonths,
    extraDays,
    expectedTotalPayable: toInr(totalPayablePaise),
    nextDueDate,
    finalPayable: toInr(totalPayablePaise),
  };
}
