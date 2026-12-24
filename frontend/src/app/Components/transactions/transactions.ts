import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import {
  LoanApiService,
  PaymentMethod,
  TransactionRecord,
} from '../../services/loan-api.service';
import {
  formatInr,
  formatPaymentMethodLabel,
  formatTransactionTypeLabel,
} from '../../utils/loan-calculator.util';
import { AttachmentViewerDialog } from '../loan-dialogs/attachment-viewer-dialog';

type TxTypeFilter =
  | 'all'
  | 'disbursement'
  | 'repayment'
  | 'adjustment'
  | 'capitalization'
  | 'renewal';

@Component({
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatCardModule,
    MatButtonModule,
    MatDialogModule,
    MatMenuModule,
  ],
  selector: 'app-transactions',
  styleUrl: './transactions.scss',
  templateUrl: './transactions.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Transactions implements OnInit {
  private readonly loanApi = inject(LoanApiService);
  private readonly dialog = inject(MatDialog);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly transactions = signal<TransactionRecord[]>([]);
  readonly selectedReceipt = signal<TransactionRecord | null>(null);
  readonly loading = signal(false);
  readonly errorMessage = signal('');

  readonly searchTerm = signal('');
  readonly typeFilter = signal<TxTypeFilter>('all');
  readonly methodFilter = signal<'all' | PaymentMethod>('all');
  readonly fromDate = signal('');
  readonly toDate = signal('');
  readonly showExtraFilters = signal(false);

  readonly pageIndex = signal(0);
  readonly pageSize = signal(10);

  readonly filteredTransactions = computed(() => {
    const q = this.searchTerm().trim().toLowerCase();
    const type = this.typeFilter();
    const method = this.methodFilter();
    const from = this.fromDate().trim();
    const to = this.toDate().trim();
    return this.transactions().filter((tx) => {
      if (type !== 'all' && tx.type !== type) return false;
      if (method !== 'all' && (tx.paymentMethod || 'cash') !== method) return false;
      if (from && tx.paymentDate < from) return false;
      if (to && tx.paymentDate > to) return false;
      if (!q) return true;
      return (
        tx.receiptNumber.toLowerCase().includes(q) ||
        tx.loanCode.toLowerCase().includes(q) ||
        (tx.customerName ?? '').toLowerCase().includes(q) ||
        tx.adjustmentReason.toLowerCase().includes(q) ||
        tx.notes.toLowerCase().includes(q)
      );
    });
  });

  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.filteredTransactions().length / this.pageSize()))
  );

  readonly safePageIndex = computed(() =>
    Math.min(this.pageIndex(), Math.max(0, this.totalPages() - 1))
  );

  readonly paginatedTransactions = computed(() => {
    const start = this.safePageIndex() * this.pageSize();
    return this.filteredTransactions().slice(start, start + this.pageSize());
  });

  readonly pageStartItem = computed(() =>
    this.filteredTransactions().length === 0 ? 0 : this.safePageIndex() * this.pageSize() + 1
  );

  readonly pageEndItem = computed(() =>
    Math.min(
      (this.safePageIndex() + 1) * this.pageSize(),
      this.filteredTransactions().length
    )
  );

  readonly dateRangeLabel = computed(() => {
    const from = this.fromDate().trim();
    const to = this.toDate().trim();
    if (!from && !to) return 'All Dates';
    return `${from || '...'} – ${to || '...'}`;
  });

  readonly repaymentCount = computed(
    () => this.transactions().filter((tx) => tx.type === 'repayment').length
  );

  readonly disbursementCount = computed(
    () => this.transactions().filter((tx) => tx.type === 'disbursement').length
  );

  readonly totalCollected = computed(() =>
    this.transactions()
      .filter((tx) => tx.type === 'repayment' || tx.type === 'renewal')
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

  setTypeChip(type: TxTypeFilter): void {
    this.typeFilter.set(type);
    this.methodFilter.set('all');
    this.pageIndex.set(0);
  }

  toggleMethodChip(method: 'cash' | 'upi'): void {
    this.methodFilter.update((cur) => (cur === method ? 'all' : method));
    this.pageIndex.set(0);
  }

  onSearchChange(val: string): void {
    this.searchTerm.set(val);
    this.pageIndex.set(0);
  }

  onTypeSelect(val: TxTypeFilter): void {
    this.typeFilter.set(val);
    this.pageIndex.set(0);
  }

  onPageSizeChange(size: number): void {
    this.pageSize.set(Math.max(1, Number(size) || 10));
    this.pageIndex.set(0);
  }

  prevPage(): void {
    this.pageIndex.set(Math.max(0, this.safePageIndex() - 1));
  }

  nextPage(): void {
    this.pageIndex.set(Math.min(this.totalPages() - 1, this.safePageIndex() + 1));
  }

  clearFilters(): void {
    this.searchTerm.set('');
    this.typeFilter.set('all');
    this.methodFilter.set('all');
    this.fromDate.set('');
    this.toDate.set('');
    this.pageIndex.set(0);
  }

  exportCsv(): void {
    const header = [
      'Date',
      'Receipt #',
      'Loan ID',
      'Customer',
      'Type',
      'Method',
      'Amount',
      'Interest Allocated',
      'Principal Allocated',
      'Admin',
      'Reason / Notes',
    ];
    const rows = this.filteredTransactions().map((tx) => [
      tx.paymentDate,
      tx.receiptNumber,
      tx.loanCode,
      tx.customerName ?? '',
      this.txTypeLabel(tx.type),
      this.paymentMethodLabel(tx.paymentMethod),
      tx.amountPaid,
      tx.interestAllocated,
      tx.principalAllocated,
      tx.adminName,
      tx.adjustmentReason || tx.notes || '',
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'interestflow-transactions.csv';
    link.click();
    URL.revokeObjectURL(url);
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
