import mongoose, { Document, Schema } from 'mongoose';

export interface ICustomer extends Document {
  customerCode: string;
  name: string;
  phone: string;
  alternatePhone?: string;
  email?: string;
  address: string;
  notes?: string;
  createdByAdminId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const customerSchema = new Schema<ICustomer>(
  {
    customerCode: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true, index: true },
    alternatePhone: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    address: { type: String, default: '', trim: true },
    notes: { type: String, trim: true },
    createdByAdminId: { type: Schema.Types.ObjectId, ref: 'Admin' },
  },
  { timestamps: true }
);

export const Customer = mongoose.model<ICustomer>('Customer', customerSchema);
