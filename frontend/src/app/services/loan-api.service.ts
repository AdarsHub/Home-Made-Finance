import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  AllocationMode,
  CollectionMode,
  CustomInterestRule,
  DueAlertLevel,
  DueStatusLabel,
  InterestMethod,
  PrincipalBasis,
  RiskLevel,
} from '../utils/loan-calculator.util';

export type PaymentMethod = 'cash' | 'upi' | 'bank_transfer' | 'cheque' | 'other';

export interface AttachmentUploadFiles {
  paymentPhoto?: File | null;
  transactionProof?: File | null;
}

export interface AttachmentRecord {
  id: string;
  loanId: string;
  loanCode: string;
  transactionId: string | null;
  customerId: string;
  category: 'payment_photo' | 'transaction_proof';
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  viewUrl: string;
  downloadUrl: string;
  uploadedByAdminName: string;
  uploadedByAdminEmail: string;
  createdAt: string;
}

export interface LoanRenewalRecord {
  id: string;
  loanId: string;
  loanCode: string;
  customerId: string;
  transactionId: string | null;
  originalLoanDate: string;
  previousDueDate: string | null;
  previousExpectedRecoveryDate: string | null;
  renewalDate: string;
  newExpectedRecoveryDate: string;
  newNextDueDate: string | null;
  previousInterestRuleLabel: string;
  newInterestRuleLabel: string;
  interestReceived: number;
  principalAdjustment: number;
  notes: string;
  adminName: string;
  adminEmail: string;
  createdAt: string;
}

export interface RiskSummary {
  riskLevel: RiskLevel;
  activeLoanCount: number;
  totalActiveOutstandingPrincipal: number;
  totalActiveOutstandingPrincipalPaise: number;
  threshold: number;
  excessAmount: number;
  bannerMessage: string | null;
}

export interface CustomerSummaryMetrics {
  totalLoans: number;
  activeLoansCount: number;
  overdueLoansCount: number;
  closedLoansCount: number;
  totalPrincipalBorrowed: number;
  totalOutstandingPrincipal: number;
  totalInterestOutstanding: number;
  totalPaid: number;
  totalCurrentPayable: number;
}

export interface CustomerRecord {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  alternatePhone?: string;
  email?: string;
  address: string;
  notes?: string;
  createdAt: string;
  summary: CustomerSummaryMetrics;
  risk: RiskSummary;
}

export interface LoanRecord {
  id: string;
  loanCode: string;
  customerId: string;
  customerName?: string;
  customerPhone?: string;
  customerCode?: string;
  customerRisk?: RiskSummary;
  purpose: string;
  principal: number;
  outstandingPrincipal: number;
  capitalizedInterest?: number;
  principalPaid: number;
  interestPaid: number;
  outstandingInterest: number;
  totalPayable: number;
  totalOutstanding?: number;
  dailyInterest: number;
  monthlyInterest: number;
  periodInterest?: number;
  chargeableDays: number;
  startDate: string;
  expectedRecoveryDate: string | null;
  lastInterestCalcDate: string;
  interestPaidThroughDate?: string | null;
  lastPaymentDate: string | null;
  nextDueDate: string | null;
  expectedDueDate?: string | null;
  daysRemaining?: number | null;
  dueAlertLevel?: DueAlertLevel;
  dueStatusLabel?: DueStatusLabel;
  status: 'active' | 'overdue' | 'closed';
  interestRuleLabel: string;
  interestConfig: {
    method: InterestMethod;
    ratePercent: number;
    periodDays: number;
    periodAmount: number;
    customRule: CustomInterestRule | null;
    customAmount: number;
    principalBasis: PrincipalBasis;
    allowCapitalizationCompound?: boolean;
  };
  repaymentConfig: {
    collectionMode: CollectionMode;
    interestMandatory: boolean;
    allowPrincipalInstallments: boolean;
    defaultAllocation: AllocationMode;
    renewalAllowed?: boolean;
  };
  renewalAllowed?: boolean;
  notes: string;
  createdAt: string;
}

