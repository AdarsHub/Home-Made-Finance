import mongoose, { Document, Schema } from 'mongoose';
import { AllocationMode } from './loan.model';

export type TransactionType =
  | 'disbursement'
  | 'repayment'
  | 'adjustment'
  | 'capitalization'
  | 'renewal';

export type PaymentMethod = 'cash' | 'upi' | 'bank_transfer' | 'cheque' | 'other';

export interface ITransaction extends Document {
  receiptNumber: string;
  idempotencyKey?: string;
  loanId: mongoose.Types.ObjectId;
  loanCode: string;
  customerId: mongoose.Types.ObjectId;
  type: TransactionType;
  paymentDate: string;
  calculatedInterestPaise: number;
  adjustedInterestPaise: number;
  discountPaise: number;
  additionalChargePaise: number;
  roundingDeltaPaise: number;
  finalInterestPayablePaise: number;
  amountPaidPaise: number;
  paymentMethod?: PaymentMethod;
  allocationMode: AllocationMode;
  interestAllocatedPaise: number;
  principalAllocatedPaise: number;
  previousPrincipalPaise?: number;
  interestCapitalizedPaise?: number;
  newTotalOutstandingPaise?: number;
  outstandingPrincipalAfterPaise: number;
  outstandingInterestAfterPaise: number;
  adjustmentReason?: string;
  paymentPhotoAttachmentId?: mongoose.Types.ObjectId;
  transactionProofAttachmentId?: mongoose.Types.ObjectId;
  adminId?: mongoose.Types.ObjectId;
  adminName: string;
  adminEmail: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const transactionSchema = new Schema<ITransaction>(
  {
    receiptNumber: { type: String, required: true, unique: true, trim: true },
    idempotencyKey: { type: String, unique: true, sparse: true, trim: true },
    loanId: { type: Schema.Types.ObjectId, ref: 'Loan', required: true, index: true },
    loanCode: { type: String, required: true, trim: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    type: {
      type: String,
      enum: ['disbursement', 'repayment', 'adjustment', 'capitalization', 'renewal'],
      required: true,
    },
    paymentDate: { type: String, required: true, index: true },
    calculatedInterestPaise: { type: Number, default: 0, min: 0 },
    adjustedInterestPaise: { type: Number, default: 0, min: 0 },
    discountPaise: { type: Number, default: 0, min: 0 },
    additionalChargePaise: { type: Number, default: 0, min: 0 },
    roundingDeltaPaise: { type: Number, default: 0 },
    finalInterestPayablePaise: { type: Number, default: 0, min: 0 },
    amountPaidPaise: { type: Number, required: true, min: 0 },
    paymentMethod: {
      type: String,
      enum: ['cash', 'upi', 'bank_transfer', 'cheque', 'other'],
      default: 'cash',
    },
    allocationMode: {
      type: String,
      enum: ['interest_first', 'principal_first', 'custom'],
      default: 'interest_first',
    },
    interestAllocatedPaise: { type: Number, default: 0, min: 0 },
    principalAllocatedPaise: { type: Number, default: 0, min: 0 },
    previousPrincipalPaise: { type: Number, min: 0 },
    interestCapitalizedPaise: { type: Number, min: 0 },
    newTotalOutstandingPaise: { type: Number, min: 0 },
    outstandingPrincipalAfterPaise: { type: Number, required: true, min: 0 },
    outstandingInterestAfterPaise: { type: Number, required: true, min: 0 },
    adjustmentReason: { type: String, trim: true },
    paymentPhotoAttachmentId: { type: Schema.Types.ObjectId, ref: 'Attachment' },
    transactionProofAttachmentId: { type: Schema.Types.ObjectId, ref: 'Attachment' },
    adminId: { type: Schema.Types.ObjectId, ref: 'Admin' },
    adminName: { type: String, default: 'Admin', trim: true },
    adminEmail: { type: String, default: '', trim: true },
    notes: { type: String, trim: true },
  },
  { timestamps: true }
);

export const Transaction = mongoose.model<ITransaction>('Transaction', transactionSchema);
