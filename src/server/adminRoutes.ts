import crypto from 'node:crypto';
import { Router } from 'express';
import {
  generateReference,
  getDb,
  hashPassword,
  hashToken,
  runTransaction,
  verifyPassword,
} from '../db/database.ts';
import { type AuthedRequest, clearSession, createSession, peekSessionProfile, requireAdmin } from './auth.ts';

export const adminRouter = Router();

function writeAuditLog(
  actorId: string,
  actorEmail: string,
  action: string,
  entityType: string,
  entityId: string,
  details: Record<string, unknown>
) {
  const db = getDb();
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_email, action, entity_type, entity_id, details_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    actorId,
    actorEmail,
    action,
    entityType,
    entityId,
    JSON.stringify(details),
    new Date().toISOString()
  );
}

// Exclusive Super Admin Auth
adminRouter.post('/login', (req, res) => {
  const db = getDb();
  const { identifier, password } = req.body as { identifier?: string; password?: string };
  const cleanId = (identifier || '').trim().toLowerCase();

  if (!cleanId || !password) {
    res.status(400).json({ error: 'Administrator email/username and password are required.' });
    return;
  }

  const row = db
    .prepare(`
      SELECT id, full_name, username, email, phone, password_hash, role, status,
             referral_code, is_npc, created_at
      FROM profiles
      WHERE (LOWER(email) = ? OR LOWER(username) = ?) AND is_npc = 0
    `)
    .get(cleanId, cleanId) as
    | {
        id: string;
        full_name: string;
        username: string;
        email: string;
        phone: string;
        password_hash: string;
        role: string;
        status: string;
        referral_code: string;
        is_npc: number;
        created_at: string;
      }
    | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid administrator credentials.' });
    return;
  }

  const designatedAdminEmail = (process.env.SUPER_ADMIN_EMAIL || 'superadmin@naurora.ng').trim().toLowerCase();

  if (row.role !== 'admin' || row.email.toLowerCase() !== designatedAdminEmail) {
    res.status(403).json({ error: 'Access denied. This portal is restricted exclusively to the designated Super Admin login.' });
    return;
  }

  if (row.status !== 'active') {
    res.status(403).json({ error: 'Administrator account is inactive.' });
    return;
  }

  const token = createSession(req, res, row.id, 'admin');
  writeAuditLog(row.id, row.email, 'ADMIN_LOGIN', 'profile', row.id, {
    ip: req.ip,
    userAgent: req.headers['user-agent'] || 'unknown',
  });

  const { password_hash: _ph, is_npc: _npc, ...safeAdmin } = row;
  res.json({ token, admin: safeAdmin });
});

adminRouter.post('/logout', (req, res) => {
  clearSession(req, res, 'admin');
  res.json({ ok: true });
});

adminRouter.post('/forgot-password', (req, res) => {
  const db = getDb();
  const { email, phone } = req.body as { email?: string; phone?: string };
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanPhone = (phone || '').replace(/\s+/g, '');

  if (!cleanEmail || !cleanPhone) {
    res.status(400).json({ error: 'Administrator email and registered phone number are required.' });
    return;
  }

  const admin = db
    .prepare("SELECT id, phone FROM profiles WHERE LOWER(email) = ? AND role = 'admin' AND is_npc = 0")
    .get(cleanEmail) as { id: string; phone: string } | undefined;

  const normalizeNgPhone = (p: string) => {
    const digits = p.replace(/[^0-9]/g, '');
    if (/^0\d{10}$/.test(digits)) return `234${digits.slice(1)}`;
    return digits;
  };

  if (!admin || normalizeNgPhone(admin.phone) !== normalizeNgPhone(cleanPhone)) {
    res.status(404).json({ error: 'No administrator account matched those verification details.' });
    return;
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 15 * 60000).toISOString();

  db.prepare(`
    INSERT INTO password_resets (id, user_id, scope, token_hash, expires_at, used, created_at)
    VALUES (?, ?, 'admin', ?, ?, 0, ?)
  `).run(crypto.randomUUID(), admin.id, hashToken(rawToken), expiresAt, now.toISOString());

  res.json({
    ok: true,
    resetToken: rawToken,
    message: 'Administrator verification passed. Complete your password reset within 15 minutes.',
  });
});

adminRouter.post('/reset-password', (req, res) => {
  const db = getDb();
  const { token, newPassword } = req.body as { token?: string; newPassword?: string };
  if (!token || !newPassword || newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: 'Valid reset token and new password (min 8 chars) are required.' });
    return;
  }

  const row = db
    .prepare("SELECT id, user_id, expires_at, used FROM password_resets WHERE token_hash = ? AND scope = 'admin'")
    .get(hashToken(token)) as { id: string; user_id: string; expires_at: string; used: number } | undefined;

  if (!row || row.used === 1 || new Date(row.expires_at).getTime() <= Date.now()) {
    res.status(400).json({ error: 'Reset token is invalid or expired.' });
    return;
  }

  const admin = db.prepare("SELECT id, email FROM profiles WHERE id = ? AND role = 'admin'").get(row.user_id) as
    | { id: string; email: string }
    | undefined;
  if (!admin) {
    res.status(403).json({ error: 'Unauthorized password reset.' });
    return;
  }

  const now = new Date().toISOString();
  runTransaction(db, () => {
    db.prepare('UPDATE profiles SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      hashPassword(newPassword),
      now,
      admin.id
    );
    db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(row.id);
    db.prepare("DELETE FROM sessions WHERE user_id = ? AND scope = 'admin'").run(admin.id);
    writeAuditLog(admin.id, admin.email, 'ADMIN_PASSWORD_RESET', 'profile', admin.id, {});
  });

  res.json({ ok: true });
});

adminRouter.get('/session', (req, res) => {
  const admin = peekSessionProfile(req, res, 'admin');
  if (!admin) {
    res.json({ authenticated: false, admin: null });
    return;
  }
  const db = getDb();
  const unreadNotifications = (
    db.prepare("SELECT COUNT(*) as c FROM notifications WHERE recipient_role = 'admin' AND is_read = 0").get() as {
      c: number;
    }
  ).c;
  res.json({ authenticated: true, admin, unreadNotifications });
});

adminRouter.get('/me', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const unreadNotifications = (
    db.prepare("SELECT COUNT(*) as c FROM notifications WHERE recipient_role = 'admin' AND is_read = 0").get() as {
      c: number;
    }
  ).c;
  res.json({ admin: req.authProfile, unreadNotifications });
});

