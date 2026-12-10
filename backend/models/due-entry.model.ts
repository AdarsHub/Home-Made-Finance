import mongoose, { Document, Schema } from 'mongoose';

export type DueEntryStatus = 'pending' | 'partial' | 'paid' | 'waived' | 'overdue';

export interface IDueEntry extends Document {
  loanId: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;
  sequenceNumber: number;
  dueDate: string;
  expectedInterestPaise: number;
  paidInterestPaise: number;
  status: DueEntryStatus;
  createdAt: Date;
  updatedAt: Date;
}

const dueEntrySchema = new Schema<IDueEntry>(
  {
    loanId: { type: Schema.Types.ObjectId, ref: 'Loan', required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    sequenceNumber: { type: Number, required: true, min: 1 },
    dueDate: { type: String, required: true, index: true },
    expectedInterestPaise: { type: Number, required: true, min: 0 },
    paidInterestPaise: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['pending', 'partial', 'paid', 'waived', 'overdue'],
      default: 'pending',
    },
  },
  { timestamps: true }
);

dueEntrySchema.index({ loanId: 1, sequenceNumber: 1 }, { unique: true });

export const DueEntry = mongoose.model<IDueEntry>('DueEntry', dueEntrySchema);
