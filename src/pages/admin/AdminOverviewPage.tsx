import React, { useEffect, useState } from 'react';
import AdminLayout from '@/components/admin/AdminLayout';
import { adminApi } from '@/lib/api';
import { formatNaira } from '@/lib/format';

interface OverviewResponse {
  kpis: {
    totalRealUsers: number;
    activeMembers: number;
    inactiveMembers: number;
    totalRevenue: number;
    pendingPayments: number;
    approvedPayments: number;
    rejectedPayments: number;
    pendingWithdrawals: number;
    pendingCommissionsCount: number;
    pendingCommissionsAmount: number;
    totalReferralCommissions: number;
    totalActiveReferrers: number;
    videosWatched: number;
    totalPaidOut: number;
    newUsersThisWeek: number;
  };
  charts: {
    registrationGrowth: Array<{ date: string; count: number }>;
    dailyRevenue: Array<{ date: string; amount: number }>;
    monthlyRevenue: Array<{ month: string; amount: number }>;
    planDistribution: Array<{
      id: string;
      short_name: string;
      name: string;
      price: number;
      active_count: number;
      revenue: number;
    }>;
    topReferrers: Array<{
      id: string;
      full_name: string;
      username: string;
      referral_count: number;
      total_commission: number;
    }>;
  };
}

