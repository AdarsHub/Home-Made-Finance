import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import {
  DashboardSummaryResponse,
  LoanApiService,
  LoanRecord,
} from '../../services/loan-api.service';
import { computeDynamicDueStatus, formatInr } from '../../utils/loan-calculator.util';
import { CapitalizeInterestDialog } from '../loan-dialogs/capitalize-interest-dialog';
import { LoanHistoryDialog } from '../loan-dialogs/loan-history-dialog';
import { MarkInterestPaidDialog } from '../loan-dialogs/mark-interest-paid-dialog';
import { RenewLoanDialog } from '../loan-dialogs/renew-loan-dialog';
import { UpdateDueDateDialog } from '../loan-dialogs/update-due-date-dialog';

interface ScaledChartPoint {
  label: string;
  principalHeight: number;
  interestHeight: number;
  principalAmount: number;
  interestAmount: number;
}

@Component({
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatDialogModule,
    MatMenuModule,
  ],
  selector: 'app-dashboard',
  styleUrl: './dashboard.scss',
  templateUrl: './dashboard.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard implements OnInit {
  private readonly loanApi = inject(LoanApiService, { optional: true });
  private readonly dialog = inject(MatDialog, { optional: true });
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly actionMessage = signal('');
  readonly dashboardData = signal<DashboardSummaryResponse | null>(null);

  readonly summary = computed(
    () =>
      this.dashboardData()?.summary ?? {
        totalCustomers: 0,
        totalLoans: 0,
        activeLoansCount: 0,
        overdueLoansCount: 0,
        closedLoansCount: 0,
        totalPrincipalLent: 0,
        interestCollected: 0,
        totalOutstanding: 0,
        dueThisMonthAmount: 0,
        dueThisMonthCount: 0,
      }
  );

  readonly highRiskCustomers = computed(() => this.dashboardData()?.highRiskCustomers ?? []);
  readonly recentLoans = computed(() => this.dashboardData()?.recentLoans ?? []);
  readonly upcomingReminders = computed(() => this.dashboardData()?.upcomingReminders ?? []);

  readonly chartMaxScale = computed(() => {
    const raw = this.dashboardData()?.chartActivity ?? [];
    const peak = raw.reduce(
      (max, item) => Math.max(max, item.principal, item.interest),
      0
    );
    return peak > 0 ? Math.ceil(peak / 1000) * 1000 : 10000;
  });

  readonly chartPoints = computed<ScaledChartPoint[]>(() => {
    const raw = this.dashboardData()?.chartActivity ?? [];
    const maxScale = this.chartMaxScale();
    return raw.map((point) => ({
      label: point.label,
      principalAmount: point.principal,
      interestAmount: point.interest,
      principalHeight: maxScale > 0 ? Math.min(100, Math.round((point.principal / maxScale) * 100)) : 0,
      interestHeight: maxScale > 0 ? Math.min(100, Math.round((point.interest / maxScale) * 100)) : 0,
    }));
  });

  calculatorPrincipal = 50000;
  calculatorRate = 2;
  calculatorMonths = 5;

  ngOnInit(): void {
    if (this.isBrowser && this.loanApi) {
      this.loadDashboard();
    }
  }

  loadDashboard(): void {
    if (!this.loanApi) return;
    this.loading.set(true);
    this.errorMessage.set('');
    this.loanApi.getDashboardSummary().subscribe({
      next: (res) => {
        this.loading.set(false);
        this.dashboardData.set(res);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message || 'Failed to load dashboard data from backend.');
      },
    });
  }

  get estimatedInterest(): number {
    const principal = Math.max(0, Number(this.calculatorPrincipal) || 0);
    const rate = Math.max(0, Number(this.calculatorRate) || 0);
    const months = Math.max(0, Number(this.calculatorMonths) || 0);
    return principal * (rate / 100) * months;
  }

  dueInfo(loan: LoanRecord) {
    return computeDynamicDueStatus({
      status: loan.status,
      expectedDueDate: loan.expectedDueDate ?? loan.nextDueDate,
      outstandingInterest: loan.outstandingInterest,
      totalOutstanding: loan.totalOutstanding ?? loan.totalPayable,
      referenceDate: this.dashboardData()?.businessDate,
    });
  }

  daysLabel(loan: LoanRecord): string {
    const info = this.dueInfo(loan);
    if (info.dueStatusLabel === 'Completed') return 'Completed';
    if (info.daysRemaining === null) return 'No due date';
    if (info.daysRemaining < 0) return `${Math.abs(info.daysRemaining)}d overdue`;
    if (info.daysRemaining === 0) return 'Due today';
    return `${info.daysRemaining}d left`;
  }

  interestTypeLabel(loan: LoanRecord): string {
    switch (loan.interestConfig.method) {
      case 'monthly':
        return 'Monthly';
      case 'daily_period':
        return `Daily (${loan.interestConfig.periodDays}d)`;
      case 'custom':
        return 'Custom';
      case 'interest_free':
        return 'Interest-Free';
    }
  }

  interestAmountDisplay(loan: LoanRecord): number {
    if (loan.periodInterest !== undefined && loan.periodInterest > 0) {
      return loan.periodInterest;
    }
    if (loan.interestConfig.method === 'monthly') return loan.monthlyInterest;
    if (loan.interestConfig.method === 'daily_period') return loan.interestConfig.periodAmount;
    if (loan.interestConfig.method === 'custom') return loan.interestConfig.customAmount;
    return 0;
  }

  initialsFor(name?: string): string {
    const parts = (name ?? 'CU').trim().split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('') || 'CU';
  }

  openLoanDetails(loan: LoanRecord, initialTab: 'details' | 'transactions' = 'details'): void {
    if (!this.dialog) return;
    this.dialog.open(LoanHistoryDialog, {
      width: '820px',
      maxWidth: '95vw',
      data: { loanId: loan.id, initialTab },
    });
  }

  openMarkInterestPaid(loan: LoanRecord): void {
    if (!this.dialog) return;
    this.dialog
      .open(MarkInterestPaidDialog, {
        width: '540px',
        maxWidth: '95vw',
        data: { loan },
      })
      .afterClosed()
      .subscribe((result) => {
        if (result?.loan) {
          this.actionMessage.set(`Interest updated for ${result.loan.loanCode}.`);
          this.loadDashboard();
        }
      });
  }

  openCapitalizeInterest(loan: LoanRecord): void {
    if (!this.dialog) return;
    this.dialog
      .open(CapitalizeInterestDialog, {
        width: '560px',
        maxWidth: '95vw',
        data: { loan },
      })
      .afterClosed()
      .subscribe((result) => {
        if (result?.loan) {
          this.actionMessage.set(`Unpaid interest added to outstanding for ${result.loan.loanCode}.`);
          this.loadDashboard();
        }
      });
  }

  openUpdateDueDate(loan: LoanRecord): void {
    if (!this.dialog) return;
    this.dialog
      .open(UpdateDueDateDialog, {
        width: '520px',
        maxWidth: '95vw',
        data: { loan },
      })
      .afterClosed()
      .subscribe((result) => {
        if (result?.loan) {
          this.actionMessage.set(`Due date updated for ${result.loan.loanCode}.`);
          this.loadDashboard();
        }
      });
  }

  openRenewLoan(loan: LoanRecord): void {
    if (!this.dialog) return;
    this.dialog
      .open(RenewLoanDialog, {
        width: '680px',
        maxWidth: '95vw',
        data: { loan },
      })
      .afterClosed()
      .subscribe((result) => {
        if (result?.loan) {
          this.actionMessage.set(
            `Loan ${result.loan.loanCode} renewed until ${result.loan.expectedRecoveryDate}.`
          );
          this.loadDashboard();
        }
      });
  }

  formatCurrency(val: number): string {
    return formatInr(val);
  }

  exportLoans(): void {
    const header = [
      'Loan ID',
      'Customer',
      'Principal',
      'Outstanding Principal',
      'Outstanding Interest',
      'Total Outstanding',
      'Interest Rule',
      'Expected Interest Date',
      'Status',
    ];
    const rows = this.recentLoans().map((loan) => [
      loan.loanCode,
      loan.customerName ?? '',
      loan.principal,
      loan.outstandingPrincipal,
      loan.outstandingInterest,
      loan.totalOutstanding ?? loan.totalPayable,
      loan.interestRuleLabel,
      loan.expectedDueDate ?? loan.nextDueDate ?? 'Open-ended',
      loan.dueStatusLabel ?? loan.status,
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const fileUrl = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const downloadLink = document.createElement('a');

    downloadLink.href = fileUrl;
    downloadLink.download = 'interestflow-loans.csv';
    downloadLink.click();
    URL.revokeObjectURL(fileUrl);
  }
}
