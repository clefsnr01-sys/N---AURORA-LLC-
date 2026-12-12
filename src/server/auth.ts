import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb, hashToken } from '../db/database.ts';

export interface AuthProfile {
  id: string;
  full_name: string;
  username: string;
  email: string;
  phone: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended' | 'deactivated';
  referral_code: string;
  referred_by: string | null;
  is_npc: number;
  bank_name: string;
  account_number: string;
  account_name: string;
  created_at: string;
}

export interface AuthedRequest extends Request {
  authProfile?: AuthProfile;
  authScope?: 'user' | 'admin';
  authSessionId?: string;
}

const USER_COOKIE = 'naurora_user_sid';
const ADMIN_COOKIE = 'naurora_admin_sid';
const SESSION_TTL_DAYS = 7;

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  return false;
}

export function createSession(
  req: Request,
  res: Response,
  userId: string,
  scope: 'user' | 'admin'
): string {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const id = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * 86400000).toISOString();

  db.prepare(`
    INSERT INTO sessions (id, user_id, scope, token_hash, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, userId, scope, tokenHash, expiresAt, now.toISOString());

  const cookieName = scope === 'admin' ? ADMIN_COOKIE : USER_COOKIE;
  const maxAge = SESSION_TTL_DAYS * 86400;
  const securePart = isHttpsRequest(req) ? '; Secure; SameSite=None; Partitioned' : '; SameSite=Lax';
  res.append(
    'Set-Cookie',
    `${cookieName}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; Max-Age=${maxAge}${securePart}`
  );

  return rawToken;
}

export function clearSessionCookieOnly(req: Request, res: Response, scope: 'user' | 'admin'): void {
  const cookieName = scope === 'admin' ? ADMIN_COOKIE : USER_COOKIE;
  const securePart = isHttpsRequest(req) ? '; Secure; SameSite=None; Partitioned' : '; SameSite=Lax';
  res.append('Set-Cookie', `${cookieName}=; Path=/; HttpOnly; Max-Age=0${securePart}`);
}

export function clearSession(req: Request, res: Response, scope: 'user' | 'admin'): void {
  const db = getDb();
  const rawToken = extractToken(req, scope);
  if (rawToken) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ? AND scope = ?').run(hashToken(rawToken), scope);
  }
  clearSessionCookieOnly(req, res, scope);
}

export function extractToken(req: Request, scope: 'user' | 'admin'): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieName = scope === 'admin' ? ADMIN_COOKIE : USER_COOKIE;
  return cookies[cookieName] || null;
}

export function verifyCsrfForMutations(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  // Requests carrying an explicit Bearer token or X-Requested-With header are immune to simple form CSRF
  if (req.headers.authorization?.startsWith('Bearer ') || req.headers['x-requested-with']) {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through
    }
  }
  res.status(403).json({ error: 'Forbidden: Invalid request origin.' });
}

function loadSessionProfile(token: string, scope: 'user' | 'admin'): { sessionId: string; profile: AuthProfile } | null {
  const db = getDb();
  const tokenHash = hashToken(token);
  const row = db
    .prepare(`
      SELECT
        s.id AS session_id,
        s.expires_at AS session_expires_at,
        p.id, p.full_name, p.username, p.email, p.phone, p.role, p.status,
        p.referral_code, p.referred_by, p.is_npc, p.bank_name, p.account_number, p.account_name, p.created_at
      FROM sessions s
      JOIN profiles p ON p.id = s.user_id
      WHERE s.token_hash = ? AND s.scope = ?
    `)
    .get(tokenHash, scope) as (AuthProfile & { session_id: string; session_expires_at: string }) | undefined;

  if (!row) return null;
  if (new Date(row.session_expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
    return null;
  }
  const { session_id, session_expires_at: _exp, ...profile } = row;
  return { sessionId: session_id, profile };
}

export function peekSessionProfile(
  req: Request,
  res: Response,
  scope: 'user' | 'admin'
): AuthProfile | null {
  const token = extractToken(req, scope);
  if (!token) return null;
  const loaded = loadSessionProfile(token, scope);
  if (!loaded) {
    clearSessionCookieOnly(req, res, scope);
    return null;
  }
  const p = loaded.profile;
  if (p.is_npc === 1 || p.status !== 'active' || (scope === 'admin' && p.role !== 'admin')) {
    const db = getDb();
    db.prepare('DELETE FROM sessions WHERE id = ?').run(loaded.sessionId);
    clearSessionCookieOnly(req, res, scope);
    return null;
  }
  return p;
}

export function requireUser(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractToken(req, 'user');
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const loaded = loadSessionProfile(token, 'user');
  if (!loaded) {
    clearSessionCookieOnly(req, res, 'user');
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  if (loaded.profile.is_npc === 1) {
    clearSessionCookieOnly(req, res, 'user');
    res.status(403).json({ error: 'Account access denied.' });
    return;
  }
  if (loaded.profile.status !== 'active') {
    clearSessionCookieOnly(req, res, 'user');
    res.status(403).json({
      error:
        loaded.profile.status === 'suspended'
          ? 'Your account has been suspended. Please contact support.'
          : 'Your account is deactivated.',
    });
    return;
  }
  req.authProfile = loaded.profile;
  req.authScope = 'user';
  req.authSessionId = loaded.sessionId;
  next();
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractToken(req, 'admin');
  if (!token) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const loaded = loadSessionProfile(token, 'admin');
  if (!loaded) {
    clearSessionCookieOnly(req, res, 'admin');
    res.status(401).json({ error: 'Admin session expired or invalid.' });
    return;
  }
  if (loaded.profile.role !== 'admin' || loaded.profile.is_npc === 1 || loaded.profile.status !== 'active') {
    const db = getDb();
    db.prepare('DELETE FROM sessions WHERE id = ?').run(loaded.sessionId);
    clearSessionCookieOnly(req, res, 'admin');
    res.status(403).json({ error: 'Access denied: Super Admin privileges required.' });
    return;
  }
  req.authProfile = loaded.profile;
  req.authScope = 'admin';
  req.authSessionId = loaded.sessionId;
  next();
}
