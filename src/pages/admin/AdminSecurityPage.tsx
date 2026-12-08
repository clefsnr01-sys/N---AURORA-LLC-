import React, { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Shield } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useToast } from '@/components/Toast';

export default function AdminSecurityPage() {
  const { admin, changePassword } = useAdminAuth();
  const { showToast } = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    if (currentPassword === newPassword) {
      setError('New password must be different from your current password.');
      return;
    }

    setSubmitting(true);
    try {
      const msg = await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg(msg);
      showToast(msg, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update administrator password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdminLayout title="Password & Security">
      <div className="max-w-2xl space-y-6">
        <div className="rounded-2xl border border-[#1E2A45] bg-[#111A30] p-6 flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl border border-[#C9A227]/40 bg-[#070B14] flex items-center justify-center shrink-0">
            <Shield className="w-5 h-5 text-[#E8C96A]" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#E8C96A]">Designated Super Admin Account</p>
            <h2 className="font-display text-lg font-bold text-white mt-0.5 truncate">
              {admin?.full_name || 'N-AURORA Super Admin'}
            </h2>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
              <span>
                Email: <strong className="font-mono text-slate-200">{admin?.email}</strong>
              </span>
              <span>
                Username: <strong className="font-mono text-slate-200">{admin?.username}</strong>
              </span>
              <span>
                Phone: <strong className="font-mono text-slate-200">{admin?.phone}</strong>
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[#1E2A45] bg-[#111A30] p-6 sm:p-8">
          <div className="flex items-center gap-2.5 mb-2">
            <KeyRound className="w-5 h-5 text-[#E8C96A]" />
            <h3 className="font-display text-xl font-bold text-white">Change Admin Portal Password</h3>
          </div>
          <p className="text-sm text-slate-400 mb-6">
            Update the password for the Super Admin portal. Updating your password invalidates any older sessions on other devices while keeping your current session active.
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {error}
              </div>
            )}

            {successMsg && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Current Admin Password
              </label>
              <div className="relative">
                <input
                  type={showCurrent ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full rounded-xl border border-[#1E2A45] bg-[#070B14] px-3.5 py-2.5 pr-10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#C9A227]"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((v) => !v)}
                  aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                New Admin Password (minimum 8 characters)
              </label>
              <div className="relative">
                <input
                  type={showNew ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new strong password"
                  className="w-full rounded-xl border border-[#1E2A45] bg-[#070B14] px-3.5 py-2.5 pr-10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#C9A227]"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label={showNew ? 'Hide new password' : 'Show new password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Confirm New Admin Password
              </label>
              <input
                type={showNew ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full rounded-xl border border-[#1E2A45] bg-[#070B14] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#C9A227]"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                style={{ background: 'linear-gradient(135deg, #E8C96A 0%, #C9A227 100%)' }}
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl text-[#070B14] font-semibold text-sm hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-opacity whitespace-nowrap"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                Update Admin Password
              </button>
            </div>
          </form>
        </div>
      </div>
    </AdminLayout>
  );
}