adminRouter.post('/change-password', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const adminProfile = req.authProfile!;
  const { currentPassword, newPassword } = req.body as {
    currentPassword?: string;
    newPassword?: string;
  };

  if (!currentPassword || !newPassword) {
    res.status(400).json({ error: 'Current password and new password are required.' });
    return;
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
    return;
  }
  if (currentPassword === newPassword) {
    res.status(400).json({ error: 'New password must be different from your current password.' });
    return;
  }

  const row = db
    .prepare("SELECT id, email, password_hash FROM profiles WHERE id = ? AND role = 'admin'")
    .get(adminProfile.id) as { id: string; email: string; password_hash: string } | undefined;

  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    res.status(401).json({ error: 'Current administrator password is incorrect.' });
    return;
  }

  const now = new Date().toISOString();
  runTransaction(db, () => {
    db.prepare('UPDATE profiles SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      hashPassword(newPassword),
      now,
      row.id
    );
    db.prepare("DELETE FROM sessions WHERE user_id = ? AND scope = 'admin'").run(row.id);
    writeAuditLog(row.id, row.email, 'ADMIN_PASSWORD_CHANGED', 'profile', row.id, {
      via: 'admin_security_settings',
    });
  });

  const token = createSession(req, res, row.id, 'admin');
  res.json({ ok: true, token, message: 'Admin portal password updated successfully.' });
});

