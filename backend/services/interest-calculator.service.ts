import { LoanInterestConfig, LoanRepaymentConfig } from '../models/loan.model';

export interface InterestBreakdown {
  fromDate: string;
  asOfDate: string;
  chargeableDays: number;
  completedMonths: number;
  extraDays: number;
  dailyInterestPaise: number;
  monthlyInterestPaise: number;
  periodInterestPaise: number;
  calculatedInterestPaise: number;
  nextDueDate: string | null;
}

export interface GeneratedDueItem {
  sequenceNumber: number;
  dueDate: string;
  expectedInterestPaise: number;
}

export function toPaise(amountInr: number): number {
  if (!Number.isFinite(amountInr)) {
    throw new Error('Amount must be a finite number.');
  }
  return Math.round(amountInr * 100);
}

export function toInr(paise: number): number {
  return Math.round(paise) / 100;
}

export function todayYmd(
  timeZone = process.env.BUSINESS_TIMEZONE?.trim() || 'Asia/Kolkata'
): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) {
      return `${y}-${m}-${d}`;
    }
  } catch {
    // Fall back to UTC date if invalid timezone env is supplied
  }
  const now = new Date();
  return formatUtcYmd(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())));
}

export function parseYmd(ymd: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) {
    throw new Error(`Invalid date format "${ymd}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, monthIndex, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== monthIndex ||
    date.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date "${ymd}".`);
  }
  return date;
}

