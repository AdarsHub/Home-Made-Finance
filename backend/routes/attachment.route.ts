import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest, requireAdmin } from '../middleware/auth.middleware';
import { Admin } from '../models/admin.model';
import { Attachment } from '../models/attachment.model';
import { Transaction } from '../models/transaction.model';
import { runInTransaction } from '../utils/db-transaction.util';
import { serializeAttachment, serializeTransaction } from '../utils/loan-serializer.util';
import {
  ATTACHMENTS_ROOT_DIR,
  optionalMultipartUpload,
  removeDiskFilesSafely,
  sanitizeFilename,
  saveUploadedTransactionAttachments,
  UploadedRequest,
} from '../utils/upload.util';

const router = Router();

router.use(requireAdmin);

function resolveSafeAttachmentPath(storagePath: string): string | null {
  const candidate = path.resolve(ATTACHMENTS_ROOT_DIR, path.basename(storagePath));
  if (!candidate.startsWith(ATTACHMENTS_ROOT_DIR + path.sep) && candidate !== ATTACHMENTS_ROOT_DIR) {
    return null;
  }
  return candidate;
}

// GET /api/attachments/:id (authorized inline view)
router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid attachment ID.' });
    }
    const attachment = await Attachment.findById(req.params.id);
    if (!attachment) {
      return res.status(404).json({ message: 'Attachment not found.' });
    }

    const diskPath = resolveSafeAttachmentPath(attachment.storagePath);
    if (!diskPath || !fs.existsSync(diskPath)) {
      return res.status(404).json({ message: 'Attachment file is missing from storage.' });
    }

    res.setHeader('Content-Type', attachment.mimeType || 'image/jpeg');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${sanitizeFilename(attachment.originalName)}"`
    );
    return fs.createReadStream(diskPath).pipe(res);
  } catch (err: any) {
    return res.status(500).json({ message: err.message || 'Failed to read attachment.' });
  }
});

// GET /api/attachments/:id/download (authorized download)
router.get('/:id/download', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid attachment ID.' });
    }
    const attachment = await Attachment.findById(req.params.id);
    if (!attachment) {
      return res.status(404).json({ message: 'Attachment not found.' });
    }

    const diskPath = resolveSafeAttachmentPath(attachment.storagePath);
    if (!diskPath || !fs.existsSync(diskPath)) {
      return res.status(404).json({ message: 'Attachment file is missing from storage.' });
    }

    res.setHeader('Content-Type', attachment.mimeType || 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeFilename(attachment.originalName)}"`
    );
    return fs.createReadStream(diskPath).pipe(res);
  } catch (err: any) {
    return res.status(500).json({ message: err.message || 'Failed to download attachment.' });
  }
});

// POST /api/attachments/transactions/:transactionId
router.post(
  '/transactions/:transactionId',
  optionalMultipartUpload,
  async (req: AuthenticatedRequest & UploadedRequest, res) => {
    const writtenPaths: string[] = [];
    try {
      if (!mongoose.isValidObjectId(req.params.transactionId)) {
        return res.status(400).json({ message: 'Invalid transaction ID.' });
      }
      if (!req.uploadedFiles?.paymentPhoto && !req.uploadedFiles?.transactionProof) {
        return res.status(400).json({ message: 'Upload at least paymentPhoto or transactionProof.' });
      }

      const tx = await Transaction.findById(req.params.transactionId);
      if (!tx) {
        return res.status(404).json({ message: 'Transaction not found.' });
      }

      const adminRecord = req.admin?.sub ? await Admin.findById(req.admin.sub) : null;
      const actor = {
        adminId: req.admin?.sub ? new mongoose.Types.ObjectId(req.admin.sub) : undefined,
        adminName: adminRecord?.name ?? 'Admin',
        adminEmail: req.admin?.email ?? adminRecord?.email ?? '',
      };

      const savedMap = await runInTransaction(async (session) =>
        saveUploadedTransactionAttachments({
          files: req.uploadedFiles,
          loanId: tx.loanId,
          loanCode: tx.loanCode,
          customerId: tx.customerId,
          transaction: tx,
          adminId: actor.adminId,
          adminName: actor.adminName,
          adminEmail: actor.adminEmail,
          session,
          writtenPaths,
        })
      );

      return res.status(201).json({
        message: 'Attachments uploaded and linked to transaction.',
        transaction: serializeTransaction(tx, savedMap),
        attachments: Array.from(savedMap.values()).map(serializeAttachment),
      });
    } catch (err: any) {
      await removeDiskFilesSafely(writtenPaths);
      return res.status(400).json({ message: err.message || 'Failed to upload attachments.' });
    }
  }
);

export default router;