// Overview Stats + Pure Chart Series (NPCs strictly excluded)
adminRouter.get('/overview', requireAdmin, (_req, res) => {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString();

  const totalRealUsers = (
    db.prepare("SELECT COUNT(*) as c FROM profiles WHERE is_npc = 0 AND role = 'user'").get() as { c: number }
  ).c;

  const activeMembers = (
    db
      .prepare(`
        SELECT COUNT(DISTINCT um.user_id) as c
        FROM user_memberships um
        JOIN profiles p ON p.id = um.user_id
        WHERE p.is_npc = 0 AND p.role = 'user' AND um.status = 'active' AND um.expires_at > ?
      `)
      .get(nowIso) as { c: number }
  ).c;

  const inactiveMembers = Math.max(0, totalRealUsers - activeMembers);

  const paymentAgg = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'approved' THEN amount ELSE 0 END), 0) AS total_revenue,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_payments,
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved_payments,
        SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected_payments
      FROM payments
    `)
    .get() as {
    total_revenue: number;
    pending_payments: number | null;
    approved_payments: number | null;
    rejected_payments: number | null;
  };

  const pendingWithdrawals = (
    db.prepare("SELECT COUNT(*) as c FROM withdrawals WHERE status = 'pending'").get() as { c: number }
  ).c;

  const totalPaidOut = (
    db.prepare("SELECT COALESCE(SUM(amount), 0) as s FROM withdrawals WHERE status = 'approved'").get() as { s: number }
  ).s;

  const commissionAgg = db
    .prepare(`
      SELECT
        COALESCE(SUM(commission_amount), 0) AS total_commissions,
        COUNT(CASE WHEN status IN ('pending', 'requested', 'approved') THEN 1 END) AS pending_commissions_count,
        COALESCE(SUM(CASE WHEN status IN ('pending', 'requested', 'approved') THEN commission_amount ELSE 0 END), 0) AS pending_commissions_amount
      FROM referral_payouts
    `)
    .get() as {
    total_commissions: number;
    pending_commissions_count: number;
    pending_commissions_amount: number;
  };

  const totalActiveReferrers = (
    db.prepare('SELECT COUNT(DISTINCT referrer_id) as c FROM referrals').get() as { c: number }
  ).c;

  const videosWatched = (
    db
      .prepare(`
        SELECT COUNT(*) as c FROM video_completions vc
        JOIN profiles p ON p.id = vc.user_id
        WHERE p.is_npc = 0
      `)
      .get() as { c: number }
  ).c;

  const newUsersThisWeek = (
    db
      .prepare("SELECT COUNT(*) as c FROM profiles WHERE is_npc = 0 AND role = 'user' AND created_at >= ?")
      .get(sevenDaysAgo) as { c: number }
  ).c;

  // 14-day registration growth & daily revenue
  const regMap = new Map<string, number>();
  const revMap = new Map<string, number>();
  const days: string[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    days.push(d);
    regMap.set(d, 0);
    revMap.set(d, 0);
  }

  const regRows = db
    .prepare(`
      SELECT SUBSTR(created_at, 1, 10) AS day, COUNT(*) AS cnt
      FROM profiles
      WHERE is_npc = 0 AND role = 'user' AND created_at >= ?
      GROUP BY day
    `)
    .all(days[0]) as Array<{ day: string; cnt: number }>;
  for (const r of regRows) {
    if (regMap.has(r.day)) regMap.set(r.day, r.cnt);
  }

  const revRows = db
    .prepare(`
      SELECT SUBSTR(COALESCE(reviewed_at, created_at), 1, 10) AS day, COALESCE(SUM(amount), 0) AS total
      FROM payments
      WHERE status = 'approved' AND COALESCE(reviewed_at, created_at) >= ?
      GROUP BY day
    `)
    .all(days[0]) as Array<{ day: string; total: number }>;
  for (const r of revRows) {
    if (revMap.has(r.day)) revMap.set(r.day, r.total);
  }

  // 6-month revenue
  const months: string[] = [];
  const monthRevMap = new Map<string, number>();
  const baseDate = new Date();
  for (let i = 5; i >= 0; i--) {
    const dt = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() - i, 1));
    const key = dt.toISOString().slice(0, 7);
    months.push(key);
    monthRevMap.set(key, 0);
  }
  const monthlyRows = db
    .prepare(`
      SELECT SUBSTR(COALESCE(reviewed_at, created_at), 1, 7) AS ym, COALESCE(SUM(amount), 0) AS total
      FROM payments
      WHERE status = 'approved' AND SUBSTR(COALESCE(reviewed_at, created_at), 1, 7) >= ?
      GROUP BY ym
    `)
    .all(months[0]) as Array<{ ym: string; total: number }>;
  for (const r of monthlyRows) {
    if (monthRevMap.has(r.ym)) monthRevMap.set(r.ym, r.total);
  }

  // Plan distribution
  const planDistribution = db
    .prepare(`
      SELECT
        mp.id,
        mp.short_name,
        mp.name,
        mp.price,
        COUNT(DISTINCT CASE WHEN um.status = 'active' AND um.expires_at > ? THEN um.user_id END) AS active_count,
        COALESCE(SUM(CASE WHEN p.status = 'approved' THEN p.amount ELSE 0 END), 0) AS revenue
      FROM membership_plans mp
      LEFT JOIN user_memberships um ON um.plan_id = mp.id
      LEFT JOIN payments p ON p.plan_id = mp.id AND p.status = 'approved'
      GROUP BY mp.id
      ORDER BY mp.sort_order ASC
    `)
    .all(nowIso);

  // Top referrers
  const topReferrers = db
    .prepare(`
      SELECT
        p.id, p.full_name, p.username,
        COUNT(DISTINCT r.referred_user_id) AS referral_count,
        COALESCE(SUM(rp.commission_amount), 0) AS total_commission
      FROM profiles p
      JOIN referrals r ON r.referrer_id = p.id
      LEFT JOIN referral_payouts rp ON rp.referrer_id = p.id
      WHERE p.is_npc = 0 AND p.role = 'user'
      GROUP BY p.id
      ORDER BY referral_count DESC, total_commission DESC
      LIMIT 6
    `)
    .all();

  res.json({
    kpis: {
      totalRealUsers,
      activeMembers,
      inactiveMembers,
      totalRevenue: paymentAgg.total_revenue,
      pendingPayments: paymentAgg.pending_payments || 0,
      approvedPayments: paymentAgg.approved_payments || 0,
      rejectedPayments: paymentAgg.rejected_payments || 0,
      pendingWithdrawals,
      pendingCommissionsCount: commissionAgg.pending_commissions_count,
      pendingCommissionsAmount: commissionAgg.pending_commissions_amount,
      totalReferralCommissions: commissionAgg.total_commissions,
      totalActiveReferrers,
      videosWatched,
      totalPaidOut,
      newUsersThisWeek,
    },
    charts: {
      registrationGrowth: days.map((d) => ({ date: d, count: regMap.get(d) || 0 })),
      dailyRevenue: days.map((d) => ({ date: d, amount: revMap.get(d) || 0 })),
      monthlyRevenue: months.map((m) => ({ month: m, amount: monthRevMap.get(m) || 0 })),
      planDistribution,
      topReferrers,
    },
  });
});

// Users Management (15/page, searchable, filterable, joined wallet & membership)
adminRouter.get('/users', requireAdmin, (req, res) => {
  const db = getDb();
  const q = ((req.query.q as string) || '').trim().toLowerCase();
  const status = ((req.query.status as string) || 'all').trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = 15;
  const offset = (page - 1) * pageSize;
  const nowIso = new Date().toISOString();

  const whereParts = ["p.is_npc = 0", "p.role = 'user'"];
  const params: Array<string | number> = [];

  if (status !== 'all' && ['active', 'suspended', 'deactivated'].includes(status)) {
    whereParts.push('p.status = ?');
    params.push(status);
  }
  if (q) {
    whereParts.push('(LOWER(p.full_name) LIKE ? OR LOWER(p.username) LIKE ? OR LOWER(p.email) LIKE ? OR LOWER(p.referral_code) LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  const whereSql = whereParts.join(' AND ');

  const total = (
    db.prepare(`SELECT COUNT(*) as c FROM profiles p WHERE ${whereSql}`).get(...params) as { c: number }
  ).c;

  const users = db
    .prepare(`
      SELECT
        p.id, p.full_name, p.username, p.email, p.phone, p.status, p.referral_code, p.created_at,
        ref.username AS referred_by_username,
        w.available_balance, w.referral_balance, w.total_video_earned, w.total_referral_earned, w.total_withdrawn,
        (
          SELECT mp.name FROM user_memberships um
          JOIN membership_plans mp ON mp.id = um.plan_id
          WHERE um.user_id = p.id AND um.status = 'active' AND um.expires_at > ?
          ORDER BY um.activated_at DESC LIMIT 1
        ) AS active_plan_name,
        (
          SELECT um.status FROM user_memberships um
          WHERE um.user_id = p.id
          ORDER BY um.activated_at DESC LIMIT 1
        ) AS latest_membership_status
      FROM profiles p
      LEFT JOIN profiles ref ON ref.id = p.referred_by
      LEFT JOIN wallets w ON w.user_id = p.id
      WHERE ${whereSql}
      ORDER BY p.created_at DESC
      LIMIT ? OFFSET ?
    `)
    .all(nowIso, ...params, pageSize, offset);

  res.json({
    users,
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  });
});

adminRouter.get('/users/:id', requireAdmin, (req, res) => {
  const db = getDb();
  const userId = req.params.id;
  const nowIso = new Date().toISOString();

  const user = db
    .prepare(`
      SELECT
        p.id, p.full_name, p.username, p.email, p.phone, p.role, p.status, p.referral_code,
        p.bank_name, p.account_number, p.account_name, p.created_at,
        ref.full_name AS referred_by_name, ref.username AS referred_by_username,
        w.available_balance, w.referral_balance, w.total_video_earned, w.total_referral_earned, w.total_withdrawn
      FROM profiles p
      LEFT JOIN profiles ref ON ref.id = p.referred_by
      LEFT JOIN wallets w ON w.user_id = p.id
      WHERE p.id = ? AND p.is_npc = 0
    `)
    .get(userId);

  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const memberships = db
    .prepare(`
      SELECT um.id, um.status, um.activated_at, um.expires_at, um.created_at,
             mp.name AS plan_name, mp.price AS plan_price
      FROM user_memberships um
      JOIN membership_plans mp ON mp.id = um.plan_id
      WHERE um.user_id = ?
      ORDER BY um.created_at DESC
    `)
    .all(userId);

  const payments = db
    .prepare(`
      SELECT p.id, p.amount, p.reference, p.status, p.admin_note, p.reviewed_at, p.created_at,
             mp.name AS plan_name
      FROM payments p
      JOIN membership_plans mp ON mp.id = p.plan_id
      WHERE p.user_id = ?
      ORDER BY p.created_at DESC
    `)
    .all(userId);

  const referrals = db
    .prepare(`
      SELECT u.id, u.full_name, u.username, u.status, r.created_at,
        (
          SELECT mp.name FROM user_memberships um
          JOIN membership_plans mp ON mp.id = um.plan_id
          WHERE um.user_id = u.id AND um.status = 'active' AND um.expires_at > ?
          ORDER BY um.activated_at DESC LIMIT 1
        ) AS active_plan_name
      FROM referrals r
      JOIN profiles u ON u.id = r.referred_user_id
      WHERE r.referrer_id = ?
      ORDER BY r.created_at DESC
    `)
    .all(nowIso, userId);

  res.json({ user, memberships, payments, referrals });
});

adminRouter.patch('/users/:id/status', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const userId = req.params.id;
  const { status } = req.body as { status?: string };

  if (!status || !['active', 'suspended', 'deactivated'].includes(status)) {
    res.status(400).json({ error: 'Invalid account status.' });
    return;
  }

  const target = db
    .prepare("SELECT id, email, username, status FROM profiles WHERE id = ? AND is_npc = 0 AND role = 'user'")
    .get(userId) as { id: string; email: string; username: string; status: string } | undefined;

  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const now = new Date().toISOString();
  const admin = req.authProfile!;

  runTransaction(db, () => {
    db.prepare('UPDATE profiles SET status = ?, updated_at = ? WHERE id = ?').run(status, now, userId);
    if (status !== 'active') {
      db.prepare("DELETE FROM sessions WHERE user_id = ? AND scope = 'user'").run(userId);
    }

    const actionLabel =
      status === 'active' ? 'USER_ACTIVATED' : status === 'suspended' ? 'USER_SUSPENDED' : 'USER_DEACTIVATED';
    writeAuditLog(admin.id, admin.email, actionLabel, 'profile', userId, {
      username: target.username,
      previousStatus: target.status,
      newStatus: status,
    });

    db.prepare(`
      INSERT INTO notifications (id, recipient_role, user_id, type, title, message, is_read, created_at)
      VALUES (?, 'user', ?, 'account_status', ?, ?, 0, ?)
    `).run(
      crypto.randomUUID(),
      userId,
      `Account ${status === 'active' ? 'Activated' : status === 'suspended' ? 'Suspended' : 'Deactivated'}`,
      status === 'active'
        ? 'Your N-AURORA account has been activated by the administrator.'
        : `Your N-AURORA account status was updated to ${status}.`,
      now
    );
  });

  res.json({ ok: true, status });
});

// Membership Plans Management
adminRouter.get('/plans', requireAdmin, (_req, res) => {
  const db = getDb();
  const nowIso = new Date().toISOString();

  const plans = db
    .prepare(`
      SELECT
        mp.*,
        (SELECT COUNT(*) FROM user_memberships um WHERE um.plan_id = mp.id) AS total_subscribers,
        (SELECT COUNT(DISTINCT um.user_id) FROM user_memberships um WHERE um.plan_id = mp.id AND um.status = 'active' AND um.expires_at > ?) AS active_subscribers,
        (SELECT COUNT(*) FROM payments p WHERE p.plan_id = mp.id AND p.status = 'pending') AS pending_activations
      FROM membership_plans mp
      ORDER BY mp.sort_order ASC
    `)
    .all(nowIso) as Array<Record<string, unknown>>;

  res.json({
    plans: plans.map((p) => ({
      ...p,
      benefits: JSON.parse(String(p.benefits_json || '[]')),
      is_available: p.is_available === 1,
    })),
  });
});

adminRouter.patch('/plans/:id', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const planId = req.params.id;
  const admin = req.authProfile!;
  const existing = db.prepare('SELECT * FROM membership_plans WHERE id = ?').get(planId) as
    | Record<string, unknown>
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Membership plan not found.' });
    return;
  }

  const body = req.body as {
    price?: number;
    perVideoReward?: number;
    videoMinWithdrawal?: number;
    durationDays?: number;
    dailyVideoLimit?: number;
    isAvailable?: boolean;
  };

  const price = body.price !== undefined ? Number(body.price) : Number(existing.price);
  const perVideoReward =
    body.perVideoReward !== undefined ? Number(body.perVideoReward) : Number(existing.per_video_reward);
  const videoMinWithdrawal =
    body.videoMinWithdrawal !== undefined ? Number(body.videoMinWithdrawal) : Number(existing.video_min_withdrawal);
  const durationDays = body.durationDays !== undefined ? Number(body.durationDays) : Number(existing.duration_days);
  const dailyVideoLimit =
    body.dailyVideoLimit !== undefined ? Number(body.dailyVideoLimit) : Number(existing.daily_video_limit);
  const isAvailable =
    body.isAvailable !== undefined ? (body.isAvailable ? 1 : 0) : Number(existing.is_available);

  if (
    !Number.isFinite(price) ||
    price <= 0 ||
    !Number.isFinite(perVideoReward) ||
    perVideoReward < 0 ||
    !Number.isFinite(videoMinWithdrawal) ||
    videoMinWithdrawal < 0 ||
    !Number.isFinite(durationDays) ||
    durationDays < 1 ||
    !Number.isFinite(dailyVideoLimit) ||
    dailyVideoLimit < 1
  ) {
    res.status(400).json({ error: 'Invalid numeric plan parameters.' });
    return;
  }

  const now = new Date().toISOString();
  runTransaction(db, () => {
    db.prepare(`
      UPDATE membership_plans
      SET price = ?, per_video_reward = ?, video_min_withdrawal = ?, duration_days = ?, daily_video_limit = ?, is_available = ?, updated_at = ?
      WHERE id = ?
    `).run(price, perVideoReward, videoMinWithdrawal, durationDays, dailyVideoLimit, isAvailable, now, planId);

    writeAuditLog(admin.id, admin.email, 'PLAN_UPDATED', 'membership_plan', planId, {
      planName: existing.name,
      price,
      perVideoReward,
      videoMinWithdrawal,
      isAvailable: isAvailable === 1,
    });
  });

  res.json({ ok: true });
});

// Payment Verification & Membership Activation
adminRouter.get('/payments', requireAdmin, (req, res) => {
  const db = getDb();
  const status = ((req.query.status as string) || 'pending').trim();
  const q = ((req.query.q as string) || '').trim().toLowerCase();

  const whereParts: string[] = [];
  const params: string[] = [];
  if (['pending', 'approved', 'rejected'].includes(status)) {
    whereParts.push('p.status = ?');
    params.push(status);
  }
  if (q) {
    whereParts.push('(LOWER(u.full_name) LIKE ? OR LOWER(u.username) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(p.reference) LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const whereSql = whereParts.length ? `WHERE ${whereParts.join(' AND ')}` : '';

  const payments = db
    .prepare(`
      SELECT
        p.id, p.user_id, p.plan_id, p.amount, p.reference, p.status, p.admin_note, p.reviewed_at, p.created_at,
        u.full_name, u.username, u.email, u.phone,
        mp.name AS plan_name, mp.short_name AS plan_short_name, mp.duration_days
      FROM payments p
      JOIN profiles u ON u.id = p.user_id
      JOIN membership_plans mp ON mp.id = p.plan_id
      ${whereSql}
      ORDER BY p.created_at DESC
    `)
    .all(...params);

  res.json({ payments });
});

adminRouter.post('/payments/:id/approve', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const paymentId = req.params.id;
  const admin = req.authProfile!;
  const now = new Date();
  const nowIso = now.toISOString();

  try {
    const result = runTransaction(db, () => {
      const payment = db
        .prepare(`
          SELECT p.id, p.user_id, p.plan_id, p.amount, p.reference, p.status,
                 mp.name AS plan_name, mp.duration_days,
                 u.full_name, u.username, u.email, u.referred_by
          FROM payments p
          JOIN membership_plans mp ON mp.id = p.plan_id
          JOIN profiles u ON u.id = p.user_id
          WHERE p.id = ?
        `)
        .get(paymentId) as
        | {
            id: string;
            user_id: string;
            plan_id: string;
            amount: number;
            reference: string;
            status: string;
            plan_name: string;
            duration_days: number;
            full_name: string;
            username: string;
            email: string;
            referred_by: string | null;
          }
        | undefined;

      if (!payment) throw new Error('NOT_FOUND');
      if (payment.status !== 'pending') throw new Error('ALREADY_PROCESSED');

      // 1. Mark payment approved
      db.prepare(`
        UPDATE payments
        SET status = 'approved', reviewed_by = ?, reviewed_at = ?
        WHERE id = ? AND status = 'pending'
      `).run(admin.id, nowIso, payment.id);

      // 2. Deactivate previous active memberships for clean single-plan active state
      db.prepare(`
        UPDATE user_memberships
        SET status = 'expired'
        WHERE user_id = ? AND status = 'active'
      `).run(payment.user_id);

      // 3. Activate exact purchased membership plan with expiry date
      const expiresAt = new Date(now.getTime() + payment.duration_days * 86400000).toISOString();
      const membershipId = crypto.randomUUID();
      db.prepare(`
        INSERT INTO user_memberships (id, user_id, plan_id, payment_id, status, activated_at, expires_at, created_at)
        VALUES (?, ?, ?, ?, 'active', ?, ?, ?)
      `).run(membershipId, payment.user_id, payment.plan_id, payment.id, nowIso, expiresAt, nowIso);

      // 4. Generate 40% referral commission (strictly non-self, one per payment via UNIQUE(payment_id))
      let commissionGenerated: { amount: number; referrerId: string } | null = null;
      if (payment.referred_by && payment.referred_by !== payment.user_id) {
        const referrer = db
          .prepare("SELECT id, full_name, username FROM profiles WHERE id = ? AND is_npc = 0 AND role = 'user'")
          .get(payment.referred_by) as { id: string; full_name: string; username: string } | undefined;

        if (referrer) {
          const commissionAmount = Math.round(payment.amount * 0.4);
          db.prepare(`
            INSERT INTO referral_payouts (
              id, referrer_id, referred_user_id, payment_id, plan_name, payment_amount,
              commission_rate, commission_amount, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, 0.40, ?, 'pending', ?)
          `).run(
            crypto.randomUUID(),
            referrer.id,
            payment.user_id,
            payment.id,
            payment.plan_name,
            payment.amount,
            commissionAmount,
            nowIso
          );
          commissionGenerated = { amount: commissionAmount, referrerId: referrer.id };

          db.prepare(`
            INSERT INTO notifications (id, recipient_role, user_id, type, title, message, is_read, created_at)
            VALUES (?, 'admin', NULL, 'commission_generated', '40% Referral Commission Generated', ?, 0, ?)
          `).run(
            crypto.randomUUID(),
            `₦${commissionAmount.toLocaleString('en-NG')} commission generated for @${referrer.username} from @${payment.username}'s ${payment.plan_name} payment.`,
            nowIso
          );

          db.prepare(`
            INSERT INTO notifications (id, recipient_role, user_id, type, title, message, is_read, created_at)
            VALUES (?, 'user', ?, 'commission_earned', 'New Referral Commission Ready', ?, 0, ?)
          `).run(
            crypto.randomUUID(),
            referrer.id,
            `Your invite @${payment.username} activated ${payment.plan_name}. You earned a ₦${commissionAmount.toLocaleString('en-NG')} (40%) commission ready to request in Referral Wallet.`,
            nowIso
          );
        }
      }

      // 5. Notify user about payment approval + membership activation
      db.prepare(`
        INSERT INTO notifications (id, recipient_role, user_id, type, title, message, is_read, created_at)
        VALUES (?, 'user', ?, 'payment_approved', 'Membership Payment Approved', ?, 0, ?)
      `).run(
        crypto.randomUUID(),
        payment.user_id,
        `Payment ${payment.reference} for ${payment.plan_name} (₦${payment.amount.toLocaleString('en-NG')}) has been verified and approved.`,
        nowIso
      );

      db.prepare(`
        INSERT INTO notifications (id, recipient_role, user_id, type, title, message, is_read, created_at)
        VALUES (?, 'user', ?, 'membership_activated', 'Membership Plan Activated', ?, 0, ?)
      `).run(
        crypto.randomUUID(),
        payment.user_id,
        `Your ${payment.plan_name} membership is now active until ${expiresAt.slice(0, 10)}. You can now watch videos and earn daily.`,
        nowIso
      );

      // 6. Write permanent audit logs
      writeAuditLog(admin.id, admin.email, 'PAYMENT_APPROVED', 'payment', payment.id, {
        reference: payment.reference,
        userId: payment.user_id,
        username: payment.username,
        planName: payment.plan_name,
        amount: payment.amount,
      });
      writeAuditLog(admin.id, admin.email, 'MEMBERSHIP_ACTIVATED', 'user_membership', membershipId, {
        userId: payment.user_id,
        planName: payment.plan_name,
        expiresAt,
        commissionGenerated,
      });

      return { paymentReference: payment.reference, membershipId, commissionGenerated };
    });

    res.json({ ok: true, ...result });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'NOT_FOUND') {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    if (code === 'ALREADY_PROCESSED') {
      res.status(409).json({ error: 'This payment has already been processed.' });
      return;
    }
    throw err;
  }
});

