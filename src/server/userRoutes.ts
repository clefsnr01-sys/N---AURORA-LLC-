import crypto from 'node:crypto';
import { Router } from 'express';
import {
  generateReference,
  generateUniqueReferralCode,
  getDb,
  getLagosDateString,
  hashPassword,
  hashToken,
  runTransaction,
  signVideoToken,
  verifyPassword,
  verifyVideoToken,
} from '../db/database.ts';
import { type AuthedRequest, clearSession, createSession, peekSessionProfile, requireUser } from './auth.ts';

export const userRouter = Router();

function getActiveMembership(userId: string) {
  const db = getDb();
  const now = new Date().toISOString();
  return db
    .prepare(`
      SELECT
        um.id AS membership_id,
        um.plan_id,
        um.status AS membership_status,
        um.activated_at,
        um.expires_at,
        mp.name AS plan_name,
        mp.short_name AS plan_short_name,
        mp.slug AS plan_slug,
        mp.price AS plan_price,
        mp.per_video_reward,
        mp.video_min_withdrawal,
        mp.daily_video_limit,
        mp.duration_days
      FROM user_memberships um
      JOIN membership_plans mp ON mp.id = um.plan_id
      WHERE um.user_id = ? AND um.status = 'active' AND um.expires_at > ?
      ORDER BY um.activated_at DESC
      LIMIT 1
    `)
    .get(userId, now) as
    | {
        membership_id: string;
        plan_id: string;
        membership_status: string;
        activated_at: string;
        expires_at: string;
        plan_name: string;
        plan_short_name: string;
        plan_slug: string;
        plan_price: number;
        per_video_reward: number;
        video_min_withdrawal: number;
        daily_video_limit: number;
        duration_days: number;
      }
    | undefined;
}

// Public membership plans catalog (database-driven)
userRouter.get('/plans', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT id, slug, name, short_name, price, per_video_reward, video_min_withdrawal,
             duration_days, daily_video_limit, benefits_json, is_available, sort_order
      FROM membership_plans
      ORDER BY sort_order ASC
    `)
    .all() as Array<{
    id: string;
    slug: string;
    name: string;
    short_name: string;
    price: number;
    per_video_reward: number;
    video_min_withdrawal: number;
    duration_days: number;
    daily_video_limit: number;
    benefits_json: string;
    is_available: number;
    sort_order: number;
  }>;

  res.json({
    plans: rows.map((r) => ({
      ...r,
      daily_cap: r.per_video_reward * r.daily_video_limit,
      benefits: JSON.parse(r.benefits_json) as string[],
      is_available: r.is_available === 1,
    })),
  });
});

// Public leaderboard preview (non-PII)
userRouter.get('/public/leaderboard', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT
        p.id,
        p.full_name,
        p.username,
        p.is_npc,
        (w.total_video_earned + w.total_referral_earned) AS total_earned
      FROM profiles p
      JOIN wallets w ON w.user_id = p.id
      WHERE p.role = 'user' AND p.status = 'active'
      ORDER BY total_earned DESC, p.created_at ASC
      LIMIT 25
    `)
    .all() as Array<{ id: string; full_name: string; username: string; is_npc: number; total_earned: number }>;

  res.json({
    entries: rows.map((r, i) => ({
      rank: i + 1,
      id: r.id,
      full_name: r.full_name,
      username: r.username,
      is_npc: r.is_npc === 1,
      total_earned: r.total_earned,
    })),
  });
});

