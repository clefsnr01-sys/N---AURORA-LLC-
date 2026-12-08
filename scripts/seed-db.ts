import crypto from 'node:crypto';
import { getDb, hashPassword, generateUniqueReferralCode, runTransaction } from '../src/db/database.ts';

function seedSuperAdmin() {
  const db = getDb();
  const email = process.env.SUPER_ADMIN_EMAIL || 'superadmin@naurora.ng';
  const password = process.env.SUPER_ADMIN_PASSWORD || 'N-Aurora@SuperAdmin2026';
  const username = 'superadmin';
  const fullName = 'N-AURORA Super Admin';
  const now = new Date().toISOString();

  runTransaction(db, () => {
    const existing = db.prepare('SELECT id, role FROM profiles WHERE LOWER(email) = LOWER(?)').get(email) as
      | { id: string; role: string }
      | undefined;

    const passwordHash = hashPassword(password);

    if (existing) {
      db.prepare(`
        UPDATE profiles
        SET role = 'admin', status = 'active', password_hash = ?, is_npc = 0, updated_at = ?
        WHERE id = ?
      `).run(passwordHash, now, existing.id);
      console.log(`Updated existing super admin account: ${email}`);
    } else {
      const adminId = crypto.randomUUID();
      const walletId = crypto.randomUUID();
      const refCode = generateUniqueReferralCode(db);

      db.prepare(`
        INSERT INTO profiles (
          id, full_name, username, email, phone, password_hash, role, status,
          referral_code, referred_by, is_npc, created_at, updated_at
        ) VALUES (?, ?, ?, ?, '+234 802 590 1567', ?, 'admin', 'active', ?, NULL, 0, ?, ?)
      `).run(adminId, fullName, username, email, passwordHash, refCode, now, now);

      db.prepare(`
        INSERT INTO wallets (
          id, user_id, available_balance, referral_balance, total_video_earned,
          total_referral_earned, total_withdrawn, updated_at
        ) VALUES (?, ?, 0, 0, 0, 0, 0, ?)
      `).run(walletId, adminId, now);

      console.log(`Created super admin account directly in database: ${email}`);
    }
  });
}

seedSuperAdmin();
