import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { LoanApiService, TransactionRecord } from '../../services/loan-api.service';
import {
  formatInr,
  formatPaymentMethodLabel,
  formatTransactionTypeLabel,
} from '../../utils/loan-calculator.util';
import { AttachmentViewerDialog } from '../loan-dialogs/attachment-viewer-dialog';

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
    MatSelectModule,
  ],
  selector: 'app-transactions',
  styleUrl: './transactions.scss',
  templateUrl: './transactions.html',
})
export class Transactions implements OnInit {
  private readonly loanApi = inject(LoanApiService);
  private readonly dialog = inject(MatDialog);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly transactions = signal<TransactionRecord[]>([]);
  readonly selectedReceipt = signal<TransactionRecord | null>(null);
  readonly loading = signal(false);
  readonly errorMessage = signal('');

  searchTerm = signal('');
  typeFilter = signal<'all' | 'disbursement' | 'repayment' | 'adjustment' | 'capitalization' | 'renewal'>('all');
  fromDate = signal('');
  toDate = signal('');

  readonly filteredTransactions = computed(() => {
    const q = this.searchTerm().trim().toLowerCase();
    const type = this.typeFilter();
    const from = this.fromDate().trim();
    const to = this.toDate().trim();
    return this.transactions().filter((tx) => {
      if (type !== 'all' && tx.type !== type) return false;
      if (from && tx.paymentDate < from) return false;
      if (to && tx.paymentDate > to) return false;
      if (!q) return true;
      return (
        tx.receiptNumber.toLowerCase().includes(q) ||
        tx.loanCode.toLowerCase().includes(q) ||
        (tx.customerName ?? '').toLowerCase().includes(q) ||
        tx.adjustmentReason.toLowerCase().includes(q)
      );
    });
  });

  readonly totalCollected = computed(() =>
    this.transactions()
      .filter((tx) => tx.type === 'repayment')
      .reduce((sum, tx) => sum + tx.amountPaid, 0)
  );

  readonly totalDisbursed = computed(() =>
    this.transactions()
      .filter((tx) => tx.type === 'disbursement')
      .reduce((sum, tx) => sum + tx.amountPaid, 0)
  );

  readonly adjustedCount = computed(
    () => this.transactions().filter((tx) => Boolean(tx.adjustmentReason)).length
  );

  ngOnInit(): void {
    if (this.isBrowser) {
      this.loadTransactions();
    }
  }

  loadTransactions(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.loanApi.getTransactions().subscribe({
      next: (res) => {
        this.loading.set(false);
        this.transactions.set(res.transactions);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message || 'Failed to fetch transactions.');
      },
    });
  }

  openAttachments(tx: TransactionRecord): void {
    this.dialog.open(AttachmentViewerDialog, {
      width: '680px',
      maxWidth: '95vw',
      data: { transaction: tx },
    });
  }

  txTypeLabel(type?: string | null): string {
    return formatTransactionTypeLabel(type);
  }

  paymentMethodLabel(method?: string | null): string {
    return formatPaymentMethodLabel(method);
  }

  formatCurrency(val: number): string {
    return formatInr(val);
  }
}
