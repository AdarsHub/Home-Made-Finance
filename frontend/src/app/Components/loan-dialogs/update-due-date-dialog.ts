import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { AuditLogRecord, LoanApiService, LoanRecord } from '../../services/loan-api.service';

export interface UpdateDueDateDialogData {
  loan: LoanRecord;
}

export interface UpdateDueDateDialogResult {
  loan: LoanRecord;
  auditLog: AuditLogRecord;
}

@Component({
  selector: 'app-update-due-date-dialog',
  standalone: true,
  imports: [
    FormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
  ],
  template: `
    <h2 mat-dialog-title>Update Due Date — {{ data.loan.loanCode }}</h2>
    <mat-dialog-content class="lm-dialog-content">
      <div class="lm-dialog-summary">
        <div class="row">
          <span>Customer</span>
          <strong>{{ data.loan.customerName || 'Customer' }}</strong>
        </div>
        <div class="row">
          <span>Current Interest Due Date</span>
          <strong>{{ data.loan.expectedDueDate || data.loan.nextDueDate || 'Not set' }}</strong>
        </div>
        <div class="row">
          <span>Expected Recovery Date</span>
          <strong>{{ data.loan.expectedRecoveryDate || 'Open-ended' }}</strong>
        </div>
      </div>

      @if (errorMsg()) {
        <div class="lm-alert error">{{ errorMsg() }}</div>
      }

      <mat-form-field appearance="outline">
        <mat-label>Expected Interest / Due Date</mat-label>
        <input matInput type="date" [(ngModel)]="nextDueDate" name="nextDueDate" />
      </mat-form-field>

      <mat-form-field appearance="outline">
        <mat-label>Expected Recovery Date (optional)</mat-label>
        <input
          matInput
          type="date"
          [(ngModel)]="expectedRecoveryDate"
          name="expectedRecoveryDate"
        />
      </mat-form-field>

      <mat-form-field appearance="outline">
        <mat-label>Reason for Date Change *</mat-label>
        <textarea
          matInput
          rows="2"
          [(ngModel)]="reason"
          name="reason"
          placeholder="e.g., Customer requested 5-day grace period"
          required
        ></textarea>
      </mat-form-field>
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
        {{ saving() ? 'Saving...' : 'Save Due Date' }}
      </button>
    </mat-dialog-actions>
  `,
})
export class UpdateDueDateDialog {
  readonly data = inject<UpdateDueDateDialogData>(MAT_DIALOG_DATA);
  readonly dialogRef = inject(
    MatDialogRef<UpdateDueDateDialog, UpdateDueDateDialogResult | undefined>
  );
  private readonly loanApi = inject(LoanApiService);

  nextDueDate = this.data.loan.expectedDueDate ?? this.data.loan.nextDueDate ?? '';
  expectedRecoveryDate = this.data.loan.expectedRecoveryDate ?? '';
  reason = '';

  readonly saving = signal(false);
  readonly errorMsg = signal('');

  submit(): void {
    this.errorMsg.set('');
    if (!this.nextDueDate.trim() && !this.expectedRecoveryDate.trim()) {
      this.errorMsg.set('Please select a new interest due date or expected recovery date.');
      return;
    }
    if (!this.reason.trim()) {
      this.errorMsg.set('Reason for due date update is required for the audit trail.');
      return;
    }

    this.saving.set(true);
    this.loanApi
      .updateLoanDueDate(this.data.loan.id, {
        nextDueDate: this.nextDueDate.trim() || undefined,
        expectedRecoveryDate: this.expectedRecoveryDate.trim() || undefined,
        reason: this.reason.trim(),
      })
      .subscribe({
        next: (res) => {
          this.saving.set(false);
          this.dialogRef.close({ loan: res.loan, auditLog: res.auditLog });
        },
        error: (err) => {
          this.saving.set(false);
          this.errorMsg.set(err?.error?.message || 'Failed to update due date.');
        },
      });
  }
}