// User registration
userRouter.post('/auth/register', (req, res) => {
  const db = getDb();
  const { fullName, username, email, phone, password, referralCode } = req.body as Record<string, string | undefined>;

  const cleanName = (fullName || '').trim();
  const cleanUsername = (username || '').trim().toLowerCase();
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanPhone = (phone || '').trim();
  let cleanRef = (referralCode || '').trim();
  if (cleanRef.includes('ref=')) {
    const match = cleanRef.match(/[?&]ref=([A-Za-z0-9_-]+)/i);
    if (match?.[1]) cleanRef = match[1];
  }
  cleanRef = cleanRef.toUpperCase();

  if (cleanName.length < 2 || cleanName.length > 100) {
    res.status(400).json({ error: 'Please enter your full name (2–100 characters).' });
    return;
  }
  if (!/^[a-z0-9_.-]{3,30}$/.test(cleanUsername)) {
    res.status(400).json({
      error: 'Username must be 3–30 characters using only letters, numbers, underscores, dots, or hyphens (no spaces).',
    });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (cleanPhone.length < 7 || cleanPhone.length > 20) {
    res.status(400).json({ error: 'Please enter a valid Nigerian or international phone number.' });
    return;
  }
  if (!password || password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  let referrerId: string | null = null;
  if (cleanRef) {
    const refUser = db
      .prepare("SELECT id FROM profiles WHERE UPPER(referral_code) = ? AND is_npc = 0 AND role = 'user' AND status = 'active'")
      .get(cleanRef) as { id: string } | undefined;
    if (!refUser) {
      res.status(400).json({ error: 'Invalid or inactive referral code. Leave it blank if you do not have one.' });
      return;
    }
    referrerId = refUser.id;
  }

  const dupEmail = db.prepare('SELECT id FROM profiles WHERE LOWER(email) = ?').get(cleanEmail);
  if (dupEmail) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const dupUser = db.prepare('SELECT id FROM profiles WHERE LOWER(username) = ?').get(cleanUsername);
  if (dupUser) {
    res.status(409).json({ error: 'That username is already taken.' });
    return;
  }

  const userId = crypto.randomUUID();
  const walletId = crypto.randomUUID();
  const newRefCode = generateUniqueReferralCode(db);
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  runTransaction(db, () => {
    db.prepare(`
      INSERT INTO profiles (
        id, full_name, username, email, phone, password_hash, role, status,
        referral_code, referred_by, is_npc, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'user', 'active', ?, ?, 0, ?, ?)
    `).run(userId, cleanName, cleanUsername, cleanEmail, cleanPhone, passwordHash, newRefCode, referrerId, now, now);

    db.prepare(`
      INSERT INTO wallets (
        id, user_id, available_balance, referral_balance, total_video_earned,
        total_referral_earned, total_withdrawn, updated_at
      ) VALUES (?, ?, 0, 0, 0, 0, 0, ?)
    `).run(walletId, userId, now);

    if (referrerId) {
      db.prepare(`
        INSERT INTO referrals (id, referrer_id, referred_user_id, created_at)
        VALUES (?, ?, ?, ?)
      `).run(crypto.randomUUID(), referrerId, userId, now);
    }

    db.prepare(`
      INSERT INTO notifications (id, recipient_role, user_id, type, title, message, is_read, created_at)
      VALUES (?, 'admin', NULL, 'new_user', 'New Member Registered', ?, 0, ?)
    `).run(crypto.randomUUID(), `${cleanName} (@${cleanUsername}) joined N-AURORA.`, now);
  });

  const token = createSession(req, res, userId, 'user');
  const profile = db
    .prepare(`
      SELECT id, full_name, username, email, phone, role, status, referral_code, referred_by,
             bank_name, account_number, account_name, created_at
      FROM profiles WHERE id = ?
    `)
    .get(userId);
  const wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(userId);

  res.status(201).json({
    token,
    user: profile,
    wallet,
    activeMembership: null,
    unreadNotifications: 0,
  });
});

// User login
userRouter.post('/auth/login', (req, res) => {
  const db = getDb();
  const { identifier, password } = req.body as { identifier?: string; password?: string };
  const cleanId = (identifier || '').trim().toLowerCase();

  if (!cleanId || !password) {
    res.status(400).json({ error: 'Email or username and password are required.' });
    return;
  }

  const row = db
    .prepare(`
      SELECT id, full_name, username, email, phone, password_hash, role, status,
             referral_code, referred_by, is_npc, bank_name, account_number, account_name, created_at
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
        referred_by: string | null;
        is_npc: number;
        bank_name: string;
        account_number: string;
        account_name: string;
        created_at: string;
      }
    | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid credentials. Please check your email/username and password.' });
    return;
  }

  if (row.role === 'admin') {
    res.status(403).json({ error: 'Please sign in with a standard member account.' });
    return;
  }

  if (row.status !== 'active') {
    res.status(403).json({
      error:
        row.status === 'suspended'
          ? 'Your account has been suspended. Please contact support.'
          : 'Your account is deactivated.',
    });
    return;
  }

  const token = createSession(req, res, row.id, 'user');
  const { password_hash: _ph, is_npc: _npc, ...safeUser } = row;
  const wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(row.id);
  const activeMembership = getActiveMembership(row.id) || null;
  const unreadNotifications = (
    db
      .prepare("SELECT COUNT(*) as c FROM notifications WHERE recipient_role = 'user' AND user_id = ? AND is_read = 0")
      .get(row.id) as { c: number }
  ).c;

  res.json({ token, user: safeUser, wallet, activeMembership, unreadNotifications });
});

userRouter.post('/auth/logout', (req, res) => {
  clearSession(req, res, 'user');
  res.json({ ok: true });
});

userRouter.post('/auth/forgot-password', (req, res) => {
  const db = getDb();
  const { email, phone } = req.body as { email?: string; phone?: string };
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanPhone = (phone || '').replace(/\s+/g, '');

  if (!cleanEmail || !cleanPhone) {
    res.status(400).json({ error: 'Please enter both your registered email and phone number.' });
    return;
  }

  const user = db
    .prepare("SELECT id, phone FROM profiles WHERE LOWER(email) = ? AND is_npc = 0 AND role = 'user'")
    .get(cleanEmail) as { id: string; phone: string } | undefined;

  if (!user || user.phone.replace(/\s+/g, '') !== cleanPhone) {
    res.status(404).json({ error: 'No member account matched that email and phone number.' });
    return;
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 15 * 60000).toISOString();

  db.prepare(`
    INSERT INTO password_resets (id, user_id, scope, token_hash, expires_at, used, created_at)
    VALUES (?, ?, 'user', ?, ?, 0, ?)
  `).run(crypto.randomUUID(), user.id, hashToken(rawToken), expiresAt, now.toISOString());

  res.json({
    ok: true,
    resetToken: rawToken,
    message: 'Identity verified. Use the reset form to choose a new password within 15 minutes.',
  });
});

userRouter.post('/auth/reset-password', (req, res) => {
  const db = getDb();
  const { token, newPassword } = req.body as { token?: string; newPassword?: string };
  if (!token || !newPassword || newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: 'Valid reset token and a new password (min 8 chars) are required.' });
    return;
  }

  const row = db
    .prepare("SELECT id, user_id, expires_at, used FROM password_resets WHERE token_hash = ? AND scope = 'user'")
    .get(hashToken(token)) as { id: string; user_id: string; expires_at: string; used: number } | undefined;

  if (!row || row.used === 1 || new Date(row.expires_at).getTime() <= Date.now()) {
    res.status(400).json({ error: 'Reset token is invalid or has expired.' });
    return;
  }

  const now = new Date().toISOString();
  const passwordHash = hashPassword(newPassword);

  runTransaction(db, () => {
    db.prepare('UPDATE profiles SET password_hash = ?, updated_at = ? WHERE id = ?').run(passwordHash, now, row.user_id);
    db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(row.id);
    db.prepare("DELETE FROM sessions WHERE user_id = ? AND scope = 'user'").run(row.user_id);
  });

  res.json({ ok: true, message: 'Password updated successfully. You may now sign in.' });
});

userRouter.get('/auth/session', (req, res) => {
  const user = peekSessionProfile(req, res, 'user');
  if (!user) {
    res.json({ authenticated: false, user: null });
    return;
  }
  const db = getDb();
  const wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(user.id);
  const activeMembership = getActiveMembership(user.id) || null;
  const unreadCount = (
    db
      .prepare("SELECT COUNT(*) as c FROM notifications WHERE recipient_role = 'user' AND user_id = ? AND is_read = 0")
      .get(user.id) as { c: number }
  ).c;

  res.json({
    authenticated: true,
    user,
    wallet,
    activeMembership,
    unreadNotifications: unreadCount,
  });
});

userRouter.get('/auth/me', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;
  const wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(user.id);
  const activeMembership = getActiveMembership(user.id) || null;
  const unreadCount = (
    db
      .prepare("SELECT COUNT(*) as c FROM notifications WHERE recipient_role = 'user' AND user_id = ? AND is_read = 0")
      .get(user.id) as { c: number }
  ).c;

  res.json({ user, wallet, activeMembership, unreadNotifications: unreadCount });
});

// Dashboard overview
userRouter.get('/dashboard', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;
  const today = getLagosDateString();

  const wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(user.id);
  const activeMembership = getActiveMembership(user.id) || null;

  const todayStats = db
    .prepare(`
      SELECT COUNT(*) AS count, COALESCE(SUM(reward_amount), 0) AS earned
      FROM video_completions
      WHERE user_id = ? AND watch_date = ?
    `)
    .get(user.id, today) as { count: number; earned: number };

  const recentTx = db
    .prepare(`
      SELECT id, wallet_type, tx_type, direction, amount, balance_before, balance_after,
             reference, description, related_plan_name, status, created_at
      FROM wallet_transactions
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT 8
    `)
    .all(user.id);

  const referralSummary = db
    .prepare(`
      SELECT
        (SELECT COUNT(*) FROM referrals WHERE referrer_id = ?) AS total_referrals,
        (SELECT COALESCE(SUM(commission_amount), 0) FROM referral_payouts WHERE referrer_id = ? AND status = 'paid') AS paid_commission,
        (SELECT COALESCE(SUM(commission_amount), 0) FROM referral_payouts WHERE referrer_id = ? AND status IN ('pending', 'requested', 'approved')) AS pending_commission
    `)
    .get(user.id, user.id, user.id);

  const pendingPayments = (
    db.prepare("SELECT COUNT(*) as c FROM payments WHERE user_id = ? AND status = 'pending'").get(user.id) as {
      c: number;
    }
  ).c;

  res.json({
    user,
    wallet,
    activeMembership,
    todayStats: {
      videosWatched: todayStats.count,
      dailyLimit: activeMembership?.daily_video_limit ?? 5,
      earnedToday: todayStats.earned,
      dailyCap: activeMembership ? activeMembership.per_video_reward * activeMembership.daily_video_limit : 0,
    },
    recentTransactions: recentTx,
    referralSummary,
    pendingPayments,
  });
});

function buildWhatsAppVerification(
  rawNumber: string,
  details: { fullName: string; username: string; planName: string; amount: number; reference: string }
) {
  let waDigits = rawNumber.replace(/[^0-9]/g, '');
  if (/^0\d{10}$/.test(waDigits)) {
    waDigits = `234${waDigits.slice(1)}`;
  }
  if (!waDigits) {
    waDigits = '2348025901567';
  }
  const localNumber = waDigits.startsWith('234') && waDigits.length === 13 ? `0${waDigits.slice(3)}` : rawNumber;
  const intlNumber = waDigits.startsWith('234') && waDigits.length === 13
    ? `+234 ${waDigits.slice(3, 6)} ${waDigits.slice(6, 9)} ${waDigits.slice(9)}`
    : rawNumber;
  const messageText = `Hello N-AURORA Admin, I want to verify my membership payment.\n\nName: ${details.fullName}\nUsername: @${details.username}\nPlan: ${details.planName}\nAmount: ₦${details.amount.toLocaleString('en-NG')}\nReference: ${details.reference}`;
  const whatsappUrl = `https://wa.me/${waDigits}?text=${encodeURIComponent(messageText)}`;

  return {
    whatsappNumber: localNumber,
    whatsappInternational: intlNumber,
    whatsappUrl,
    whatsappMessage: messageText,
  };
}

// Payments (Manual WhatsApp Verification)
userRouter.post('/payments/create', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;
  const { planId } = req.body as { planId?: string };

  if (!planId) {
    res.status(400).json({ error: 'Please select a membership plan.' });
    return;
  }

  const plan = db
    .prepare('SELECT id, name, short_name, price, is_available FROM membership_plans WHERE id = ?')
    .get(planId) as
    | { id: string; name: string; short_name: string; price: number; is_available: number }
    | undefined;

  if (!plan) {
    res.status(404).json({ error: 'Selected membership plan was not found.' });
    return;
  }
  if (plan.is_available !== 1) {
    res.status(400).json({ error: 'This membership plan is currently unavailable.' });
    return;
  }

  const whatsappRow = db.prepare("SELECT value FROM platform_settings WHERE key = 'whatsapp_number'").get() as
    | { value: string }
    | undefined;
  const rawWhatsapp = whatsappRow?.value || '+234 802 590 1567';

  const paymentId = crypto.randomUUID();
  const reference = generateReference('PAY');
  const now = new Date().toISOString();

  runTransaction(db, () => {
    db.prepare(`
      INSERT INTO payments (id, user_id, plan_id, amount, reference, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'pending', ?)
    `).run(paymentId, user.id, plan.id, plan.price, reference, now);

    db.prepare(`
      INSERT INTO notifications (id, recipient_role, user_id, type, title, message, is_read, created_at)
      VALUES (?, 'admin', NULL, 'new_payment', 'New Payment Verification Request', ?, 0, ?)
    `).run(
      crypto.randomUUID(),
      `${user.full_name} (@${user.username}) initiated ${plan.name} (₦${plan.price.toLocaleString('en-NG')}) · Ref ${reference}`,
      now
    );
  });

  const wa = buildWhatsAppVerification(rawWhatsapp, {
    fullName: user.full_name,
    username: user.username,
    planName: plan.name,
    amount: plan.price,
    reference,
  });

  res.status(201).json({
    payment: {
      id: paymentId,
      plan_id: plan.id,
      plan_name: plan.name,
      amount: plan.price,
      reference,
      status: 'pending',
      created_at: now,
    },
    ...wa,
  });
});

userRouter.get('/payments', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;
  const whatsappRow = db.prepare("SELECT value FROM platform_settings WHERE key = 'whatsapp_number'").get() as
    | { value: string }
    | undefined;
  const rawWhatsapp = whatsappRow?.value || '+234 802 590 1567';

  const rows = db
    .prepare(`
      SELECT p.id, p.plan_id, p.amount, p.reference, p.status, p.admin_note, p.reviewed_at, p.created_at,
             mp.name AS plan_name, mp.short_name AS plan_short_name
      FROM payments p
      JOIN membership_plans mp ON mp.id = p.plan_id
      WHERE p.user_id = ?
      ORDER BY p.created_at DESC
    `)
    .all(user.id) as Array<{
    id: string;
    plan_id: string;
    amount: number;
    reference: string;
    status: string;
    admin_note: string;
    reviewed_at: string | null;
    created_at: string;
    plan_name: string;
    plan_short_name: string;
  }>;

  res.json({
    payments: rows.map((row) => {
      const wa = buildWhatsAppVerification(rawWhatsapp, {
        fullName: user.full_name,
        username: user.username,
        planName: row.plan_name,
        amount: row.amount,
        reference: row.reference,
      });
      return {
        ...row,
        whatsappUrl: wa.whatsappUrl,
        whatsappNumber: wa.whatsappNumber,
      };
    }),
  });
});

// Watch & Earn (Server-verified HMAC tokens)
userRouter.get('/videos', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;
  const today = getLagosDateString();
  const activeMembership = getActiveMembership(user.id) || null;

  const videos = db
    .prepare(`
      SELECT id, title, sponsor, category, description, thumbnail_url, duration_seconds, sort_order
      FROM videos
      WHERE is_active = 1
      ORDER BY sort_order ASC
    `)
    .all() as Array<{
    id: string;
    title: string;
    sponsor: string;
    category: string;
    description: string;
    thumbnail_url: string;
    duration_seconds: number;
    sort_order: number;
  }>;

  const completedRows = db
    .prepare('SELECT video_id, reward_amount, created_at FROM video_completions WHERE user_id = ? AND watch_date = ?')
    .all(user.id, today) as Array<{ video_id: string; reward_amount: number; created_at: string }>;

  const completedMap = new Map(completedRows.map((r) => [r.video_id, r]));
  const earnedToday = completedRows.reduce((sum, r) => sum + r.reward_amount, 0);

  res.json({
    activeMembership,
    today,
    videosWatchedToday: completedRows.length,
    dailyLimit: activeMembership?.daily_video_limit ?? 5,
    earnedToday,
    dailyCap: activeMembership ? activeMembership.per_video_reward * activeMembership.daily_video_limit : 0,
    videos: videos.map((v) => ({
      ...v,
      completedToday: completedMap.has(v.id),
      completedAt: completedMap.get(v.id)?.created_at || null,
    })),
  });
});

userRouter.post('/videos/:id/start', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;
  const videoId = req.params.id;
  const today = getLagosDateString();

  const activeMembership = getActiveMembership(user.id);
  if (!activeMembership) {
    res.status(403).json({ error: 'An active subscription is required to earn from videos.' });
    return;
  }

  const video = db
    .prepare('SELECT id, title, duration_seconds, is_active FROM videos WHERE id = ?')
    .get(videoId) as { id: string; title: string; duration_seconds: number; is_active: number } | undefined;

  if (!video || video.is_active !== 1) {
    res.status(404).json({ error: 'Video not found or unavailable.' });
    return;
  }

  const already = db
    .prepare('SELECT id FROM video_completions WHERE user_id = ? AND video_id = ? AND watch_date = ?')
    .get(user.id, videoId, today);
  if (already) {
    res.status(409).json({ error: 'You have already earned the reward for this video today.' });
    return;
  }

  const todayStats = db
    .prepare('SELECT COUNT(*) AS count, COALESCE(SUM(reward_amount), 0) AS earned FROM video_completions WHERE user_id = ? AND watch_date = ?')
    .get(user.id, today) as { count: number; earned: number };

  if (todayStats.count >= activeMembership.daily_video_limit) {
    res.status(400).json({ error: `Daily limit reached (${activeMembership.daily_video_limit} videos/day).` });
    return;
  }

  const dailyCap = activeMembership.per_video_reward * activeMembership.daily_video_limit;
  if (todayStats.earned + activeMembership.per_video_reward > dailyCap) {
    res.status(400).json({ error: 'Daily earning cap reached for your membership plan.' });
    return;
  }

  const startedAt = Date.now();
  const token = signVideoToken(db, {
    uid: user.id,
    videoId: video.id,
    startedAt,
    durationSeconds: video.duration_seconds,
    nonce: crypto.randomUUID(),
    exp: startedAt + (video.duration_seconds + 600) * 1000,
  });

  res.json({
    sessionToken: token,
    durationSeconds: video.duration_seconds,
    rewardAmount: activeMembership.per_video_reward,
  });
});

