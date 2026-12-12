import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Crown, PlayCircle, Users, Wallet } from 'lucide-react';
import UserLayout from '@/components/user/UserLayout';
import { userApi } from '@/lib/api';
import { formatDateShort, formatDateTime, formatNaira } from '@/lib/format';
import type { ActiveMembership, UserProfile, WalletData } from '@/context/UserAuthContext';

interface DashboardResponse {
  user: UserProfile;
  wallet: WalletData;
  activeMembership: ActiveMembership | null;
  todayStats: {
    videosWatched: number;
    dailyLimit: number;
    earnedToday: number;
    dailyCap: number;
  };
  recentTransactions: Array<{
    id: string;
    wallet_type: 'video' | 'referral';
    tx_type: string;
    direction: 'credit' | 'debit';
    amount: number;
    reference: string;
    description: string;
    status: string;
    created_at: string;
  }>;
  referralSummary: {
    total_referrals: number;
    paid_commission: number;
    pending_commission: number;
  };
  pendingPayments: number;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void userApi
      .get<DashboardResponse>('/dashboard')
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <UserLayout title="Dashboard">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 rounded-2xl border border-slate-800 bg-[#0D1526] animate-pulse" />
          ))}
        </div>
      </UserLayout>
    );
  }

  if (!data) {
    return (
      <UserLayout title="Dashboard">
        <div className="rounded-2xl border border-slate-800 bg-[#0D1526] p-8 text-center text-slate-400">
          Unable to load dashboard right now.
        </div>
      </UserLayout>
    );
  }

  const { user, wallet, activeMembership, todayStats, recentTransactions, referralSummary, pendingPayments } = data;
  const pct = todayStats.dailyLimit > 0 ? Math.min(100, Math.round((todayStats.videosWatched / todayStats.dailyLimit) * 100)) : 0;

  return (
    <UserLayout title="Dashboard">
      <div className="space-y-6">
        {/* Welcome + Active Plan Banner */}
        <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-[#0D1526] to-[#0A1829] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div>
            <p className="text-xs font-medium text-cyan-400">Member Overview</p>
            <h2 className="font-display text-2xl font-bold text-white mt-1">
              Welcome, {user.full_name}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>@{user.username}</span>
              <span aria-hidden="true">·</span>
              <span>Referral Code: <strong className="font-mono text-slate-200">{user.referral_code}</strong></span>
              {pendingPayments > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-400">{pendingPayments} pending payment verification</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {activeMembership ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm">
                <p className="text-xs text-emerald-300">Active Plan</p>
                <p className="font-display font-semibold text-white">
                  {activeMembership.plan_name} · Expires {formatDateShort(activeMembership.expires_at)}
                </p>
              </div>
            ) : (
              <Link
                to="/plans"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-semibold text-sm hover:opacity-95"
              >
                <Crown className="w-4 h-4" />
                Activate Membership Plan
              </Link>
            )}
          </div>
        </div>

        {/* Key Metrics */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Link
            to="/video-wallet"
            className="rounded-2xl border border-slate-800 bg-[#0D1526] p-5 hover:border-cyan-500/40 transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Video Wallet Balance</span>
              <Wallet className="w-4 h-4 text-cyan-400" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
              {formatNaira(wallet.available_balance)}
            </p>
            <p className="mt-1 text-xs text-slate-400 tabular-nums">
              Total earned: {formatNaira(wallet.total_video_earned)}
            </p>
          </Link>

          <Link
            to="/referral-wallet"
            className="rounded-2xl border border-slate-800 bg-[#0D1526] p-5 hover:border-emerald-500/40 transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Referral Wallet Balance</span>
              <Users className="w-4 h-4 text-emerald-400" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-emerald-400 tabular-nums">
              {formatNaira(wallet.referral_balance)}
            </p>
            <p className="mt-1 text-xs text-slate-400 tabular-nums">
              No minimum withdrawal · {referralSummary.total_referrals} invites
            </p>
          </Link>

          <Link
            to="/watch"
            className="rounded-2xl border border-slate-800 bg-[#0D1526] p-5 hover:border-cyan-500/40 transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Today’s Watch Progress</span>
              <PlayCircle className="w-4 h-4 text-cyan-400" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
              {todayStats.videosWatched} / {todayStats.dailyLimit}
            </p>
            <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-gradient-to-r from-cyan-500 to-emerald-500" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1.5 text-xs text-slate-400 tabular-nums">
              Today: {formatNaira(todayStats.earnedToday)} / {formatNaira(todayStats.dailyCap)}
            </p>
          </Link>

          <Link
            to="/referrals"
            className="rounded-2xl border border-slate-800 bg-[#0D1526] p-5 hover:border-slate-700 transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Pending 40% Commissions</span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
              {formatNaira(referralSummary.pending_commission)}
            </p>
            <p className="mt-1 text-xs text-slate-400 tabular-nums">
              Paid to wallet: {formatNaira(referralSummary.paid_commission)}
            </p>
          </Link>
        </div>

        {/* Recent Activity Table */}
        <div className="rounded-2xl border border-slate-800 bg-[#0D1526] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-white">Recent Wallet Activity</h3>
            <Link to="/video-wallet" className="text-xs text-cyan-400 hover:text-cyan-300">
              View Wallets →
            </Link>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No wallet transactions yet. Watch videos or invite referrals to get started.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-400 border-b border-slate-800 bg-[#09101E]">
                  <tr>
                    <th className="py-3 px-6 font-medium">Reference</th>
                    <th className="py-3 px-4 font-medium">Description</th>
                    <th className="py-3 px-4 font-medium">Wallet</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-6 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {recentTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-800/25">
                      <td className="py-3 px-6 font-mono text-xs text-slate-300 whitespace-nowrap">
                        <div>{tx.reference}</div>
                        <div className="text-[11px] text-slate-500">{formatDateTime(tx.created_at)}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-200">{tx.description}</td>
                      <td className="py-3 px-4 text-xs text-slate-400 capitalize">{tx.wallet_type}</td>
                      <td className="py-3 px-4 text-xs capitalize">
                        <span
                          className={
                            tx.status === 'completed'
                              ? 'text-emerald-400'
                              : tx.status === 'pending'
                                ? 'text-amber-400'
                                : 'text-rose-400'
                          }
                        >
                          {tx.status}
                        </span>
                      </td>
                      <td
                        className={`py-3 px-6 text-right font-mono font-medium tabular-nums whitespace-nowrap ${
                          tx.direction === 'credit' ? 'text-emerald-400' : 'text-slate-200'
                        }`}
                      >
                        {tx.direction === 'credit' ? '+' : '−'}
                        {formatNaira(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </UserLayout>
  );
}
