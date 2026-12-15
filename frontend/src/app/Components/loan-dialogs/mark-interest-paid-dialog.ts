import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import {
  LoanApiService,
  LoanRecord,
  PaymentMethod,
  TransactionRecord,
} from '../../services/loan-api.service';
import { formatInr, todayYmd } from '../../utils/loan-calculator.util';
import { AttachmentUploadPairComponent } from '../shared/attachment-upload-pair';

export interface MarkInterestPaidDialogData {
  loan: LoanRecord;
}

export interface MarkInterestPaidDialogResult {
  loan: LoanRecord;
  transaction: TransactionRecord;
}

@Component({
  selector: 'app-mark-interest-paid-dialog',
  standalone: true,
  imports: [
    FormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    AttachmentUploadPairComponent,
  ],
  template: `
    <h2 mat-dialog-title>Mark Interest as Paid — {{ data.loan.loanCode }}</h2>
    <mat-dialog-content class="lm-dialog-content" style="min-width: min(560px, 92vw)">
      <div class="lm-dialog-summary">
        <div class="row">
          <span>Customer</span>
          <strong>{{ data.loan.customerName || 'Customer' }}</strong>
        </div>
        <div class="row">
          <span>Outstanding Principal (unchanged)</span>
          <strong>{{ formatMoney(data.loan.outstandingPrincipal) }}</strong>
        </div>
        <div class="row">
          <span>Current Accrued Interest Due</span>
          <strong>{{ formatMoney(data.loan.outstandingInterest) }}</strong>
        </div>
        <div class="row">
          <span>Last Calculation Date</span>
          <strong>{{ data.loan.lastInterestCalcDate }}</strong>
        </div>
        <div class="row">
          <span>Payment Status</span>
          <strong>{{ isPartial() ? 'Partial Interest Payment' : 'Full Period Settlement' }}</strong>
        </div>
      </div>

      <div class="lm-alert success">
        Principal stays at {{ formatMoney(data.loan.outstandingPrincipal) }}. Accrued interest as of
        <strong>{{ paymentDate() }}</strong>: <strong>{{ formatMoney(effectiveInterestDue()) }}</strong>
        @if (previewDays() !== null) {
          ({{ previewDays() }} chargeable day(s))
        }
        .
      </div>

      @if (errorMsg()) {
        <div class="lm-alert error">{{ errorMsg() }}</div>
      }

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px">
        <mat-form-field appearance="outline">
          <mat-label>Actual Payment Date *</mat-label>
          <input
            matInput
            type="date"
            [ngModel]="paymentDate()"
            (ngModelChange)="onPaymentDateChange($event)"
            name="paymentDate"
            required
          />
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Payment Method</mat-label>
          <mat-select
            [ngModel]="paymentMethod()"
            (ngModelChange)="paymentMethod.set($event)"
            name="paymentMethod"
          >
            <mat-option value="cash">Cash</mat-option>
            <mat-option value="upi">UPI</mat-option>
            <mat-option value="bank_transfer">Bank Transfer</mat-option>
            <mat-option value="cheque">Cheque</mat-option>
            <mat-option value="other">Other</mat-option>
          </mat-select>
        </mat-form-field>
      </div>

      <mat-form-field appearance="outline">
        <mat-label>Interest Amount Paid (₹) *</mat-label>
        <input
          matInput
          type="number"
          min="0.01"
          step="0.01"
          [ngModel]="amountPaid()"
          (ngModelChange)="amountPaid.set(+$event || 0)"
          name="amountPaid"
          required
        />
      </mat-form-field>

      <mat-form-field appearance="outline">
        <mat-label>Discount / Waiver (₹, optional)</mat-label>
        <input
          matInput
          type="number"
          min="0"
          step="0.01"
          [ngModel]="discount()"
          (ngModelChange)="discount.set(+$event || 0)"
          name="discount"
        />
      </mat-form-field>

      @if (discount() > 0) {
        <mat-form-field appearance="outline">
          <mat-label>Adjustment / Waiver Reason *</mat-label>
          <input
            matInput
            [ngModel]="adjustmentReason()"
            (ngModelChange)="adjustmentReason.set($event)"
            name="adjustmentReason"
            placeholder="Reason for discount or adjustment"
            required
          />
        </mat-form-field>
      }

      <mat-form-field appearance="outline">
        <mat-label>Notes (optional)</mat-label>
        <input
          matInput
          [ngModel]="notes()"
          (ngModelChange)="notes.set($event)"
          name="notes"
          placeholder="Receipt / cash reference"
        />
      </mat-form-field>

      <app-attachment-upload-pair
        (paymentPhotoChange)="paymentPhoto.set($event)"
        (transactionProofChange)="transactionProof.set($event)"
      />
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [disabled]="saving()" (click)="dialogRef.close()">
        Cancel
      </button>
      <button
        mat-flat-button
        color="primary"
        type="button"
        [disabled]="saving()"
        (click)="submit()"
      >
        {{ saving() ? 'Recording...' : 'Confirm Interest Payment' }}
      </button>
    </mat-dialog-actions>
  `,
})
export class MarkInterestPaidDialog {
  readonly data = inject<MarkInterestPaidDialogData>(MAT_DIALOG_DATA);
  readonly dialogRef = inject(
    MatDialogRef<MarkInterestPaidDialog, MarkInterestPaidDialogResult | undefined>
  );
  private readonly loanApi = inject(LoanApiService);
  private readonly idempotencyKey = this.loanApi.generateIdempotencyKey();

