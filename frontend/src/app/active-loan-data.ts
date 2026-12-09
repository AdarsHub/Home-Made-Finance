export type LoanStatus = 'On track' | 'Due soon' | 'Overdue';

export interface LoanSummary {
  borrower: string;
  initials: string;
  purpose: string;
  principal: number;
  rate: number;
  nextDue: string;
  status: LoanStatus;
  progress: number;
}

export const activeLoanSamples: LoanSummary[] = [
  {
    borrower: 'Vijay Kumar',
    initials: 'VK',
    purpose: 'Personal loan',
    principal: 50000,
    rate: 1.5,
    nextDue: '12 Dec 2026',
    status: 'On track',
    progress: 68,
  },
  {
    borrower: 'Suresh Gupta',
    initials: 'SG',
    purpose: 'Business loan',
    principal: 40000,
    rate: 2,
    nextDue: '14 Dec 2026',
    status: 'Due soon',
    progress: 42,
  },
  {
    borrower: 'Neha Sharma',
    initials: 'NS',
    purpose: 'Personal loan',
    principal: 25000,
    rate: 1.25,
    nextDue: '18 Dec 2026',
    status: 'On track',
    progress: 81,
  },
  {
    borrower: 'Aman Singh',
    initials: 'AS',
    purpose: 'Education loan',
    principal: 75000,
    rate: 1.75,
    nextDue: '20 Dec 2026',
    status: 'Overdue',
    progress: 25,
  },
];
