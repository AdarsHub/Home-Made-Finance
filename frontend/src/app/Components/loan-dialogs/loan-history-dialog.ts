import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTabsModule } from '@angular/material/tabs';
import { RouterLink } from '@angular/router';
import {
  AuditLogRecord,
  DueEntryRecord,
  LoanApiService,
  LoanRecord,
  LoanRenewalRecord,
  TransactionRecord,
} from '../../services/loan-api.service';
import { dueAlertRowClass, formatInr } from '../../utils/loan-calculator.util';
import { AttachmentViewerDialog } from './attachment-viewer-dialog';

export interface LoanHistoryDialogData {
  loanId: string;
  initialTab?: 'details' | 'transactions' | 'renewals' | 'audit';
}

@Component({
  selector: 'app-loan-history-dialog',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    MatDialogModule,
    MatTabsModule,
    MatButtonModule,
    MatProgressSpinnerModule,
  ],
  template: `
    <h2 mat-dialog-title>
      Loan Details & History
      @if (loan(); as l) {
        — {{ l.loanCode }}
      }
    </h2>
    <mat-dialog-content class="lm-dialog-content" style="min-width: min(820px, 92vw)">
      @if (loading()) {
        <div class="lm-state-card">
          <mat-spinner diameter="32"></mat-spinner>
          <p>Loading loan ledger, renewals, and attachments...</p>
        </div>
      } @else if (errorMsg()) {
        <div class="lm-alert error">{{ errorMsg() }}</div>
      } @else if (loan(); as l) {
        <mat-tab-group [selectedIndex]="selectedTabIndex()">
          <mat-tab label="Loan Details">
            <div style="padding-top: 14px; display: grid; gap: 12px">
              <div class="lm-dialog-summary">
                <div class="row">
                  <span>Customer</span>
                  <strong>{{ customerName() }} ({{ customerPhone() || '—' }})</strong>
                </div>
                <div class="row">
                  <span>Principal Borrowed</span>
                  <strong>{{ formatMoney(l.principal) }}</strong>
                </div>
                <div class="row">
                  <span>Outstanding Principal</span>
                  <strong>{{ formatMoney(l.outstandingPrincipal) }}</strong>
                </div>
                <div class="row">
                  <span>Capitalized Unpaid Interest</span>
                  <strong>{{ formatMoney(l.capitalizedInterest || 0) }}</strong>
                </div>
                <div class="row">
                  <span>Accrued / Outstanding Interest</span>
                  <strong>{{ formatMoney(l.outstandingInterest) }}</strong>
                </div>
                <div class="row">
                  <span>Total Outstanding Payable</span>
                  <strong>{{ formatMoney(l.totalOutstanding ?? l.totalPayable) }}</strong>
                </div>
                <div class="row">
                  <span>Interest Configuration</span>
                  <strong>{{ l.interestRuleLabel }}</strong>
                </div>
                <div class="row">
                  <span>Renewal Allowed</span>
                  <strong>{{ l.renewalAllowed !== false ? 'Yes' : 'Disabled' }}</strong>
                </div>
                <div class="row">
                  <span>Expected Interest Date / Recovery</span>
                  <strong>
                    {{ l.expectedDueDate || l.nextDueDate || '—' }} /
                    {{ l.expectedRecoveryDate || 'Open-ended' }}
                  </strong>
                </div>
                <div class="row">
                  <span>Dynamic Payment Status</span>
                  <span class="due-pill" [class]="rowClass(l)">
                    {{ l.dueStatusLabel || l.status }}
                    @if (l.daysRemaining !== null && l.daysRemaining !== undefined) {
                      ({{ l.daysRemaining }}d)
                    }
                  </span>
                </div>
              </div>

              @if (dueEntries().length > 0) {
                <div>
                  <h4 style="margin: 6px 0">Scheduled Due Entries</h4>
                  <div class="lm-table-scroll">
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
                            <td>{{ formatMoney(d.expectedInterest) }}</td>
                            <td>{{ formatMoney(d.paidInterest) }}</td>
                            <td>{{ d.status }}</td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </div>
              }
            </div>
          </mat-tab>

          <mat-tab [label]="'Transactions (' + transactions().length + ')'">
            <div style="padding-top: 14px">
              @if (transactions().length === 0) {
                <div class="lm-state-card">No transactions recorded for this loan yet.</div>
              } @else {
                <div class="lm-table-scroll">
                  <table class="lm-table">
                    <thead>
                      <tr>
                        <th>Date / Created</th>
                        <th>Receipt / ID</th>
                        <th>Type / Method</th>
                        <th>Amount</th>
                        <th>Notes / Admin</th>
                        <th>Attachments</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (t of transactions(); track t.id) {
                        <tr>
                          <td>
                            <div>{{ t.paymentDate }}</div>
                            <small class="muted">{{ t.createdAt | date: 'short' }}</small>
                          </td>
                          <td>
                            <strong>{{ t.receiptNumber }}</strong>
                            <div class="muted">{{ t.id }}</div>
                          </td>
                          <td>
                            <div>{{ t.type }}</div>
                            <small class="muted">{{ t.paymentMethod || 'cash' }}</small>
                          </td>
                          <td>
                            {{
                              t.type === 'capitalization'
                                ? '₹0 (Cap +' + formatMoney(t.interestCapitalized || 0) + ')'
                                : formatMoney(t.amountPaid)
                            }}
                          </td>
                          <td>
                            <div>{{ t.adjustmentReason || t.notes || '—' }}</div>
                            <small class="muted">{{ t.adminName }} ({{ t.adminId || t.adminEmail }})</small>
                          </td>
                          <td>
                            @if (t.paymentPhoto || t.transactionProof) {
                              <button mat-stroked-button type="button" (click)="openAttachments(t)">
                                View Attachments
                              </button>
                            } @else {
                              <span class="muted">None</span>
                            }
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </div>
          </mat-tab>

          <mat-tab [label]="'Renewals (' + renewals().length + ')'">
            <div style="padding-top: 14px">
              @if (renewals().length === 0) {
                <div class="lm-state-card">No loan renewals recorded yet.</div>
              } @else {
                <div class="lm-table-scroll">
                  <table class="lm-table">
                    <thead>
                      <tr>
                        <th>Renewal Date</th>
                        <th>Previous Due / Return</th>
                        <th>New Return Date</th>
                        <th>Rule Change</th>
                        <th>Interest Received</th>
                        <th>Admin</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (r of renewals(); track r.id) {
                        <tr>
                          <td>{{ r.renewalDate }}</td>
                          <td>{{ r.previousDueDate || '—' }} / {{ r.previousExpectedRecoveryDate || '—' }}</td>
                          <td>{{ r.newExpectedRecoveryDate }}</td>
                          <td>{{ r.previousInterestRuleLabel }} → {{ r.newInterestRuleLabel }}</td>
                          <td>{{ formatMoney(r.interestReceived) }}</td>
                          <td>{{ r.adminName }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </div>
          </mat-tab>

          <mat-tab [label]="'Audit Log (' + auditLogs().length + ')'">
            <div style="padding-top: 14px">
              @if (auditLogs().length === 0) {
                <div class="lm-state-card">No audit modifications logged yet.</div>
              } @else {
                <div class="lm-table-scroll">
                  <table class="lm-table">
                    <thead>
                      <tr>
                        <th>When</th>
                        <th>Action</th>
                        <th>Previous → New</th>
                        <th>Reason</th>
                        <th>Admin</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (log of auditLogs(); track log.id) {
                        <tr>
                          <td>{{ log.createdAt | date: 'medium' }}</td>
                          <td>{{ log.action }}</td>
                          <td>{{ log.previousValue }} → {{ log.newValue }}</td>
                          <td>{{ log.reason }}</td>
                          <td>{{ log.adminName }} ({{ log.adminEmail }})</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </div>
          </mat-tab>
        </mat-tab-group>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (loan(); as l) {
        <a
          mat-stroked-button
          color="primary"
          [routerLink]="['/loans', l.id]"
          (click)="dialogRef.close()"
        >
          Open Full Loan Page
        </a>
        @if (l.status !== 'closed') {
          <a
            mat-stroked-button
            [routerLink]="['/collect-payment', l.id]"
            (click)="dialogRef.close()"
          >
            Payment Collector
          </a>
        }
      }
      <button mat-flat-button type="button" (click)="dialogRef.close()">Close</button>
    </mat-dialog-actions>
  `,
})
export class LoanHistoryDialog implements OnInit {
  readonly data = inject<LoanHistoryDialogData>(MAT_DIALOG_DATA);
  readonly dialogRef = inject(MatDialogRef<LoanHistoryDialog>);
  private readonly loanApi = inject(LoanApiService);
  private readonly dialog = inject(MatDialog);

