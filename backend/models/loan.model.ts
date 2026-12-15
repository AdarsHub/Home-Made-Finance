import mongoose, { Document, Schema } from 'mongoose';

export type InterestMethod = 'monthly' | 'daily_period' | 'custom' | 'interest_free';
export type CustomInterestRule =
  | 'fixed_per_days'
  | 'fixed_per_month'
  | 'per_day'
  | 'one_time_fixed';
export type PrincipalBasis = 'original_principal' | 'outstanding_principal';
export type CollectionMode =
  | 'mandatory_monthly'
  | 'mandatory_periodic'
  | 'optional_accumulating'
  | 'lump_sum_at_recovery'
  | 'partial_anytime'
  | 'open_ended';
export type AllocationMode = 'interest_first' | 'principal_first' | 'custom';
export type LoanStatus = 'active' | 'overdue' | 'closed';

export interface LoanInterestConfig {
  method: InterestMethod;
  ratePercent: number;
  periodDays: number;
  periodAmountPaise: number;
  customRule: CustomInterestRule | null;
  customAmountPaise: number;
  principalBasis: PrincipalBasis;
  allowCapitalizationCompound?: boolean;
}

export interface LoanRepaymentConfig {
  collectionMode: CollectionMode;
  interestMandatory: boolean;
  allowPrincipalInstallments: boolean;
  defaultAllocation: AllocationMode;
  renewalAllowed?: boolean;
}

export interface ILoan extends Document {
  loanCode: string;
  customerId: mongoose.Types.ObjectId;
  purpose: string;
  principalPaise: number;
  outstandingPrincipalPaise: number;
  principalPaidPaise: number;
  interestPaidPaise: number;
  capitalizedInterestPaise: number;
  accruedInterestSnapshotPaise: number;
  totalDiscountPaise: number;
  totalAdditionalChargePaise: number;
  startDate: string;
  expectedRecoveryDate: string | null;
  lastInterestCalcDate: string;
  interestPaidThroughDate?: string | null;
  lastPaymentDate: string | null;
  nextDueDate: string | null;
  status: LoanStatus;
  interestConfig: LoanInterestConfig;
  repaymentConfig: LoanRepaymentConfig;
  notes?: string;
  createdByAdminId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const interestConfigSchema = new Schema<LoanInterestConfig>(
  {
    method: {
      type: String,
      enum: ['monthly', 'daily_period', 'custom', 'interest_free'],
      required: true,
    },
    ratePercent: { type: Number, default: 0, min: 0 },
    periodDays: { type: Number, default: 1, min: 1 },
    periodAmountPaise: { type: Number, default: 0, min: 0 },
    customRule: {
      type: String,
      enum: ['fixed_per_days', 'fixed_per_month', 'per_day', 'one_time_fixed', null],
      default: null,
    },
    customAmountPaise: { type: Number, default: 0, min: 0 },
    principalBasis: {
      type: String,
      enum: ['original_principal', 'outstanding_principal'],
      default: 'original_principal',
    },
    allowCapitalizationCompound: { type: Boolean, default: false },
  },
  { _id: false }
);

const repaymentConfigSchema = new Schema<LoanRepaymentConfig>(
  {
    collectionMode: {
      type: String,
      enum: [
        'mandatory_monthly',
        'mandatory_periodic',
        'optional_accumulating',
        'lump_sum_at_recovery',
        'partial_anytime',
        'open_ended',
      ],
      default: 'partial_anytime',
    },
    interestMandatory: { type: Boolean, default: false },
    allowPrincipalInstallments: { type: Boolean, default: true },
    defaultAllocation: {
      type: String,
      enum: ['interest_first', 'principal_first', 'custom'],
      default: 'interest_first',
    },
    renewalAllowed: { type: Boolean, default: true },
  },
  { _id: false }
);

const loanSchema = new Schema<ILoan>(
  {
    loanCode: { type: String, required: true, unique: true, trim: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    purpose: { type: String, default: 'Personal loan', trim: true },
    principalPaise: { type: Number, required: true, min: 1 },
    outstandingPrincipalPaise: { type: Number, required: true, min: 0 },
    principalPaidPaise: { type: Number, default: 0, min: 0 },
    interestPaidPaise: { type: Number, default: 0, min: 0 },
    capitalizedInterestPaise: { type: Number, default: 0, min: 0 },
    accruedInterestSnapshotPaise: { type: Number, default: 0, min: 0 },
    totalDiscountPaise: { type: Number, default: 0, min: 0 },
    totalAdditionalChargePaise: { type: Number, default: 0, min: 0 },
    startDate: { type: String, required: true },
    expectedRecoveryDate: { type: String, default: null },
    lastInterestCalcDate: { type: String, required: true },
    interestPaidThroughDate: { type: String, default: null },
    lastPaymentDate: { type: String, default: null },
    nextDueDate: { type: String, default: null },
    status: { type: String, enum: ['active', 'overdue', 'closed'], default: 'active', index: true },
    interestConfig: { type: interestConfigSchema, required: true },
    repaymentConfig: { type: repaymentConfigSchema, required: true },
    notes: { type: String, trim: true },
    createdByAdminId: { type: Schema.Types.ObjectId, ref: 'Admin' },
  },
  { timestamps: true }
);

export const Loan = mongoose.model<ILoan>('Loan', loanSchema);