export interface DueEntryRecord {
  id: string;
  loanId?: string;
  loanCode?: string;
  sequenceNumber: number;
  dueDate: string;
  expectedInterest: number;
  paidInterest: number;
  status: 'pending' | 'partial' | 'paid' | 'waived' | 'overdue';
}

export interface TransactionRecord {
  id: string;
  receiptNumber: string;
  loanId: string;
  loanCode: string;
  customerId: string;
  customerName?: string;
  customerPhone?: string;
  type: 'disbursement' | 'repayment' | 'adjustment' | 'capitalization' | 'renewal';
  paymentDate: string;
  paymentMethod?: PaymentMethod;
  calculatedInterest: number;
  adjustedInterest: number;
  discount: number;
  additionalCharge: number;
  roundingDelta: number;
  finalInterestPayable: number;
  amountPaid: number;
  allocationMode: AllocationMode;
  interestAllocated: number;
  principalAllocated: number;
  previousPrincipal?: number;
  interestCapitalized?: number;
  newTotalOutstanding?: number;
  outstandingPrincipalAfter: number;
  outstandingInterestAfter: number;
  adjustmentReason: string;
  paymentPhoto?: AttachmentRecord | null;
  transactionProof?: AttachmentRecord | null;
  adminId?: string | null;
  adminName: string;
  adminEmail: string;
  notes: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  loanId: string;
  loanCode: string;
  customerId: string;
  action:
    | 'due_date_updated'
    | 'interest_marked_paid'
    | 'interest_capitalized'
    | 'payment_recorded'
    | 'loan_renewed';
  previousValue: string;
  newValue: string;
  reason: string;
  adminName: string;
  adminEmail: string;
  createdAt: string;
}

export interface DashboardSummaryResponse {
  businessDate: string;
  summary: {
    totalCustomers: number;
    totalLoans: number;
    activeLoansCount: number;
    overdueLoansCount: number;
    closedLoansCount: number;
    totalPrincipalLent: number;
    interestCollected: number;
    totalOutstanding: number;
    dueThisMonthAmount: number;
    dueThisMonthCount: number;
  };
  chartActivity: Array<{
    label: string;
    principal: number;
    interest: number;
  }>;
  highRiskCustomers: Array<{
    id: string;
    name: string;
    phone: string;
    customerCode: string;
    risk: RiskSummary;
  }>;
  recentLoans: LoanRecord[];
  upcomingReminders: LoanRecord[];
}

export interface CustomerDashboardResponse {
  customer: {
    id: string;
    customerCode: string;
    name: string;
    phone: string;
    alternatePhone: string;
    email: string;
    address: string;
    notes: string;
    createdAt: string;
  };
  summary: CustomerSummaryMetrics;
  risk: RiskSummary;
  loans: LoanRecord[];
  dueEntries: DueEntryRecord[];
  transactions: TransactionRecord[];
  renewals?: LoanRenewalRecord[];
  auditLogs?: AuditLogRecord[];
}

export interface PaymentPreviewResponse {
  preview: {
    paymentDate: string;
    chargeableDays: number;
    calculatedNewInterest: number;
    previousSnapshotInterest: number;
    calculatedTotalInterestDue: number;
    adjustedInterest: number;
    discount: number;
    additionalCharge: number;
    roundingDelta: number;
    finalInterestDue: number;
    outstandingPrincipalBefore: number;
    totalPayableBeforePayment: number;
    amountPaid: number;
    allocationMode: AllocationMode;
    interestAllocated: number;
    principalAllocated: number;
    outstandingPrincipalAfter: number;
    outstandingInterestAfter: number;
    totalOutstandingAfter: number;
    nextStatus: 'active' | 'overdue' | 'closed';
    nextDueDate: string | null;
    hasAdminAdjustment: boolean;
  };
}

