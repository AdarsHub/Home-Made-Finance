import { Router } from 'express';
import { Admin, IAdmin } from '../models/admin.model';
import { AuthenticatedRequest, requireAdmin } from '../middleware/auth.middleware';
import {
  hashPassword,
  isValidEmail,
  isValidPhone,
  normalizeEmail,
  normalizePhone,
  signAuthToken,
  timingSafeMatchText,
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

// POST /api/admin/register
router.post('/register', async (req, res) => {
  try {
    const adminPassword =
      typeof req.body?.adminPassword === 'string' ? req.body.adminPassword : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? normalizeEmail(req.body.email) : '';
    const rawPhone = typeof req.body?.phone === 'string' ? normalizePhone(req.body.phone) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const expectedMasterPassword = process.env.ADMIN_MASTER_PASSWORD;
    if (!expectedMasterPassword) {
      return res.status(503).json({
        message: 'Admin master password is not configured in backend/.env.',
      });
    }

    if (!adminPassword || !timingSafeMatchText(adminPassword, expectedMasterPassword)) {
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

    const passwordCheck = validateStrongPassword(password);
    if (!passwordCheck.valid) {
      return res.status(400).json({ message: passwordCheck.message });
    }

    const duplicateFilter = rawPhone ? { $or: [{ email }, { phone: rawPhone }] } : { email };
    const existingAdmin = await Admin.findOne(duplicateFilter);
    if (existingAdmin) {
      return res.status(409).json({
        message: 'An admin account with this email or mobile number already exists.',
      });
    }

    const admin = await Admin.create({
      name,
      email,
      ...(rawPhone ? { phone: rawPhone } : {}),
      passwordHash: hashPassword(password),
      role: 'admin',
    });

    const token = signAuthToken({
      sub: admin._id.toString(),
      email: admin.email,
      role: admin.role,
    });

    return res.status(201).json({
      message: 'Admin created successfully.',
      isAdmin: true,
      token,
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
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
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

    if (!password || (!rawEmail && !rawPhone)) {
      return res
        .status(400)
        .json({ message: 'Email or mobile number and password are required.' });
    }

    const query = rawEmail ? { email: rawEmail } : { phone: rawPhone };
    const admin = await Admin.findOne(query).select('+passwordHash');

    if (!admin || !verifyPassword(password, admin.passwordHash)) {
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
      admin: formatAdmin(admin),
    });
  } catch (err: any) {
    return res.status(500).json({ message: err.message || 'Admin login failed.' });
  }
});

// GET /api/admin/me
router.get('/me', requireAdmin, async (req: AuthenticatedRequest, res) => {
  try {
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
