import { NextFunction, Request, Response } from 'express';
import { AdminTokenPayload, verifyAuthToken } from '../utils/auth.util';

export interface AuthenticatedRequest extends Request {
  admin?: AdminTokenPayload;
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const match = typeof authHeader === 'string' ? /^Bearer\s+(.+)$/i.exec(authHeader.trim()) : null;
  const token = match?.[1]?.trim() ?? '';

  if (!token || token === 'null' || token === 'undefined') {
    return res.status(401).json({ message: 'Authorization token required' });
  }

  const payload = verifyAuthToken(token);
  if (!payload || payload.role !== 'admin') {
    return res.status(401).json({ message: 'Invalid or expired admin token' });
  }

  req.admin = payload;
  return next();
}
