import express, { Router } from 'express';
import mongoose from 'mongoose';
import { Admin, IAdmin } from '../models/admin.model';
import { AuthenticatedRequest, requireAdmin } from '../middleware/auth.middleware';
import {
  hashPassword,
  isSha256Hex,
  isValidEmail,
  isValidPhone,
  normalizeEmail,
  normalizePhone,
  sha256Hex,
  signAuthToken,
  timingSafeMatchHex,
  validateStrongPassword,
  verifyPassword,
} from '../utils/auth.util';

const router = Router();

function formatAdmin(admin: IAdmin) {
  return {
    id: admin._id.toString(),
    name: admin.name,
    email: admin.email,
    ...(admin.phone ? { phone: admin.phone } : {}),
    role: admin.role,
    createdAt: admin.createdAt,
  };
}

async function ensureSparsePhoneIndex(): Promise<void> {
  try {
    if (mongoose.connection.readyState !== 1) {
      return;
    }
    const indexes = await Admin.collection.indexes();
    const phoneIndex = indexes.find((idx) => idx.name === 'phone_1');
    if (phoneIndex && !phoneIndex.sparse) {
      await Admin.collection.dropIndex('phone_1');
      await Admin.syncIndexes();
      console.log('[Admin] Recreated phone_1 index as sparse.');
    }
  } catch {
    // Collection may not exist yet; ignore safely
  }
}

mongoose.connection.once('open', () => {
  void ensureSparsePhoneIndex();
});

async function listAdmins(_req: express.Request, res: express.Response) {
  try {
    const admins = await Admin.find().sort({ createdAt: -1 });
    const formatted = admins.map(formatAdmin);
    console.log('[GET /api/admin] Admins in DB:', formatted);
    return res.status(200).json({ count: formatted.length, admins: formatted });
  } catch (err: any) {
    return res.status(500).json({ message: err.message || 'Failed to fetch admins.' });
  }
}

// GET /api/admin and GET /api/admin/list (Admin-only)
router.get('/', requireAdmin, listAdmins);
router.get('/list', requireAdmin, listAdmins);

// POST /api/admin/register
router.post('/register', async (req, res) => {
  try {
    const rawAdminPassword =
      typeof req.body?.adminPassword === 'string' ? req.body.adminPassword : '';
    const adminPasswordHashInput =
      typeof req.body?.adminPasswordHash === 'string'
        ? req.body.adminPasswordHash.trim().toLowerCase()
        : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? normalizeEmail(req.body.email) : '';
    const rawPhone = typeof req.body?.phone === 'string' ? normalizePhone(req.body.phone) : '';
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
    const passwordHashInput =
      typeof req.body?.passwordHash === 'string' ? req.body.passwordHash.trim().toLowerCase() : '';

    const expectedMasterPassword = process.env.ADMIN_MASTER_PASSWORD;
    if (!expectedMasterPassword) {
      return res.status(503).json({
        message: 'Admin master password is not configured in backend/.env.',
      });
    }

    const submittedAdminHash = adminPasswordHashInput
      ? adminPasswordHashInput
      : rawAdminPassword
        ? sha256Hex(rawAdminPassword)
        : '';

    if (
      !isSha256Hex(submittedAdminHash) ||
      !timingSafeMatchHex(submittedAdminHash, sha256Hex(expectedMasterPassword))
    ) {
      return res.status(401).json({ message: 'Incorrect password.' });
    }

    if (!name) {
      return res.status(400).json({ message: 'Admin name is required.' });
    }
    if (!email || !isValidEmail(email)) {
      return res.status(400).json({ message: 'Valid email address is required.' });
    }
    if (rawPhone && !isValidPhone(rawPhone)) {
      return res.status(400).json({ message: 'Valid mobile number is required (10-15 digits).' });
    }

    let credentialDigest = '';
    if (passwordHashInput) {
      if (!isSha256Hex(passwordHashInput)) {
        return res.status(400).json({ message: 'Invalid password hash format.' });
      }
      credentialDigest = passwordHashInput;
    } else {
      const passwordCheck = validateStrongPassword(rawPassword);
      if (!passwordCheck.valid) {
        return res.status(400).json({ message: passwordCheck.message });
      }
      credentialDigest = sha256Hex(rawPassword);
    }

    const duplicateFilter = rawPhone ? { $or: [{ email }, { phone: rawPhone }] } : { email };
    const existingAdmin = await Admin.findOne(duplicateFilter);
    if (existingAdmin) {
      return res.status(409).json({
        message: 'An admin account with this email or mobile number already exists.',
      });
    }

    let admin: IAdmin;
    try {
      admin = await Admin.create({
        name,
        email,
        ...(rawPhone ? { phone: rawPhone } : {}),
        passwordHash: hashPassword(credentialDigest),
        role: 'admin',
      });
    } catch (createErr: any) {
      if (createErr?.code === 11000 && createErr?.keyPattern?.phone && !rawPhone) {
        await ensureSparsePhoneIndex();
        admin = await Admin.create({
          name,
          email,
          passwordHash: hashPassword(credentialDigest),
          role: 'admin',
        });
      } else {
        throw createErr;
      }
    }

    const token = signAuthToken({
      sub: admin._id.toString(),
      email: admin.email,
      role: admin.role,
    });

    return res.status(201).json({
      message: 'Admin created successfully.',
      isAdmin: true,
      token,
      access_token: token,
      admin: formatAdmin(admin),
    });
  } catch (err: any) {
    if (err?.code === 11000) {
      return res.status(409).json({
        message: 'An admin account with this email or mobile number already exists.',
      });
    }
    return res.status(500).json({ message: err.message || 'Failed to create admin.' });
  }
});

