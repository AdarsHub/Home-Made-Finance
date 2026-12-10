import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  CustomerRecord,
  LoanApiService,
  PaymentMethod,
} from '../../services/loan-api.service';
import {
  AllocationMode,
  CollectionMode,
  CustomInterestRule,
  InterestMethod,
  PrincipalBasis,
  addDaysSafe,
  calculateLiveLoanPreview,
  diffDaysSafe,
  formatInr,
  todayYmd,
} from '../../utils/loan-calculator.util';
import { AttachmentUploadPairComponent } from '../shared/attachment-upload-pair';

@Component({
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatCardModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    AttachmentUploadPairComponent,
  ],
  selector: 'app-new-loan',
  styleUrl: './new-loan.scss',
  templateUrl: './new-loan.html',
})
export class NewLoan implements OnInit {
  private readonly loanApi = inject(LoanApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router, { optional: true });
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly customers = signal<CustomerRecord[]>([]);
  readonly submitting = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  // Form signals for live calculation preview
  readonly customerId = signal('');
  readonly purpose = signal('Personal loan');
  readonly principal = signal(20000);
  readonly startDate = signal(todayYmd());
  readonly expectedRecoveryDate = signal('');
  readonly method = signal<InterestMethod>('monthly');
  readonly ratePercent = signal(2);
  readonly periodDays = signal(6);
  readonly periodAmount = signal(1000);
  readonly customRule = signal<CustomInterestRule>('fixed_per_days');
  readonly customAmount = signal(500);
  readonly principalBasis = signal<PrincipalBasis>('original_principal');
  readonly collectionMode = signal<CollectionMode>('mandatory_monthly');
  readonly interestMandatory = signal(true);
  readonly allowPrincipalInstallments = signal(true);
  readonly allowCapitalizationCompound = signal(false);
  readonly renewalAllowed = signal(true);
  readonly paymentMethod = signal<PaymentMethod>('cash');
  readonly defaultAllocation = signal<AllocationMode>('interest_first');
  readonly notes = signal('');
  readonly paymentPhoto = signal<File | null>(null);
  readonly transactionProof = signal<File | null>(null);

  readonly agreedDurationDays = computed(() =>
    this.expectedRecoveryDate().trim()
      ? diffDaysSafe(this.startDate(), this.expectedRecoveryDate().trim())
      : 0
  );

  readonly selectedCustomer = computed(() =>
    this.customers().find((c) => c.id === this.customerId()) ?? null
  );

  readonly projectedActivePrincipal = computed(() => {
    const current = this.selectedCustomer()?.risk.totalActiveOutstandingPrincipal ?? 0;
    return current + Math.max(0, Number(this.principal()) || 0);
  });

  readonly projectedRiskLevel = computed(() => {
    const total = this.projectedActivePrincipal();
    if (total >= 150000) return 'high_risk';
    if (total >= 100000) return 'warning';
    return 'normal';
  });

  readonly preview = computed(() =>
    calculateLiveLoanPreview({
      principal: Number(this.principal()) || 0,
      startDate: this.startDate(),
      expectedRecoveryDate: this.expectedRecoveryDate().trim() || null,
      method: this.method(),
      ratePercent: Number(this.ratePercent()) || 0,
      periodDays: Number(this.periodDays()) || 1,
      periodAmount: Number(this.periodAmount()) || 0,
      customRule: this.customRule(),
      customAmount: Number(this.customAmount()) || 0,
      principalBasis: this.principalBasis(),
      allowCapitalizationCompound: this.allowCapitalizationCompound(),
      interestMandatory: this.interestMandatory(),
    })
  );

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    const preselectedCustomer = qp.get('customerId');
    if (preselectedCustomer) this.customerId.set(preselectedCustomer);

    const qPrincipal = Number(qp.get('principal'));
    if (Number.isFinite(qPrincipal) && qPrincipal > 0) this.principal.set(qPrincipal);

