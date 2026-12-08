import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, KeyRound, Loader2, Shield } from 'lucide-react';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useToast } from '@/components/Toast';
import { adminApi } from '@/lib/api';

export default function AdminLoginPage() {
  const { admin, login } = useAdminAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);

  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotPhone, setForgotPhone] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (admin) {
      navigate('/admin/overview', { replace: true });
    }
  }, [admin, navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(identifier, password);
      showToast('Super Admin session authenticated.', 'success');
      navigate('/admin/overview', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await adminApi.post<{ ok: boolean; resetToken: string; message: string }>('/forgot-password', {
        email: forgotEmail,
        phone: forgotPhone,
      });
      setResetToken(res.resetToken);
      setMode('reset');
      showToast(res.message, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await adminApi.post('/reset-password', { token: resetToken, newPassword });
      showToast('Administrator password updated. Sign in with your new password.', 'success');
      setMode('login');
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex items-center justify-center px-4 py-12">
      <div className="max-w-md w-full space-y-6">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Portal
          </Link>
          <span className="text-xs font-mono text-[#E8C96A]">superadmin@naurora.ng</span>
        </div>

        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl border border-[#C9A227]/40 bg-[#111A30] flex items-center justify-center mx-auto">
            <Shield className="w-5 h-5 text-[#E8C96A]" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            N-AURORA Executive Portal
          </h1>
          <p className="text-xs text-slate-400">
            Restricted exclusively to the designated Super Admin login (no registration)
          </p>
        </div>

        <div className="rounded-2xl border border-[#1E2A45] bg-[#111A30] p-6 sm:p-8 shadow-2xl">
          {error && (
            <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
              {error}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Administrator Email or Username
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter admin email or username"
                  className="w-full rounded-xl border border-[#1E2A45] bg-[#070B14] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-300">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setMode('forgot');
                    }}
                    className="text-xs text-[#E8C96A] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter administrator password"
                    className="w-full rounded-xl border border-[#1E2A45] bg-[#070B14] px-3.5 py-2.5 pr-10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#C9A227]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                style={{ background: 'linear-gradient(135deg, #E8C96A 0%, #C9A227 100%)' }}
                className="w-full py-2.5 px-4 rounded-xl text-[#070B14] font-semibold text-sm hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-opacity"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Sign In to Console
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgot} className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-medium text-[#E8C96A]">
                <KeyRound className="w-4 h-4" />
                <span>Verify Administrator Identity</span>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Admin Email</label>
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="Registered admin email"
                  className="w-full rounded-xl border border-[#1E2A45] bg-[#070B14] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#C9A227]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Registered Phone</label>
                <input
                  type="tel"
                  required
                  value={forgotPhone}
                  onChange={(e) => setForgotPhone(e.target.value)}
                  placeholder="Registered admin phone"
                  className="w-full rounded-xl border border-[#1E2A45] bg-[#070B14] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#C9A227]"
                />
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setMode('login');
                  }}
                  className="px-4 py-2.5 rounded-xl border border-[#1E2A45] text-sm text-slate-300 hover:text-white"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ background: 'linear-gradient(135deg, #E8C96A 0%, #C9A227 100%)' }}
                  className="flex-1 py-2.5 px-4 rounded-xl text-[#070B14] font-semibold text-sm hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Verify & Continue
                </button>
              </div>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handleReset} className="space-y-4">
              <p className="text-sm font-medium text-[#E8C96A]">Set New Administrator Password</p>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">New Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#1E2A45] bg-[#070B14] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#C9A227]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Confirm Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#1E2A45] bg-[#070B14] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#C9A227]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                style={{ background: 'linear-gradient(135deg, #E8C96A 0%, #C9A227 100%)' }}
                className="w-full py-2.5 px-4 rounded-xl text-[#070B14] font-semibold text-sm hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Update Password
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
