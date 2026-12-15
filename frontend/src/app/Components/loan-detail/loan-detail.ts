import { CommonModule, DatePipe, isPlatformBrowser } from '@angular/common';
import { Component, OnInit, PLATFORM_ID, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  AuditLogRecord,
  DueEntryRecord,
  LoanApiService,
  LoanRecord,
  LoanRenewalRecord,
  PaymentMethod,
  TransactionRecord,
} from '../../services/loan-api.service';
import {
  computeDynamicDueStatus,
  formatAllocationLabel,
  formatInr,
  formatPaymentMethodLabel,
  formatTransactionTypeLabel,
  todayYmd,
} from '../../utils/loan-calculator.util';
import { AttachmentViewerDialog } from '../loan-dialogs/attachment-viewer-dialog';
import { CapitalizeInterestDialog } from '../loan-dialogs/capitalize-interest-dialog';
import { RenewLoanDialog } from '../loan-dialogs/renew-loan-dialog';
import { UpdateDueDateDialog } from '../loan-dialogs/update-due-date-dialog';
import { AttachmentUploadPairComponent } from '../shared/attachment-upload-pair';

@Component({
  selector: 'app-loan-detail',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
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
  template: `
    <div class="lm-page">
      <header class="lm-header">
        <div>
          <a class="back-link" routerLink="/active-loans">← Active Loans</a>
          <p class="eyebrow">LOAN DETAILS &amp; LIFECYCLE</p>
          <h1>
            @if (loan(); as l) {
              {{ l.loanCode }} — {{ customer()?.name || 'Customer' }}
            } @else {
              Loan Details
            }
          </h1>
        </div>
        @if (loan(); as l) {
          <div class="lm-actions">
            @if (l.status !== 'closed') {
              @if (l.renewalAllowed !== false) {
                <button mat-flat-button color="primary" type="button" (click)="openRenewLoan()">
                  Renew Loan
                </button>
              }
              <button mat-stroked-button type="button" (click)="openCapitalizeInterest()">
                Add Interest to Outstanding
              </button>
              <button mat-stroked-button type="button" (click)="openUpdateDueDate()">
                Update Due Date
              </button>
              <a mat-stroked-button [routerLink]="['/collect-payment', l.id]">
                Collect Principal / Settlement
              </a>
            }
          </div>
        }
      </header>

      @if (errorMessage()) {
        <div class="lm-alert error" role="alert">{{ errorMessage() }}</div>
      }
      @if (actionMessage()) {
        <div class="lm-alert success" role="status">{{ actionMessage() }}</div>
      }

      @if (loading() && !loan()) {
        <div class="lm-state-card">Loading loan details...</div>
      } @else if (loan(); as l) {
        @let due = dueInfo(l);

        <section class="lm-kpi-grid" aria-label="Loan figures">
          <article class="lm-kpi-card">
            <span>Original Loan Principal</span>
            <strong>{{ formatCurrency(l.principal) }}</strong>
            <small>Start: {{ l.startDate }} · Calc from: {{ l.lastInterestCalcDate }}</small>
          </article>
          <article class="lm-kpi-card">
            <span>Outstanding Principal</span>
            <strong>{{ formatCurrency(l.outstandingPrincipal) }}</strong>
            <small>Principal paid: {{ formatCurrency(l.principalPaid) }}</small>
          </article>
          <article class="lm-kpi-card">
            <span>Interest Paid / Outstanding</span>
            <strong>{{ formatCurrency(l.interestPaid) }} / {{ formatCurrency(l.outstandingInterest) }}</strong>
            <small>
              Paid through: {{ l.interestPaidThroughDate || l.startDate }} · {{ l.interestRuleLabel }}
            </small>
          </article>
          <article class="lm-kpi-card">
            <span>Total Outstanding</span>
            <strong>{{ formatCurrency(l.totalOutstanding ?? l.totalPayable) }}</strong>
            <div>
              <span class="due-pill" [class]="due.rowClass">{{ l.dueStatusLabel || due.dueStatusLabel }}</span>
              <small style="margin-left: 6px">Due: {{ l.expectedDueDate || l.nextDueDate || 'Open-ended' }}</small>
            </div>
          </article>
        </section>

        <!-- Dedicated Interest Payment Management Section -->
        @if (l.status !== 'closed') {
          <mat-card appearance="outlined">
            <mat-card-header>
              <mat-card-title>Interest Payment Management</mat-card-title>
              <mat-card-subtitle>
                Full settlement advances Paid Through to the payment date and starts the next cycle from then. Partial payments settle completed due periods first, retain unpaid arrears, and recalculate interest up to the selected payment date.
              </mat-card-subtitle>
            </mat-card-header>
            <mat-card-content style="display: grid; gap: 12px; padding-top: 12px">
              <div class="lm-alert success">
                Accrued interest as of <strong>{{ intPaymentDate() }}</strong>:
                <strong>{{ formatCurrency(effectiveInterestDue()) }}</strong>
                @if (previewChargeableDays() !== null) {
                  ({{ previewChargeableDays() }} chargeable day(s) since {{ l.lastInterestCalcDate }})
                }
                · Paid through: <strong>{{ l.interestPaidThroughDate || l.startDate }}</strong>
                @if (previewLoading()) {
                  <span> · Recalculating...</span>
                }
              </div>

              <div class="lm-form-grid">
                <mat-form-field appearance="outline">
                  <mat-label>Payment Mode</mat-label>
                  <mat-select
                    [ngModel]="interestMode()"
                    (ngModelChange)="onInterestModeChange($event)"
                    name="interestMode"
                  >
                    <mat-option value="full">
                      Full Interest ({{ formatCurrency(effectiveInterestDue()) }})
                    </mat-option>
                    <mat-option value="partial">Partial Interest</mat-option>
                    <mat-option value="custom">Custom Interest Amount</mat-option>
                  </mat-select>
                </mat-form-field>

                <mat-form-field appearance="outline">
                  <mat-label>Actual Payment Date *</mat-label>
                  <input
                    matInput
                    type="date"
                    [ngModel]="intPaymentDate()"
                    (ngModelChange)="onPaymentDateChange($event)"
                    name="intPaymentDate"
                  />
                </mat-form-field>

                <mat-form-field appearance="outline">
                  <mat-label>Interest Amount Received (₹) *</mat-label>
                  <input
                    matInput
                    type="number"
                    min="0.01"
                    step="0.01"
                    [ngModel]="intAmountPaid()"
                    (ngModelChange)="intAmountPaid.set(+$event || 0)"
                    name="intAmountPaid"
                  />
                </mat-form-field>

                <mat-form-field appearance="outline">
                  <mat-label>Payment Method</mat-label>
                  <mat-select
                    [ngModel]="intPaymentMethod()"
                    (ngModelChange)="intPaymentMethod.set($event)"
                    name="intPaymentMethod"
                  >
                    <mat-option value="cash">Cash</mat-option>
                    <mat-option value="upi">UPI</mat-option>
                    <mat-option value="bank_transfer">Bank Transfer</mat-option>
                    <mat-option value="cheque">Cheque</mat-option>
                    <mat-option value="other">Other</mat-option>
                  </mat-select>
                </mat-form-field>

                <mat-form-field appearance="outline">
                  <mat-label>Discounted Amount / Waiver (₹, optional)</mat-label>
                  <input
                    matInput
                    type="number"
                    min="0"
                    step="0.01"
                    [ngModel]="intDiscount()"
                    (ngModelChange)="onDiscountChange(+$event || 0)"
                    name="intDiscount"
                  />
                </mat-form-field>

                <mat-form-field appearance="outline">
                  <mat-label>Admin Notes / Reason</mat-label>
                  <input
                    matInput
                    [ngModel]="intNotes()"
                    (ngModelChange)="intNotes.set($event)"
                    name="intNotes"
                    placeholder="Notes or waiver reason"
                  />
                </mat-form-field>
              </div>

              <app-attachment-upload-pair
                (paymentPhotoChange)="intPaymentPhoto.set($event)"
                (transactionProofChange)="intTransactionProof.set($event)"
              />

              <div class="lm-actions">
                <button
                  mat-flat-button
                  color="primary"
                  type="button"
                  [disabled]="submittingInterest()"
                  (click)="collectInterestPayment()"
                >
                  {{ submittingInterest() ? 'Saving...' : 'Record Interest Payment' }}
                </button>
              </div>
            </mat-card-content>
          </mat-card>
        }

        <!-- Principal Repayment & Settlement Summary -->
        <mat-card appearance="outlined">
          <mat-card-header>
            <mat-card-title>Principal Repayment &amp; Settlement</mat-card-title>
            <mat-card-subtitle>
              Pay down principal, allocate custom principal/interest split, apply discounts/rounding, or close this loan.
            </mat-card-subtitle>
          </mat-card-header>
          <mat-card-content style="padding-top: 12px; display: grid; gap: 12px">
            <div class="lm-dialog-summary">
              <div class="row">
                <span>Outstanding Principal</span>
                <strong>{{ formatCurrency(l.outstandingPrincipal) }}</strong>
              </div>
              <div class="row">
                <span>Capitalized Interest Balance</span>
                <strong>{{ formatCurrency(l.capitalizedInterest || 0) }}</strong>
              </div>
              <div class="row">
                <span>Total Principal Repaid So Far</span>
                <strong>{{ formatCurrency(l.principalPaid) }}</strong>
              </div>
              <div class="row">
                <span>Principal Installments / Renewal Policy</span>
                <strong>
                  {{ l.repaymentConfig.allowPrincipalInstallments ? 'Installments Allowed' : 'Lump-sum Only' }}
                  · {{ l.renewalAllowed !== false ? 'Renewal Enabled' : 'Renewal Disabled' }}
                </strong>
              </div>
            </div>
            @if (l.status !== 'closed') {
              <div class="lm-actions">
                <a mat-flat-button color="primary" [routerLink]="['/collect-payment', l.id]">
                  Collect Principal / Full Settlement
                </a>
                @if (l.renewalAllowed !== false) {
                  <button mat-stroked-button type="button" (click)="openRenewLoan()">
                    Renew Loan &amp; Extend Term
                  </button>
                }
              </div>
            }
          </mat-card-content>
        </mat-card>

        <!-- Loan Lifecycle, Terms & Audit History -->
        <mat-card appearance="outlined">
          <mat-card-header>
            <mat-card-title>Loan Lifecycle &amp; Terms</mat-card-title>
            <mat-card-subtitle>
              Interest configuration, schedule progress, expected return date, and admin audit trail.
            </mat-card-subtitle>
          </mat-card-header>
          <mat-card-content style="padding-top: 12px; display: grid; gap: 14px">
            <div class="lm-dialog-summary">
              <div class="row">
                <span>Interest Rule</span>
                <strong>{{ l.interestRuleLabel }}</strong>
              </div>
              <div class="row">
                <span>Loan Start / Paid Through / Calc From</span>
                <strong>
                  {{ l.startDate }} / {{ l.interestPaidThroughDate || l.startDate }} /
                  {{ l.lastInterestCalcDate }}
                </strong>
              </div>
              <div class="row">
                <span>Next Interest Due / Expected Return</span>
                <strong>
                  {{ l.expectedDueDate || l.nextDueDate || 'Open-ended' }} /
                  {{ l.expectedRecoveryDate || 'Open-ended' }}
                </strong>
              </div>
              <div class="row">
                <span>Repayment Allocation &amp; Compounding</span>
                <strong>
                  {{ allocationLabel(l.repaymentConfig.defaultAllocation) }} ·
                  {{ l.interestConfig.allowCapitalizationCompound ? 'Compound Capitalized' : 'Non-Compound' }}
                </strong>
              </div>
            </div>

            @if (dueEntries().length > 0) {
              <div>
                <h4 style="margin: 4px 0 8px">Scheduled Due Entries</h4>
                <div class="lm-table-wrap lm-table-scroll">
                  <table class="lm-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Due Date</th>
                        <th>Expected Interest</th>
                        <th>Paid</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (d of dueEntries(); track d.id) {
                        <tr>
                          <td>{{ d.sequenceNumber }}</td>
                          <td>{{ d.dueDate }}</td>
                          <td>{{ formatCurrency(d.expectedInterest) }}</td>
                          <td>{{ formatCurrency(d.paidInterest) }}</td>
                          <td><span class="status-badge" [class]="d.status">{{ d.status }}</span></td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            }
          </mat-card-content>
        </mat-card>

        <!-- Loan Renewal History -->
        <mat-card appearance="outlined">
          <mat-card-header>
            <mat-card-title>Renewal History ({{ renewals().length }})</mat-card-title>
            <mat-card-subtitle>Preserves every historical extension and interest term update.</mat-card-subtitle>
          </mat-card-header>
          <mat-card-content>
            <div class="lm-table-wrap lm-table-scroll">
              <table class="lm-table">
                <thead>
                  <tr>
                    <th>Renewal Date</th>
                    <th>Original Date</th>
                    <th>Prev Due / Return</th>
                    <th>New Expected Return</th>
                    <th>Previous → New Interest Config</th>
                    <th>Interest Received</th>
                    <th>Notes / Admin</th>
                  </tr>
                </thead>
                <tbody>
                  @for (r of renewals(); track r.id) {
                    <tr>
                      <td><strong>{{ r.renewalDate }}</strong></td>
                      <td>{{ r.originalLoanDate }}</td>
                      <td>{{ r.previousDueDate || '—' }} / {{ r.previousExpectedRecoveryDate || '—' }}</td>
                      <td><strong>{{ r.newExpectedRecoveryDate }}</strong></td>
                      <td>{{ r.previousInterestRuleLabel }} → {{ r.newInterestRuleLabel }}</td>
                      <td>{{ formatCurrency(r.interestReceived) }}</td>
                      <td>
                        <div>{{ r.notes || '—' }}</div>
                        <small class="muted">{{ r.adminName }} ({{ r.createdAt | date: 'short' }})</small>
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="7" class="empty-cell">This loan has not been renewed yet.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </mat-card-content>
        </mat-card>

        <!-- Detailed Transaction History -->
        <mat-card appearance="outlined">
          <mat-card-header>
            <mat-card-title>Transaction History ({{ transactions().length }})</mat-card-title>
            <mat-card-subtitle>Immutable ledger with timestamps, admin audit details, and authorized attachments.</mat-card-subtitle>
          </mat-card-header>
          <mat-card-content>
            <div class="lm-table-wrap lm-table-scroll">
              <table class="lm-table">
                <thead>
                  <tr>
                    <th>Date &amp; Timestamp</th>
                    <th>Transaction ID / Receipt</th>
                    <th>Type</th>
                    <th>Amount</th>
                    <th>Method</th>
                    <th>Admin &amp; Notes</th>
                    <th>Attachments</th>
                  </tr>
                </thead>
                <tbody>
                  @for (t of transactions(); track t.id) {
                    <tr>
                      <td>
                        <strong>{{ t.paymentDate }}</strong>
                        <div class="muted">{{ t.createdAt | date: 'medium' }}</div>
                      </td>
                      <td>
                        <strong>{{ t.receiptNumber }}</strong>
                        <div class="muted">{{ t.id }}</div>
                      </td>
                      <td><span class="status-badge active">{{ txTypeLabel(t.type) }}</span></td>
                      <td>
                        <strong>
                          {{
                            t.type === 'capitalization'
                              ? '₹0 (+' + formatCurrency(t.interestCapitalized || 0) + ' cap)'
                              : formatCurrency(t.amountPaid)
                          }}
                        </strong>
                        <div class="muted">
                          Int: {{ formatCurrency(t.interestAllocated) }} · Prin:
                          {{ formatCurrency(t.principalAllocated) }}
                        </div>
                      </td>
                      <td>{{ paymentMethodLabel(t.paymentMethod) }}</td>
                      <td>
                        <div>{{ t.adjustmentReason || t.notes || '—' }}</div>
                        <small class="muted">{{ t.adminName }} · {{ t.adminId || t.adminEmail }}</small>
                      </td>
                      <td>
                        @if (t.paymentPhoto || t.transactionProof) {
                          <button mat-stroked-button color="primary" type="button" (click)="openAttachments(t)">
                            View Attachments
                          </button>
                        } @else {
                          <span class="muted">No files</span>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="7" class="empty-cell">No transactions recorded yet.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </mat-card-content>
        </mat-card>
      }
    </div>
  `,
})
export class LoanDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly loanApi = inject(LoanApiService);
  private readonly dialog = inject(MatDialog);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly uploadPair = viewChild(AttachmentUploadPairComponent);

  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly actionMessage = signal('');
  readonly loan = signal<LoanRecord | null>(null);
  readonly customer = signal<{ id: string; customerCode: string; name: string; phone: string; address: string } | null>(null);
  readonly dueEntries = signal<DueEntryRecord[]>([]);
  readonly transactions = signal<TransactionRecord[]>([]);
  readonly renewals = signal<LoanRenewalRecord[]>([]);
  readonly auditLogs = signal<AuditLogRecord[]>([]);

  // Inline Interest Payment Management state
  readonly interestMode = signal<'full' | 'partial' | 'custom'>('full');
  readonly intPaymentDate = signal(todayYmd());
  readonly accruedAsOfSelectedDate = signal<number | null>(null);
  readonly previewChargeableDays = signal<number | null>(null);
  readonly previewLoading = signal(false);
  readonly intAmountPaid = signal(0);
  readonly intPaymentMethod = signal<PaymentMethod>('cash');
  readonly intDiscount = signal(0);
  readonly intNotes = signal('');
  readonly intPaymentPhoto = signal<File | null>(null);
  readonly intTransactionProof = signal<File | null>(null);
  readonly submittingInterest = signal(false);
  private interestIdemKey = this.loanApi.generateIdempotencyKey();

  readonly effectiveInterestDue = computed(
    () => this.accruedAsOfSelectedDate() ?? this.loan()?.outstandingInterest ?? 0
  );

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (this.isBrowser && id) {
      this.loadLoan(id, false);
    }
  }

  loadLoan(id: string, silent = false): void {
    if (!silent) {
      this.loading.set(true);
    }
    this.errorMessage.set('');
    this.loanApi.getLoanDetail(id).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.loan.set(res.loan);
        this.customer.set(res.customer);
        this.dueEntries.set(res.dueEntries);
        this.transactions.set(res.transactions);
        this.renewals.set(res.renewals ?? []);
        this.auditLogs.set(res.auditLogs ?? []);
        if (res.loan && this.interestMode() === 'full' && this.accruedAsOfSelectedDate() === null) {
          this.intAmountPaid.set(Math.max(0, res.loan.outstandingInterest - this.intDiscount()));
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message || 'Failed to load loan details.');
      },
    });
  }

  onPaymentDateChange(nextDate: string): void {
    this.intPaymentDate.set(nextDate);
    const l = this.loan();
    if (!l || !nextDate?.trim()) return;

    this.previewLoading.set(true);
    this.loanApi
      .previewPayment(l.id, {
        paymentDate: nextDate.trim(),
        amountPaid: 0,
      })
      .subscribe({
        next: (res) => {
          this.previewLoading.set(false);
          const recalculated = res.preview.calculatedTotalInterestDue;
          this.accruedAsOfSelectedDate.set(recalculated);
          this.previewChargeableDays.set(res.preview.chargeableDays);
          if (this.interestMode() === 'full') {
            this.intAmountPaid.set(Math.max(0, recalculated - this.intDiscount()));
          }
        },
        error: () => {
          this.previewLoading.set(false);
        },
      });
  }

  onDiscountChange(discountVal: number): void {
    this.intDiscount.set(Math.max(0, discountVal));
    if (this.interestMode() === 'full') {
      this.intAmountPaid.set(Math.max(0, this.effectiveInterestDue() - this.intDiscount()));
    }
  }

  onInterestModeChange(mode: 'full' | 'partial' | 'custom'): void {
    this.interestMode.set(mode);
    const totalDue = this.effectiveInterestDue();
    if (mode === 'full') {
      this.intAmountPaid.set(Math.max(0, totalDue - this.intDiscount()));
    } else if (mode === 'partial') {
      this.intAmountPaid.set(Math.max(0, Math.round((totalDue / 2) * 100) / 100));
    }
  }

  collectInterestPayment(): void {
    const l = this.loan();
    if (!l) return;
    this.errorMessage.set('');
    this.actionMessage.set('');
    if (this.intAmountPaid() <= 0) {
      this.errorMessage.set('Interest payment amount must be greater than ₹0.');
      return;
    }
    if (this.intDiscount() > 0 && !this.intNotes().trim()) {
      this.errorMessage.set('Please enter an admin note / reason when applying a discount.');
      return;
    }

    this.submittingInterest.set(true);
    this.loanApi
      .markInterestPaid(
        l.id,
        {
          paymentDate: this.intPaymentDate(),
          amountPaid: this.intAmountPaid(),
          paymentMethod: this.intPaymentMethod(),
          discount: this.intDiscount() > 0 ? this.intDiscount() : undefined,
          adjustmentReason: this.intDiscount() > 0 ? this.intNotes().trim() : undefined,
          notes: this.intNotes().trim() || undefined,
          idempotencyKey: this.interestIdemKey,
        },
        {
          paymentPhoto: this.intPaymentPhoto(),
          transactionProof: this.intTransactionProof(),
        }
      )
      .subscribe({
        next: (res) => {
          this.submittingInterest.set(false);
          this.interestIdemKey = this.loanApi.generateIdempotencyKey();
          if (res.loan) {
            this.loan.set(res.loan);
          }
          // Reset form cleanly to Full Interest mode with remaining balance immediately
          this.accruedAsOfSelectedDate.set(null);
          this.previewChargeableDays.set(null);
          this.interestMode.set('full');
          this.intDiscount.set(0);
          this.intNotes.set('');
          this.intAmountPaid.set(Math.max(0, res.loan?.outstandingInterest ?? 0));
          this.intPaymentPhoto.set(null);
          this.intTransactionProof.set(null);
          this.uploadPair()?.reset();
          this.actionMessage.set(res.message);
          this.loadLoan(l.id, true);
        },
        error: (err) => {
          this.submittingInterest.set(false);
          this.errorMessage.set(err?.error?.message || 'Failed to record interest payment.');
        },
      });
  }

  openRenewLoan(): void {
    const l = this.loan();
    if (!l) return;
    this.dialog
      .open(RenewLoanDialog, {
        width: '680px',
        maxWidth: '95vw',
        data: { loan: { ...l, customerName: this.customer()?.name } },
      })
      .afterClosed()
      .subscribe((res) => {
        if (res?.loan) {
          this.loan.set(res.loan);
          this.accruedAsOfSelectedDate.set(null);
          this.interestMode.set('full');
          this.intAmountPaid.set(Math.max(0, res.loan.outstandingInterest));
          this.actionMessage.set(`Loan ${res.loan.loanCode} renewed until ${res.loan.expectedRecoveryDate}.`);
          this.loadLoan(l.id, true);
        }
      });
  }

  openCapitalizeInterest(): void {
    const l = this.loan();
    if (!l) return;
    this.dialog
      .open(CapitalizeInterestDialog, {
        width: '560px',
        maxWidth: '95vw',
        data: { loan: { ...l, customerName: this.customer()?.name } },
      })
      .afterClosed()
      .subscribe((res) => {
        if (res?.loan) {
          this.loan.set(res.loan);
          this.accruedAsOfSelectedDate.set(null);
          this.interestMode.set('full');
          this.intAmountPaid.set(Math.max(0, res.loan.outstandingInterest));
          this.actionMessage.set(`Unpaid interest capitalized onto ${res.loan.loanCode}.`);
          this.loadLoan(l.id, true);
        }
      });
  }

  openUpdateDueDate(): void {
    const l = this.loan();
    if (!l) return;
    this.dialog
      .open(UpdateDueDateDialog, {
        width: '520px',
        maxWidth: '95vw',
        data: { loan: { ...l, customerName: this.customer()?.name } },
      })
      .afterClosed()
      .subscribe((res) => {
        if (res?.loan) {
          this.loan.set(res.loan);
          this.actionMessage.set(`Due date updated for ${res.loan.loanCode}.`);
          this.loadLoan(l.id, true);
        }
      });
  }

  openAttachments(tx: TransactionRecord): void {
    this.dialog.open(AttachmentViewerDialog, {
      width: '680px',
      maxWidth: '95vw',
      data: { transaction: tx },
    });
  }

  dueInfo(loan: LoanRecord) {
    return computeDynamicDueStatus({
      status: loan.status,
      expectedDueDate: loan.expectedDueDate ?? loan.nextDueDate,
      outstandingInterest: loan.outstandingInterest,
      totalOutstanding: loan.totalOutstanding ?? loan.totalPayable,
    });
  }

  allocationLabel(mode?: string | null): string {
    return formatAllocationLabel(mode);
  }

  txTypeLabel(type?: string | null): string {
    return formatTransactionTypeLabel(type);
  }

  paymentMethodLabel(method?: string | null): string {
    return formatPaymentMethodLabel(method);
  }

  formatCurrency(val: number): string {
    return formatInr(val);
  }
}
