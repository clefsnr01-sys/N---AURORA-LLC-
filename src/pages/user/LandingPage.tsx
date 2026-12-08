import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Play, Shield, ShieldCheck, Users, Wallet } from 'lucide-react';
import { userApi } from '@/lib/api';
import { formatNaira } from '@/lib/format';
import { useUserAuth } from '@/context/UserAuthContext';

interface PlanRow {
  id: string;
  slug: string;
  name: string;
  short_name: string;
  price: number;
  per_video_reward: number;
  video_min_withdrawal: number;
  daily_video_limit: number;
  daily_cap: number;
  duration_days: number;
  benefits: string[];
  is_available: boolean;
}

interface PublicLeaderRow {
  rank: number;
  id: string;
  full_name: string;
  username: string;
  total_earned: number;
}

export default function LandingPage() {
  const { user } = useUserAuth();
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [leaders, setLeaders] = useState<PublicLeaderRow[]>([]);
  const [heroLoaded, setHeroLoaded] = useState(true);

  useEffect(() => {
    void userApi
      .get<{ plans: PlanRow[] }>('/plans')
      .then((res) => setPlans(res.plans.filter((p) => p.is_available)))
      .catch(() => {});

    void userApi
      .get<{ entries: PublicLeaderRow[] }>('/public/leaderboard')
      .then((res) => setLeaders(res.entries.slice(0, 8)))
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-[#060B16] text-slate-100">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#060B16]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            N-AURORA
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#how-it-works" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#plans" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Memberships
            </a>
            <a href="#referrals" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              40% Referrals
            </a>
            <a href="#leaderboard" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Leaderboard
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Link
              to="/admin/login"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#C9A227]/60 bg-[#111A30] text-[#E8C96A] font-semibold text-xs sm:text-sm hover:bg-[#C9A227]/15 transition-colors whitespace-nowrap shrink-0"
            >
              <Shield className="w-3.5 h-3.5 shrink-0" />
              Admin Login
            </Link>
            {user ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-semibold text-xs sm:text-sm hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
              >
                Dashboard
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-semibold text-xs sm:text-sm hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
                >
                  Join
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-12 pb-10 lg:pt-16 lg:pb-14">
        <div className="grid lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-sm font-medium text-cyan-400">
              Nigeria’s Sponsor Video & Referral Rewards Network
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.12] [text-wrap:balance]">
              Watch verified sponsor videos. Earn daily Naira rewards.
            </h1>
            <p className="text-slate-300 text-base sm:text-lg leading-relaxed max-w-xl">
              Activate an N-AURORA membership plan, complete up to 5 verified videos each day, and withdraw directly to your Nigerian bank account alongside 40% referral commissions.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to={user ? '/dashboard' : '/register'}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-semibold text-sm sm:text-base hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
              >
                {user ? 'Go to Dashboard' : 'Start Earning Today'}
                <ArrowRight className="w-4 h-4" />
              </Link>
              <a
                href="#plans"
                className="inline-flex items-center justify-center px-5 py-3 rounded-xl border border-slate-700 bg-slate-900/70 text-slate-100 font-medium text-sm sm:text-base hover:border-slate-500 transition-colors whitespace-nowrap shrink-0"
              >
                View 8 Plans
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-64 sm:h-80 lg:h-full min-h-[300px] rounded-2xl overflow-hidden border border-slate-800 bg-[#0D1526]">
              {heroLoaded ? (
                <img
                  src="/src/assets/images/naurora_hero_backdrop_1796735766750.jpg"
                  alt="N-AURORA modern Nigerian financial technology workspace overlooking Lagos"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroLoaded(false)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-900 via-[#0D1526] to-cyan-950/40">
                  <Play className="w-12 h-12 text-cyan-400" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#060B16]/90 via-[#060B16]/25 to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs text-cyan-300 font-medium">Daily Video Cap</p>
                  <p className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums">
                    Up to ₦20,000 / day
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-emerald-300 font-medium">Referral Payout</p>
                  <p className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums">
                    40% Fixed Rate
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4-Column Summary Strip */}
        <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-slate-800 bg-[#0D1526] p-5">
            <p className="text-xs text-slate-400">Membership Tiers</p>
            <p className="mt-1 font-display text-2xl font-bold text-white tabular-nums">8 Plans</p>
            <p className="mt-1 text-xs text-slate-400">Starter ₦2,000 to Infinite ₦500,000</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-[#0D1526] p-5">
            <p className="text-xs text-slate-400">Daily Video Quota</p>
            <p className="mt-1 font-display text-2xl font-bold text-white tabular-nums">5 Videos</p>
            <p className="mt-1 text-xs text-slate-400">Server-verified full watch rewards</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-[#0D1526] p-5">
            <p className="text-xs text-slate-400">Referral Commission</p>
            <p className="mt-1 font-display text-2xl font-bold text-emerald-400 tabular-nums">40%</p>
            <p className="mt-1 text-xs text-slate-400">No minimum withdrawal on referrals</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-[#0D1526] p-5">
            <p className="text-xs text-slate-400">Dual Wallets</p>
            <p className="mt-1 font-display text-2xl font-bold text-cyan-400">Separated</p>
            <p className="mt-1 text-xs text-slate-400">Independent Video & Referral balances</p>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 border-t border-slate-800/70">
        <div className="max-w-2xl mb-10">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Structured from verification to payout
          </h2>
          <p className="mt-2 text-slate-400 text-sm sm:text-base">
            Every membership payment, video watch session, and referral payout follows strict audit verification.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-slate-800 bg-[#0D1526] p-6 space-y-3">
            <ShieldCheck className="w-6 h-6 text-cyan-400" />
            <h3 className="font-display text-lg font-semibold text-white">01. Choose & Verify Membership</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Select a plan and generate a unique payment reference, then complete transfer verification with our official WhatsApp representative.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-[#0D1526] p-6 space-y-3">
            <Play className="w-6 h-6 text-emerald-400" />
            <h3 className="font-display text-lg font-semibold text-white">02. Watch Sponsor Videos Daily</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Watch up to 5 curated sponsor videos per day. Full watch durations are verified before crediting your Video Wallet instantly.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-[#0D1526] p-6 space-y-3">
            <Wallet className="w-6 h-6 text-cyan-400" />
            <h3 className="font-display text-lg font-semibold text-white">03. Withdraw to NUBAN Account</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Withdraw video earnings once you meet your plan minimum, or withdraw referral commissions anytime with zero minimum limit.
            </p>
          </div>
        </div>
      </section>

      {/* Membership Plans */}
      <section id="plans" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 border-t border-slate-800/70">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Membership Tiers
            </h2>
            <p className="mt-2 text-slate-400 text-sm sm:text-base">
              All rates and thresholds are transparent and synchronized live from the platform catalog.
            </p>
          </div>
          <Link
            to={user ? '/plans' : '/register'}
            className="text-sm font-medium text-cyan-400 hover:text-cyan-300 whitespace-nowrap shrink-0"
          >
            Activate a membership →
          </Link>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className="rounded-2xl border border-slate-800 bg-[#0D1526] p-5 flex flex-col justify-between hover:border-cyan-500/40 transition-colors"
            >
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-lg font-semibold text-white">{plan.name}</h3>
                  <span className="text-xs font-mono text-emerald-400 tabular-nums">
                    {formatNaira(plan.per_video_reward)}/vid
                  </span>
                </div>
                <p className="mt-3 font-display text-2xl font-bold text-white tabular-nums">
                  {formatNaira(plan.price)}
                </p>
                <p className="mt-1 text-xs text-slate-400 tabular-nums">
                  Daily cap {formatNaira(plan.daily_cap)} · Min withdrawal {formatNaira(plan.video_min_withdrawal)}
                </p>

                <ul className="mt-4 space-y-2 border-t border-slate-800/80 pt-4">
                  {plan.benefits.slice(0, 3).map((b, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs text-slate-300 leading-relaxed">
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                to={user ? `/plans?plan=${encodeURIComponent(plan.id)}` : `/register?plan=${encodeURIComponent(plan.id)}`}
                className="mt-5 w-full inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-slate-800/90 hover:bg-cyan-500 hover:text-slate-950 text-sm font-semibold text-white transition-colors whitespace-nowrap"
              >
                Select {plan.short_name}
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Referral Section + Leaderboard Preview */}
      <section id="referrals" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 border-t border-slate-800/70">
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#0D1526] p-6 sm:p-8 space-y-5">
            <Users className="w-7 h-7 text-emerald-400" />
            <h2 className="font-display text-2xl font-bold text-white">
              40% Fixed Referral Commission
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Share your unique referral link. When someone registers with your code and their membership payment is verified and approved, you earn 40% of their plan fee—up to ₦200,000 on Aurora Infinite.
            </p>
            <div className="border-t border-slate-800 pt-4 space-y-2 text-sm text-slate-300 tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-400">Starter Invite (₦2,000)</span>
                <span className="font-mono text-emerald-400">₦800</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Gold Invite (₦35,000)</span>
                <span className="font-mono text-emerald-400">₦14,000</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Diamond Invite (₦150,000)</span>
                <span className="font-mono text-emerald-400">₦60,000</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Infinite Invite (₦500,000)</span>
                <span className="font-mono text-emerald-400">₦200,000</span>
              </div>
            </div>
            <Link
              to={user ? '/referrals' : '/register'}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm hover:bg-emerald-400 transition-colors"
            >
              Get Your Referral Link
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div id="leaderboard" className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#0D1526] p-6">
            <div className="flex items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="font-display text-xl font-bold text-white">Top Platform Earners</h2>
                <p className="text-xs text-slate-400 mt-0.5">Live leaderboard rankings across verified members</p>
              </div>
              <Link
                to={user ? '/leaderboard' : '/login'}
                className="text-xs font-medium text-cyan-400 hover:text-cyan-300 whitespace-nowrap"
              >
                Full Top 200 →
              </Link>
            </div>

            <div className="divide-y divide-slate-800/80">
              {leaders.map((entry) => (
                <div key={entry.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs text-slate-400 w-7 tabular-nums">
                      #{entry.rank}
                    </span>
                    <div className="min-w-0">
                      <p className="font-medium text-slate-100 truncate">{entry.full_name}</p>
                      <p className="text-xs text-slate-500 truncate">{entry.username}</p>
                    </div>
                  </div>
                  <span className="font-mono font-semibold text-emerald-400 tabular-nums shrink-0">
                    {formatNaira(entry.total_earned)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Bold Admin Portal Access */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-12">
        <div className="rounded-2xl border border-[#C9A227]/40 bg-[#0B1120] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl border border-[#C9A227]/40 bg-[#111A30] flex items-center justify-center shrink-0">
              <Shield className="w-6 h-6 text-[#E8C96A]" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#E8C96A] uppercase tracking-wider">
                Executive Administration
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-1">
                N-AURORA Super Admin Portal
              </h2>
              <p className="mt-1.5 text-sm text-slate-300 max-w-2xl">
                Verify membership payments, approve withdrawals, manage platform rates, and update administrator security credentials. Restricted exclusively to the designated Super Admin login (<span className="font-mono text-[#E8C96A]">superadmin@naurora.ng</span>).
              </p>
            </div>
          </div>

          <Link
            to="/admin/login"
            style={{ background: 'linear-gradient(135deg, #E8C96A 0%, #C9A227 100%)' }}
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-[#070B14] font-bold text-sm sm:text-base hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 shadow-lg"
          >
            <Shield className="w-4 h-4" />
            Admin Portal Login
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      <footer className="border-t border-slate-800/80 py-8 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>© {new Date().getFullYear()} N-AURORA. All rights reserved.</p>
          <p>
            Official WhatsApp Verification:{' '}
            <a
              href="https://wa.me/2348025901567?text=Hello%20N-AURORA%20Admin%2C%20I%20would%20like%20to%20verify%20my%20membership%20payment."
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-400 hover:text-emerald-300 font-mono"
            >
              08025901567 (+234 802 590 1567)
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
