import { Component, OnDestroy, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];
const MAX_SIZE_BYTES = 5 * 1024 * 1024;

@Component({
  selector: 'app-attachment-upload-pair',
  standalone: true,
  imports: [MatButtonModule],
  styles: [
    `
      .attach-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: 12px;
      }
      .attach-box {
        border: 1px dashed var(--hmf-border-input, #cbd5e1);
        border-radius: 10px;
        padding: 12px;
        background: var(--hmf-surface-2, #f8fafc);
        display: grid;
        gap: 8px;
      }
      .attach-head strong {
        display: block;
        font-size: 13px;
        color: var(--hmf-ink, #0f172a);
      }
      .attach-head small {
        color: var(--hmf-muted, #64748b);
        font-size: 11.5px;
      }
      .attach-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .attach-preview {
        display: grid;
        gap: 6px;
      }
      .attach-preview img {
        width: 100%;
        max-height: 150px;
        object-fit: cover;
        border-radius: 8px;
        border: 1px solid var(--hmf-border-input, #cbd5e1);
      }
      .attach-meta {
        font-size: 11.5px;
        color: var(--hmf-muted, #475569);
        word-break: break-word;
      }
    `,
  ],
  template: `
    <div class="attach-grid">
      <!-- Payment Photo -->
      <div class="attach-box">
        <div class="attach-head">
          <strong>Payment Photo (Optional)</strong>
          <small>Cash photo or payment evidence (JPG, PNG, WEBP · max 5 MB)</small>
        </div>

        @if (paymentError()) {
          <div class="lm-alert error">{{ paymentError() }}</div>
        }

        @if (paymentPreviewUrl(); as url) {
          <div class="attach-preview">
            <img [src]="url" alt="Payment photo preview" />
            <div class="attach-meta">
              {{ paymentFile()?.name }} ({{ formatKb(paymentFile()?.size || 0) }})
            </div>
            <div class="attach-actions">
              <label mat-stroked-button style="cursor: pointer">
                Replace
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  hidden
                  (change)="onFileSelected('payment_photo', $event)"
                />
              </label>
              <button mat-button color="warn" type="button" (click)="clearFile('payment_photo')">
                Remove
              </button>
            </div>
          </div>
        } @else {
          <div class="attach-actions">
            <label mat-stroked-button style="cursor: pointer">
              📷 Camera
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                hidden
                (change)="onFileSelected('payment_photo', $event)"
              />
            </label>
            <label mat-stroked-button style="cursor: pointer">
              Choose Image
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                hidden
                (change)="onFileSelected('payment_photo', $event)"
              />
            </label>
          </div>
        }
      </div>

      <!-- Transaction Proof -->
      <div class="attach-box">
        <div class="attach-head">
          <strong>Transaction Proof (Optional)</strong>
          <small>UPI / bank transfer / receipt screenshot (JPG, PNG, WEBP · max 5 MB)</small>
        </div>

        @if (proofError()) {
          <div class="lm-alert error">{{ proofError() }}</div>
        }

        @if (proofPreviewUrl(); as url) {
          <div class="attach-preview">
            <img [src]="url" alt="Transaction proof preview" />
            <div class="attach-meta">
              {{ proofFile()?.name }} ({{ formatKb(proofFile()?.size || 0) }})
            </div>
            <div class="attach-actions">
              <label mat-stroked-button style="cursor: pointer">
                Replace
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  hidden
                  (change)="onFileSelected('transaction_proof', $event)"
                />
              </label>
              <button mat-button color="warn" type="button" (click)="clearFile('transaction_proof')">
                Remove
              </button>
            </div>
          </div>
        } @else {
          <div class="attach-actions">
            <label mat-stroked-button style="cursor: pointer">
              📷 Camera
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                hidden
                (change)="onFileSelected('transaction_proof', $event)"
              />
            </label>
            <label mat-stroked-button style="cursor: pointer">
              Choose Image
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                hidden
                (change)="onFileSelected('transaction_proof', $event)"
              />
            </label>
          </div>
        }
      </div>
    </div>
  `,
})
export class AttachmentUploadPairComponent implements OnDestroy {
  readonly paymentPhotoChange = output<File | null>();
  readonly transactionProofChange = output<File | null>();

  readonly paymentFile = signal<File | null>(null);
  readonly paymentPreviewUrl = signal<string | null>(null);
  readonly paymentError = signal('');

  readonly proofFile = signal<File | null>(null);
  readonly proofPreviewUrl = signal<string | null>(null);
  readonly proofError = signal('');

  validateFile(file: File): string | null {
    const lowerName = file.name.toLowerCase();
    const hasValidExt = ALLOWED_EXTS.some((ext) => lowerName.endsWith(ext));
    const hasValidMime = !file.type || ALLOWED_MIMES.has(file.type.toLowerCase());
    if (!hasValidExt || !hasValidMime) {
      return 'Only JPG, JPEG, PNG, and WEBP image files are supported.';
    }
    if (file.size <= 0) {
      return 'Selected image file is empty.';
    }
    if (file.size > MAX_SIZE_BYTES) {
      return 'File exceeds the maximum allowed size of 5 MB.';
    }
    return null;
  }

  onFileSelected(kind: 'payment_photo' | 'transaction_proof', event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;

    const validationError = this.validateFile(file);
    if (validationError) {
      if (kind === 'payment_photo') {
        this.paymentError.set(validationError);
      } else {
        this.proofError.set(validationError);
      }
      return;
    }

    const objectUrl = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null;

    if (kind === 'payment_photo') {
      this.revokeUrl(this.paymentPreviewUrl());
      this.paymentError.set('');
      this.paymentFile.set(file);
      this.paymentPreviewUrl.set(objectUrl);
      this.paymentPhotoChange.emit(file);
    } else {
      this.revokeUrl(this.proofPreviewUrl());
      this.proofError.set('');
      this.proofFile.set(file);
      this.proofPreviewUrl.set(objectUrl);
      this.transactionProofChange.emit(file);
    }
  }

  clearFile(kind: 'payment_photo' | 'transaction_proof'): void {
    if (kind === 'payment_photo') {
      this.revokeUrl(this.paymentPreviewUrl());
      this.paymentFile.set(null);
      this.paymentPreviewUrl.set(null);
      this.paymentError.set('');
      this.paymentPhotoChange.emit(null);
    } else {
      this.revokeUrl(this.proofPreviewUrl());
      this.proofFile.set(null);
      this.proofPreviewUrl.set(null);
      this.proofError.set('');
      this.transactionProofChange.emit(null);
    }
  }

  reset(): void {
    this.clearFile('payment_photo');
    this.clearFile('transaction_proof');
  }

  formatKb(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  private revokeUrl(url: string | null): void {
    if (url && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  }

  ngOnDestroy(): void {
    this.revokeUrl(this.paymentPreviewUrl());
    this.revokeUrl(this.proofPreviewUrl());
  }
}