userRouter.post('/videos/:id/claim', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;
  const videoId = req.params.id;
  const { sessionToken } = req.body as { sessionToken?: string };

  const activeMembership = getActiveMembership(user.id);
  if (!activeMembership) {
    res.status(403).json({ error: 'An active subscription is required to earn from videos.' });
    return;
  }

  const payload = verifyVideoToken(db, sessionToken || '');
  if (!payload || payload.uid !== user.id || payload.videoId !== videoId) {
    res.status(403).json({ error: 'Invalid or tampered watch session token.' });
    return;
  }

  const nowMs = Date.now();
  if (nowMs > payload.exp) {
    res.status(400).json({ error: 'Watch session expired. Please watch the video again.' });
    return;
  }

  const elapsedMs = nowMs - payload.startedAt;
  const requiredMs = payload.durationSeconds * 1000;
  if (elapsedMs < requiredMs) {
    const remainingSec = Math.ceil((requiredMs - elapsedMs) / 1000);
    res.status(400).json({ error: `Please finish watching the video (${remainingSec}s remaining).` });
    return;
  }

  const video = db.prepare('SELECT id, title, is_active FROM videos WHERE id = ?').get(videoId) as
    | { id: string; title: string; is_active: number }
    | undefined;
  if (!video || video.is_active !== 1) {
    res.status(404).json({ error: 'Video not found.' });
    return;
  }

  const today = getLagosDateString();
  const nowIso = new Date().toISOString();
  const txReference = generateReference('VID');

  try {
    const result = runTransaction(db, () => {
      const membershipNow = getActiveMembership(user.id);
      if (!membershipNow) {
        throw new Error('NO_SUBSCRIPTION');
      }

      const todayStats = db
        .prepare('SELECT COUNT(*) AS count, COALESCE(SUM(reward_amount), 0) AS earned FROM video_completions WHERE user_id = ? AND watch_date = ?')
        .get(user.id, today) as { count: number; earned: number };

      if (todayStats.count >= membershipNow.daily_video_limit) {
        throw new Error('DAILY_LIMIT');
      }

      const reward = membershipNow.per_video_reward;
      const dailyCap = reward * membershipNow.daily_video_limit;
      if (todayStats.earned + reward > dailyCap) {
        throw new Error('DAILY_CAP');
      }

      const duplicate = db
        .prepare('SELECT id FROM video_completions WHERE user_id = ? AND video_id = ? AND watch_date = ?')
        .get(user.id, videoId, today);
      if (duplicate) {
        throw new Error('ALREADY_WATCHED');
      }

      const usedNonce = db
        .prepare('SELECT id FROM video_completions WHERE session_nonce = ?')
        .get(payload.nonce);
      if (usedNonce) {
        throw new Error('TOKEN_REUSED');
      }

      const wallet = db
        .prepare('SELECT id, available_balance FROM wallets WHERE user_id = ?')
        .get(user.id) as { id: string; available_balance: number };

      const balanceBefore = wallet.available_balance;
      const balanceAfter = balanceBefore + reward;

      db.prepare(`
        INSERT INTO video_completions (id, user_id, video_id, watch_date, reward_amount, plan_name, session_nonce, tx_reference, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(crypto.randomUUID(), user.id, videoId, today, reward, membershipNow.plan_name, payload.nonce, txReference, nowIso);

      db.prepare(`
        UPDATE wallets
        SET available_balance = available_balance + ?,
            total_video_earned = total_video_earned + ?,
            updated_at = ?
        WHERE user_id = ?
      `).run(reward, reward, nowIso, user.id);

      db.prepare(`
        INSERT INTO wallet_transactions (
          id, user_id, wallet_type, tx_type, direction, amount,
          balance_before, balance_after, reference, description, related_plan_name, status, created_at
        ) VALUES (?, ?, 'video', 'video_reward', 'credit', ?, ?, ?, ?, ?, ?, 'completed', ?)
      `).run(
        crypto.randomUUID(),
        user.id,
        reward,
        balanceBefore,
        balanceAfter,
        txReference,
        `Video reward: ${video.title}`,
        membershipNow.plan_name,
        nowIso
      );

      return { reward, balanceAfter, txReference };
    });

    res.json({
      ok: true,
      rewardAmount: result.reward,
      newVideoBalance: result.balanceAfter,
      reference: result.txReference,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'NO_SUBSCRIPTION') {
      res.status(403).json({ error: 'An active subscription is required to earn from videos.' });
      return;
    }
    if (code === 'DAILY_LIMIT') {
      res.status(400).json({ error: 'Daily video limit reached.' });
      return;
    }
    if (code === 'DAILY_CAP') {
      res.status(400).json({ error: 'Daily earning cap reached.' });
      return;
    }
    if (code === 'ALREADY_WATCHED' || code === 'TOKEN_REUSED' || code.includes('UNIQUE constraint')) {
      res.status(409).json({ error: 'This video reward has already been claimed today.' });
      return;
    }
    throw err;
  }
});

// Separate Wallets: Video Wallet & Referral Wallet
userRouter.get('/wallets/video', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;
  const wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(user.id);
  const activeMembership = getActiveMembership(user.id) || null;

  const transactions = db
    .prepare(`
      SELECT id, tx_type, direction, amount, balance_before, balance_after, reference, description, related_plan_name, status, created_at
      FROM wallet_transactions
      WHERE user_id = ? AND wallet_type = 'video'
      ORDER BY created_at DESC
      LIMIT 50
    `)
    .all(user.id);

  const withdrawals = db
    .prepare(`
      SELECT id, amount, bank_name, account_number, account_name, reference, status, admin_note, reviewed_at, created_at
      FROM withdrawals
      WHERE user_id = ? AND source = 'video'
      ORDER BY created_at DESC
    `)
    .all(user.id);

  res.json({ wallet, activeMembership, transactions, withdrawals });
});

userRouter.get('/wallets/referral', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;
  const wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(user.id);

  const commissions = db
    .prepare(`
      SELECT rp.id, rp.plan_name, rp.payment_amount, rp.commission_rate, rp.commission_amount,
             rp.status, rp.payout_reference, rp.admin_note, rp.requested_at, rp.approved_at, rp.paid_at, rp.created_at,
             p.full_name AS referred_name, p.username AS referred_username
      FROM referral_payouts rp
      JOIN profiles p ON p.id = rp.referred_user_id
      WHERE rp.referrer_id = ?
      ORDER BY rp.created_at DESC
    `)
    .all(user.id);

  const withdrawals = db
    .prepare(`
      SELECT id, amount, bank_name, account_number, account_name, reference, status, admin_note, reviewed_at, created_at
      FROM withdrawals
      WHERE user_id = ? AND source = 'referral'
      ORDER BY created_at DESC
    `)
    .all(user.id);

  const transactions = db
    .prepare(`
      SELECT id, tx_type, direction, amount, balance_before, balance_after, reference, description, related_plan_name, status, created_at
      FROM wallet_transactions
      WHERE user_id = ? AND wallet_type = 'referral'
      ORDER BY created_at DESC
      LIMIT 50
    `)
    .all(user.id);

  res.json({ wallet, commissions, withdrawals, transactions });
});

// Withdrawals (enforces plan minimum for video wallet, NO minimum for referral wallet)
userRouter.post('/withdrawals', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;
  const { source, amount, bankName, accountNumber, accountName } = req.body as {
    source?: 'video' | 'referral';
    amount?: number;
    bankName?: string;
    accountNumber?: string;
    accountName?: string;
  };

  if (source !== 'video' && source !== 'referral') {
    res.status(400).json({ error: 'Invalid withdrawal wallet source.' });
    return;
  }

  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    res.status(400).json({ error: 'Please enter a valid positive withdrawal amount.' });
    return;
  }

  const cleanBank = (bankName || '').trim();
  const cleanAcctNo = (accountNumber || '').trim();
  const cleanAcctName = (accountName || '').trim();

  if (cleanBank.length < 2 || !/^\d{10}$/.test(cleanAcctNo) || cleanAcctName.length < 2) {
    res.status(400).json({ error: 'Please enter a valid bank name, 10-digit NUBAN account number, and account name.' });
    return;
  }

  const reference = generateReference('WDR');
  const now = new Date().toISOString();

  try {
    const result = runTransaction(db, () => {
      const wallet = db
        .prepare('SELECT available_balance, referral_balance FROM wallets WHERE user_id = ?')
        .get(user.id) as { available_balance: number; referral_balance: number };

      let balanceBefore = 0;
      let planName = '';

      if (source === 'video') {
        const activeMembership = getActiveMembership(user.id);
        if (!activeMembership) {
          throw new Error('NO_ACTIVE_PLAN');
        }
        planName = activeMembership.plan_name;
        if (numAmount < activeMembership.video_min_withdrawal) {
          throw new Error(`MIN_WITHDRAWAL:${activeMembership.video_min_withdrawal}`);
        }
        if (numAmount > wallet.available_balance) {
          throw new Error('INSUFFICIENT_VIDEO_BALANCE');
        }
        balanceBefore = wallet.available_balance;
        db.prepare('UPDATE wallets SET available_balance = available_balance - ?, updated_at = ? WHERE user_id = ?').run(
          numAmount,
          now,
          user.id
        );
      } else {
        if (numAmount > wallet.referral_balance) {
          throw new Error('INSUFFICIENT_REFERRAL_BALANCE');
        }
        balanceBefore = wallet.referral_balance;
        db.prepare('UPDATE wallets SET referral_balance = referral_balance - ?, updated_at = ? WHERE user_id = ?').run(
          numAmount,
          now,
          user.id
        );
      }

      const balanceAfter = balanceBefore - numAmount;
      const withdrawalId = crypto.randomUUID();

      db.prepare(`
        INSERT INTO withdrawals (id, user_id, source, amount, bank_name, account_number, account_name, reference, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
      `).run(withdrawalId, user.id, source, numAmount, cleanBank, cleanAcctNo, cleanAcctName, reference, now);

      db.prepare(`
        INSERT INTO wallet_transactions (
          id, user_id, wallet_type, tx_type, direction, amount,
          balance_before, balance_after, reference, description, related_plan_name, status, created_at
        ) VALUES (?, ?, ?, 'withdrawal_request', 'debit', ?, ?, ?, ?, ?, ?, 'pending', ?)
      `).run(
        crypto.randomUUID(),
        user.id,
        source,
        numAmount,
        balanceBefore,
        balanceAfter,
        reference,
        `${source === 'video' ? 'Video' : 'Referral'} wallet withdrawal to ${cleanBank} (${cleanAcctNo})`,
        planName,
        now
      );

      db.prepare(`
        INSERT INTO notifications (id, recipient_role, user_id, type, title, message, is_read, created_at)
        VALUES (?, 'admin', NULL, 'new_withdrawal', 'New Withdrawal Request', ?, 0, ?)
      `).run(
        crypto.randomUUID(),
        `${user.full_name} requested ₦${numAmount.toLocaleString('en-NG')} from ${source} wallet · Ref ${reference}`,
        now
      );

      return { withdrawalId, reference, balanceAfter };
    });

    res.status(201).json({ ok: true, withdrawal: result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'NO_ACTIVE_PLAN') {
      res.status(400).json({ error: 'An active membership plan is required to withdraw from your Video Wallet.' });
      return;
    }
    if (msg.startsWith('MIN_WITHDRAWAL:')) {
      const min = Number(msg.split(':')[1]);
      res.status(400).json({ error: `Minimum video withdrawal for your current plan is ₦${min.toLocaleString('en-NG')}.` });
      return;
    }
    if (msg === 'INSUFFICIENT_VIDEO_BALANCE') {
      res.status(400).json({ error: 'Insufficient Video Wallet balance.' });
      return;
    }
    if (msg === 'INSUFFICIENT_REFERRAL_BALANCE') {
      res.status(400).json({ error: 'Insufficient Referral Wallet balance.' });
      return;
    }
    throw err;
  }
});

// Referrals & 40% commission payout request
userRouter.get('/referrals', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;
  const now = new Date().toISOString();

  const referredUsers = db
    .prepare(`
      SELECT p.id, p.full_name, p.username, p.status, p.created_at,
        (
          SELECT mp.name FROM user_memberships um
          JOIN membership_plans mp ON mp.id = um.plan_id
          WHERE um.user_id = p.id AND um.status = 'active' AND um.expires_at > ?
          ORDER BY um.activated_at DESC LIMIT 1
        ) AS active_plan_name
      FROM referrals r
      JOIN profiles p ON p.id = r.referred_user_id
      WHERE r.referrer_id = ?
      ORDER BY r.created_at DESC
    `)
    .all(now, user.id);

  const commissions = db
    .prepare(`
      SELECT rp.id, rp.plan_name, rp.payment_amount, rp.commission_rate, rp.commission_amount,
             rp.status, rp.payout_reference, rp.admin_note, rp.requested_at, rp.approved_at, rp.paid_at, rp.created_at,
             p.full_name AS referred_name, p.username AS referred_username
      FROM referral_payouts rp
      JOIN profiles p ON p.id = rp.referred_user_id
      WHERE rp.referrer_id = ?
      ORDER BY rp.created_at DESC
    `)
    .all(user.id);

  res.json({
    referralCode: user.referral_code,
    referredUsers,
    commissions,
  });
});

userRouter.post('/referrals/payouts/:id/request', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;
  const payoutId = req.params.id;
  const now = new Date().toISOString();

  const payout = db
    .prepare('SELECT id, referrer_id, commission_amount, plan_name, status FROM referral_payouts WHERE id = ?')
    .get(payoutId) as
    | { id: string; referrer_id: string; commission_amount: number; plan_name: string; status: string }
    | undefined;

  if (!payout || payout.referrer_id !== user.id) {
    res.status(404).json({ error: 'Commission record not found.' });
    return;
  }
  if (payout.status !== 'pending') {
    res.status(400).json({ error: `Payout already in '${payout.status}' state.` });
    return;
  }

  const payoutRef = generateReference('COM');
  runTransaction(db, () => {
    db.prepare(`
      UPDATE referral_payouts
      SET status = 'requested', payout_reference = ?, requested_at = ?
      WHERE id = ? AND status = 'pending'
    `).run(payoutRef, now, payoutId);

    db.prepare(`
      INSERT INTO notifications (id, recipient_role, user_id, type, title, message, is_read, created_at)
      VALUES (?, 'admin', NULL, 'commission_request', 'Referral Payout Requested', ?, 0, ?)
    `).run(
      crypto.randomUUID(),
      `${user.full_name} (@${user.username}) requested ₦${payout.commission_amount.toLocaleString('en-NG')} commission payout (${payout.plan_name}) · Ref ${payoutRef}`,
      now
    );
  });

  res.json({ ok: true, payoutReference: payoutRef });
});

// Leaderboard: top 199 NPCs/users PLUS signed-in user's own row with true rank
userRouter.get('/leaderboard', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;

  const allRanked = db
    .prepare(`
      SELECT
        p.id,
        p.full_name,
        p.username,
        p.is_npc,
        (w.total_video_earned + w.total_referral_earned) AS total_earned
      FROM profiles p
      JOIN wallets w ON w.user_id = p.id
      WHERE p.role = 'user' AND p.status = 'active'
      ORDER BY total_earned DESC, p.created_at ASC
    `)
    .all() as Array<{ id: string; full_name: string; username: string; is_npc: number; total_earned: number }>;

  let currentUserEntry: {
    rank: number;
    id: string;
    full_name: string;
    username: string;
    is_npc: boolean;
    total_earned: number;
  } | null = null;

  const entries = allRanked.slice(0, 199).map((r, idx) => {
    const entry = {
      rank: idx + 1,
      id: r.id,
      full_name: r.full_name,
      username: r.username,
      is_npc: r.is_npc === 1,
      total_earned: r.total_earned,
      isCurrentUser: r.id === user.id,
    };
    if (r.id === user.id) currentUserEntry = entry;
    return entry;
  });

  if (!currentUserEntry) {
    const idx = allRanked.findIndex((r) => r.id === user.id);
    if (idx !== -1) {
      const r = allRanked[idx];
      currentUserEntry = {
        rank: idx + 1,
        id: r.id,
        full_name: r.full_name,
        username: r.username,
        is_npc: false,
        total_earned: r.total_earned,
      };
    }
  }

  res.json({ entries, currentUserEntry, totalParticipants: allRanked.length });
});

// Profile updates (strictly column-scoped; never updates role/status/balances)
userRouter.patch('/profile', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;
  const { fullName, phone, bankName, accountNumber, accountName } = req.body as Record<string, string | undefined>;

  const cleanName = (fullName ?? user.full_name).trim();
  const cleanPhone = (phone ?? user.phone).trim();
  const cleanBank = (bankName ?? user.bank_name).trim();
  const cleanAcctNo = (accountNumber ?? user.account_number).trim();
  const cleanAcctName = (accountName ?? user.account_name).trim();

  if (cleanName.length < 2 || cleanName.length > 100) {
    res.status(400).json({ error: 'Full name must be between 2 and 100 characters.' });
    return;
  }
  if (cleanAcctNo && !/^\d{10}$/.test(cleanAcctNo)) {
    res.status(400).json({ error: 'Account number must be exactly 10 digits.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE profiles
    SET full_name = ?, phone = ?, bank_name = ?, account_number = ?, account_name = ?, updated_at = ?
    WHERE id = ?
  `).run(cleanName, cleanPhone, cleanBank, cleanAcctNo, cleanAcctName, now, user.id);

  const updated = db
    .prepare(`
      SELECT id, full_name, username, email, phone, role, status, referral_code, referred_by,
             bank_name, account_number, account_name, created_at
      FROM profiles WHERE id = ?
    `)
    .get(user.id);

  res.json({ user: updated });
});

userRouter.post('/profile/password', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;
  const { currentPassword, newPassword } = req.body as { currentPassword?: string; newPassword?: string };

  if (!currentPassword || !newPassword || newPassword.length < 8) {
    res.status(400).json({ error: 'Current password and a new password (min 8 characters) are required.' });
    return;
  }

  const row = db.prepare('SELECT password_hash FROM profiles WHERE id = ?').get(user.id) as { password_hash: string };
  if (!verifyPassword(currentPassword, row.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }

  db.prepare('UPDATE profiles SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    hashPassword(newPassword),
    new Date().toISOString(),
    user.id
  );
  res.json({ ok: true });
});

// User notifications
userRouter.get('/notifications', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.authProfile!;
  const notifications = db
    .prepare(`
      SELECT id, type, title, message, is_read, created_at
      FROM notifications
      WHERE recipient_role = 'user' AND user_id = ?
      ORDER BY created_at DESC
      LIMIT 40
    `)
    .all(user.id);

  res.json({ notifications });
});

userRouter.post('/notifications/:id/read', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ? AND recipient_role = 'user'").run(
    req.params.id,
    req.authProfile!.id
  );
  res.json({ ok: true });
});

userRouter.post('/notifications/read-all', requireUser, (req: AuthedRequest, res) => {
  const db = getDb();
  db.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND recipient_role = 'user'").run(
    req.authProfile!.id
  );
  res.json({ ok: true });
});
