import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { Attachment, AttachmentCategory, IAttachment } from '../models/attachment.model';

export const MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB per image
const MAX_MULTIPART_BODY_BYTES = 15 * 1024 * 1024; // 15 MB total request limit

export const ATTACHMENTS_ROOT_DIR = path.resolve(__dirname, '..', 'uploads', 'attachments');

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_IMAGE_EXTS = new Map<string, string>([
  ['image/jpeg', '.jpg'],
  ['image/jpg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
]);

export interface ParsedUploadFile {
  fieldName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  buffer: Buffer;
}

export interface UploadedRequest extends Request {
  uploadedFiles?: {
    paymentPhoto?: ParsedUploadFile;
    transactionProof?: ParsedUploadFile;
  };
}

export function detectImageMime(buffer: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

export function validateImageUpload(file: ParsedUploadFile): string {
  if (!file.buffer || file.buffer.length === 0) {
    throw new Error(`${file.fieldName} file cannot be empty.`);
  }
  if (file.buffer.length > MAX_ATTACHMENT_SIZE_BYTES) {
    throw new Error(`${file.fieldName} exceeds maximum allowed size of 5 MB.`);
  }

  const normalizedMime = file.mimeType.toLowerCase();
  if (normalizedMime && !ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
    throw new Error(`${file.fieldName} must be JPG, JPEG, PNG, or WEBP.`);
  }

  const ext = path.extname(file.originalName || '').toLowerCase();
  if (ext && !['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
    throw new Error(`${file.fieldName} has unsupported file extension "${ext}".`);
  }

  const detectedMime = detectImageMime(file.buffer);
  if (!detectedMime) {
    throw new Error(`${file.fieldName} content is not a valid JPG, PNG, or WEBP image.`);
  }

  return detectedMime;
}

export function sanitizeFilename(filename: string): string {
  const base = path.basename(filename || 'attachment.jpg').replace(/[^\w.\-() ]+/g, '_');
  return base || 'attachment.jpg';
}

export function parseMultipartBuffer(
  bodyBuffer: Buffer,
  contentTypeHeader: string
): { fields: Record<string, string>; files: ParsedUploadFile[] } {
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentTypeHeader);
  if (!boundaryMatch) {
    throw new Error('Malformed multipart/form-data header: missing boundary.');
  }
  const boundary = boundaryMatch[1] || boundaryMatch[2];
  const delimiter = Buffer.from(`--${boundary}`);

  const fields: Record<string, string> = {};
  const files: ParsedUploadFile[] = [];

  let offset = bodyBuffer.indexOf(delimiter);
  while (offset !== -1) {
    offset += delimiter.length;
    if (bodyBuffer.subarray(offset, offset + 2).toString('utf8') === '--') {
      break;
    }
    if (bodyBuffer.subarray(offset, offset + 2).toString('utf8') === '\r\n') {
      offset += 2;
    }

    const nextDelim = bodyBuffer.indexOf(delimiter, offset);
    if (nextDelim === -1) break;

    let partEnd = nextDelim;
    if (bodyBuffer.subarray(partEnd - 2, partEnd).toString('utf8') === '\r\n') {
      partEnd -= 2;
    }

    const headerEnd = bodyBuffer.indexOf(Buffer.from('\r\n\r\n'), offset);
    if (headerEnd === -1 || headerEnd >= partEnd) {
      offset = nextDelim;
      continue;
    }

    const rawHeaders = bodyBuffer.subarray(offset, headerEnd).toString('utf8');
    const content = bodyBuffer.subarray(headerEnd + 4, partEnd);

    const nameMatch = /name="([^"]+)"/i.exec(rawHeaders);
    const filenameMatch = /filename="([^"]*)"/i.exec(rawHeaders);
    const mimeMatch = /Content-Type:\s*([^\r\n;]+)/i.exec(rawHeaders);

    if (nameMatch) {
      const fieldName = nameMatch[1];
      if (filenameMatch) {
        if (content.length > 0 || filenameMatch[1]) {
          files.push({
            fieldName,
            originalName: sanitizeFilename(filenameMatch[1] || `${fieldName}.jpg`),
            mimeType: (mimeMatch?.[1] ?? 'application/octet-stream').trim().toLowerCase(),
            sizeBytes: content.length,
            buffer: Buffer.from(content),
          });
        }
      } else {
        fields[fieldName] = content.toString('utf8');
      }
    }

    offset = nextDelim;
  }

  return { fields, files };
}

