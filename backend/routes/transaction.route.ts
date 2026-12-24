import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAdmin } from '../middleware/auth.middleware';
import { Attachment } from '../models/attachment.model';
import { Customer } from '../models/customer.model';
import { Transaction } from '../models/transaction.model';
import { serializeTransaction } from '../utils/loan-serializer.util';

const router = Router();

router.use(requireAdmin);

// GET /api/transactions
router.get('/', async (req, res) => {
  try {
    const filter: Record<string, any> = {};
    if (
      typeof req.query?.customerId === 'string' &&
      mongoose.isValidObjectId(req.query.customerId)
    ) {
      filter.customerId = new mongoose.Types.ObjectId(req.query.customerId);
    }
    if (typeof req.query?.loanId === 'string' && mongoose.isValidObjectId(req.query.loanId)) {
      filter.loanId = new mongoose.Types.ObjectId(req.query.loanId);
    }
    if (
      typeof req.query?.type === 'string' &&
      ['disbursement', 'repayment', 'adjustment', 'capitalization', 'renewal'].includes(
        req.query.type
      )
    ) {
      filter.type = req.query.type;
    }

    const fromDate = typeof req.query?.fromDate === 'string' ? req.query.fromDate.trim() : '';
    const toDate = typeof req.query?.toDate === 'string' ? req.query.toDate.trim() : '';
    if (fromDate || toDate) {
      filter.paymentDate = {
        ...(fromDate ? { $gte: fromDate } : {}),
        ...(toDate ? { $lte: toDate } : {}),
      };
    }

    const [transactions, customers] = await Promise.all([
      Transaction.find(filter).sort({ paymentDate: -1, createdAt: -1 }).lean(),
      Customer.find().select('name phone').lean(),
    ]);

    const attachmentIds = Array.from(
      new Set(
        transactions
          .flatMap((t) => [
            t.paymentPhotoAttachmentId?.toString(),
            t.transactionProofAttachmentId?.toString(),
          ])
          .filter((id): id is string => Boolean(id))
      )
    );
    const attachments =
      attachmentIds.length > 0 ? await Attachment.find({ _id: { $in: attachmentIds } }).lean() : [];
    const attachmentMap = new Map(attachments.map((a) => [a._id.toString(), a]));

    const customerMap = new Map(customers.map((c) => [c._id.toString(), c]));
    const search =
      typeof req.query?.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const serialized = transactions
      .map((tx) => {
        const base = serializeTransaction(tx, attachmentMap);
        const customer = customerMap.get(base.customerId);
        return {
          ...base,
          customerName: customer?.name ?? 'Unknown Customer',
          customerPhone: customer?.phone ?? '',
        };
      })
      .filter((item) => {
        if (!search) return true;
        return (
          item.receiptNumber.toLowerCase().includes(search) ||
          item.loanCode.toLowerCase().includes(search) ||
          item.customerName.toLowerCase().includes(search) ||
          item.customerPhone.toLowerCase().includes(search) ||
          item.adjustmentReason.toLowerCase().includes(search) ||
          item.notes.toLowerCase().includes(search)
        );
      });

    return res.status(200).json({ count: serialized.length, transactions: serialized });
  } catch (err: any) {
    return res.status(500).json({ message: err.message || 'Failed to fetch transactions.' });
  }
});

export default router;