adminRouter.post('/payments/:id/reject', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const paymentId = req.params.id;
  const admin = req.authProfile!;
  const { reason } = req.body as { reason?: string };
  const note = (reason || 'Payment could not be verified.').trim();
  const nowIso = new Date().toISOString();

  try {
    runTransaction(db, () => {
      const payment = db
        .prepare(`
          SELECT p.id, p.user_id, p.reference, p.amount, p.status, mp.name AS plan_name, u.username
          FROM payments p
          JOIN membership_plans mp ON mp.id = p.plan_id
          JOIN profiles u ON u.id = p.user_id
          WHERE p.id = ?
        `)
        .get(paymentId) as
        | {
            id: string;
            user_id: string;
            reference: string;
            amount: number;
            status: string;
            plan_name: string;
            username: string;
          }
        | undefined;

      if (!payment) throw new Error('NOT_FOUND');
      if (payment.status !== 'pending') throw new Error('ALREADY_PROCESSED');

      db.prepare(`
        UPDATE payments
        SET status = 'rejected', admin_note = ?, reviewed_by = ?, reviewed_at = ?
        WHERE id = ? AND status = 'pending'
      `).run(note, admin.id, nowIso, payment.id);

      db.prepare(`
        INSERT INTO notifications (id, recipient_role, user_id, type, title, message, is_read, created_at)
        VALUES (?, 'user', ?, 'payment_rejected', 'Membership Payment Rejected', ?, 0, ?)
      `).run(
        crypto.randomUUID(),
        payment.user_id,
        `Payment ${payment.reference} for ${payment.plan_name} was rejected: ${note}`,
        nowIso
      );

      writeAuditLog(admin.id, admin.email, 'PAYMENT_REJECTED', 'payment', payment.id, {
        reference: payment.reference,
        username: payment.username,
        reason: note,
      });
    });

    res.json({ ok: true });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'NOT_FOUND') {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    if (code === 'ALREADY_PROCESSED') {
      res.status(409).json({ error: 'This payment has already been processed.' });
      return;
    }
    throw err;
  }
});