  readonly loading = signal(true);
  readonly errorMsg = signal('');
  readonly loan = signal<LoanRecord | null>(null);
  readonly customerName = signal('Customer');
  readonly customerPhone = signal('');
  readonly dueEntries = signal<DueEntryRecord[]>([]);
  readonly transactions = signal<TransactionRecord[]>([]);
  readonly renewals = signal<LoanRenewalRecord[]>([]);
  readonly auditLogs = signal<AuditLogRecord[]>([]);

  selectedTabIndex(): number {
    if (this.data.initialTab === 'transactions') return 1;
    if (this.data.initialTab === 'renewals') return 2;
    if (this.data.initialTab === 'audit') return 3;
    return 0;
  }

  ngOnInit(): void {
    this.loanApi.getLoanDetail(this.data.loanId).subscribe({
      next: (res) => {
        this.loan.set(res.loan);
        this.customerName.set(res.customer?.name ?? 'Customer');
        this.customerPhone.set(res.customer?.phone ?? '');
        this.dueEntries.set(res.dueEntries);
        this.transactions.set(res.transactions);
        this.renewals.set(res.renewals ?? []);
        this.auditLogs.set(res.auditLogs ?? []);
        this.loading.set(false);
      },
      error: (err) => {
        this.errorMsg.set(err?.error?.message || 'Failed to load loan history.');
        this.loading.set(false);
      },
    });
  }

  openAttachments(tx: TransactionRecord): void {
    this.dialog.open(AttachmentViewerDialog, {
      width: '680px',
      maxWidth: '95vw',
      data: { transaction: tx },
    });
  }

  formatMoney(val: number): string {
    return formatInr(val);
  }

  rowClass(loan: LoanRecord): string {
    return dueAlertRowClass(loan.dueAlertLevel);
  }
}