export function optionalMultipartUpload(req: UploadedRequest, res: Response, next: NextFunction) {
  const contentType = String(req.headers['content-type'] ?? '');
  if (!contentType.toLowerCase().includes('multipart/form-data')) {
    return next();
  }

  const handleParsed = (bodyBuffer: Buffer) => {
    try {
      const { fields, files } = parseMultipartBuffer(bodyBuffer, contentType);

      // Parse JSON payload field if present, then merge flat string fields
      const mergedBody: Record<string, any> = {};
      if (typeof fields['payload'] === 'string' && fields['payload'].trim()) {
        try {
          Object.assign(mergedBody, JSON.parse(fields['payload']));
        } catch {
          return res.status(400).json({ message: 'Invalid JSON in multipart payload field.' });
        }
      }
      for (const [k, v] of Object.entries(fields)) {
        if (k !== 'payload') {
          mergedBody[k] = v;
        }
      }
      req.body = mergedBody;

      const uploadedFiles: NonNullable<UploadedRequest['uploadedFiles']> = {};
      for (const file of files) {
        if (file.fieldName === 'paymentPhoto' || file.fieldName === 'transactionProof') {
          const verifiedMime = validateImageUpload(file);
          uploadedFiles[file.fieldName] = {
            ...file,
            mimeType: verifiedMime,
          };
        }
      }
      req.uploadedFiles = uploadedFiles;
      return next();
    } catch (err: any) {
      return res.status(400).json({ message: err.message || 'Invalid multipart upload.' });
    }
  };

  // Support both real network streams and pre-buffered test requests
  if (Buffer.isBuffer((req as any).rawMultipartBuffer)) {
    return handleParsed((req as any).rawMultipartBuffer);
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  let aborted = false;

  req.on('data', (chunk: Buffer | string) => {
    if (aborted) return;
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_MULTIPART_BODY_BYTES) {
      aborted = true;
      return res.status(413).json({ message: 'Total upload size exceeds 15 MB limit.' });
    }
    chunks.push(buf);
  });

  req.on('end', () => {
    if (aborted) return;
    handleParsed(Buffer.concat(chunks));
  });

  req.on('error', () => {
    if (!aborted) {
      res.status(400).json({ message: 'Failed to read upload stream.' });
    }
  });
}

export async function persistAttachmentFile(params: {
  file: ParsedUploadFile;
  category: AttachmentCategory;
  loanId: mongoose.Types.ObjectId;
  loanCode: string;
  customerId: mongoose.Types.ObjectId;
  transactionId?: mongoose.Types.ObjectId;
  adminId?: mongoose.Types.ObjectId;
  adminName: string;
  adminEmail: string;
  session?: mongoose.ClientSession | null;
}): Promise<{ doc: IAttachment; diskPath: string }> {
  const verifiedMime = validateImageUpload(params.file);
  const ext = ALLOWED_IMAGE_EXTS.get(verifiedMime) ?? '.jpg';
  const storedFilename = `${crypto.randomUUID()}${ext}`;

  await fs.mkdir(ATTACHMENTS_ROOT_DIR, { recursive: true });
  const diskPath = path.resolve(ATTACHMENTS_ROOT_DIR, storedFilename);
  await fs.writeFile(diskPath, params.file.buffer);

  const sha256 = crypto.createHash('sha256').update(params.file.buffer).digest('hex');

  const created = await Attachment.create(
    [
      {
        loanId: params.loanId,
        loanCode: params.loanCode,
        transactionId: params.transactionId,
        customerId: params.customerId,
        category: params.category,
        originalName: sanitizeFilename(params.file.originalName),
        storedFilename,
        storagePath: storedFilename,
        mimeType: verifiedMime,
        sizeBytes: params.file.buffer.length,
        sha256,
        uploadedByAdminId: params.adminId,
        uploadedByAdminName: params.adminName,
        uploadedByAdminEmail: params.adminEmail,
      },
    ],
    params.session ? { session: params.session } : undefined
  );

  const doc = Array.isArray(created) ? created[0] : created;
  return { doc, diskPath };
}

export async function saveUploadedTransactionAttachments(params: {
  files?: UploadedRequest['uploadedFiles'];
  loanId: mongoose.Types.ObjectId;
  loanCode: string;
  customerId: mongoose.Types.ObjectId;
  transaction: any;
  adminId?: mongoose.Types.ObjectId;
  adminName: string;
  adminEmail: string;
  session?: mongoose.ClientSession | null;
  writtenPaths: string[];
}): Promise<Map<string, IAttachment>> {
  const savedMap = new Map<string, IAttachment>();
  if (!params.files) return savedMap;

  let changedTx = false;

  if (params.files.paymentPhoto) {
    const saved = await persistAttachmentFile({
      file: params.files.paymentPhoto,
      category: 'payment_photo',
      loanId: params.loanId,
      loanCode: params.loanCode,
      customerId: params.customerId,
      transactionId: params.transaction._id,
      adminId: params.adminId,
      adminName: params.adminName,
      adminEmail: params.adminEmail,
      session: params.session,
    });
    params.writtenPaths.push(saved.diskPath);
    params.transaction.paymentPhotoAttachmentId = saved.doc._id;
    savedMap.set(saved.doc._id.toString(), saved.doc);
    changedTx = true;
  }

  if (params.files.transactionProof) {
    const saved = await persistAttachmentFile({
      file: params.files.transactionProof,
      category: 'transaction_proof',
      loanId: params.loanId,
      loanCode: params.loanCode,
      customerId: params.customerId,
      transactionId: params.transaction._id,
      adminId: params.adminId,
      adminName: params.adminName,
      adminEmail: params.adminEmail,
      session: params.session,
    });
    params.writtenPaths.push(saved.diskPath);
    params.transaction.transactionProofAttachmentId = saved.doc._id;
    savedMap.set(saved.doc._id.toString(), saved.doc);
    changedTx = true;
  }

  if (changedTx && typeof params.transaction.save === 'function') {
    await params.transaction.save(params.session ? { session: params.session } : undefined);
  }

  return savedMap;
}

export async function removeDiskFilesSafely(paths: string[]): Promise<void> {
  for (const filePath of paths) {
    try {
      await fs.unlink(filePath);
    } catch {
      // Best-effort cleanup
    }
  }
}
