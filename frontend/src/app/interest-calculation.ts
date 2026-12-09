export type InterestFrequency = 'daily' | 'weekly' | 'monthly';

export function getTermDays(startDate: string, termMonths: number): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate);
  if (!match || !Number.isInteger(termMonths) || termMonths < 1) {
    return 0;
  }

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const start = new Date(year, month, day);
  if (start.getFullYear() !== year || start.getMonth() !== month || start.getDate() !== day) {
    return 0;
  }

  const endMonth = month + termMonths;
  const endDay = Math.min(day, new Date(year, endMonth + 1, 0).getDate());
  const end = new Date(year, endMonth, endDay);
  return Math.round((end.getTime() - start.getTime()) / 86_400_000);
}

export function getInterestPeriods(
  frequency: InterestFrequency,
  startDate: string,
  termMonths: number,
): number {
  switch (frequency) {
    case 'daily':
      return getTermDays(startDate, termMonths);
    case 'weekly':
      return getTermDays(startDate, termMonths) / 7;
    case 'monthly':
      return Number.isInteger(termMonths) && termMonths > 0 ? termMonths : 0;
  }
}

export function calculateSimpleInterest(
  principal: number,
  rate: number,
  frequency: InterestFrequency,
  startDate: string,
  termMonths: number,
): number {
  const periods = getInterestPeriods(frequency, startDate, termMonths);
  return principal * (rate / 100) * periods;
}
