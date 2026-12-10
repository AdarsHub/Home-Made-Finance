import mongoose, { Document, Schema } from 'mongoose';

export type AttachmentCategory = 'payment_photo' | 'transaction_proof';

export interface IAttachment extends Document {
  loanId: mongoose.Types.ObjectId;
  loanCode: string;
  transactionId?: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;
  category: AttachmentCategory;
  originalName: string;
  storedFilename: string;
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  uploadedByAdminId?: mongoose.Types.ObjectId;
  uploadedByAdminName: string;
  uploadedByAdminEmail: string;
  createdAt: Date;
  updatedAt: Date;
}

const attachmentSchema = new Schema<IAttachment>(
  {
    loanId: { type: Schema.Types.ObjectId, ref: 'Loan', required: true, index: true },
    loanCode: { type: String, required: true, trim: true },
    transactionId: { type: Schema.Types.ObjectId, ref: 'Transaction', index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    category: {
      type: String,
      enum: ['payment_photo', 'transaction_proof'],
      required: true,
    },
    originalName: { type: String, required: true, trim: true },
    storedFilename: { type: String, required: true, unique: true, trim: true },
    storagePath: { type: String, required: true, trim: true },
    mimeType: { type: String, required: true, trim: true },
    sizeBytes: { type: Number, required: true, min: 1 },
    sha256: { type: String, required: true, trim: true },
    uploadedByAdminId: { type: Schema.Types.ObjectId, ref: 'Admin' },
    uploadedByAdminName: { type: String, default: 'Admin', trim: true },
    uploadedByAdminEmail: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);

export const Attachment = mongoose.model<IAttachment>('Attachment', attachmentSchema);
