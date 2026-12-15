import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { LoanApiService } from '../../services/loan-api.service';

export interface DeleteCustomerDialogData {
  customerId: string;
  customerName: string;
  customerCode: string;
  totalLoans: number;
}

export interface DeleteCustomerDialogResult {
  deletedCustomerId: string;
  message: string;
}

@Component({
  selector: 'app-delete-customer-dialog',
  standalone: true,
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>Delete Settled Borrower</h2>
    <mat-dialog-content class="lm-dialog-content">
      <div class="lm-dialog-summary">
        <div class="row">
          <span>Borrower</span>
          <strong>{{ data.customerName }} ({{ data.customerCode }})</strong>
        </div>
        <div class="row">
          <span>Settled Loans</span>
          <strong>{{ data.totalLoans }}</strong>
        </div>
      </div>

      <div class="lm-alert error">
        This permanently removes the borrower along with all settled loan records, transactions,
        renewals, audit logs, and attachments. This action cannot be undone.
      </div>

      @if (errorMsg()) {
        <div class="lm-alert error">{{ errorMsg() }}</div>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [disabled]="deleting()" (click)="dialogRef.close()">
        Cancel
      </button>
      <button
        mat-flat-button
        color="warn"
        type="button"
        [disabled]="deleting()"
        (click)="confirmDelete()"
      >
        {{ deleting() ? 'Deleting...' : 'Delete Permanently' }}
      </button>
    </mat-dialog-actions>
  `,
})
export class DeleteCustomerDialog {
  readonly data = inject<DeleteCustomerDialogData>(MAT_DIALOG_DATA);
  readonly dialogRef = inject(
    MatDialogRef<DeleteCustomerDialog, DeleteCustomerDialogResult | undefined>
  );
  private readonly loanApi = inject(LoanApiService);

  readonly deleting = signal(false);
  readonly errorMsg = signal('');

  confirmDelete(): void {
    this.errorMsg.set('');
    this.deleting.set(true);
    this.loanApi.deleteCustomer(this.data.customerId).subscribe({
      next: (res) => {
        this.deleting.set(false);
        this.dialogRef.close({
          deletedCustomerId: res.deletedCustomerId,
          message: res.message,
        });
      },
      error: (err) => {
        this.deleting.set(false);
        this.errorMsg.set(err?.error?.message || 'Failed to delete borrower.');
      },
    });
  }
}
