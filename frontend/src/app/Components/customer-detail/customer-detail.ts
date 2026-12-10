import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  CustomerDashboardResponse,
  LoanApiService,
  LoanRecord,
  TransactionRecord,
} from '../../services/loan-api.service';
import { computeDynamicDueStatus, formatInr } from '../../utils/loan-calculator.util';
import { AttachmentViewerDialog } from '../loan-dialogs/attachment-viewer-dialog';
import { CapitalizeInterestDialog } from '../loan-dialogs/capitalize-interest-dialog';
import { LoanHistoryDialog } from '../loan-dialogs/loan-history-dialog';
import { MarkInterestPaidDialog } from '../loan-dialogs/mark-interest-paid-dialog';
import { RenewLoanDialog } from '../loan-dialogs/renew-loan-dialog';
import { UpdateDueDateDialog } from '../loan-dialogs/update-due-date-dialog';

@Component({
  imports: [
    CommonModule,
    RouterLink,
    MatCardModule,
    MatButtonModule,
    MatDialogModule,
    MatMenuModule,
  ],
  selector: 'app-customer-detail',
  templateUrl: './customer-detail.html',
  styleUrl: './customer-detail.scss',
})
export class CustomerDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly loanApi = inject(LoanApiService);
  private readonly dialog = inject(MatDialog);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly data = signal<CustomerDashboardResponse | null>(null);
  readonly selectedReceipt = signal<TransactionRecord | null>(null);
  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly actionMessage = signal('');

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (this.isBrowser && id) {
      this.loadCustomer(id);
    }
  }

  loadCustomer(id: string): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.loanApi.getCustomerDashboard(id).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.data.set(res);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message || 'Failed to load customer dashboard.');
      },
    });
  }

  dueInfo(loan: LoanRecord) {
    return computeDynamicDueStatus({
      status: loan.status,
      expectedDueDate: loan.expectedDueDate ?? loan.nextDueDate,
      outstandingInterest: loan.outstandingInterest,
      totalOutstanding: loan.totalOutstanding ?? loan.totalPayable,
    });
  }

  daysLabel(loan: LoanRecord): string {
    const info = loan.dueAlertLevel
      ? { daysRemaining: loan.daysRemaining ?? null, dueStatusLabel: loan.dueStatusLabel }
      : this.dueInfo(loan);
    if (info.dueStatusLabel === 'Completed') return 'Completed';
    if (info.daysRemaining === null) return 'No due date';
    if (info.daysRemaining < 0) return `${Math.abs(info.daysRemaining)}d overdue`;
    if (info.daysRemaining === 0) return 'Due today';
    return `${info.daysRemaining}d left`;
  }

  rowClass(loan: LoanRecord): string {
    return loan.dueAlertLevel
      ? computeDynamicDueStatus({
          status: loan.status,
          expectedDueDate: loan.expectedDueDate ?? loan.nextDueDate,
          outstandingInterest: loan.outstandingInterest,
          totalOutstanding: loan.totalOutstanding ?? loan.totalPayable,
        }).rowClass
      : this.dueInfo(loan).rowClass;
  }

  openLoanDetails(loan: LoanRecord, initialTab: 'details' | 'transactions' = 'details'): void {
    this.dialog.open(LoanHistoryDialog, {
      width: '820px',
      maxWidth: '95vw',
      data: { loanId: loan.id, initialTab },
    });
  }

  openMarkInterestPaid(loan: LoanRecord): void {
    const cust = this.data()?.customer;
    this.dialog
      .open(MarkInterestPaidDialog, {
        width: '540px',
        maxWidth: '95vw',
        data: { loan: { ...loan, customerName: cust?.name } },
      })
      .afterClosed()
      .subscribe((result) => {
        if (result?.loan && cust) {
          this.actionMessage.set(`Interest marked paid for ${result.loan.loanCode}.`);
          this.loadCustomer(cust.id);
        }
      });
  }

  openCapitalizeInterest(loan: LoanRecord): void {
    const cust = this.data()?.customer;
    this.dialog
      .open(CapitalizeInterestDialog, {
        width: '560px',
        maxWidth: '95vw',
        data: { loan: { ...loan, customerName: cust?.name } },
      })
      .afterClosed()
      .subscribe((result) => {
        if (result?.loan && cust) {
          this.actionMessage.set(`Interest added to total outstanding for ${result.loan.loanCode}.`);
          this.loadCustomer(cust.id);
        }
      });
  }

  openUpdateDueDate(loan: LoanRecord): void {
    const cust = this.data()?.customer;
    this.dialog
      .open(UpdateDueDateDialog, {
        width: '520px',
        maxWidth: '95vw',
        data: { loan: { ...loan, customerName: cust?.name } },
      })
      .afterClosed()
      .subscribe((result) => {
        if (result?.loan && cust) {
          this.actionMessage.set(`Due date updated for ${result.loan.loanCode}.`);
          this.loadCustomer(cust.id);
        }
      });
  }

  openRenewLoan(loan: LoanRecord): void {
    const cust = this.data()?.customer;
    this.dialog
      .open(RenewLoanDialog, {
        width: '680px',
        maxWidth: '95vw',
        data: { loan: { ...loan, customerName: cust?.name } },
      })
      .afterClosed()
      .subscribe((result) => {
        if (result?.loan && cust) {
          this.actionMessage.set(
            `Loan ${result.loan.loanCode} renewed until ${result.loan.expectedRecoveryDate}.`
          );
          this.loadCustomer(cust.id);
        }
      });
  }

  openAttachments(tx: TransactionRecord): void {
    this.dialog.open(AttachmentViewerDialog, {
      width: '680px',
      maxWidth: '95vw',
      data: { transaction: tx },
    });
  }

  openReceipt(tx: TransactionRecord): void {
    this.selectedReceipt.set(tx);
  }

  closeReceipt(): void {
    this.selectedReceipt.set(null);
  }

  formatCurrency(val: number): string {
    return formatInr(val);
  }
}
