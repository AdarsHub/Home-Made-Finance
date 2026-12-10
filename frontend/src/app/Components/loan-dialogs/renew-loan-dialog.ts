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
  LoanRenewalRecord,
  PaymentMethod,
  TransactionRecord,
} from '../../services/loan-api.service';
import {
  CustomInterestRule,
  InterestMethod,
  PrincipalBasis,
  addDaysSafe,
  formatInr,
  todayYmd,
} from '../../utils/loan-calculator.util';
import { AttachmentUploadPairComponent } from '../shared/attachment-upload-pair';

export interface RenewLoanDialogData {
  loan: LoanRecord;
}

export interface RenewLoanDialogResult {
  loan: LoanRecord;
  transaction: TransactionRecord;
  renewal: LoanRenewalRecord;
}

@Component({
  selector: 'app-renew-loan-dialog',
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
    <h2 mat-dialog-title>Renew Loan — {{ data.loan.loanCode }}</h2>
    <mat-dialog-content class="lm-dialog-content" style="min-width: min(640px, 92vw)">
      <div class="lm-dialog-summary">
        <div class="row">
          <span>Customer</span>
          <strong>{{ data.loan.customerName || 'Customer' }}</strong>
        </div>
        <div class="row">
          <span>Original Start Date / Expected Return</span>
          <strong>
            {{ data.loan.startDate }} / {{ data.loan.expectedRecoveryDate || 'Open-ended' }}
          </strong>
        </div>
        <div class="row">
          <span>Outstanding Principal (kept unless adjusted)</span>
          <strong>{{ formatMoney(data.loan.outstandingPrincipal) }}</strong>
        </div>
        <div class="row">
          <span>Current Accrued Interest</span>
          <strong>{{ formatMoney(data.loan.outstandingInterest) }}</strong>
        </div>
        <div class="row">
          <span>Remaining Unpaid Interest After Renewal</span>
          <strong>{{ formatMoney(remainingInterestAfterRenewal()) }}</strong>
        </div>
      </div>

      @if (errorMsg()) {
        <div class="lm-alert error">{{ errorMsg() }}</div>
      }

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px">
        <mat-form-field appearance="outline">
          <mat-label>Renewal Date *</mat-label>
          <input
            matInput
            type="date"
            [ngModel]="renewalDate()"
            (ngModelChange)="renewalDate.set($event)"
            name="renewalDate"
            required
          />
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>New Duration (Days helper)</mat-label>
          <input
            matInput
            type="number"
            min="1"
            [ngModel]="extensionDays()"
            (ngModelChange)="applyExtensionDays(+$event)"
            name="extensionDays"
          />
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>New Expected Return Date *</mat-label>
          <input
            matInput
            type="date"
            [ngModel]="newExpectedRecoveryDate()"
            (ngModelChange)="newExpectedRecoveryDate.set($event)"
            name="newExpectedRecoveryDate"
            required
          />
        </mat-form-field>
      </div>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px">
        <mat-form-field appearance="outline">
          <mat-label>Interest Paid During Renewal (₹)</mat-label>
          <input
            matInput
            type="number"
            min="0"
            step="0.01"
            [ngModel]="interestPaid()"
            (ngModelChange)="interestPaid.set(+$event || 0)"
            name="interestPaid"
          />
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Principal Adjustment (₹, optional)</mat-label>
          <input
            matInput
            type="number"
            min="0"
            step="0.01"
            [ngModel]="principalAdjustment()"
            (ngModelChange)="principalAdjustment.set(+$event || 0)"
            name="principalAdjustment"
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

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px">
        <mat-form-field appearance="outline">
          <mat-label>New Interest Calculation Type</mat-label>
          <mat-select [ngModel]="method()" (ngModelChange)="method.set($event)" name="method">
            <mat-option value="monthly">Monthly Interest (%)</mat-option>
            <mat-option value="daily_period">Daily / Fixed Period</mat-option>
            <mat-option value="custom">Custom Interest</mat-option>
            <mat-option value="interest_free">Interest-Free</mat-option>
          </mat-select>
        </mat-form-field>

        @if (method() === 'monthly') {
          <mat-form-field appearance="outline">
            <mat-label>Monthly Rate (%)</mat-label>
            <input
              matInput
              type="number"
              min="0"
              step="0.1"
              [ngModel]="ratePercent()"
              (ngModelChange)="ratePercent.set(+$event || 0)"
              name="ratePercent"
            />
          </mat-form-field>
        }

        @if (method() === 'daily_period') {
          <mat-form-field appearance="outline">
            <mat-label>New Period (Days)</mat-label>
            <input
              matInput
              type="number"
              min="1"
              [ngModel]="periodDays()"
              (ngModelChange)="periodDays.set(+$event || 1)"
              name="periodDays"
            />
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Agreed Interest Amount (₹)</mat-label>
            <input
              matInput
              type="number"
              min="0"
              [ngModel]="periodAmount()"
              (ngModelChange)="periodAmount.set(+$event || 0)"
              name="periodAmount"
            />
          </mat-form-field>
        }

        @if (method() === 'custom') {
          <mat-form-field appearance="outline">
            <mat-label>Custom Amount (₹)</mat-label>
            <input
              matInput
              type="number"
              min="0"
              [ngModel]="customAmount()"
              (ngModelChange)="customAmount.set(+$event || 0)"
              name="customAmount"
            />
          </mat-form-field>
        }
      </div>

      <mat-form-field appearance="outline">
        <mat-label>Renewal Notes</mat-label>
        <textarea
          matInput
          rows="2"
          [ngModel]="notes()"
          (ngModelChange)="notes.set($event)"
          name="notes"
          placeholder="Terms agreed during renewal"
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
        color="primary"
        type="button"
        [disabled]="saving()"
        (click)="submit()"
      >
        {{ saving() ? 'Renewing Loan...' : 'Confirm Renewal' }}
      </button>
    </mat-dialog-actions>
  `,
})
export class RenewLoanDialog {
  readonly data = inject<RenewLoanDialogData>(MAT_DIALOG_DATA);
  readonly dialogRef = inject(
    MatDialogRef<RenewLoanDialog, RenewLoanDialogResult | undefined>
  );
  private readonly loanApi = inject(LoanApiService);
  private readonly idempotencyKey = this.loanApi.generateIdempotencyKey();

  readonly renewalDate = signal(todayYmd());
  readonly extensionDays = signal(Math.max(1, this.data.loan.interestConfig.periodDays || 10));
  readonly newExpectedRecoveryDate = signal(
    addDaysSafe(todayYmd(), Math.max(1, this.data.loan.interestConfig.periodDays || 10))
  );
  readonly interestPaid = signal(Math.max(0, this.data.loan.outstandingInterest));
  readonly principalAdjustment = signal(0);
  readonly paymentMethod = signal<PaymentMethod>('cash');

  readonly method = signal<InterestMethod>(this.data.loan.interestConfig.method);
  readonly ratePercent = signal(this.data.loan.interestConfig.ratePercent);
  readonly periodDays = signal(Math.max(1, this.data.loan.interestConfig.periodDays || 10));
  readonly periodAmount = signal(this.data.loan.interestConfig.periodAmount);
  readonly customRule = signal<CustomInterestRule | null>(
    this.data.loan.interestConfig.customRule
  );
  readonly customAmount = signal(this.data.loan.interestConfig.customAmount);
  readonly principalBasis = signal<PrincipalBasis>(this.data.loan.interestConfig.principalBasis);

  readonly notes = signal('');
  readonly paymentPhoto = signal<File | null>(null);
  readonly transactionProof = signal<File | null>(null);

  readonly saving = signal(false);
  readonly errorMsg = signal('');

  readonly remainingInterestAfterRenewal = computed(() =>
    Math.max(0, this.data.loan.outstandingInterest - Math.max(0, this.interestPaid()))
  );

  applyExtensionDays(days: number): void {
    const safeDays = Math.max(1, Math.round(days || 1));
    this.extensionDays.set(safeDays);
    if (this.renewalDate()) {
      this.newExpectedRecoveryDate.set(addDaysSafe(this.renewalDate(), safeDays));
    }
    if (this.method() === 'daily_period') {
      this.periodDays.set(safeDays);
    }
  }

  formatMoney(val: number): string {
    return formatInr(val);
  }

  submit(): void {
    this.errorMsg.set('');
    if (!this.renewalDate().trim()) {
      this.errorMsg.set('Renewal date is required.');
      return;
    }
    if (!this.newExpectedRecoveryDate().trim()) {
      this.errorMsg.set('New expected return date is required.');
      return;
    }

    this.saving.set(true);
    this.loanApi
      .renewLoan(
        this.data.loan.id,
        {
          renewalDate: this.renewalDate(),
          newExpectedRecoveryDate: this.newExpectedRecoveryDate(),
          interestPaid: Math.max(0, this.interestPaid()),
          principalAdjustment: Math.max(0, this.principalAdjustment()),
          paymentMethod: this.paymentMethod(),
          notes: this.notes().trim() || undefined,
          idempotencyKey: this.idempotencyKey,
          newInterestConfig: {
            method: this.method(),
            ratePercent: this.ratePercent(),
            periodDays: this.periodDays(),
            periodAmount: this.periodAmount(),
            customRule: this.customRule(),
            customAmount: this.customAmount(),
            principalBasis: this.principalBasis(),
            allowCapitalizationCompound: this.data.loan.interestConfig.allowCapitalizationCompound,
          },
        },
        {
          paymentPhoto: this.paymentPhoto(),
          transactionProof: this.transactionProof(),
        }
      )
      .subscribe({
        next: (res) => {
          this.saving.set(false);
          this.dialogRef.close({
            loan: res.loan,
            transaction: res.transaction,
            renewal: res.renewal,
          });
        },
        error: (err) => {
          this.saving.set(false);
          this.errorMsg.set(err?.error?.message || 'Failed to renew loan.');
        },
      });
  }
}