// POST /api/admin/login
router.post('/login', async (req, res) => {
  try {
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
    const passwordHashInput =
      typeof req.body?.passwordHash === 'string' ? req.body.passwordHash.trim().toLowerCase() : '';
    const rawIdentifier =
      typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
    const rawEmail =
      typeof req.body?.email === 'string'
        ? normalizeEmail(req.body.email)
        : rawIdentifier.includes('@')
          ? normalizeEmail(rawIdentifier)
          : '';
    const rawPhone =
      typeof req.body?.phone === 'string'
        ? normalizePhone(req.body.phone)
        : rawIdentifier && !rawIdentifier.includes('@')
          ? normalizePhone(rawIdentifier)
          : '';

    const credentialDigest = passwordHashInput
      ? passwordHashInput
      : rawPassword
        ? sha256Hex(rawPassword)
        : '';

    if (!credentialDigest || (!rawEmail && !rawPhone)) {
      return res
        .status(400)
        .json({ message: 'Email or mobile number and password are required.' });
    }

    if (passwordHashInput && !isSha256Hex(passwordHashInput)) {
      return res.status(400).json({ message: 'Invalid password hash format.' });
    }

    const query = rawEmail ? { email: rawEmail } : { phone: rawPhone };
    const admin = await Admin.findOne(query).select('+passwordHash');

    if (!admin || !verifyPassword(credentialDigest, admin.passwordHash)) {
      return res.status(401).json({ message: 'Incorrect password or invalid credentials.' });
    }

    const token = signAuthToken({
      sub: admin._id.toString(),
      email: admin.email,
      role: admin.role,
    });

    return res.status(200).json({
      message: 'Admin login successful.',
      isAdmin: true,
      token,
      access_token: token,
      admin: formatAdmin(admin),
    });
  } catch (err: any) {
    return res.status(500).json({ message: err.message || 'Admin login failed.' });
  }
});

// GET /api/admin/me
router.get('/me', requireAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ message: 'Database is not connected yet.' });
    }
    const admin = await Admin.findById(req.admin!.sub);
    if (!admin) {
      return res.status(404).json({ message: 'Admin not found.' });
    }
    return res.status(200).json({ admin: formatAdmin(admin) });
  } catch (err: any) {
    return res.status(500).json({ message: err.message || 'Failed to fetch admin profile.' });
  }
});

export default router;