    const qMethod = qp.get('method') as InterestMethod | null;
    if (qMethod && ['monthly', 'daily_period', 'custom', 'interest_free'].includes(qMethod)) {
      this.method.set(qMethod);
    }
    const qRate = Number(qp.get('ratePercent'));
    if (Number.isFinite(qRate) && qRate >= 0 && qp.has('ratePercent')) this.ratePercent.set(qRate);
    const qPeriodDays = Number(qp.get('periodDays'));
    if (Number.isFinite(qPeriodDays) && qPeriodDays >= 1) this.periodDays.set(qPeriodDays);
    const qPeriodAmount = Number(qp.get('periodAmount'));
    if (Number.isFinite(qPeriodAmount) && qPeriodAmount >= 0 && qp.has('periodAmount')) {
      this.periodAmount.set(qPeriodAmount);
    }

    if (this.isBrowser) {
      this.loanApi.getCustomers().subscribe({
        next: (res) => this.customers.set(res.customers),
        error: () => {},
      });
    }
  }

  applyDurationDays(days: number): void {
    const safeDays = Math.max(1, Math.round(days || 1));
    this.expectedRecoveryDate.set(addDaysSafe(this.startDate(), safeDays));
    if (this.method() === 'daily_period') {
      this.periodDays.set(safeDays);
    }
  }

  onMethodChange(nextMethod: InterestMethod): void {
    this.method.set(nextMethod);
    if (nextMethod === 'monthly') {
      this.collectionMode.set('mandatory_monthly');
      this.interestMandatory.set(true);
    } else if (nextMethod === 'daily_period') {
      this.collectionMode.set('mandatory_periodic');
      this.interestMandatory.set(true);
    } else if (nextMethod === 'interest_free') {
      this.collectionMode.set('partial_anytime');
      this.interestMandatory.set(false);
    }
  }

  createLoan(form: NgForm): void {
    form.control.markAllAsTouched();
    this.errorMessage.set('');
    this.successMessage.set('');

    if (!this.customerId()) {
      this.errorMessage.set('Please select a customer.');
      return;
    }
    if ((Number(this.principal()) || 0) <= 0) {
      this.errorMessage.set('Principal amount must be greater than 0.');
      return;
    }
    if (
      this.expectedRecoveryDate().trim() &&
      this.expectedRecoveryDate().trim() < this.startDate()
    ) {
      this.errorMessage.set('Expected recovery date cannot be earlier than start date.');
      return;
    }

    this.submitting.set(true);
    this.loanApi
      .createLoan(
        {
          customerId: this.customerId(),
          purpose: this.purpose().trim() || 'Personal loan',
          principal: Number(this.principal()),
          startDate: this.startDate(),
          expectedRecoveryDate: this.expectedRecoveryDate().trim() || null,
          paymentMethod: this.paymentMethod(),
          notes: this.notes().trim() || undefined,
          interestConfig: {
            method: this.method(),
            ratePercent: Number(this.ratePercent()) || 0,
            periodDays: Number(this.periodDays()) || 1,
            periodAmount: Number(this.periodAmount()) || 0,
            customRule: this.method() === 'custom' ? this.customRule() : null,
            customAmount: Number(this.customAmount()) || 0,
            principalBasis: this.principalBasis(),
            allowCapitalizationCompound: this.allowCapitalizationCompound(),
          },
          repaymentConfig: {
            collectionMode: this.collectionMode(),
            interestMandatory: this.interestMandatory(),
            allowPrincipalInstallments: this.allowPrincipalInstallments(),
            defaultAllocation: this.defaultAllocation(),
            renewalAllowed: this.renewalAllowed(),
          },
        },
        {
          paymentPhoto: this.paymentPhoto(),
          transactionProof: this.transactionProof(),
        }
      )
      .subscribe({
        next: (res) => {
          this.submitting.set(false);
          this.successMessage.set(
            `Loan ${res.loan.loanCode} created (${res.dueEntriesCount} scheduled due entries).`
          );
          if (this.router && this.router.config.length > 0) {
            void this.router.navigate(['/customers', this.customerId()]);
          }
        },
        error: (err) => {
          this.submitting.set(false);
          this.errorMessage.set(err?.error?.message || 'Failed to create loan.');
        },
      });
  }

  formatCurrency(val: number): string {
    return formatInr(val);
  }
}
