import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { count, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { administrators } from '../db/schema.ts';

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env['SESSION_SECRET']?.trim() || EPHEMERAL_SESSION_SECRET;
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const [salt, keyHex] = storedHash.split(':');
    if (!salt || !keyHex) return resolve(false);
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      const keyBuf = Buffer.from(keyHex, 'hex');
      if (keyBuf.length !== derivedKey.length) return resolve(false);
      resolve(crypto.timingSafeEqual(keyBuf, derivedKey));
    });
  });
}

export interface SessionAdmin {
  id: number;
  email: string;
  name: string;
  role: string;
  exp: number;
}

export function signAdminToken(admin: Omit<SessionAdmin, 'exp'>): string {
  const payload: SessionAdmin = {
    ...admin,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyAdminToken(token: string): SessionAdmin | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SessionAdmin;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface AdminRequest extends Request {
  admin?: SessionAdmin;
}

export const requireAdmin = (req: AdminRequest, res: Response, next: NextFunction): void => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const session = verifyAdminToken(token);
  if (!session) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.admin = session;
  next();
};

export async function getAuthBootstrapStatus() {
  try {
    const [{ total }] = await db.select({ total: count() }).from(administrators);
    const envPasscodeConfigured = Boolean(process.env['ADMIN_ACCESS_CODE']?.trim());
    return {
      needsSetup: total === 0 && !envPasscodeConfigured,
      envPasscodeConfigured,
      adminCount: total,
    };
  } catch (error) {
    console.error('Failed to check admin bootstrap status:', error);
    throw new Error('Authentication status check failed.', { cause: error });
  }
}

export async function setupFirstAdmin(input: { name: string; email: string; password: string }) {
  try {
    const envPasscodeConfigured = Boolean(process.env['ADMIN_ACCESS_CODE']?.trim());
    if (envPasscodeConfigured) {
      throw new Error('SETUP_LOCKED');
    }

    const [{ total }] = await db.select({ total: count() }).from(administrators);
    if (total > 0) {
      throw new Error('SETUP_LOCKED');
    }

    const passwordHash = await hashPassword(input.password);
    const [created] = await db
      .insert(administrators)
      .values({
        name: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        passwordHash,
        role: 'SUPER_ADMIN',
      })
      .returning({
        id: administrators.id,
        email: administrators.email,
        name: administrators.name,
        role: administrators.role,
      });

    return created;
  } catch (error) {
    if (error instanceof Error && error.message === 'SETUP_LOCKED') {
      throw error;
    }
    console.error('Failed to create first administrator:', error);
    throw new Error('Failed to register administrator.', { cause: error });
  }
}

export async function authenticateAdmin(email: string, password: string) {
  try {
    const envCode = process.env['ADMIN_ACCESS_CODE']?.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (envCode) {
      const a = Buffer.from(password);
      const b = Buffer.from(envCode);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return {
          id: 0,
          email: normalizedEmail || 'admin@campustap.local',
          name: 'Administrator',
          role: 'SUPER_ADMIN',
        };
      }
    }

    const [admin] = await db
      .select()
      .from(administrators)
      .where(eq(administrators.email, normalizedEmail))
      .limit(1);

    if (!admin) return null;

    const valid = await verifyPassword(password, admin.passwordHash);
    if (!valid) return null;

    return {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
    };
  } catch (error) {
    console.error('Failed to authenticate administrator:', error);
    throw new Error('Sign-in verification failed.', { cause: error });
  }
}