// Withdrawals Management
adminRouter.get('/withdrawals', requireAdmin, (req, res) => {
  const db = getDb();
  const status = ((req.query.status as string) || 'pending').trim();
  const source = ((req.query.source as string) || 'all').trim();

  const whereParts: string[] = [];
  const params: string[] = [];
  if (['pending', 'approved', 'rejected'].includes(status)) {
    whereParts.push('w.status = ?');
    params.push(status);
  }
  if (source === 'video' || source === 'referral') {
    whereParts.push('w.source = ?');
    params.push(source);
  }
  const whereSql = whereParts.length ? `WHERE ${whereParts.join(' AND ')}` : '';

  const withdrawals = db
    .prepare(`
      SELECT w.*, u.full_name, u.username, u.email
      FROM withdrawals w
      JOIN profiles u ON u.id = w.user_id
      ${whereSql}
      ORDER BY w.created_at DESC
    `)
    .all(...params);

  res.json({ withdrawals });
});

adminRouter.post('/withdrawals/:id/approve', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const admin = req.authProfile!;
  const withdrawalId = req.params.id;
  const nowIso = new Date().toISOString();

  try {
    runTransaction(db, () => {
      const w = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(withdrawalId) as
        | { id: string; user_id: string; source: string; amount: number; reference: string; status: string }
        | undefined;
      if (!w) throw new Error('NOT_FOUND');
      if (w.status !== 'pending') throw new Error('ALREADY_PROCESSED');

      db.prepare("UPDATE withdrawals SET status = 'approved', reviewed_by = ?, reviewed_at = ? WHERE id = ?").run(
        admin.id,
        nowIso,
        w.id
      );

      db.prepare("UPDATE wallet_transactions SET status = 'completed' WHERE reference = ?").run(w.reference);
      db.prepare('UPDATE wallets SET total_withdrawn = total_withdrawn + ?, updated_at = ? WHERE user_id = ?').run(
        w.amount,
        nowIso,
        w.user_id
      );

      db.prepare(`
        INSERT INTO notifications (id, recipient_role, user_id, type, title, message, is_read, created_at)
        VALUES (?, 'user', ?, 'withdrawal_approved', 'Withdrawal Approved', ?, 0, ?)
      `).run(
        crypto.randomUUID(),
        w.user_id,
        `Your ${w.source} wallet withdrawal of ₦${w.amount.toLocaleString('en-NG')} (Ref ${w.reference}) has been approved and processed.`,
        nowIso
      );

      writeAuditLog(admin.id, admin.email, 'WITHDRAWAL_APPROVED', 'withdrawal', w.id, {
        reference: w.reference,
        amount: w.amount,
        source: w.source,
      });
    });

    res.json({ ok: true });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'NOT_FOUND') {
      res.status(404).json({ error: 'Withdrawal request not found.' });
      return;
    }
    if (code === 'ALREADY_PROCESSED') {
      res.status(409).json({ error: 'This withdrawal has already been processed.' });
      return;
    }
    throw err;
  }
});

