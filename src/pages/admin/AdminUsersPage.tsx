import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Search, X } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { adminApi } from '@/lib/api';
import { formatDateShort, formatDateTime, formatNaira } from '@/lib/format';
import { useToast } from '@/components/Toast';

interface AdminUserRow {
  id: string;
  full_name: string;
  username: string;
  email: string;
  phone: string;
  status: 'active' | 'suspended' | 'deactivated';
  referral_code: string;
  referred_by_username: string | null;
  available_balance: number;
  referral_balance: number;
  active_plan_name: string | null;
  latest_membership_status: string | null;
  created_at: string;
}

interface UserDetailResponse {
  user: AdminUserRow & {
    bank_name: string;
    account_number: string;
    account_name: string;
    total_video_earned: number;
    total_referral_earned: number;
    total_withdrawn: number;
    referred_by_name: string | null;
  };
  memberships: Array<{
    id: string;
    plan_name: string;
    plan_price: number;
    status: string;
    activated_at: string;
    expires_at: string;
  }>;
  payments: Array<{
    id: string;
    plan_name: string;
    amount: number;
    reference: string;
    status: string;
    created_at: string;
  }>;
  referrals: Array<{
    id: string;
    full_name: string;
    username: string;
    status: string;
    active_plan_name: string | null;
    created_at: string;
  }>;
}

