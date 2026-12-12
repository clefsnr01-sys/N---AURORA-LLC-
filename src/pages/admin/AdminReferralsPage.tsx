import React, { useCallback, useEffect, useState } from 'react';
import AdminLayout from '@/components/admin/AdminLayout';
import { adminApi } from '@/lib/api';
import { formatDateTime, formatNaira } from '@/lib/format';
import { useToast } from '@/components/Toast';

interface CommissionRow {
  id: string;
  referrer_name: string;
  referrer_username: string;
  referrer_email: string;
  referred_name: string;
  referred_username: string;
  plan_name: string;
  payment_amount: number;
  commission_amount: number;
  status: 'pending' | 'requested' | 'approved' | 'paid' | 'rejected';
  payout_reference: string | null;
  created_at: string;
}

interface ReferrerSummary {
  id: string;
  full_name: string;
  username: string;
  referral_code: string;
  total_referrals: number;
  active_referrals: number;
  total_commission_earned: number;
  pending_commission: number;
  paid_commission: number;
}

interface RelationshipRow {
  id: string;
  created_at: string;
  referrer_name: string;
  referrer_username: string;
  referral_code: string;
  referred_name: string;
  referred_username: string;
  referred_status: string;
  active_plan_name: string | null;
}

export default function AdminReferralsPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'payouts' | 'referrers' | 'relationships'>('payouts');
  const [payouts, setPayouts] = useState<CommissionRow[]>([]);
  const [referrers, setReferrers] = useState<ReferrerSummary[]>([]);
  const [relationships, setRelationships] = useState<RelationshipRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.get<{
        payouts: CommissionRow[];
        referrers: ReferrerSummary[];
        relationships: RelationshipRow[];
      }>('/referrals');
      setPayouts(res.payouts);
      setReferrers(res.referrers);
      setRelationships(res.relationships);
    } catch {
      // handled gracefully via state/auth redirect
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAction = async (id: string, action: 'approve' | 'mark_paid' | 'reject') => {
    setBusyId(id);
    try {
      await adminApi.post(`/referrals/payouts/${id}/action`, { action });
      showToast(
        action === 'mark_paid'
          ? 'Commission marked Paid and credited to referrer wallet.'
          : action === 'approve'
            ? 'Commission payout request approved.'
            : 'Commission payout rejected.',
        action === 'reject' ? 'info' : 'success'
      );
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminLayout title="Referrals & 40% Commissions">
      <div className="space-y-5">
        <div className="flex items-center gap-1 p-1 rounded-xl border border-[#1E2A45] bg-[#111A30] w-fit">
          <button
            type="button"
            onClick={() => setTab('payouts')}
            className={`px-4 py-1.5 rounded-lg text-xs font-medium ${
              tab === 'payouts' ? 'bg-[#C9A227] text-[#070B14] font-semibold' : 'text-slate-300'
            }`}
          >
            40% Commission Payouts ({payouts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('referrers')}
            className={`px-4 py-1.5 rounded-lg text-xs font-medium ${
              tab === 'referrers' ? 'bg-[#C9A227] text-[#070B14] font-semibold' : 'text-slate-300'
            }`}
          >
            Referrer Summaries ({referrers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('relationships')}
            className={`px-4 py-1.5 rounded-lg text-xs font-medium ${
              tab === 'relationships' ? 'bg-[#C9A227] text-[#070B14] font-semibold' : 'text-slate-300'
            }`}
          >
            Relationships ({relationships.length})
          </button>
        </div>

        <div className="rounded-2xl border border-[#1E2A45] bg-[#111A30] overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Loading referral data...</div>
          ) : tab === 'payouts' ? (
            payouts.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">No 40% referral commissions generated yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-slate-400 border-b border-[#1E2A45] bg-[#0B1120]">
                    <tr>
                      <th className="py-3 px-5 font-medium">Referrer</th>
                      <th className="py-3 px-4 font-medium">Referred Buyer</th>
                      <th className="py-3 px-4 font-medium">Plan</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">40% Commission</th>
                      <th className="py-3 px-5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2A45]">
                    {payouts.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-5">
                          <div className="font-medium text-white">{p.referrer_name}</div>
                          <div className="text-xs text-slate-400">@{p.referrer_username}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-300">
                          <div>{p.referred_name}</div>
                          <div className="text-slate-500">@{p.referred_username}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-300">
                          <div>{p.plan_name}</div>
                          <div className="font-mono text-slate-500">{formatNaira(p.payment_amount)}</div>
                        </td>
                        <td className="py-3 px-4 text-xs capitalize">
                          <span
                            className={
                              p.status === 'paid'
                                ? 'text-emerald-400'
                                : p.status === 'rejected'
                                  ? 'text-rose-400'
                                  : 'text-[#E8C96A]'
                            }
                          >
                            {p.status}
                          </span>
                          {p.payout_reference && (
                            <div className="font-mono text-[11px] text-slate-500">{p.payout_reference}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-[#E8C96A] tabular-nums">
                          {formatNaira(p.commission_amount)}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          {['pending', 'requested', 'approved'].includes(p.status) ? (
                            <div className="inline-flex items-center gap-1.5">
                              {(p.status === 'pending' || p.status === 'requested') && (
                                <button
                                  type="button"
                                  disabled={busyId === p.id}
                                  onClick={() => void handleAction(p.id, 'approve')}
                                  className="px-2.5 py-1 rounded-lg border border-[#C9A227]/40 text-xs text-[#E8C96A]"
                                >
                                  Approve
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() => void handleAction(p.id, 'mark_paid')}
                                style={{ background: 'linear-gradient(135deg, #E8C96A 0%, #C9A227 100%)' }}
                                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-[#070B14]"
                              >
                                Mark as Paid
                              </button>
                              <button
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() => void handleAction(p.id, 'reject')}
                                className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-300 text-xs"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">{formatDateTime(p.created_at)}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : tab === 'referrers' ? (
            referrers.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">No referrers yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-slate-400 border-b border-[#1E2A45] bg-[#0B1120]">
                    <tr>
                      <th className="py-3 px-5 font-medium">Referrer</th>
                      <th className="py-3 px-4 font-medium">Code</th>
                      <th className="py-3 px-4 font-medium text-right">Total / Active</th>
                      <th className="py-3 px-4 font-medium text-right">Pending</th>
                      <th className="py-3 px-4 font-medium text-right">Paid</th>
                      <th className="py-3 px-5 font-medium text-right">Total Earned</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2A45]">
                    {referrers.map((r) => (
                      <tr key={r.id}>
                        <td className="py-3 px-5">
                          <div className="font-medium text-white">{r.full_name}</div>
                          <div className="text-xs text-slate-400">@{r.username}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#E8C96A]">{r.referral_code}</td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                          {r.total_referrals} / <span className="text-emerald-400">{r.active_referrals}</span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-amber-400 tabular-nums">
                          {formatNaira(r.pending_commission)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-emerald-400 tabular-nums">
                          {formatNaira(r.paid_commission)}
                        </td>
                        <td className="py-3 px-5 text-right font-mono font-semibold text-white tabular-nums">
                          {formatNaira(r.total_commission_earned)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : relationships.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No referral relationships recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-400 border-b border-[#1E2A45] bg-[#0B1120]">
                  <tr>
                    <th className="py-3 px-5 font-medium">Referrer</th>
                    <th className="py-3 px-4 font-medium">Referred User</th>
                    <th className="py-3 px-4 font-medium">Active Plan</th>
                    <th className="py-3 px-5 font-medium text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2A45]">
                  {relationships.map((rel) => (
                    <tr key={rel.id}>
                      <td className="py-3 px-5">
                        <span className="font-medium text-white">{rel.referrer_name}</span>{' '}
                        <span className="text-xs text-slate-400">(@{rel.referrer_username})</span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-slate-200">{rel.referred_name}</span>{' '}
                        <span className="text-xs text-slate-400">(@{rel.referred_username})</span>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#E8C96A]">
                        {rel.active_plan_name || 'Inactive'}
                      </td>
                      <td className="py-3 px-5 text-right text-xs text-slate-400">
                        {formatDateTime(rel.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