  readonly paymentDate = signal(todayYmd());
  readonly paymentMethod = signal<PaymentMethod>('cash');
  readonly amountPaid = signal(Math.max(0, this.data.loan.outstandingInterest));
  readonly discount = signal(0);
  readonly adjustmentReason = signal('');
  readonly notes = signal('');
  readonly paymentPhoto = signal<File | null>(null);
  readonly transactionProof = signal<File | null>(null);

  readonly saving = signal(false);
  readonly errorMsg = signal('');

  readonly previewInterestDue = signal<number | null>(null);
  readonly previewDays = signal<number | null>(null);
  readonly effectiveInterestDue = computed(
    () => this.previewInterestDue() ?? Math.max(0, this.data.loan.outstandingInterest)
  );

  readonly isPartial = computed(() => {
    const netDue = Math.max(0, this.effectiveInterestDue() - this.discount());
    return this.amountPaid() > 0 && this.amountPaid() < netDue;
  });

  onPaymentDateChange(nextDate: string): void {
    this.paymentDate.set(nextDate);
    if (!nextDate?.trim()) return;
    const prevDefault = this.effectiveInterestDue();
    this.loanApi
      .previewPayment(this.data.loan.id, { paymentDate: nextDate, amountPaid: 0 })
      .subscribe({
        next: (res) => {
          const recalculated = res.preview.calculatedTotalInterestDue;
          this.previewInterestDue.set(recalculated);
          this.previewDays.set(res.preview.chargeableDays);
          if (Math.abs(this.amountPaid() - prevDefault) < 0.02) {
            this.amountPaid.set(Math.max(0, recalculated - this.discount()));
          }
        },
        error: () => {},
      });
  }

  formatMoney(val: number): string {
    return formatInr(val);
  }

  submit(): void {
    this.errorMsg.set('');
    if (!this.paymentDate().trim()) {
      this.errorMsg.set('Payment date is required.');
      return;
    }
    if (this.amountPaid() <= 0) {
      this.errorMsg.set('Interest amount paid must be greater than ₹0.');
      return;
    }
    if (this.discount() > 0 && !this.adjustmentReason().trim()) {
      this.errorMsg.set('Adjustment reason is required whenever a discount is applied.');
      return;
    }

    this.saving.set(true);
    this.loanApi
      .markInterestPaid(
        this.data.loan.id,
        {
          paymentDate: this.paymentDate(),
          paymentMethod: this.paymentMethod(),
          amountPaid: this.amountPaid(),
          discount: this.discount() > 0 ? this.discount() : undefined,
          adjustmentReason: this.adjustmentReason().trim() || undefined,
          notes: this.notes().trim() || undefined,
          idempotencyKey: this.idempotencyKey,
        },
        {
          paymentPhoto: this.paymentPhoto(),
          transactionProof: this.transactionProof(),
        }
      )
      .subscribe({
        next: (res) => {
          this.saving.set(false);
          this.dialogRef.close({ loan: res.loan, transaction: res.transaction });
        },
        error: (err) => {
          this.saving.set(false);
          this.errorMsg.set(err?.error?.message || 'Failed to mark interest as paid.');
        },
      });
  }
}