export function formatUtcYmd(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function signedDiffDays(fromYmd: string, toYmd: string): number {
  const from = parseYmd(fromYmd);
  const to = parseYmd(toYmd);
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

export function diffDays(fromYmd: string, toYmd: string): number {
  return Math.max(0, signedDiffDays(fromYmd, toYmd));
}

export function addDays(ymd: string, days: number): string {
  const base = parseYmd(ymd);
  base.setUTCDate(base.getUTCDate() + days);
  return formatUtcYmd(base);
}

export function addMonthsClamped(ymd: string, monthsToAdd: number): string {
  const base = parseYmd(ymd);
  const year = base.getUTCFullYear();
  const month = base.getUTCMonth();
  const day = base.getUTCDate();

  const totalMonths = year * 12 + month + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);

  return formatUtcYmd(new Date(Date.UTC(targetYear, targetMonth, clampedDay)));
}

export function elapsedMonthsAndDays(
  fromYmd: string,
  toYmd: string
): { completedMonths: number; extraDays: number; cycleDays: number } {
  if (diffDays(fromYmd, toYmd) === 0) {
    return { completedMonths: 0, extraDays: 0, cycleDays: 30 };
  }

  let completedMonths = 0;
  while (true) {
    const nextMonthDate = addMonthsClamped(fromYmd, completedMonths + 1);
    if (nextMonthDate <= toYmd) {
      completedMonths += 1;
    } else {
      break;
    }
  }

  const anchorDate =
    completedMonths > 0 ? addMonthsClamped(fromYmd, completedMonths) : fromYmd;
  const nextBoundary = addMonthsClamped(fromYmd, completedMonths + 1);
  const cycleDays = Math.max(1, diffDays(anchorDate, nextBoundary));
  const extraDays = diffDays(anchorDate, toYmd);

  return { completedMonths, extraDays, cycleDays };
}

export function computeNextDueDateFromAnchor(params: {
  anchorDate: string;
  interestConfig: LoanInterestConfig;
  expectedRecoveryDate: string | null;
}): string | null {
  const { anchorDate, interestConfig, expectedRecoveryDate } = params;
  let candidate: string | null = null;

  if (
    interestConfig.method === 'monthly' ||
    (interestConfig.method === 'custom' && interestConfig.customRule === 'fixed_per_month')
  ) {
    candidate = addMonthsClamped(anchorDate, 1);
  } else if (
    interestConfig.method === 'daily_period' ||
    (interestConfig.method === 'custom' && interestConfig.customRule === 'fixed_per_days')
  ) {
    const interval = Math.max(1, interestConfig.periodDays || 1);
    candidate = addDays(anchorDate, interval);
  } else if (interestConfig.method === 'custom' && interestConfig.customRule === 'per_day') {
    candidate = addDays(anchorDate, 1);
  } else {
    candidate = expectedRecoveryDate;
  }

  if (
    candidate &&
    expectedRecoveryDate &&
    expectedRecoveryDate > anchorDate &&
    candidate > expectedRecoveryDate
  ) {
    return expectedRecoveryDate;
  }
  return candidate;
}

export function calculatePeriodInterest(params: {
  principalPaise: number;
  outstandingPrincipalPaise: number;
  capitalizedInterestPaise?: number;
  interestConfig: LoanInterestConfig;
  repaymentConfig: LoanRepaymentConfig;
  fromDate: string;
  asOfDate: string;
  startDate: string;
  expectedRecoveryDate: string | null;
  alreadyChargedOneTime?: boolean;
}): InterestBreakdown {
  const {
    principalPaise,
    outstandingPrincipalPaise,
    capitalizedInterestPaise = 0,
    interestConfig,
    repaymentConfig,
    fromDate,
    asOfDate,
    startDate,
    expectedRecoveryDate,
    alreadyChargedOneTime = false,
  } = params;

  const basePrincipal =
    interestConfig.principalBasis === 'outstanding_principal'
      ? outstandingPrincipalPaise
      : principalPaise;

  // Capitalized interest only compounds future interest when explicitly configured on the loan
  const basisPrincipal = interestConfig.allowCapitalizationCompound
    ? basePrincipal + Math.max(0, capitalizedInterestPaise)
    : basePrincipal;

  const chargeableDays = diffDays(fromDate, asOfDate);
  const { completedMonths, extraDays, cycleDays } = elapsedMonthsAndDays(fromDate, asOfDate);

  let dailyInterestPaise = 0;
  let monthlyInterestPaise = 0;
  let periodInterestPaise = 0;
  let calculatedInterestPaise = 0;

  switch (interestConfig.method) {
    case 'monthly': {
      monthlyInterestPaise = Math.round((basisPrincipal * interestConfig.ratePercent) / 100);
      dailyInterestPaise = Math.round(monthlyInterestPaise / cycleDays);
      periodInterestPaise = monthlyInterestPaise;
      if (chargeableDays > 0) {
        const fullMonthsInterest = monthlyInterestPaise * completedMonths;
        const partialDaysInterest =
          extraDays > 0 ? Math.round((monthlyInterestPaise * extraDays) / cycleDays) : 0;
        calculatedInterestPaise = fullMonthsInterest + partialDaysInterest;
      }
      break;
    }

    case 'daily_period': {
      const periodDays = Math.max(1, interestConfig.periodDays || 1);
      const periodAmount = Math.max(0, interestConfig.periodAmountPaise || 0);
      periodInterestPaise = periodAmount;
      dailyInterestPaise = Math.round(periodAmount / periodDays);
      monthlyInterestPaise = Math.round((periodAmount * 30) / periodDays);
      calculatedInterestPaise = Math.round((periodAmount * chargeableDays) / periodDays);
      break;
    }

    case 'custom': {
      const amount = Math.max(0, interestConfig.customAmountPaise || 0);
      switch (interestConfig.customRule) {
        case 'fixed_per_days': {
          const interval = Math.max(1, interestConfig.periodDays || 1);
          periodInterestPaise = amount;
          dailyInterestPaise = Math.round(amount / interval);
          monthlyInterestPaise = Math.round((amount * 30) / interval);
          calculatedInterestPaise = Math.round((amount * chargeableDays) / interval);
          break;
        }
        case 'fixed_per_month': {
          monthlyInterestPaise = amount;
          periodInterestPaise = amount;
          dailyInterestPaise = Math.round(amount / cycleDays);
          if (chargeableDays > 0) {
            calculatedInterestPaise =
              amount * completedMonths +
              (extraDays > 0 ? Math.round((amount * extraDays) / cycleDays) : 0);
          }
          break;
        }
        case 'per_day': {
          dailyInterestPaise = amount;
          periodInterestPaise = amount;
          monthlyInterestPaise = amount * 30;
          calculatedInterestPaise = amount * chargeableDays;
          break;
        }
        case 'one_time_fixed': {
          periodInterestPaise = amount;
          calculatedInterestPaise = alreadyChargedOneTime ? 0 : amount;
          break;
        }
        default:
          calculatedInterestPaise = 0;
      }
      break;
    }

    case 'interest_free':
    default: {
      calculatedInterestPaise = 0;
      break;
    }
  }

  let nextDueDate: string | null = null;
  if (repaymentConfig.interestMandatory) {
    if (
      interestConfig.method === 'monthly' ||
      (interestConfig.method === 'custom' && interestConfig.customRule === 'fixed_per_month')
    ) {
      let step = 1;
      while (true) {
        const candidate = addMonthsClamped(startDate, step);
        if (candidate > asOfDate) {
          nextDueDate =
            expectedRecoveryDate &&
            expectedRecoveryDate > asOfDate &&
            candidate > expectedRecoveryDate
              ? expectedRecoveryDate
              : candidate;
          break;
        }
        step += 1;
        if (step > 240) break;
      }
    } else if (
      interestConfig.method === 'daily_period' ||
      (interestConfig.method === 'custom' && interestConfig.customRule === 'fixed_per_days')
    ) {
      const periodDays = Math.max(1, interestConfig.periodDays || 1);
      const periodsElapsed = Math.floor(diffDays(startDate, asOfDate) / periodDays) + 1;
      const candidate = addDays(startDate, periodsElapsed * periodDays);
      nextDueDate =
        expectedRecoveryDate &&
        expectedRecoveryDate > asOfDate &&
        candidate > expectedRecoveryDate
          ? expectedRecoveryDate
          : candidate;
    }
  } else if (expectedRecoveryDate) {
    nextDueDate = expectedRecoveryDate;
  }

  return {
    fromDate,
    asOfDate,
    chargeableDays,
    completedMonths,
    extraDays,
    dailyInterestPaise,
    monthlyInterestPaise,
    periodInterestPaise,
    calculatedInterestPaise,
    nextDueDate,
  };
}

export function generateDueSchedule(params: {
  principalPaise: number;
  interestConfig: LoanInterestConfig;
  repaymentConfig: LoanRepaymentConfig;
  startDate: string;
  expectedRecoveryDate: string | null;
}): GeneratedDueItem[] {
  const { principalPaise, interestConfig, repaymentConfig, startDate, expectedRecoveryDate } =
    params;

  if (!repaymentConfig.interestMandatory || interestConfig.method === 'interest_free') {
    return [];
  }

  const items: GeneratedDueItem[] = [];
  const isMonthly =
    interestConfig.method === 'monthly' ||
    (interestConfig.method === 'custom' && interestConfig.customRule === 'fixed_per_month');
  const isPeriodic =
    interestConfig.method === 'daily_period' ||
    (interestConfig.method === 'custom' && interestConfig.customRule === 'fixed_per_days');

  if (isMonthly) {
    const monthlyAmount =
      interestConfig.method === 'monthly'
        ? Math.round((principalPaise * interestConfig.ratePercent) / 100)
        : Math.max(0, interestConfig.customAmountPaise || 0);

    const maxCycles = 60;
    for (let i = 1; i <= maxCycles; i++) {
      const dueDate = addMonthsClamped(startDate, i);
      if (expectedRecoveryDate && dueDate > expectedRecoveryDate) {
        break;
      }
      if (!expectedRecoveryDate && i > 12) {
        break;
      }
      items.push({
        sequenceNumber: i,
        dueDate,
        expectedInterestPaise: monthlyAmount,
      });
    }
    return items;
  }

  if (isPeriodic) {
    const intervalDays = Math.max(1, interestConfig.periodDays || 1);
    const periodAmount =
      interestConfig.method === 'daily_period'
        ? Math.max(0, interestConfig.periodAmountPaise || 0)
        : Math.max(0, interestConfig.customAmountPaise || 0);

    const maxCycles = 60;
    for (let i = 1; i <= maxCycles; i++) {
      const dueDate = addDays(startDate, i * intervalDays);
      if (expectedRecoveryDate && dueDate > expectedRecoveryDate) {
        break;
      }
      if (!expectedRecoveryDate && i > 12) {
        break;
      }
      items.push({
        sequenceNumber: i,
        dueDate,
        expectedInterestPaise: periodAmount,
      });
    }
  }

  return items;
}