adminRouter.post('/withdrawals/:id/reject', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const admin = req.authProfile!;
  const withdrawalId = req.params.id;
  const { reason } = req.body as { reason?: string };
  const note = (reason || 'Bank details or payout verification failed.').trim();
  const nowIso = new Date().toISOString();

  try {
    runTransaction(db, () => {
      const w = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(withdrawalId) as
        | { id: string; user_id: string; source: 'video' | 'referral'; amount: number; reference: string; status: string }
        | undefined;
      if (!w) throw new Error('NOT_FOUND');
      if (w.status !== 'pending') throw new Error('ALREADY_PROCESSED');

      db.prepare(
        "UPDATE withdrawals SET status = 'rejected', admin_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?"
      ).run(note, admin.id, nowIso, w.id);

      db.prepare("UPDATE wallet_transactions SET status = 'rejected' WHERE reference = ?").run(w.reference);

      const wallet = db
        .prepare('SELECT available_balance, referral_balance FROM wallets WHERE user_id = ?')
        .get(w.user_id) as { available_balance: number; referral_balance: number };

      const balanceBefore = w.source === 'video' ? wallet.available_balance : wallet.referral_balance;
      const balanceAfter = balanceBefore + w.amount;

      if (w.source === 'video') {
        db.prepare('UPDATE wallets SET available_balance = available_balance + ?, updated_at = ? WHERE user_id = ?').run(
          w.amount,
          nowIso,
          w.user_id
        );
      } else {
        db.prepare('UPDATE wallets SET referral_balance = referral_balance + ?, updated_at = ? WHERE user_id = ?').run(
          w.amount,
          nowIso,
          w.user_id
        );
      }

      const refundRef = generateReference('RFD');
      db.prepare(`
        INSERT INTO wallet_transactions (
          id, user_id, wallet_type, tx_type, direction, amount,
          balance_before, balance_after, reference, description, related_plan_name, status, created_at
        ) VALUES (?, ?, ?, 'withdrawal_refund', 'credit', ?, ?, ?, ?, ?, '', 'completed', ?)
      `).run(
        crypto.randomUUID(),
        w.user_id,
        w.source,
        w.amount,
        balanceBefore,
        balanceAfter,
        refundRef,
        `Automatic refund for rejected withdrawal ${w.reference}`,
        nowIso
      );

      db.prepare(`
        INSERT INTO notifications (id, recipient_role, user_id, type, title, message, is_read, created_at)
        VALUES (?, 'user', ?, 'withdrawal_rejected', 'Withdrawal Rejected & Refunded', ?, 0, ?)
      `).run(
        crypto.randomUUID(),
        w.user_id,
        `Your ${w.source} withdrawal (${w.reference}) of ₦${w.amount.toLocaleString('en-NG')} was rejected (${note}). The amount has been refunded to your wallet.`,
        nowIso
      );

      writeAuditLog(admin.id, admin.email, 'WITHDRAWAL_REJECTED', 'withdrawal', w.id, {
        reference: w.reference,
        refundRef,
        amount: w.amount,
        source: w.source,
        reason: note,
      });
    });

    res.json({ ok: true });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'NOT_FOUND') {
      res.status(404).json({ error: 'Withdrawal request not found.' });
      return;
    }
    if (code === 'ALREADY_PROCESSED') {
      res.status(409).json({ error: 'This withdrawal has already been processed.' });
      return;
    }
    throw err;
  }
});

