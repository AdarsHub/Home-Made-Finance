import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  CustomerRecord,
  LoanApiService,
  LoanRecord,
  PaymentMethod,
  PaymentPreviewResponse,
  TransactionRecord,
} from '../../services/loan-api.service';
import { AllocationMode, formatInr, todayYmd } from '../../utils/loan-calculator.util';
import { AttachmentViewerDialog } from '../loan-dialogs/attachment-viewer-dialog';
import { AttachmentUploadPairComponent } from '../shared/attachment-upload-pair';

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
    AttachmentUploadPairComponent,
  ],
  selector: 'app-payment-collection',
  templateUrl: './payment-collection.html',
  styleUrl: './payment-collection.scss',
})
export class PaymentCollectionComponent implements OnInit {
  private readonly loanApi = inject(LoanApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(MatDialog);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly customers = signal<CustomerRecord[]>([]);
  readonly loans = signal<LoanRecord[]>([]);
  readonly selectedCustomerId = signal('');
  readonly selectedLoanId = signal('');

  readonly paymentDate = signal(todayYmd());
  readonly paymentMethod = signal<PaymentMethod>('cash');
  readonly amountPaid = signal(0);
  readonly allocationMode = signal<AllocationMode>('interest_first');
  readonly customInterestAllocated = signal(0);
  readonly customPrincipalAllocated = signal(0);
  readonly adjustedInterest = signal<number | ''>('');
  readonly discount = signal<number | ''>('');
  readonly additionalCharge = signal<number | ''>('');
  readonly roundingDelta = signal<number | ''>('');
  readonly adjustmentReason = signal('');
  readonly notes = signal('');
  readonly paymentPhoto = signal<File | null>(null);
  readonly transactionProof = signal<File | null>(null);

  readonly preview = signal<PaymentPreviewResponse['preview'] | null>(null);
  readonly receipt = signal<TransactionRecord | null>(null);
  readonly loading = signal(false);
  readonly submitting = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  readonly customerLoans = computed(() => {
    const cid = this.selectedCustomerId();
    return this.loans().filter(
      (l) => (!cid || l.customerId === cid) && l.status !== 'closed'
    );
  });

  readonly selectedLoan = computed(
    () => this.loans().find((l) => l.id === this.selectedLoanId()) ?? null
  );

  ngOnInit(): void {
    const routeLoanId =
      this.route.snapshot.paramMap.get('loanId') ??
      this.route.snapshot.queryParamMap.get('loanId');
    const routeCustomerId = this.route.snapshot.queryParamMap.get('customerId');
    if (this.isBrowser) {
      this.loadInitialData(routeLoanId, routeCustomerId);
    }
  }

  private loadInitialData(routeLoanId: string | null, routeCustomerId: string | null): void {
    this.loading.set(true);
    this.loanApi.getCustomers().subscribe({
      next: (res) => this.customers.set(res.customers),
      error: () => {},
    });

    this.loanApi.getLoans().subscribe({
      next: (res) => {
        this.loading.set(false);
        this.loans.set(res.loans);
        if (routeLoanId) {
          const match = res.loans.find((l) => l.id === routeLoanId);
          if (match) {
            this.selectedCustomerId.set(match.customerId);
            this.onSelectLoan(match.id);
            return;
          }
        }
        if (routeCustomerId) {
          this.onSelectCustomer(routeCustomerId);
          if (!this.selectedLoanId()) {
            const firstOpen = res.loans.find(
              (l) => l.customerId === routeCustomerId && l.status !== 'closed'
            );
            if (firstOpen) {
              this.onSelectLoan(firstOpen.id);
            }
          }
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message || 'Failed to load loans.');
      },
    });
  }

  onSelectCustomer(customerId: string): void {
    this.selectedCustomerId.set(customerId);
    this.selectedLoanId.set('');
    this.preview.set(null);
    this.receipt.set(null);
    const open = this.loans().filter((l) => l.customerId === customerId && l.status !== 'closed');
    if (open.length === 1) {
      this.onSelectLoan(open[0].id);
    }
  }

  onSelectLoan(loanId: string): void {
    this.selectedLoanId.set(loanId);
    this.receipt.set(null);
    const loan = this.loans().find((l) => l.id === loanId);
    if (loan) {
      this.allocationMode.set(loan.repaymentConfig.defaultAllocation);
      this.adjustedInterest.set('');
      this.discount.set('');
      this.additionalCharge.set('');
      this.roundingDelta.set('');
      this.adjustmentReason.set('');
      this.amountPaid.set(loan.totalPayable);
      this.refreshPreview();
    }
  }

  applyRounding(step: number): void {
    const p = this.preview();
    if (!p) return;
    const base =
      (this.adjustedInterest() !== '' ? Number(this.adjustedInterest()) : p.calculatedTotalInterestDue) +
      (Number(this.additionalCharge()) || 0) -
      (Number(this.discount()) || 0);
    const rounded = Math.ceil(base / step) * step;
    const delta = Math.round((rounded - base) * 100) / 100;
    this.roundingDelta.set(delta);
    if (!this.adjustmentReason().trim()) {
      this.adjustmentReason.set(`Rounded interest to nearest ₹${step}`);
    }
    this.refreshPreview();
  }

  refreshPreview(): void {
    const loanId = this.selectedLoanId();
    if (!loanId) return;
    this.errorMessage.set('');

    this.loanApi
      .previewPayment(loanId, {
        paymentDate: this.paymentDate(),
        amountPaid: Math.max(0, Number(this.amountPaid()) || 0),
        allocationMode: this.allocationMode(),
        customInterestAllocated: Number(this.customInterestAllocated()) || 0,
        customPrincipalAllocated: Number(this.customPrincipalAllocated()) || 0,
        adjustedInterest: this.adjustedInterest(),
        discount: this.discount(),
        additionalCharge: this.additionalCharge(),
        roundingDelta: this.roundingDelta(),
        adjustmentReason: this.adjustmentReason().trim() || undefined,
      })
      .subscribe({
        next: (res) => this.preview.set(res.preview),
        error: (err) => {
          this.errorMessage.set(err?.error?.message || 'Invalid payment parameters.');
        },
      });
  }

  confirmPayment(): void {
    const loanId = this.selectedLoanId();
    if (!loanId) {
      this.errorMessage.set('Select a loan first.');
      return;
    }
    this.errorMessage.set('');
    this.successMessage.set('');
    this.submitting.set(true);

    this.loanApi
      .collectPayment(
        loanId,
        {
          paymentDate: this.paymentDate(),
          paymentMethod: this.paymentMethod(),
          amountPaid: Math.max(0, Number(this.amountPaid()) || 0),
          allocationMode: this.allocationMode(),
          customInterestAllocated: Number(this.customInterestAllocated()) || 0,
          customPrincipalAllocated: Number(this.customPrincipalAllocated()) || 0,
          adjustedInterest: this.adjustedInterest(),
          discount: this.discount(),
          additionalCharge: this.additionalCharge(),
          roundingDelta: this.roundingDelta(),
          adjustmentReason: this.adjustmentReason().trim() || undefined,
          notes: this.notes().trim() || undefined,
        },
        {
          paymentPhoto: this.paymentPhoto(),
          transactionProof: this.transactionProof(),
        }
      )
      .subscribe({
        next: (res) => {
          this.submitting.set(false);
          this.successMessage.set(`Payment recorded. Receipt ${res.transaction.receiptNumber}`);
          this.receipt.set(res.transaction);
          this.loans.update((list) => list.map((l) => (l.id === res.loan.id ? res.loan : l)));
          this.preview.set(null);
          this.paymentPhoto.set(null);
          this.transactionProof.set(null);
        },
        error: (err) => {
          this.submitting.set(false);
          this.errorMessage.set(err?.error?.message || 'Failed to record payment.');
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

  formatCurrency(val: number): string {
    return formatInr(val);
  }
}
