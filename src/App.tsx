import React from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import '@/lib/firebase';
import { ToastProvider } from '@/components/Toast';
import { UserAuthProvider, useUserAuth } from '@/context/UserAuthContext';
import { AdminAuthProvider, useAdminAuth } from '@/context/AdminAuthContext';

import LandingPage from '@/pages/user/LandingPage';
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
} from '@/pages/user/AuthPages';
import DashboardPage from '@/pages/user/DashboardPage';
import WatchEarnPage from '@/pages/user/WatchEarnPage';
import MembershipsPage from '@/pages/user/MembershipsPage';
import VideoWalletPage from '@/pages/user/VideoWalletPage';
import ReferralWalletPage from '@/pages/user/ReferralWalletPage';
import ReferralsPage from '@/pages/user/ReferralsPage';
import LeaderboardPage from '@/pages/user/LeaderboardPage';
import ProfilePage from '@/pages/user/ProfilePage';

import AdminLoginPage from '@/pages/admin/AdminLoginPage';
import AdminOverviewPage from '@/pages/admin/AdminOverviewPage';
import AdminUsersPage from '@/pages/admin/AdminUsersPage';
import AdminPlansPage from '@/pages/admin/AdminPlansPage';
import AdminPaymentsPage from '@/pages/admin/AdminPaymentsPage';
import AdminWithdrawalsPage from '@/pages/admin/AdminWithdrawalsPage';
import AdminReferralsPage from '@/pages/admin/AdminReferralsPage';
import AdminTransactionsPage from '@/pages/admin/AdminTransactionsPage';
import AdminAuditLogPage from '@/pages/admin/AdminAuditLogPage';
import AdminSecurityPage from '@/pages/admin/AdminSecurityPage';

function RequireUserRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useUserAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#060B16] flex items-center justify-center text-sm text-slate-400">
        Loading N-AURORA...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireAdminRoute({ children }: { children: React.ReactNode }) {
  const { admin, loading } = useAdminAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#070B14] flex items-center justify-center text-sm text-slate-400">
        Verifying administrator session...
      </div>
    );
  }
  if (!admin || admin.role !== 'admin') return <Navigate to="/admin/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <ToastProvider>
      <UserAuthProvider>
        <AdminAuthProvider>
          <HashRouter>
            <Routes>
              {/* User App */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />

              <Route path="/dashboard" element={<RequireUserRoute><DashboardPage /></RequireUserRoute>} />
              <Route path="/watch" element={<RequireUserRoute><WatchEarnPage /></RequireUserRoute>} />
              <Route path="/plans" element={<RequireUserRoute><MembershipsPage /></RequireUserRoute>} />
              <Route path="/referrals" element={<RequireUserRoute><ReferralsPage /></RequireUserRoute>} />
              <Route path="/video-wallet" element={<RequireUserRoute><VideoWalletPage /></RequireUserRoute>} />
              <Route path="/referral-wallet" element={<RequireUserRoute><ReferralWalletPage /></RequireUserRoute>} />
              <Route path="/leaderboard" element={<RequireUserRoute><LeaderboardPage /></RequireUserRoute>} />
              <Route path="/profile" element={<RequireUserRoute><ProfilePage /></RequireUserRoute>} />

              {/* Hidden Exclusive Super Admin Portal */}
              <Route path="/admin/login" element={<AdminLoginPage />} />
              <Route path="/admin" element={<Navigate to="/admin/overview" replace />} />
              <Route path="/admin/overview" element={<RequireAdminRoute><AdminOverviewPage /></RequireAdminRoute>} />
              <Route path="/admin/users" element={<RequireAdminRoute><AdminUsersPage /></RequireAdminRoute>} />
              <Route path="/admin/plans" element={<RequireAdminRoute><AdminPlansPage /></RequireAdminRoute>} />
              <Route path="/admin/payments" element={<RequireAdminRoute><AdminPaymentsPage /></RequireAdminRoute>} />
              <Route path="/admin/withdrawals" element={<RequireAdminRoute><AdminWithdrawalsPage /></RequireAdminRoute>} />
              <Route path="/admin/referrals" element={<RequireAdminRoute><AdminReferralsPage /></RequireAdminRoute>} />
              <Route path="/admin/transactions" element={<RequireAdminRoute><AdminTransactionsPage /></RequireAdminRoute>} />
              <Route path="/admin/audit-logs" element={<RequireAdminRoute><AdminAuditLogPage /></RequireAdminRoute>} />
              <Route path="/admin/security" element={<RequireAdminRoute><AdminSecurityPage /></RequireAdminRoute>} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </HashRouter>
        </AdminAuthProvider>
      </UserAuthProvider>
    </ToastProvider>
  );
}
