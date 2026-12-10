import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import {
  LoanApiService,
  LoanRecord,
  TransactionRecord,
} from '../../services/loan-api.service';
import { formatInr, todayYmd } from '../../utils/loan-calculator.util';
import { AttachmentUploadPairComponent } from '../shared/attachment-upload-pair';

export interface CapitalizeInterestDialogData {
  loan: LoanRecord;
}

export interface CapitalizeInterestDialogResult {
  loan: LoanRecord;
  transaction: TransactionRecord;
}

@Component({
  selector: 'app-capitalize-interest-dialog',
  standalone: true,
  imports: [
    FormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    AttachmentUploadPairComponent,
  ],
  template: `
    <h2 mat-dialog-title>Add Interest to Total Outstanding — {{ data.loan.loanCode }}</h2>
    <mat-dialog-content class="lm-dialog-content" style="min-width: min(560px, 92vw)">
      <div class="lm-dialog-summary">
        <div class="row">
          <span>Customer</span>
          <strong>{{ data.loan.customerName || 'Customer' }}</strong>
        </div>
        <div class="row">
          <span>Outstanding Principal</span>
          <strong>{{ formatMoney(data.loan.outstandingPrincipal) }}</strong>
        </div>
        <div class="row">
          <span>Previously Capitalized Interest</span>
          <strong>{{ formatMoney(data.loan.capitalizedInterest || 0) }}</strong>
        </div>
        <div class="row">
          <span>Current Accrued Interest</span>
          <strong>{{ formatMoney(data.loan.outstandingInterest) }}</strong>
        </div>
        <div class="row">
          <span>New Total Outstanding After Adding</span>
          <strong>{{ formatMoney(projectedTotalOutstanding()) }}</strong>
        </div>
        <div class="row">
          <span>Future Interest Compounding</span>
          <strong>
            {{
              data.loan.interestConfig.allowCapitalizationCompound
                ? 'Enabled (compounds on updated total)'
                : 'Disabled (calculates on base principal)'
            }}
          </strong>
        </div>
      </div>

      <div class="lm-alert">
        This adds unpaid accrued interest to the loan's total outstanding balance without marking
        the interest as paid or creating a payment receipt.
      </div>

      @if (errorMsg()) {
        <div class="lm-alert error">{{ errorMsg() }}</div>
      }

      <mat-form-field appearance="outline">
        <mat-label>Capitalization Date *</mat-label>
        <input
          matInput
          type="date"
          [ngModel]="asOfDate()"
          (ngModelChange)="asOfDate.set($event)"
          name="asOfDate"
          required
        />
      </mat-form-field>

      <mat-form-field appearance="outline">
        <mat-label>Interest Amount to Add (₹) *</mat-label>
        <input
          matInput
          type="number"
          min="0.01"
          step="0.01"
          [ngModel]="interestAmount()"
          (ngModelChange)="interestAmount.set(+$event || 0)"
          name="interestAmount"
          required
        />
      </mat-form-field>

      <mat-form-field appearance="outline">
        <mat-label>Reason / Authorization Note *</mat-label>
        <textarea
          matInput
          rows="2"
          [ngModel]="reason()"
          (ngModelChange)="reason.set($event)"
          name="reason"
          placeholder="e.g., Customer deferred this cycle interest into total outstanding"
          required
        ></textarea>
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
        color="accent"
        type="button"
        [disabled]="saving()"
        (click)="submit()"
      >
        {{ saving() ? 'Updating...' : 'Add to Total Outstanding' }}
      </button>
    </mat-dialog-actions>
  `,
})
export class CapitalizeInterestDialog {
  readonly data = inject<CapitalizeInterestDialogData>(MAT_DIALOG_DATA);
  readonly dialogRef = inject(
    MatDialogRef<CapitalizeInterestDialog, CapitalizeInterestDialogResult | undefined>
  );
  private readonly loanApi = inject(LoanApiService);
  private readonly idempotencyKey = this.loanApi.generateIdempotencyKey();

  readonly asOfDate = signal(todayYmd());
  readonly interestAmount = signal(Math.max(0, this.data.loan.outstandingInterest));
  readonly reason = signal('');
  readonly paymentPhoto = signal<File | null>(null);
  readonly transactionProof = signal<File | null>(null);

  readonly saving = signal(false);
  readonly errorMsg = signal('');

  readonly projectedTotalOutstanding = computed(
    () =>
      this.data.loan.outstandingPrincipal +
      (this.data.loan.capitalizedInterest || 0) +
      Math.max(0, this.interestAmount())
  );

  formatMoney(val: number): string {
    return formatInr(val);
  }

  submit(): void {
    this.errorMsg.set('');
    if (!this.asOfDate().trim()) {
      this.errorMsg.set('Capitalization date is required.');
      return;
    }
    if (this.interestAmount() <= 0) {
      this.errorMsg.set('Interest amount to add must be greater than ₹0.');
      return;
    }
    if (!this.reason().trim()) {
      this.errorMsg.set('Reason is required when adding unpaid interest to total outstanding.');
      return;
    }

    this.saving.set(true);
    this.loanApi
      .capitalizeInterest(
        this.data.loan.id,
        {
          asOfDate: this.asOfDate(),
          interestAmount: this.interestAmount(),
          reason: this.reason().trim(),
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
          this.errorMsg.set(err?.error?.message || 'Failed to add interest to outstanding.');
        },
      });
  }
}