function SvgBarChart({
  items,
  valueFormatter,
  barColor,
}: {
  items: Array<{ label: string; value: number }>;
  valueFormatter: (v: number) => string;
  barColor: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const width = 560;
  const height = 160;
  const barGap = 8;
  const barW = Math.max(10, (width - barGap * (items.length - 1)) / Math.max(1, items.length));

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height + 24}`} className="w-full h-44 min-w-[380px]">
        {items.map((item, idx) => {
          const barH = Math.max(3, Math.round((item.value / max) * (height - 20)));
          const x = idx * (barW + barGap);
          const y = height - barH;
          return (
            <g key={item.label}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={4}
                fill={item.value > 0 ? barColor : '#1E2A45'}
              >
                <title>{`${item.label}: ${valueFormatter(item.value)}`}</title>
              </rect>
              <text
                x={x + barW / 2}
                y={height + 16}
                textAnchor="middle"
                fill="#94A3B8"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {item.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function AdminOverviewPage() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void adminApi
      .get<OverviewResponse>('/overview')
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <AdminLayout title="Executive Overview">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
            <div key={i} className="h-28 rounded-2xl border border-[#1E2A45] bg-[#111A30] animate-pulse" />
          ))}
        </div>
      </AdminLayout>
    );
  }

  const { kpis, charts } = data;
  const maxPlanCount = Math.max(1, ...charts.planDistribution.map((p) => p.active_count));

  const kpiCards = [
    {
      label: 'Total Real Users',
      value: kpis.totalRealUsers.toLocaleString('en-NG'),
      sub: `${kpis.inactiveMembers} inactive · NPCs excluded`,
    },
    {
      label: 'Active Members',
      value: kpis.activeMembers.toLocaleString('en-NG'),
      sub: `${kpis.totalActiveReferrers} active referrers`,
    },
    {
      label: 'Total Revenue',
      value: formatNaira(kpis.totalRevenue),
      sub: `${kpis.approvedPayments} approved · ${kpis.rejectedPayments} rejected`,
      gold: true,
    },
    {
      label: 'Pending Payments',
      value: kpis.pendingPayments.toLocaleString('en-NG'),
      sub: 'Awaiting manual verification',
    },
    {
      label: 'Pending Withdrawals',
      value: kpis.pendingWithdrawals.toLocaleString('en-NG'),
      sub: 'Video & Referral wallets',
    },
    {
      label: 'Pending Commissions',
      value: `${kpis.pendingCommissionsCount} (${formatNaira(kpis.pendingCommissionsAmount)})`,
      sub: `Total commissions: ${formatNaira(kpis.totalReferralCommissions)}`,
    },
    {
      label: 'Videos Watched',
      value: kpis.videosWatched.toLocaleString('en-NG'),
      sub: 'Server-verified completions',
    },
    {
      label: 'Total Paid Out',
      value: formatNaira(kpis.totalPaidOut),
      sub: 'Approved member withdrawals',
    },
    {
      label: 'New Users This Week',
      value: kpis.newUsersThisWeek.toLocaleString('en-NG'),
      sub: 'Past 7 days registrations',
    },
  ];

  return (
    <AdminLayout title="Executive Overview">
      <div className="space-y-6">
        {/* 9 Live Stat Cards */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {kpiCards.map((c) => (
            <div
              key={c.label}
              className="rounded-2xl border border-[#1E2A45] bg-[#111A30] p-5"
            >
              <p className="text-xs font-medium text-slate-400">{c.label}</p>
              <p
                className={`mt-2 font-display text-2xl font-bold tabular-nums ${
                  c.gold ? 'text-[#E8C96A]' : 'text-white'
                }`}
              >
                {c.value}
              </p>
              <p className="mt-1 text-xs text-slate-400 tabular-nums">{c.sub}</p>
            </div>
          ))}
        </div>

        {/* Charts Row 1: Registration Growth & Daily Revenue */}
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-[#1E2A45] bg-[#111A30] p-6">
            <h2 className="font-display text-base font-semibold text-white">Registration Growth (14 Days)</h2>
            <p className="text-xs text-slate-400 mt-0.5 mb-4">Daily real user signups (NPCs excluded)</p>
            <SvgBarChart
              items={charts.registrationGrowth.map((d) => ({ label: d.date.slice(5), value: d.count }))}
              valueFormatter={(v) => `${v} users`}
              barColor="#E8C96A"
            />
          </div>

          <div className="rounded-2xl border border-[#1E2A45] bg-[#111A30] p-6">
            <h2 className="font-display text-base font-semibold text-white">Daily Revenue (14 Days)</h2>
            <p className="text-xs text-slate-400 mt-0.5 mb-4">Approved membership transfers per day</p>
            <SvgBarChart
              items={charts.dailyRevenue.map((d) => ({ label: d.date.slice(5), value: d.amount }))}
              valueFormatter={formatNaira}
              barColor="#C9A227"
            />
          </div>
        </div>

        {/* Charts Row 2: Monthly Revenue + Plan Distribution */}
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-2xl border border-[#1E2A45] bg-[#111A30] p-6">
            <h2 className="font-display text-base font-semibold text-white">Monthly Revenue (6 Months)</h2>
            <p className="text-xs text-slate-400 mt-0.5 mb-4">Cumulative approved membership revenue</p>
            <SvgBarChart
              items={charts.monthlyRevenue.map((m) => ({ label: m.month, value: m.amount }))}
              valueFormatter={formatNaira}
              barColor="#E8C96A"
            />
          </div>

          <div className="lg:col-span-6 rounded-2xl border border-[#1E2A45] bg-[#111A30] p-6">
            <h2 className="font-display text-base font-semibold text-white">Plan Distribution</h2>
            <p className="text-xs text-slate-400 mt-0.5 mb-4">Active subscribers across the 8 tiers</p>
            <div className="space-y-3">
              {charts.planDistribution.map((p) => {
                const pct = Math.round((p.active_count / maxPlanCount) * 100);
                return (
                  <div key={p.id} className="space-y-1">
                    <div className="flex justify-between text-xs tabular-nums">
                      <span className="text-slate-200 font-medium">{p.short_name}</span>
                      <span className="text-slate-400 font-mono">
                        {p.active_count} active · {formatNaira(p.revenue)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#070B14] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${p.active_count > 0 ? Math.max(4, pct) : 0}%`,
                          background: 'linear-gradient(90deg, #E8C96A 0%, #C9A227 100%)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Top Referrers */}
        <div className="rounded-2xl border border-[#1E2A45] bg-[#111A30] p-6">
          <h2 className="font-display text-base font-semibold text-white">Top Referrers</h2>
          <p className="text-xs text-slate-400 mt-0.5 mb-4">Highest-performing direct referrers by invited accounts</p>
          {charts.topReferrers.length === 0 ? (
            <p className="text-sm text-slate-400">No referral activity recorded yet.</p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {charts.topReferrers.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-[#1E2A45] bg-[#070B14] p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">{r.full_name}</p>
                    <p className="text-xs text-slate-400 truncate">@{r.username}</p>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <p className="font-mono text-sm font-semibold text-[#E8C96A]">{r.referral_count} invites</p>
                    <p className="font-mono text-xs text-slate-400">{formatNaira(r.total_commission)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
