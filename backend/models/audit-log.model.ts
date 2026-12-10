import mongoose, { Document, Schema } from 'mongoose';

export type AuditAction =
  | 'due_date_updated'
  | 'interest_marked_paid'
  | 'interest_capitalized'
  | 'payment_recorded'
  | 'loan_renewed';

export interface IAuditLog extends Document {
  loanId: mongoose.Types.ObjectId;
  loanCode: string;
  customerId: mongoose.Types.ObjectId;
  action: AuditAction;
  previousValue: string;
  newValue: string;
  reason: string;
  adminId?: mongoose.Types.ObjectId;
  adminName: string;
  adminEmail: string;
  createdAt: Date;
  updatedAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    loanId: { type: Schema.Types.ObjectId, ref: 'Loan', required: true, index: true },
    loanCode: { type: String, required: true, trim: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    action: {
      type: String,
      enum: [
        'due_date_updated',
        'interest_marked_paid',
        'interest_capitalized',
        'payment_recorded',
        'loan_renewed',
      ],
      required: true,
    },
    previousValue: { type: String, default: '' },
    newValue: { type: String, default: '' },
    reason: { type: String, default: '', trim: true },
    adminId: { type: Schema.Types.ObjectId, ref: 'Admin' },
    adminName: { type: String, default: 'Admin', trim: true },
    adminEmail: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', auditLogSchema);