export default function AdminUsersPage() {
  const { showToast } = useToast();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const [detail, setDetail] = useState<UserDetailResponse | null>(null);
  const [detailTab, setDetailTab] = useState<'memberships' | 'payments' | 'referrals'>('memberships');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.get<{
        users: AdminUserRow[];
        pagination: { page: number; totalPages: number; total: number };
      }>(`/users?page=${page}&status=${encodeURIComponent(statusFilter)}&q=${encodeURIComponent(q)}`);
      setUsers(res.users);
      setTotalPages(res.pagination.totalPages);
      setTotal(res.pagination.total);
    } catch {
      // handled gracefully via state/auth redirect
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, q]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const openDetail = async (id: string) => {
    try {
      const res = await adminApi.get<UserDetailResponse>(`/users/${id}`);
      setDetail(res);
      setDetailTab('memberships');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load user profile.', 'error');
    }
  };

  const handleStatusChange = async (id: string, status: 'active' | 'suspended' | 'deactivated') => {
    setUpdatingId(id);
    try {
      await adminApi.patch(`/users/${id}/status`, { status });
      showToast(`User status updated to ${status}.`, 'success');
      await loadUsers();
      if (detail?.user.id === id) {
        await openDetail(id);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Status update failed.', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <AdminLayout title="User Management">
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setPage(1);
                setQ(e.target.value);
              }}
              placeholder="Search name, username, email, or referral code..."
              className="w-full rounded-xl border border-[#1E2A45] bg-[#111A30] pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#C9A227]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl border border-[#1E2A45] bg-[#111A30]">
            {['all', 'active', 'suspended', 'deactivated'].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setPage(1);
                  setStatusFilter(s);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  statusFilter === s
                    ? 'bg-[#C9A227] text-[#070B14] font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-[#1E2A45] bg-[#111A30] overflow-hidden">
          <div className="px-6 py-3.5 border-b border-[#1E2A45] flex items-center justify-between text-xs text-slate-400">
            <span>Registered Members ({total})</span>
            <span>Page {page} of {totalPages}</span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Loading users...</div>
          ) : users.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No users matched your filter.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-400 border-b border-[#1E2A45] bg-[#0B1120]">
                  <tr>
                    <th className="py-3 px-5 font-medium">Member</th>
                    <th className="py-3 px-4 font-medium">Contact</th>
                    <th className="py-3 px-4 font-medium">Plan</th>
                    <th className="py-3 px-4 font-medium">Referral</th>
                    <th className="py-3 px-4 font-medium text-right">Balances (V / R)</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2A45]">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-[#0B1120]/50">
                      <td className="py-3 px-5">
                        <div className="font-medium text-white">{u.full_name}</div>
                        <div className="text-xs text-slate-400">@{u.username} · {formatDateShort(u.created_at)}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-300">
                        <div>{u.email}</div>
                        <div className="text-slate-500">{u.phone}</div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {u.active_plan_name ? (
                          <span className="text-[#E8C96A] font-medium">{u.active_plan_name}</span>
                        ) : (
                          <span className="text-slate-500">Inactive</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-300">
                        <div>{u.referral_code}</div>
                        {u.referred_by_username && (
                          <div className="text-slate-500 font-sans">by @{u.referred_by_username}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <div className="text-white">{formatNaira(u.available_balance)}</div>
                        <div className="text-emerald-400">{formatNaira(u.referral_balance)}</div>
                      </td>
                      <td className="py-3 px-4 text-xs capitalize">
                        <span
                          className={
                            u.status === 'active'
                              ? 'text-emerald-400'
                              : u.status === 'suspended'
                                ? 'text-amber-400'
                                : 'text-rose-400'
                          }
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openDetail(u.id)}
                            className="px-2.5 py-1 rounded-lg border border-[#1E2A45] bg-[#070B14] text-xs text-slate-200 hover:border-[#C9A227] inline-flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View
                          </button>
                          {u.status !== 'active' && (
                            <button
                              type="button"
                              disabled={updatingId === u.id}
                              onClick={() => void handleStatusChange(u.id, 'active')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs hover:bg-emerald-500/25"
                            >
                              Activate
                            </button>
                          )}
                          {u.status !== 'suspended' && (
                            <button
                              type="button"
                              disabled={updatingId === u.id}
                              onClick={() => void handleStatusChange(u.id, 'suspended')}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 text-xs hover:bg-amber-500/25"
                            >
                              Suspend
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          <div className="px-6 py-3.5 border-t border-[#1E2A45] flex items-center justify-between">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#1E2A45] text-xs text-slate-300 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#1E2A45] text-xs text-slate-300 disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* User Detail Modal */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-3xl w-full rounded-2xl border border-[#1E2A45] bg-[#111A30] overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-[#1E2A45] flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-white">{detail.user.full_name}</h2>
                <p className="text-xs text-slate-400">
                  @{detail.user.username} · {detail.user.email} · ID: <span className="font-mono">{detail.user.id.slice(0, 8)}</span>
                </p>
              </div>
              <button type="button" onClick={() => setDetail(null)} className="p-1.5 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                <div className="rounded-xl border border-[#1E2A45] bg-[#070B14] p-3">
                  <p className="text-[11px] text-slate-400">Video Balance</p>
                  <p className="font-mono text-sm font-bold text-white mt-0.5">
                    {formatNaira(detail.user.available_balance)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#1E2A45] bg-[#070B14] p-3">
                  <p className="text-[11px] text-slate-400">Referral Balance</p>
                  <p className="font-mono text-sm font-bold text-emerald-400 mt-0.5">
                    {formatNaira(detail.user.referral_balance)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#1E2A45] bg-[#070B14] p-3">
                  <p className="text-[11px] text-slate-400">Total Withdrawn</p>
                  <p className="font-mono text-sm font-bold text-slate-200 mt-0.5">
                    {formatNaira(detail.user.total_withdrawn)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#1E2A45] bg-[#070B14] p-3">
                  <p className="text-[11px] text-slate-400">Referral Code</p>
                  <p className="font-mono text-sm font-bold text-[#E8C96A] mt-0.5">{detail.user.referral_code}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(['active', 'suspended', 'deactivated'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={detail.user.status === st || updatingId === detail.user.id}
                    onClick={() => void handleStatusChange(detail.user.id, st)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize ${
                      detail.user.status === st
                        ? 'bg-[#C9A227] text-[#070B14]'
                        : 'border border-[#1E2A45] text-slate-300 hover:border-[#C9A227]'
                    }`}
                  >
                    {st === 'active' ? 'Activate Account' : st === 'suspended' ? 'Suspend Account' : 'Deactivate Account'}
                  </button>
                ))}
              </div>

              {/* History Tabs */}
              <div className="flex items-center gap-1 p-1 rounded-xl border border-[#1E2A45] bg-[#070B14] w-fit">
                {(['memberships', 'payments', 'referrals'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setDetailTab(t)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium capitalize ${
                      detailTab === t ? 'bg-[#111A30] text-[#E8C96A]' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {t} ({t === 'memberships' ? detail.memberships.length : t === 'payments' ? detail.payments.length : detail.referrals.length})
                  </button>
                ))}
              </div>

              {detailTab === 'memberships' && (
                <div className="divide-y divide-[#1E2A45] border border-[#1E2A45] rounded-xl bg-[#070B14]">
                  {detail.memberships.length === 0 ? (
                    <p className="p-4 text-xs text-slate-400">No membership activations yet.</p>
                  ) : (
                    detail.memberships.map((m) => (
                      <div key={m.id} className="p-3.5 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-medium text-white">{m.plan_name}</p>
                          <p className="text-slate-400">
                            Activated {formatDateShort(m.activated_at)} · Expires {formatDateShort(m.expires_at)}
                          </p>
                        </div>
                        <span className="capitalize text-[#E8C96A]">{m.status}</span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {detailTab === 'payments' && (
                <div className="divide-y divide-[#1E2A45] border border-[#1E2A45] rounded-xl bg-[#070B14]">
                  {detail.payments.length === 0 ? (
                    <p className="p-4 text-xs text-slate-400">No payment records.</p>
                  ) : (
                    detail.payments.map((p) => (
                      <div key={p.id} className="p-3.5 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-mono text-white">{p.reference}</p>
                          <p className="text-slate-400">
                            {p.plan_name} · {formatDateTime(p.created_at)}
                          </p>
                        </div>
                        <div className="text-right tabular-nums">
                          <p className="font-mono text-white">{formatNaira(p.amount)}</p>
                          <p className="capitalize text-slate-400">{p.status}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {detailTab === 'referrals' && (
                <div className="divide-y divide-[#1E2A45] border border-[#1E2A45] rounded-xl bg-[#070B14]">
                  {detail.referrals.length === 0 ? (
                    <p className="p-4 text-xs text-slate-400">No direct referrals yet.</p>
                  ) : (
                    detail.referrals.map((r) => (
                      <div key={r.id} className="p-3.5 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-medium text-white">{r.full_name} (@{r.username})</p>
                          <p className="text-slate-400">Joined {formatDateShort(r.created_at)}</p>
                        </div>
                        <span className="text-[#E8C96A]">{r.active_plan_name || 'No active plan'}</span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
