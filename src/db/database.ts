import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function resolveDataDir(): string {
  const preferred = path.resolve(process.cwd(), 'data');
  try {
    fs.mkdirSync(preferred, { recursive: true });
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    const fallback = path.join(os.tmpdir(), 'naurora-data');
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}

let _db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (_db) return _db;
  const dataDir = resolveDataDir();
  const dbPath = path.join(dataDir, 'naurora.db');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  seedCatalogAndNpcsIfEmpty(db);
  _db = db;
  return db;
}

export function runTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      phone TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin')),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended', 'deactivated')),
      referral_code TEXT NOT NULL UNIQUE,
      referred_by TEXT REFERENCES profiles(id),
      is_npc INTEGER NOT NULL DEFAULT 0,
      bank_name TEXT NOT NULL DEFAULT '',
      account_number TEXT NOT NULL DEFAULT '',
      account_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wallets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
      available_balance REAL NOT NULL DEFAULT 0 CHECK(available_balance >= 0),
      referral_balance REAL NOT NULL DEFAULT 0 CHECK(referral_balance >= 0),
      total_video_earned REAL NOT NULL DEFAULT 0,
      total_referral_earned REAL NOT NULL DEFAULT 0,
      total_withdrawn REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS membership_plans (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      price REAL NOT NULL CHECK(price > 0),
      per_video_reward REAL NOT NULL CHECK(per_video_reward >= 0),
      video_min_withdrawal REAL NOT NULL CHECK(video_min_withdrawal >= 0),
      duration_days INTEGER NOT NULL DEFAULT 30,
      daily_video_limit INTEGER NOT NULL DEFAULT 5,
      benefits_json TEXT NOT NULL,
      is_available INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      plan_id TEXT NOT NULL REFERENCES membership_plans(id),
      amount REAL NOT NULL CHECK(amount > 0),
      reference TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      admin_note TEXT NOT NULL DEFAULT '',
      reviewed_by TEXT REFERENCES profiles(id),
      reviewed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_memberships (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      plan_id TEXT NOT NULL REFERENCES membership_plans(id),
      payment_id TEXT NOT NULL UNIQUE REFERENCES payments(id),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'expired', 'suspended', 'cancelled')),
      activated_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wallet_transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      wallet_type TEXT NOT NULL CHECK(wallet_type IN ('video', 'referral')),
      tx_type TEXT NOT NULL CHECK(tx_type IN ('video_reward', 'referral_commission', 'withdrawal_request', 'withdrawal_refund', 'admin_adjustment')),
      direction TEXT NOT NULL CHECK(direction IN ('credit', 'debit')),
      amount REAL NOT NULL CHECK(amount > 0),
      balance_before REAL NOT NULL,
      balance_after REAL NOT NULL,
      reference TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      related_plan_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'completed' CHECK(status IN ('completed', 'pending', 'rejected')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS videos (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      sponsor TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      thumbnail_url TEXT NOT NULL,
      duration_seconds INTEGER NOT NULL CHECK(duration_seconds >= 5),
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS video_completions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      video_id TEXT NOT NULL REFERENCES videos(id),
      watch_date TEXT NOT NULL,
      reward_amount REAL NOT NULL,
      plan_name TEXT NOT NULL,
      session_nonce TEXT NOT NULL UNIQUE,
      tx_reference TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, video_id, watch_date)
    );

    CREATE TABLE IF NOT EXISTS referrals (
      id TEXT PRIMARY KEY,
      referrer_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      referred_user_id TEXT NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS referral_payouts (
      id TEXT PRIMARY KEY,
      referrer_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      referred_user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      payment_id TEXT NOT NULL UNIQUE REFERENCES payments(id),
      plan_name TEXT NOT NULL,
      payment_amount REAL NOT NULL,
      commission_rate REAL NOT NULL DEFAULT 0.40,
      commission_amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'requested', 'approved', 'paid', 'rejected')),
      payout_reference TEXT,
      admin_note TEXT NOT NULL DEFAULT '',
      requested_at TEXT,
      approved_at TEXT,
      paid_at TEXT,
      reviewed_by TEXT REFERENCES profiles(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS withdrawals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      source TEXT NOT NULL CHECK(source IN ('video', 'referral')),
      amount REAL NOT NULL CHECK(amount > 0),
      bank_name TEXT NOT NULL,
      account_number TEXT NOT NULL,
      account_name TEXT NOT NULL,
      reference TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      admin_note TEXT NOT NULL DEFAULT '',
      reviewed_by TEXT REFERENCES profiles(id),
      reviewed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      recipient_role TEXT NOT NULL CHECK(recipient_role IN ('user', 'admin')),
      user_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL REFERENCES profiles(id),
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_secrets (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      scope TEXT NOT NULL CHECK(scope IN ('user', 'admin')),
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      scope TEXT NOT NULL CHECK(scope IN ('user', 'admin')),
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_profiles_npc_role ON profiles(is_npc, role, created_at);
    CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_memberships_user ON user_memberships(user_id, status, expires_at);
    CREATE INDEX IF NOT EXISTS idx_wallet_tx_user ON wallet_transactions(user_id, wallet_type, created_at);
    CREATE INDEX IF NOT EXISTS idx_video_comp_user_date ON video_completions(user_id, watch_date);
    CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_id);
    CREATE INDEX IF NOT EXISTS idx_referral_payouts_referrer ON referral_payouts(referrer_id, status);
    CREATE INDEX IF NOT EXISTS idx_withdrawals_user ON withdrawals(user_id, source, created_at);
    CREATE INDEX IF NOT EXISTS idx_notifications_target ON notifications(recipient_role, user_id, is_read, created_at);
  `);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!stored || !stored.includes(':') || stored.startsWith('!')) return false;
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateUniqueReferralCode(db: DatabaseSync): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(8);
    for (let i = 0; i < 8; i++) {
      code += chars[bytes[i] % chars.length];
    }
    const existing = db.prepare('SELECT id FROM profiles WHERE referral_code = ?').get(code);
    if (!existing) return code;
  }
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

export function generateReference(prefix: string): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `NAU-${prefix}-${datePart}-${randPart}`;
}

export function getLagosDateString(date: Date = new Date()): string {
  // Africa/Lagos is UTC+1 year-round (no DST)
  const lagosMs = date.getTime() + 60 * 60 * 1000;
  return new Date(lagosMs).toISOString().slice(0, 10);
}

export function getHmacSecret(db: DatabaseSync): string {
  const row = db.prepare("SELECT value FROM app_secrets WHERE key = 'video_hmac_secret'").get() as { value: string } | undefined;
  if (row?.value) return row.value;
  const secret = crypto.randomBytes(32).toString('hex');
  db.prepare("INSERT INTO app_secrets (key, value, created_at) VALUES ('video_hmac_secret', ?, ?)").run(
    secret,
    new Date().toISOString()
  );
  return secret;
}

export interface VideoWatchTokenPayload {
  uid: string;
  videoId: string;
  startedAt: number;
  durationSeconds: number;
  nonce: string;
  exp: number;
}

export function signVideoToken(db: DatabaseSync, payload: VideoWatchTokenPayload): string {
  const secret = getHmacSecret(db);
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyVideoToken(db: DatabaseSync, token: string): VideoWatchTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const secret = getHmacSecret(db);
  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as VideoWatchTokenPayload;
    if (!parsed.uid || !parsed.videoId || !parsed.nonce || typeof parsed.startedAt !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const NIGERIAN_FIRST_NAMES = [
  'Chukwuemeka', 'Amina', 'Tunde', 'Ngozi', 'Ibrahim', 'Olumide', 'Zainab', 'Chinedu',
  'Aisha', 'Babajide', 'Kemi', 'Uche', 'Sadiq', 'Chioma', 'Femi', 'Fatima',
  'Obinna', 'Halima', 'Segun', 'Ifeoma', 'Yusuf', 'Damilola', 'Nkechi', 'Abdullahi',
  'Bolanle', 'Emeka', 'Maryam', 'Kayode', 'Adaeze', 'Musa', 'Titilayo', 'Ikenna',
  'Hauwa', 'Adeola', 'Chidi', 'Rukayat', 'Suleiman', 'Oluwaseun', 'Nneka', 'Gbolahan',
];

const NIGERIAN_LAST_NAMES = [
  'Okafor', 'Bello', 'Adeyemi', 'Eze', 'Musa', 'Balogun', 'Abubakar', 'Nwosu',
  'Ibrahim', 'Ogunleye', 'Okonkwo', 'Danjuma', 'Afolabi', 'Nnamdi', 'Lawal', 'Ojo',
  'Chukwu', 'Garba', 'Adeniyi', 'Okeke', 'Usman', 'Bakare', 'Uzoma', 'Sani',
  'Adesina', 'Agu', 'Aliyu', 'Olaniyan', 'Igwe', 'Shehu', 'Adegoke', 'Onyeka',
  'Mohammed', 'Akintola', 'Anieke', 'Bamidele', 'Kalu', 'Yahaya', 'Fashola', 'Ezeani',
];

export function seedCatalogAndNpcsIfEmpty(db: DatabaseSync): void {
  const now = new Date().toISOString();

  // Seed platform settings
  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?)'
  );
  insertSetting.run('whatsapp_number', '+234 802 590 1567', now);
  insertSetting.run('referral_commission_rate', '0.40', now);
  insertSetting.run('daily_video_limit', '5', now);

  // Ensure HMAC secret exists
  getHmacSecret(db);

  // Seed 8 Membership Plans
  const planCount = (db.prepare('SELECT COUNT(*) as c FROM membership_plans').get() as { c: number }).c;
  if (planCount === 0) {
    const plans = [
      {
        id: 'plan-starter',
        slug: 'starter',
        name: 'Aurora Starter',
        short_name: 'Starter',
        price: 2000,
        per_video_reward: 100,
        video_min_withdrawal: 15000,
        duration_days: 30,
        daily_video_limit: 5,
        sort_order: 1,
        benefits: [
          '₦100 per verified sponsor video',
          'Up to ₦500 daily video cap (5 videos/day)',
          '₦15,000 minimum video wallet withdrawal',
          '40% referral commission (₦800 per Starter invite)',
        ],
      },
      {
        id: 'plan-bronze',
        slug: 'bronze',
        name: 'Aurora Bronze',
        short_name: 'Bronze',
        price: 5000,
        per_video_reward: 200,
        video_min_withdrawal: 30000,
        duration_days: 30,
        daily_video_limit: 5,
        sort_order: 2,
        benefits: [
          '₦200 per verified sponsor video',
          'Up to ₦1,000 daily video cap (5 videos/day)',
          '₦30,000 minimum video wallet withdrawal',
          '40% referral commission on every referred plan',
        ],
      },
      {
        id: 'plan-silver',
        slug: 'silver',
        name: 'Aurora Silver',
        short_name: 'Silver',
        price: 15000,
        per_video_reward: 600,
        video_min_withdrawal: 90000,
        duration_days: 30,
        daily_video_limit: 5,
        sort_order: 3,
        benefits: [
          '₦600 per verified sponsor video',
          'Up to ₦3,000 daily video cap (5 videos/day)',
          '₦90,000 minimum video wallet withdrawal',
          '40% referral commission with zero payout minimum',
        ],
      },
      {
        id: 'plan-gold',
        slug: 'gold',
        name: 'Aurora Gold',
        short_name: 'Gold',
        price: 35000,
        per_video_reward: 2000,
        video_min_withdrawal: 40000,
        duration_days: 30,
        daily_video_limit: 5,
        sort_order: 4,
        benefits: [
          '₦2,000 per verified sponsor video',
          'Up to ₦10,000 daily video cap (5 videos/day)',
          '₦40,000 minimum video wallet withdrawal',
          '40% referral commission (₦14,000 per Gold invite)',
        ],
      },
      {
        id: 'plan-platinum',
        slug: 'platinum',
        name: 'Aurora Platinum',
        short_name: 'Platinum',
        price: 75000,
        per_video_reward: 2500,
        video_min_withdrawal: 50000,
        duration_days: 30,
        daily_video_limit: 5,
        sort_order: 5,
        benefits: [
          '₦2,500 per verified sponsor video',
          'Up to ₦12,500 daily video cap (5 videos/day)',
          '₦50,000 minimum video wallet withdrawal',
          '40% referral commission (₦30,000 per Platinum invite)',
        ],
      },
      {
        id: 'plan-diamond',
        slug: 'diamond',
        name: 'Aurora Diamond',
        short_name: 'Diamond',
        price: 150000,
        per_video_reward: 3000,
        video_min_withdrawal: 60000,
        duration_days: 30,
        daily_video_limit: 5,
        sort_order: 6,
        benefits: [
          '₦3,000 per verified sponsor video',
          'Up to ₦15,000 daily video cap (5 videos/day)',
          '₦60,000 minimum video wallet withdrawal',
          '40% referral commission (₦60,000 per Diamond invite)',
        ],
      },
      {
        id: 'plan-elite',
        slug: 'elite',
        name: 'Aurora Elite',
        short_name: 'Elite',
        price: 300000,
        per_video_reward: 3500,
        video_min_withdrawal: 70000,
        duration_days: 30,
        daily_video_limit: 5,
        sort_order: 7,
        benefits: [
          '₦3,500 per verified sponsor video',
          'Up to ₦17,500 daily video cap (5 videos/day)',
          '₦70,000 minimum video wallet withdrawal',
          '40% referral commission (₦120,000 per Elite invite)',
        ],
      },
      {
        id: 'plan-infinite',
        slug: 'infinite',
        name: 'Aurora Infinite',
        short_name: 'Infinite',
        price: 500000,
        per_video_reward: 4000,
        video_min_withdrawal: 80000,
        duration_days: 30,
        daily_video_limit: 5,
        sort_order: 8,
        benefits: [
          '₦4,000 per verified sponsor video',
          'Up to ₦20,000 daily video cap (5 videos/day)',
          '₦80,000 minimum video wallet withdrawal',
          '40% referral commission (₦200,000 per Infinite invite)',
        ],
      },
    ];

    const stmt = db.prepare(`
      INSERT INTO membership_plans (
        id, slug, name, short_name, price, per_video_reward, video_min_withdrawal,
        duration_days, daily_video_limit, benefits_json, is_available, sort_order, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    for (const p of plans) {
      stmt.run(
        p.id,
        p.slug,
        p.name,
        p.short_name,
        p.price,
        p.per_video_reward,
        p.video_min_withdrawal,
        p.duration_days,
        p.daily_video_limit,
        JSON.stringify(p.benefits),
        p.sort_order,
        now
      );
    }
  }

  // Seed Sample Sponsor Videos
  const videoCount = (db.prepare('SELECT COUNT(*) as c FROM videos').get() as { c: number }).c;
  if (videoCount === 0) {
    const videos = [
      {
        id: 'vid-paystack-sme',
        title: 'Digital Treasury Tools for Nigerian SMEs',
        sponsor: 'Lagos FinTech Collective',
        category: 'FinTech & Banking',
        description: 'How automated treasury reconciliation and instant NUBAN payouts help growing Nigerian merchants scale faster.',
        thumbnail_url: '/src/assets/images/video_thumb_fintech_1796735766912.jpg',
        duration_seconds: 15,
        sort_order: 1,
      },
      {
        id: 'vid-westafrica-studio',
        title: 'Inside West Africa’s New Creator & Commerce Hubs',
        sponsor: 'Yaba Venture Studio',
        category: 'Commerce & Retail',
        description: 'Exploring how independent product studios in Lagos combine bespoke craft with direct-to-consumer logistics.',
        thumbnail_url: '/src/assets/images/video_thumb_commerce_1796735767236.jpg',
        duration_seconds: 15,
        sort_order: 2,
      },
      {
        id: 'vid-abuja-solar',
        title: 'Clean Solar Microgrids for Commercial Districts',
        sponsor: 'SunGrid Nigeria',
        category: 'Clean Energy',
        description: 'Commercial rooftop solar arrays delivering uninterrupted power and lower operating overhead across Abuja and Port Harcourt.',
        thumbnail_url: '/src/assets/images/video_thumb_energy_1796735766001.jpg',
        duration_seconds: 18,
        sort_order: 3,
      },
      {
        id: 'vid-precision-agri',
        title: 'Sensor-Driven Greenhouse Farming in Ogun State',
        sponsor: 'GreenBelt AgriTech',
        category: 'AgriTech',
        description: 'IoT moisture telemetry and climate-controlled vertical cultivation increasing year-round crop yields.',
        thumbnail_url: '/src/assets/images/video_thumb_agri_1796735766430.jpg',
        duration_seconds: 18,
        sort_order: 4,
      },
      {
        id: 'vid-media-production',
        title: 'Next-Gen Audio & Cinema Storytelling in Africa',
        sponsor: 'Eko Media Works',
        category: 'Digital Media',
        description: 'Behind the lens with independent Nigerian broadcasters adopting compact cinema rigs and spatial studio acoustics.',
        thumbnail_url: '/src/assets/images/video_thumb_media_1796735766221.jpg',
        duration_seconds: 20,
        sort_order: 5,
      },
      {
        id: 'vid-ikoyi-skyline',
        title: 'Victoria Island Architecture & Urban Infrastructure',
        sponsor: 'Aurora Urban Partners',
        category: 'Infrastructure',
        description: 'A visual tour of smart glass towers and cross-lagoon transit corridors reshaping Lagos commerce.',
        thumbnail_url: '/src/assets/images/naurora_hero_backdrop_1796735766750.jpg',
        duration_seconds: 20,
        sort_order: 6,
      },
    ];

    const vStmt = db.prepare(`
      INSERT INTO videos (id, title, sponsor, category, description, thumbnail_url, duration_seconds, is_active, sort_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    for (const v of videos) {
      vStmt.run(v.id, v.title, v.sponsor, v.category, v.description, v.thumbnail_url, v.duration_seconds, v.sort_order, now);
    }
  }

  // Seed 200 NPC Demo Accounts (cannot log in, excluded from all real stats and notifications)
  const npcCount = (db.prepare('SELECT COUNT(*) as c FROM profiles WHERE is_npc = 1').get() as { c: number }).c;
  if (npcCount === 0) {
    runTransaction(db, () => {
      const insertProfile = db.prepare(`
        INSERT INTO profiles (
          id, full_name, username, email, phone, password_hash, role, status,
          referral_code, referred_by, is_npc, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, '!NPC_LOCKED!', 'user', 'active', ?, NULL, 1, ?, ?)
      `);
      const insertWallet = db.prepare(`
        INSERT INTO wallets (
          id, user_id, available_balance, referral_balance, total_video_earned,
          total_referral_earned, total_withdrawn, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?)
      `);

      for (let i = 1; i <= 200; i++) {
        const first = NIGERIAN_FIRST_NAMES[(i * 7 + 3) % NIGERIAN_FIRST_NAMES.length];
        const last = NIGERIAN_LAST_NAMES[(i * 11 + 5) % NIGERIAN_LAST_NAMES.length];
        const displayName = `${first} ${last}`;
        const npcId = `npc-profile-${String(i).padStart(3, '0')}`;
        const walletId = `npc-wallet-${String(i).padStart(3, '0')}`;
        const username = `NPC ${i}`;
        const email = `npc.${i}@demo.naurora.local`;
        const refCode = `NPC${String(i).padStart(5, '0')}`;

        // Curve from ~₦945,000 at rank 1 down to ~₦2,700 at rank 200
        const t = (200 - i) / 199;
        const rawTotal = Math.round((2700 + Math.pow(t, 2.2) * (945000 - 2700)) / 100) * 100;
        const videoShare = Math.round((rawTotal * 0.72) / 100) * 100;
        const referralShare = rawTotal - videoShare;

        const daysAgo = (i * 3) % 90;
        const createdAt = new Date(Date.now() - daysAgo * 86400000).toISOString();

        insertProfile.run(npcId, displayName, username, email, '', refCode, createdAt, createdAt);
        insertWallet.run(walletId, npcId, videoShare, referralShare, videoShare, referralShare, createdAt);
      }
    });
  }

  // Ensure a designated Super Admin exists on fresh deployments (never overwrites an existing admin's password)
  const adminCount = (db.prepare("SELECT COUNT(*) as c FROM profiles WHERE role = 'admin'").get() as { c: number }).c;
  if (adminCount === 0) {
    const adminEmail = (process.env.SUPER_ADMIN_EMAIL || 'superadmin@naurora.ng').trim().toLowerCase();
    const adminPassword = process.env.SUPER_ADMIN_PASSWORD || 'N-Aurora@SuperAdmin2026';
    const adminId = crypto.randomUUID();
    const walletId = crypto.randomUUID();
    const refCode = generateUniqueReferralCode(db);

    runTransaction(db, () => {
      db.prepare(`
        INSERT INTO profiles (
          id, full_name, username, email, phone, password_hash, role, status,
          referral_code, referred_by, is_npc, created_at, updated_at
        ) VALUES (?, 'N-AURORA Super Admin', 'superadmin', ?, '+234 802 590 1567', ?, 'admin', 'active', ?, NULL, 0, ?, ?)
      `).run(adminId, adminEmail, hashPassword(adminPassword), refCode, now, now);

      db.prepare(`
        INSERT INTO wallets (
          id, user_id, available_balance, referral_balance, total_video_earned,
          total_referral_earned, total_withdrawn, updated_at
        ) VALUES (?, ?, 0, 0, 0, 0, 0, ?)
      `).run(walletId, adminId, now);
    });
  }
}