// Referral Management & 40% Commission Payouts
adminRouter.get('/referrals', requireAdmin, (_req, res) => {
  const db = getDb();
  const nowIso = new Date().toISOString();

  const payouts = db
    .prepare(`
      SELECT
        rp.*,
        ref.full_name AS referrer_name, ref.username AS referrer_username, ref.email AS referrer_email,
        u.full_name AS referred_name, u.username AS referred_username
      FROM referral_payouts rp
      JOIN profiles ref ON ref.id = rp.referrer_id
      JOIN profiles u ON u.id = rp.referred_user_id
      ORDER BY rp.created_at DESC
    `)
    .all();

  const referrers = db
    .prepare(`
      SELECT
        p.id, p.full_name, p.username, p.referral_code,
        COUNT(DISTINCT r.referred_user_id) AS total_referrals,
        COUNT(DISTINCT CASE
          WHEN EXISTS (
            SELECT 1 FROM user_memberships um
            WHERE um.user_id = r.referred_user_id AND um.status = 'active' AND um.expires_at > ?
          ) THEN r.referred_user_id
        END) AS active_referrals,
        COALESCE(SUM(rp.commission_amount), 0) AS total_commission_earned,
        COALESCE(SUM(CASE WHEN rp.status IN ('pending', 'requested', 'approved') THEN rp.commission_amount ELSE 0 END), 0) AS pending_commission,
        COALESCE(SUM(CASE WHEN rp.status = 'paid' THEN rp.commission_amount ELSE 0 END), 0) AS paid_commission
      FROM profiles p
      JOIN referrals r ON r.referrer_id = p.id
      LEFT JOIN referral_payouts rp ON rp.referrer_id = p.id AND rp.referred_user_id = r.referred_user_id
      WHERE p.is_npc = 0 AND p.role = 'user'
      GROUP BY p.id
      ORDER BY total_commission_earned DESC, total_referrals DESC
    `)
    .all(nowIso);

  const relationships = db
    .prepare(`
      SELECT
        r.id, r.created_at,
        ref.full_name AS referrer_name, ref.username AS referrer_username, ref.referral_code,
        u.full_name AS referred_name, u.username AS referred_username, u.status AS referred_status,
        (
          SELECT mp.name FROM user_memberships um
          JOIN membership_plans mp ON mp.id = um.plan_id
          WHERE um.user_id = u.id AND um.status = 'active' AND um.expires_at > ?
          ORDER BY um.activated_at DESC LIMIT 1
        ) AS active_plan_name
      FROM referrals r
      JOIN profiles ref ON ref.id = r.referrer_id
      JOIN profiles u ON u.id = r.referred_user_id
      ORDER BY r.created_at DESC
    `)
    .all(nowIso);

  res.json({ payouts, referrers, relationships });
});