@Injectable({ providedIn: 'root' })
export class LoanApiService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = 'http://localhost:3000/api';

  generateIdempotencyKey(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  private buildBody(payload: Record<string, any>, files?: AttachmentUploadFiles): any {
    if (files?.paymentPhoto || files?.transactionProof) {
      const formData = new FormData();
      formData.append('payload', JSON.stringify(payload));
      if (files.paymentPhoto) {
        formData.append('paymentPhoto', files.paymentPhoto, files.paymentPhoto.name);
      }
      if (files.transactionProof) {
        formData.append(
          'transactionProof',
          files.transactionProof,
          files.transactionProof.name
        );
      }
      return formData;
    }
    return payload;
  }

  getDashboardSummary(): Observable<DashboardSummaryResponse> {
    return this.http.get<DashboardSummaryResponse>(`${this.apiBase}/dashboard/summary`);
  }

  getCustomers(): Observable<{ count: number; customers: CustomerRecord[] }> {
    return this.http.get<{ count: number; customers: CustomerRecord[] }>(
      `${this.apiBase}/customers`
    );
  }

  createCustomer(payload: {
    name: string;
    phone: string;
    alternatePhone?: string;
    email?: string;
    address: string;
    notes?: string;
  }): Observable<{ message: string; customer: CustomerRecord }> {
    return this.http.post<{ message: string; customer: CustomerRecord }>(
      `${this.apiBase}/customers`,
      payload
    );
  }

  getCustomerDashboard(customerId: string): Observable<CustomerDashboardResponse> {
    return this.http.get<CustomerDashboardResponse>(`${this.apiBase}/customers/${customerId}`);
  }

  deleteCustomer(
    customerId: string
  ): Observable<{ message: string; deletedCustomerId: string }> {
    return this.http.delete<{ message: string; deletedCustomerId: string }>(
      `${this.apiBase}/customers/${customerId}`
    );
  }

  getLoans(filters?: {
    customerId?: string;
    status?: string;
    search?: string;
  }): Observable<{ count: number; loans: LoanRecord[] }> {
    let params = new HttpParams();
    if (filters?.customerId) params = params.set('customerId', filters.customerId);
    if (filters?.status) params = params.set('status', filters.status);
    if (filters?.search) params = params.set('search', filters.search);
    return this.http.get<{ count: number; loans: LoanRecord[] }>(`${this.apiBase}/loans`, {
      params,
    });
  }

  createLoan(
    payload: {
      customerId: string;
      purpose?: string;
      principal: number;
      startDate: string;
      expectedRecoveryDate?: string | null;
      paymentMethod?: PaymentMethod;
      notes?: string;
      interestConfig: {
        method: InterestMethod;
        ratePercent?: number;
        periodDays?: number;
        periodAmount?: number;
        customRule?: CustomInterestRule | null;
        customAmount?: number;
        principalBasis: PrincipalBasis;
        allowCapitalizationCompound?: boolean;
      };
      repaymentConfig: {
        collectionMode: CollectionMode;
        interestMandatory: boolean;
        allowPrincipalInstallments: boolean;
        defaultAllocation: AllocationMode;
        renewalAllowed?: boolean;
      };
    },
    files?: AttachmentUploadFiles
  ): Observable<{
    message: string;
    loan: LoanRecord;
    transaction?: TransactionRecord;
    dueEntriesCount: number;
    risk: RiskSummary;
  }> {
    return this.http.post<{
      message: string;
      loan: LoanRecord;
      transaction?: TransactionRecord;
      dueEntriesCount: number;
      risk: RiskSummary;
    }>(`${this.apiBase}/loans`, this.buildBody(payload, files));
  }

  getLoanDetail(loanId: string): Observable<{
    loan: LoanRecord;
    customer: { id: string; customerCode: string; name: string; phone: string; address: string } | null;
    risk: RiskSummary;
    dueEntries: DueEntryRecord[];
    transactions: TransactionRecord[];
    renewals?: LoanRenewalRecord[];
    attachments?: AttachmentRecord[];
    auditLogs?: AuditLogRecord[];
  }> {
    return this.http.get<{
      loan: LoanRecord;
      customer: { id: string; customerCode: string; name: string; phone: string; address: string } | null;
      risk: RiskSummary;
      dueEntries: DueEntryRecord[];
      transactions: TransactionRecord[];
      renewals?: LoanRenewalRecord[];
      attachments?: AttachmentRecord[];
      auditLogs?: AuditLogRecord[];
    }>(`${this.apiBase}/loans/${loanId}`);
  }

  updateLoanDueDate(
    loanId: string,
    payload: {
      nextDueDate?: string;
      expectedRecoveryDate?: string;
      reason: string;
    }
  ): Observable<{
    message: string;
    loan: LoanRecord;
    auditLog: AuditLogRecord;
  }> {
    return this.http.patch<{
      message: string;
      loan: LoanRecord;
      auditLog: AuditLogRecord;
    }>(`${this.apiBase}/loans/${loanId}/due-date`, payload);
  }

  markInterestPaid(
    loanId: string,
    payload: {
      paymentDate: string;
      amountPaid?: number;
      paymentMethod?: PaymentMethod;
      adjustedInterest?: number | '';
      discount?: number | '';
      additionalCharge?: number | '';
      roundingDelta?: number | '';
      adjustmentReason?: string;
      notes?: string;
      idempotencyKey?: string;
    },
    files?: AttachmentUploadFiles
  ): Observable<{
    message: string;
    duplicatePrevented?: boolean;
    loan: LoanRecord;
    transaction: TransactionRecord;
  }> {
    const body = {
      ...payload,
      idempotencyKey: payload.idempotencyKey ?? this.generateIdempotencyKey(),
    };
    return this.http.post<{
      message: string;
      duplicatePrevented?: boolean;
      loan: LoanRecord;
      transaction: TransactionRecord;
    }>(`${this.apiBase}/loans/${loanId}/interest/mark-paid`, this.buildBody(body, files));
  }

  capitalizeInterest(
    loanId: string,
    payload: {
      asOfDate: string;
      interestAmount?: number;
      reason: string;
      notes?: string;
      idempotencyKey?: string;
    },
    files?: AttachmentUploadFiles
  ): Observable<{
    message: string;
    duplicatePrevented?: boolean;
    loan: LoanRecord;
    transaction: TransactionRecord;
  }> {
    const body = {
      ...payload,
      idempotencyKey: payload.idempotencyKey ?? this.generateIdempotencyKey(),
    };
    return this.http.post<{
      message: string;
      duplicatePrevented?: boolean;
      loan: LoanRecord;
      transaction: TransactionRecord;
    }>(`${this.apiBase}/loans/${loanId}/interest/capitalize`, this.buildBody(body, files));
  }

  renewLoan(
    loanId: string,
    payload: {
      renewalDate: string;
      newExpectedRecoveryDate: string;
      interestPaid?: number;
      principalAdjustment?: number;
      discount?: number;
      adjustmentReason?: string;
      paymentMethod?: PaymentMethod;
      notes?: string;
      idempotencyKey?: string;
      newInterestConfig: {
        method: InterestMethod;
        ratePercent?: number;
        periodDays?: number;
        periodAmount?: number;
        customRule?: CustomInterestRule | null;
        customAmount?: number;
        principalBasis: PrincipalBasis;
        allowCapitalizationCompound?: boolean;
      };
    },
    files?: AttachmentUploadFiles
  ): Observable<{
    message: string;
    duplicatePrevented?: boolean;
    loan: LoanRecord;
    transaction: TransactionRecord;
    renewal: LoanRenewalRecord;
  }> {
    const body = {
      ...payload,
      idempotencyKey: payload.idempotencyKey ?? this.generateIdempotencyKey(),
    };
    return this.http.post<{
      message: string;
      duplicatePrevented?: boolean;
      loan: LoanRecord;
      transaction: TransactionRecord;
      renewal: LoanRenewalRecord;
    }>(`${this.apiBase}/loans/${loanId}/renew`, this.buildBody(body, files));
  }

  fetchAttachmentBlob(attachmentId: string): Observable<Blob> {
    return this.http.get(`${this.apiBase}/attachments/${attachmentId}`, {
      responseType: 'blob',
    });
  }

  downloadAttachmentBlob(attachmentId: string): Observable<Blob> {
    return this.http.get(`${this.apiBase}/attachments/${attachmentId}/download`, {
      responseType: 'blob',
    });
  }

  uploadTransactionAttachments(
    transactionId: string,
    files: AttachmentUploadFiles
  ): Observable<{
    message: string;
    transaction: TransactionRecord;
    attachments: AttachmentRecord[];
  }> {
    const formData = new FormData();
    if (files.paymentPhoto) {
      formData.append('paymentPhoto', files.paymentPhoto, files.paymentPhoto.name);
    }
    if (files.transactionProof) {
      formData.append('transactionProof', files.transactionProof, files.transactionProof.name);
    }
    return this.http.post<{
      message: string;
      transaction: TransactionRecord;
      attachments: AttachmentRecord[];
    }>(`${this.apiBase}/attachments/transactions/${transactionId}`, formData);
  }

  previewPayment(
    loanId: string,
    payload: {
      paymentDate: string;
      amountPaid: number;
      allocationMode?: AllocationMode;
      customInterestAllocated?: number;
      customPrincipalAllocated?: number;
      adjustedInterest?: number | '';
      discount?: number | '';
      additionalCharge?: number | '';
      roundingDelta?: number | '';
      adjustmentReason?: string;
    }
  ): Observable<PaymentPreviewResponse> {
    return this.http.post<PaymentPreviewResponse>(
      `${this.apiBase}/loans/${loanId}/payments/preview`,
      payload
    );
  }

  collectPayment(
    loanId: string,
    payload: {
      paymentDate: string;
      amountPaid: number;
      paymentMethod?: PaymentMethod;
      allocationMode: AllocationMode;
      customInterestAllocated?: number;
      customPrincipalAllocated?: number;
      adjustedInterest?: number | '';
      discount?: number | '';
      additionalCharge?: number | '';
      roundingDelta?: number | '';
      adjustmentReason?: string;
      notes?: string;
      idempotencyKey?: string;
    },
    files?: AttachmentUploadFiles
  ): Observable<{
    message: string;
    loan: LoanRecord;
    transaction: TransactionRecord;
    risk: RiskSummary;
  }> {
    const body = {
      ...payload,
      idempotencyKey: payload.idempotencyKey ?? this.generateIdempotencyKey(),
    };
    return this.http.post<{
      message: string;
      loan: LoanRecord;
      transaction: TransactionRecord;
      risk: RiskSummary;
    }>(`${this.apiBase}/loans/${loanId}/payments`, this.buildBody(body, files));
  }

  getTransactions(filters?: {
    customerId?: string;
    loanId?: string;
    type?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
  }): Observable<{ count: number; transactions: TransactionRecord[] }> {
    let params = new HttpParams();
    if (filters?.customerId) params = params.set('customerId', filters.customerId);
    if (filters?.loanId) params = params.set('loanId', filters.loanId);
    if (filters?.type) params = params.set('type', filters.type);
    if (filters?.fromDate) params = params.set('fromDate', filters.fromDate);
    if (filters?.toDate) params = params.set('toDate', filters.toDate);
    if (filters?.search) params = params.set('search', filters.search);
    return this.http.get<{ count: number; transactions: TransactionRecord[] }>(
      `${this.apiBase}/transactions`,
      { params }
    );
  }
}
