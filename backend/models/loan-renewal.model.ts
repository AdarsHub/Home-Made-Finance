import mongoose, { Document, Schema } from 'mongoose';
import { LoanInterestConfig } from './loan.model';

export interface ILoanRenewal extends Document {
  loanId: mongoose.Types.ObjectId;
  loanCode: string;
  customerId: mongoose.Types.ObjectId;
  transactionId?: mongoose.Types.ObjectId;
  originalLoanDate: string;
  previousDueDate: string | null;
  previousExpectedRecoveryDate: string | null;
  renewalDate: string;
  newExpectedRecoveryDate: string;
  newNextDueDate: string | null;
  previousInterestConfig: LoanInterestConfig;
  newInterestConfig: LoanInterestConfig;
  interestReceivedPaise: number;
  principalAdjustmentPaise: number;
  notes: string;
  adminId?: mongoose.Types.ObjectId;
  adminName: string;
  adminEmail: string;
  createdAt: Date;
  updatedAt: Date;
}

const renewalInterestConfigSchema = new Schema<LoanInterestConfig>(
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

const loanRenewalSchema = new Schema<ILoanRenewal>(
  {
    loanId: { type: Schema.Types.ObjectId, ref: 'Loan', required: true, index: true },
    loanCode: { type: String, required: true, trim: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    transactionId: { type: Schema.Types.ObjectId, ref: 'Transaction' },
    originalLoanDate: { type: String, required: true },
    previousDueDate: { type: String, default: null },
    previousExpectedRecoveryDate: { type: String, default: null },
    renewalDate: { type: String, required: true, index: true },
    newExpectedRecoveryDate: { type: String, required: true },
    newNextDueDate: { type: String, default: null },
    previousInterestConfig: { type: renewalInterestConfigSchema, required: true },
    newInterestConfig: { type: renewalInterestConfigSchema, required: true },
    interestReceivedPaise: { type: Number, default: 0, min: 0 },
    principalAdjustmentPaise: { type: Number, default: 0, min: 0 },
    notes: { type: String, default: '', trim: true },
    adminId: { type: Schema.Types.ObjectId, ref: 'Admin' },
    adminName: { type: String, default: 'Admin', trim: true },
    adminEmail: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);

export const LoanRenewal = mongoose.model<ILoanRenewal>('LoanRenewal', loanRenewalSchema);
