import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { LoanApiService, LoanRecord } from '../../services/loan-api.service';
import {
  computeDynamicDueStatus,
  dueAlertRowClass,
  formatInr,
} from '../../utils/loan-calculator.util';
import { CapitalizeInterestDialog } from '../loan-dialogs/capitalize-interest-dialog';
import { LoanHistoryDialog } from '../loan-dialogs/loan-history-dialog';
import { MarkInterestPaidDialog } from '../loan-dialogs/mark-interest-paid-dialog';
import { RenewLoanDialog } from '../loan-dialogs/renew-loan-dialog';
import { UpdateDueDateDialog } from '../loan-dialogs/update-due-date-dialog';

@Component({
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatCardModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
  ],
  selector: 'app-active-loans',
  styleUrl: './active-loans.scss',
  templateUrl: './active-loans.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActiveLoans implements OnInit {
  private readonly loanApi = inject(LoanApiService);
  private readonly dialog = inject(MatDialog);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly loans = signal<LoanRecord[]>([]);
  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly actionMessage = signal('');

  searchTerm = signal('');
  statusFilter = signal<'all' | 'active' | 'overdue' | 'closed'>('all');

  readonly filteredLoans = computed(() => {
    const search = this.searchTerm().trim().toLowerCase();
    const status = this.statusFilter();
    return this.loans().filter((loan) => {
      const matchesStatus = status === 'all' || loan.status === status;
      const matchesSearch =
        !search ||
        loan.loanCode.toLowerCase().includes(search) ||
        (loan.customerName ?? '').toLowerCase().includes(search) ||
        (loan.customerPhone ?? '').toLowerCase().includes(search) ||
        loan.purpose.toLowerCase().includes(search);
      return matchesStatus && matchesSearch;
    });
  });

  readonly totalOutstandingPrincipal = computed(() =>
    this.loans()
      .filter((l) => l.status !== 'closed')
      .reduce((sum, l) => sum + l.outstandingPrincipal, 0)
  );

  readonly overdueCount = computed(
    () => this.loans().filter((l) => l.status === 'overdue').length
  );

  readonly activeCount = computed(
    () => this.loans().filter((l) => l.status === 'active').length
  );

  ngOnInit(): void {
    if (this.isBrowser) {
      this.loadLoans();
    }
  }

  loadLoans(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.loanApi.getLoans().subscribe({
      next: (res) => {
        this.loading.set(false);
        this.loans.set(res.loans);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message || 'Failed to load loans.');
      },
    });
  }

  private mergeUpdatedLoan(updated: LoanRecord): void {
    this.loans.update((list) =>
      list.map((item) =>
        item.id === updated.id
          ? {
              ...item,
              ...updated,
              customerName: updated.customerName ?? item.customerName,
              customerPhone: updated.customerPhone ?? item.customerPhone,
              customerCode: updated.customerCode ?? item.customerCode,
              customerRisk: updated.customerRisk ?? item.customerRisk,
            }
          : item
      )
    );
  }

  dueInfo(loan: LoanRecord) {
    if (loan.dueAlertLevel && loan.dueStatusLabel) {
      return {
        daysRemaining: loan.daysRemaining ?? null,
        dueAlertLevel: loan.dueAlertLevel,
        dueStatusLabel: loan.dueStatusLabel,
        rowClass: dueAlertRowClass(loan.dueAlertLevel),
      };
    }
    return computeDynamicDueStatus({
      status: loan.status,
      expectedDueDate: loan.expectedDueDate ?? loan.nextDueDate,
      outstandingInterest: loan.outstandingInterest,
      totalOutstanding: loan.totalOutstanding ?? loan.totalPayable,
    });
  }

  rowClass(loan: LoanRecord): string {
    return this.dueInfo(loan).rowClass;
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
        return 'Monthly Interest';
      case 'daily_period':
        return `Daily (${loan.interestConfig.periodDays}d)`;
      case 'custom':
        return 'Custom Interest';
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

  openLoanDetails(loan: LoanRecord, initialTab: 'details' | 'transactions' = 'details'): void {
    this.dialog.open(LoanHistoryDialog, {
      width: '820px',
      maxWidth: '95vw',
      data: { loanId: loan.id, initialTab },
    });
  }

  openMarkInterestPaid(loan: LoanRecord): void {
    this.dialog
      .open(MarkInterestPaidDialog, {
        width: '540px',
        maxWidth: '95vw',
        data: { loan },
      })
      .afterClosed()
      .subscribe((result) => {
        if (result?.loan) {
          this.mergeUpdatedLoan(result.loan);
          this.actionMessage.set(
            `Interest updated for ${result.loan.loanCode}. Next calculation starts ${result.loan.lastInterestCalcDate}.`
          );
          this.loadLoans();
        }
      });
  }

  openCapitalizeInterest(loan: LoanRecord): void {
    this.dialog
      .open(CapitalizeInterestDialog, {
        width: '560px',
        maxWidth: '95vw',
        data: { loan },
      })
      .afterClosed()
      .subscribe((result) => {
        if (result?.loan) {
          this.mergeUpdatedLoan(result.loan);
          this.actionMessage.set(
            `Unpaid interest added to total outstanding for ${result.loan.loanCode}.`
          );
          this.loadLoans();
        }
      });
  }

  openRenewLoan(loan: LoanRecord): void {
    this.dialog
      .open(RenewLoanDialog, {
        width: '680px',
        maxWidth: '95vw',
        data: { loan },
      })
      .afterClosed()
      .subscribe((result) => {
        if (result?.loan) {
          this.mergeUpdatedLoan(result.loan);
          this.actionMessage.set(
            `Loan ${result.loan.loanCode} renewed until ${result.loan.expectedRecoveryDate}.`
          );
          this.loadLoans();
        }
      });
  }

  openUpdateDueDate(loan: LoanRecord): void {
    this.dialog
      .open(UpdateDueDateDialog, {
        width: '520px',
        maxWidth: '95vw',
        data: { loan },
      })
      .afterClosed()
      .subscribe((result) => {
        if (result?.loan) {
          this.mergeUpdatedLoan(result.loan);
          this.actionMessage.set(
            `Due date updated for ${result.loan.loanCode} to ${result.loan.expectedDueDate || result.loan.nextDueDate || 'N/A'}.`
          );
        }
      });
  }

  formatCurrency(val: number): string {
    return formatInr(val);
  }
}