adminRouter.post('/referrals/payouts/:id/action', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const admin = req.authProfile!;
  const payoutId = req.params.id;
  const { action, note } = req.body as { action?: 'approve' | 'mark_paid' | 'reject'; note?: string };

  if (!action || !['approve', 'mark_paid', 'reject'].includes(action)) {
    res.status(400).json({ error: 'Invalid commission action.' });
    return;
  }

  const nowIso = new Date().toISOString();

  try {
    runTransaction(db, () => {
      const rp = db
        .prepare(`
          SELECT rp.*, ref.username AS referrer_username
          FROM referral_payouts rp
          JOIN profiles ref ON ref.id = rp.referrer_id
          WHERE rp.id = ?
        `)
        .get(payoutId) as
        | {
            id: string;
            referrer_id: string;
            plan_name: string;
            commission_amount: number;
            status: string;
            payout_reference: string | null;
            referrer_username: string;
          }
        | undefined;

      if (!rp) throw new Error('NOT_FOUND');

      if (action === 'approve') {
        if (rp.status !== 'pending' && rp.status !== 'requested') throw new Error('INVALID_STATE');
        const refCode = rp.payout_reference || generateReference('COM');
        db.prepare(`
          UPDATE referral_payouts
          SET status = 'approved', payout_reference = ?, approved_at = ?, reviewed_by = ?
          WHERE id = ?
        `).run(refCode, nowIso, admin.id, rp.id);

        writeAuditLog(admin.id, admin.email, 'COMMISSION_APPROVED', 'referral_payout', rp.id, {
          referrer: rp.referrer_username,
          amount: rp.commission_amount,
          payoutRef: refCode,
        });
      } else if (action === 'mark_paid') {
        if (!['pending', 'requested', 'approved'].includes(rp.status)) throw new Error('INVALID_STATE');
        const refCode = rp.payout_reference || generateReference('COM');

        const wallet = db
          .prepare('SELECT referral_balance FROM wallets WHERE user_id = ?')
          .get(rp.referrer_id) as { referral_balance: number };
        const balanceBefore = wallet.referral_balance;
        const balanceAfter = balanceBefore + rp.commission_amount;

        db.prepare(`
          UPDATE referral_payouts
          SET status = 'paid', payout_reference = ?, approved_at = COALESCE(approved_at, ?), paid_at = ?, reviewed_by = ?
          WHERE id = ?
        `).run(refCode, nowIso, nowIso, admin.id, rp.id);

        db.prepare(`
          UPDATE wallets
          SET referral_balance = referral_balance + ?,
              total_referral_earned = total_referral_earned + ?,
              updated_at = ?
          WHERE user_id = ?
        `).run(rp.commission_amount, rp.commission_amount, nowIso, rp.referrer_id);

        db.prepare(`
          INSERT INTO wallet_transactions (
            id, user_id, wallet_type, tx_type, direction, amount,
            balance_before, balance_after, reference, description, related_plan_name, status, created_at
          ) VALUES (?, ?, 'referral', 'referral_commission', 'credit', ?, ?, ?, ?, ?, ?, 'completed', ?)
        `).run(
          crypto.randomUUID(),
          rp.referrer_id,
          rp.commission_amount,
          balanceBefore,
          balanceAfter,
          refCode,
          `40% Referral commission payout (${rp.plan_name})`,
          rp.plan_name,
          nowIso
        );

        db.prepare(`
          INSERT INTO notifications (id, recipient_role, user_id, type, title, message, is_read, created_at)
          VALUES (?, 'user', ?, 'commission_credited', 'Referral Commission Credited', ?, 0, ?)
        `).run(
          crypto.randomUUID(),
          rp.referrer_id,
          `₦${rp.commission_amount.toLocaleString('en-NG')} referral commission (Ref ${refCode}) has been marked Paid and credited to your Referral Wallet.`,
          nowIso
        );

        writeAuditLog(admin.id, admin.email, 'COMMISSION_PAID', 'referral_payout', rp.id, {
          referrer: rp.referrer_username,
          amount: rp.commission_amount,
          payoutRef: refCode,
        });
      } else if (action === 'reject') {
        if (!['pending', 'requested', 'approved'].includes(rp.status)) throw new Error('INVALID_STATE');
        const reasonText = (note || 'Commission payout request rejected by administrator.').trim();
        db.prepare(`
          UPDATE referral_payouts
          SET status = 'rejected', admin_note = ?, reviewed_by = ?
          WHERE id = ?
        `).run(reasonText, admin.id, rp.id);

        db.prepare(`
          INSERT INTO notifications (id, recipient_role, user_id, type, title, message, is_read, created_at)
          VALUES (?, 'user', ?, 'commission_rejected', 'Commission Payout Rejected', ?, 0, ?)
        `).run(
          crypto.randomUUID(),
          rp.referrer_id,
          `Your ₦${rp.commission_amount.toLocaleString('en-NG')} referral commission payout request was rejected: ${reasonText}`,
          nowIso
        );

        writeAuditLog(admin.id, admin.email, 'COMMISSION_REJECTED', 'referral_payout', rp.id, {
          referrer: rp.referrer_username,
          amount: rp.commission_amount,
          reason: reasonText,
        });
      }
    });

    res.json({ ok: true });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'NOT_FOUND') {
      res.status(404).json({ error: 'Commission payout record not found.' });
      return;
    }
    if (code === 'INVALID_STATE') {
      res.status(409).json({ error: 'Commission payout has already reached a final state.' });
      return;
    }
    throw err;
  }
});

// Transactions Management + CSV Export
adminRouter.get('/transactions', requireAdmin, (req, res) => {
  const db = getDb();
  const q = ((req.query.q as string) || '').trim().toLowerCase();
  const filter = ((req.query.filter as string) || 'all').trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = 20;
  const offset = (page - 1) * pageSize;
  const exportAll = req.query.export === '1';

  const whereParts = ['u.is_npc = 0'];
  const params: Array<string | number> = [];

  if (filter === 'credit' || filter === 'debit') {
    whereParts.push('wt.direction = ?');
    params.push(filter);
  } else if (filter === 'completed' || filter === 'pending' || filter === 'rejected') {
    whereParts.push('wt.status = ?');
    params.push(filter);
  } else if (filter === 'referral_commission') {
    whereParts.push("wt.tx_type = 'referral_commission'");
  }

  if (q) {
    whereParts.push('(LOWER(wt.reference) LIKE ? OR LOWER(u.full_name) LIKE ? OR LOWER(u.username) LIKE ? OR LOWER(wt.description) LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  const whereSql = whereParts.join(' AND ');
  const total = (
    db
      .prepare(`SELECT COUNT(*) as c FROM wallet_transactions wt JOIN profiles u ON u.id = wt.user_id WHERE ${whereSql}`)
      .get(...params) as { c: number }
  ).c;

  const limitClause = exportAll ? '' : 'LIMIT ? OFFSET ?';
  const queryParams = exportAll ? params : [...params, pageSize, offset];

  const transactions = db
    .prepare(`
      SELECT wt.*, u.full_name, u.username, u.email
      FROM wallet_transactions wt
      JOIN profiles u ON u.id = wt.user_id
      WHERE ${whereSql}
      ORDER BY wt.created_at DESC
      ${limitClause}
    `)
    .all(...queryParams);

  res.json({
    transactions,
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  });
});

// Permanent Append-Only Audit Log
adminRouter.get('/audit-logs', requireAdmin, (req, res) => {
  const db = getDb();
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = 25;
  const offset = (page - 1) * pageSize;

  const total = (db.prepare('SELECT COUNT(*) as c FROM audit_logs').get() as { c: number }).c;
  const logs = db
    .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ? OFFSET ?')
    .all(pageSize, offset);

  res.json({
    logs,
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  });
});

// Admin Notifications
adminRouter.get('/notifications', requireAdmin, (_req, res) => {
  const db = getDb();
  const notifications = db
    .prepare(`
      SELECT id, type, title, message, is_read, created_at
      FROM notifications
      WHERE recipient_role = 'admin'
      ORDER BY created_at DESC
      LIMIT 50
    `)
    .all();

  const unreadCount = (
    db.prepare("SELECT COUNT(*) as c FROM notifications WHERE recipient_role = 'admin' AND is_read = 0").get() as {
      c: number;
    }
  ).c;

  res.json({ notifications, unreadCount });
});

adminRouter.post('/notifications/:id/read', requireAdmin, (req, res) => {
  const db = getDb();
  db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_role = 'admin'").run(req.params.id);
  res.json({ ok: true });
});

adminRouter.post('/notifications/read-all', requireAdmin, (_req, res) => {
  const db = getDb();
  db.prepare("UPDATE notifications SET is_read = 1 WHERE recipient_role = 'admin'").run();
  res.json({ ok: true });
});
