import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import {
  AttachmentRecord,
  LoanApiService,
  TransactionRecord,
} from '../../services/loan-api.service';
import { formatInr } from '../../utils/loan-calculator.util';

export interface AttachmentViewerDialogData {
  transaction: TransactionRecord;
}

@Component({
  selector: 'app-attachment-viewer-dialog',
  standalone: true,
  imports: [DatePipe, MatDialogModule, MatButtonModule, MatProgressSpinnerModule],
  template: `
    <h2 mat-dialog-title>Transaction Attachments — {{ data.transaction.receiptNumber }}</h2>
    <mat-dialog-content class="lm-dialog-content" style="min-width: min(640px, 90vw)">
      <div class="lm-dialog-summary">
        <div class="row">
          <span>Transaction Type</span>
          <strong>{{ data.transaction.type }} ({{ data.transaction.paymentMethod || 'cash' }})</strong>
        </div>
        <div class="row">
          <span>Transaction Date</span>
          <strong>{{ data.transaction.paymentDate }}</strong>
        </div>
        <div class="row">
          <span>Amount</span>
          <strong>{{ formatMoney(data.transaction.amountPaid) }}</strong>
        </div>
      </div>

      @if (errorMsg()) {
        <div class="lm-alert error">{{ errorMsg() }}</div>
      }

      @if (loading()) {
        <div class="lm-state-card">
          <mat-spinner diameter="28"></mat-spinner>
          <p>Loading authorized attachments...</p>
        </div>
      } @else if (!data.transaction.paymentPhoto && !data.transaction.transactionProof) {
        <div class="lm-state-card">No image attachments uploaded for this transaction.</div>
      } @else {
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px">
          @if (data.transaction.paymentPhoto; as photo) {
            <div class="lm-dialog-summary">
              <strong>Payment Photo</strong>
              @if (paymentPhotoUrl(); as src) {
                <img
                  [src]="src"
                  alt="Payment photo"
                  style="width: 100%; max-height: 280px; object-fit: contain; border-radius: 8px; border: 1px solid #cbd5e1"
                />
              }
              <div style="font-size: 12px; color: #475569">
                {{ photo.originalName }} · {{ photo.mimeType }} ·
                {{ (photo.sizeBytes / 1024).toFixed(1) }} KB
              </div>
              <div style="font-size: 11.5px; color: #64748b">
                Uploaded by {{ photo.uploadedByAdminName }} on {{ photo.createdAt | date: 'short' }}
              </div>
              <button mat-stroked-button color="primary" type="button" (click)="download(photo)">
                Download Payment Photo
              </button>
            </div>
          }

          @if (data.transaction.transactionProof; as proof) {
            <div class="lm-dialog-summary">
              <strong>Transaction Proof</strong>
              @if (transactionProofUrl(); as src) {
                <img
                  [src]="src"
                  alt="Transaction proof"
                  style="width: 100%; max-height: 280px; object-fit: contain; border-radius: 8px; border: 1px solid #cbd5e1"
                />
              }
              <div style="font-size: 12px; color: #475569">
                {{ proof.originalName }} · {{ proof.mimeType }} ·
                {{ (proof.sizeBytes / 1024).toFixed(1) }} KB
              </div>
              <div style="font-size: 11.5px; color: #64748b">
                Uploaded by {{ proof.uploadedByAdminName }} on {{ proof.createdAt | date: 'short' }}
              </div>
              <button mat-stroked-button color="primary" type="button" (click)="download(proof)">
                Download Transaction Proof
              </button>
            </div>
          }
        </div>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-flat-button type="button" (click)="dialogRef.close()">Close</button>
    </mat-dialog-actions>
  `,
})
export class AttachmentViewerDialog implements OnInit, OnDestroy {
  readonly data = inject<AttachmentViewerDialogData>(MAT_DIALOG_DATA);
  readonly dialogRef = inject(MatDialogRef<AttachmentViewerDialog>);
  private readonly loanApi = inject(LoanApiService);

  readonly loading = signal(false);
  readonly errorMsg = signal('');
  readonly paymentPhotoUrl = signal<string | null>(null);
  readonly transactionProofUrl = signal<string | null>(null);

  ngOnInit(): void {
    const photo = this.data.transaction.paymentPhoto;
    const proof = this.data.transaction.transactionProof;
    if (!photo && !proof) return;

    this.loading.set(true);
    let pending = (photo ? 1 : 0) + (proof ? 1 : 0);

    const markDone = () => {
      pending -= 1;
      if (pending <= 0) this.loading.set(false);
    };

    if (photo) {
      this.loanApi.fetchAttachmentBlob(photo.id).subscribe({
        next: (blob) => {
          this.paymentPhotoUrl.set(URL.createObjectURL(blob));
          markDone();
        },
        error: () => {
          this.errorMsg.set('Failed to load payment photo attachment.');
          markDone();
        },
      });
    }

    if (proof) {
      this.loanApi.fetchAttachmentBlob(proof.id).subscribe({
        next: (blob) => {
          this.transactionProofUrl.set(URL.createObjectURL(blob));
          markDone();
        },
        error: () => {
          this.errorMsg.set('Failed to load transaction proof attachment.');
          markDone();
        },
      });
    }
  }

  download(att: AttachmentRecord): void {
    this.loanApi.downloadAttachmentBlob(att.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = att.originalName || 'attachment.jpg';
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => {
        this.errorMsg.set(`Failed to download ${att.originalName}.`);
      },
    });
  }

  formatMoney(val: number): string {
    return formatInr(val);
  }

  ngOnDestroy(): void {
    const pUrl = this.paymentPhotoUrl();
    if (pUrl) URL.revokeObjectURL(pUrl);
    const tUrl = this.transactionProofUrl();
    if (tUrl) URL.revokeObjectURL(tUrl);
  }
}
