import { CommonModule } from '@angular/common';
import { Component, OnDestroy, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  calculateSimpleInterest,
  getInterestPeriods,
  getTermDays,
} from '../../interest-calculation';

@Component({
  imports: [CommonModule, FormsModule, RouterLink],
  selector: 'app-new-loan',
  styleUrl: './new-loan.scss',
  templateUrl: './new-loan.html',
})
export class NewLoan implements OnDestroy {
  private readonly today = new Date();
  private readonly maxUploadSize = 5 * 1024 * 1024;
  private profilePictureObjectUrl: string | null = null;

  borrowerName = '';
  borrowerPhone = '';
  alternatePhone = '';
  email = '';
  address = '';
  purpose = 'Personal loan';
  principal = 50000;
  interestRate = 2;
  rateFrequency: 'daily' | 'weekly' | 'monthly' = 'monthly';
  termMonths = 6;
  startDate = [
    this.today.getFullYear(),
    String(this.today.getMonth() + 1).padStart(2, '0'),
    String(this.today.getDate()).padStart(2, '0'),
  ].join('-');
  loanTermsAgreed = false;
  profilePicture: File | null = null;
  panCardFile: File | null = null;
  aadhaarCardFile: File | null = null;
  readonly profilePictureUrl = signal<string | null>(null);
  readonly profilePictureName = signal('');
  readonly profilePictureError = signal('');
  readonly panCardFileName = signal('');
  readonly panCardFileError = signal('');
  readonly aadhaarCardFileName = signal('');
  readonly aadhaarCardFileError = signal('');
  readonly previewReady = signal(false);

  get termDays(): number {
    return getTermDays(this.startDate, this.termMonths);
  }

  get interestPeriods(): number {
    return getInterestPeriods(this.rateFrequency, this.startDate, this.termMonths);
  }

  get estimatedInterest(): number {
    return calculateSimpleInterest(
      this.principal,
      this.interestRate,
      this.rateFrequency,
      this.startDate,
      this.termMonths,
    );
  }

  get totalRepayment(): number {
    return this.principal + this.estimatedInterest;
  }

  get monthlyPayment(): number {
    return this.termMonths > 0 ? this.totalRepayment / this.termMonths : 0;
  }

  onProfilePictureChange(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    this.profilePictureError.set('');
    if (!file) {
      return;
    }

    const error = this.validateUpload(
      file,
      'profile photo',
      ['image/jpeg', 'image/png', 'image/webp'],
      ['.jpg', '.jpeg', '.png', '.webp'],
    );
    if (error) {
      this.profilePictureError.set(error);
      input.value = '';
      return;
    }

    this.releaseProfilePictureUrl();
    this.profilePicture = file;
    this.profilePictureObjectUrl = URL.createObjectURL(file);
    this.profilePictureUrl.set(this.profilePictureObjectUrl);
    this.profilePictureName.set(file.name);
  }

  onPanCardChange(event: Event): void {
    this.setIdentityDocument(event, 'pan');
  }

  onAadhaarCardChange(event: Event): void {
    this.setIdentityDocument(event, 'aadhaar');
  }

  ngOnDestroy(): void {
    this.releaseProfilePictureUrl();
  }

  createPreview(form: NgForm): void {
    form.control.markAllAsTouched();
    if (!form.valid) {
      this.previewReady.set(false);
      return;
    }

    this.previewReady.set(true);
  }

  private setIdentityDocument(event: Event, documentType: 'pan' | 'aadhaar'): void {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }

    const error = this.validateUpload(
      file,
      'document',
      ['application/pdf', 'image/jpeg', 'image/png'],
      ['.pdf', '.jpg', '.jpeg', '.png'],
    );
    if (documentType === 'pan') {
      this.panCardFileError.set(error);
      if (!error) {
        this.panCardFile = file;
        this.panCardFileName.set(file.name);
      }
    } else {
      this.aadhaarCardFileError.set(error);
      if (!error) {
        this.aadhaarCardFile = file;
        this.aadhaarCardFileName.set(file.name);
      }
    }

    if (error) {
      input.value = '';
    }
  }

  private validateUpload(
    file: File,
    description: string,
    mimeTypes: string[],
    extensions: string[],
  ): string {
    const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!mimeTypes.includes(file.type) && !extensions.includes(extension)) {
      return `Choose a supported ${description} file type.`;
    }
    if (file.size > this.maxUploadSize) {
      return 'File must be 5 MB or smaller.';
    }
    return '';
  }

  private releaseProfilePictureUrl(): void {
    if (this.profilePictureObjectUrl) {
      URL.revokeObjectURL(this.profilePictureObjectUrl);
      this.profilePictureObjectUrl = null;
      this.profilePictureUrl.set(null);
    }
  }
}
