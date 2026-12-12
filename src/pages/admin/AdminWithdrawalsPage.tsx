import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, X, XCircle } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { adminApi } from '@/lib/api';
import { formatDateTime, formatNaira } from '@/lib/format';
import { useToast } from '@/components/Toast';

interface AdminWithdrawalRow {
  id: string;
  user_id: string;
  source: 'video' | 'referral';
  amount: number;
  bank_name: string;
  account_number: string;
  account_name: string;
  reference: string;
  status: 'pending' | 'approved' | 'rejected';
  admin_note: string;
  created_at: string;
  full_name: string;
  username: string;
  email: string;
}

export default function AdminWithdrawalsPage() {
  const { showToast } = useToast();
  const [statusTab, setStatusTab] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'video' | 'referral'>('all');
  const [rows, setRows] = useState<AdminWithdrawalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminWithdrawalRow | null>(null);
  const [reason, setReason] = useState('');

  const loadRows = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.get<{ withdrawals: AdminWithdrawalRow[] }>(
        `/withdrawals?status=${statusTab}&source=${sourceFilter}`
      );
      setRows(res.withdrawals);
    } catch {
      // handled gracefully via state/auth redirect
    } finally {
      setLoading(false);
    }
  }, [statusTab, sourceFilter]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  const handleApprove = async (w: AdminWithdrawalRow) => {
    setBusyId(w.id);
    try {
      await adminApi.post(`/withdrawals/${w.id}/approve`);
      showToast(`Withdrawal ${w.reference} approved.`, 'success');
      await loadRows();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Approval failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    try {
      await adminApi.post(`/withdrawals/${rejectTarget.id}/reject`, { reason });
      showToast(`Withdrawal ${rejectTarget.reference} rejected and refunded to member wallet.`, 'info');
      setRejectTarget(null);
      setReason('');
      await loadRows();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Rejection failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminLayout title="Withdrawals Management">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl border border-[#1E2A45] bg-[#111A30]">
            {(['pending', 'approved', 'rejected'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setStatusTab(t)}
                className={`px-4 py-1.5 rounded-lg text-xs font-medium capitalize ${
                  statusTab === t ? 'bg-[#C9A227] text-[#070B14] font-semibold' : 'text-slate-300'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl border border-[#1E2A45] bg-[#111A30]">
            {(['all', 'video', 'referral'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSourceFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize ${
                  sourceFilter === s ? 'bg-[#1E2A45] text-[#E8C96A]' : 'text-slate-400'
                }`}
              >
                {s === 'all' ? 'All Wallets' : `${s} Wallet`}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-[#1E2A45] bg-[#111A30] overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Loading withdrawals...</div>
          ) : rows.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No {statusTab} withdrawal requests.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-400 border-b border-[#1E2A45] bg-[#0B1120]">
                  <tr>
                    <th className="py-3 px-5 font-medium">Reference</th>
                    <th className="py-3 px-4 font-medium">Member</th>
                    <th className="py-3 px-4 font-medium">Source</th>
                    <th className="py-3 px-4 font-medium">Bank Account</th>
                    <th className="py-3 px-4 font-medium text-right">Amount</th>
                    <th className="py-3 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2A45]">
                  {rows.map((w) => (
                    <tr key={w.id} className="hover:bg-[#0B1120]/40">
                      <td className="py-3 px-5 font-mono text-xs text-[#E8C96A]">
                        <div>{w.reference}</div>
                        <div className="text-[11px] text-slate-500 font-sans">{formatDateTime(w.created_at)}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-white">{w.full_name}</div>
                        <div className="text-xs text-slate-400">@{w.username}</div>
                      </td>
                      <td className="py-3 px-4 text-xs capitalize text-slate-300">{w.source} Wallet</td>
                      <td className="py-3 px-4 text-xs text-slate-300">
                        <div>{w.bank_name} · <span className="font-mono">{w.account_number}</span></div>
                        <div className="text-slate-400">{w.account_name}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-white tabular-nums">
                        {formatNaira(w.amount)}
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        {w.status === 'pending' ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === w.id}
                              onClick={() => void handleApprove(w)}
                              style={{ background: 'linear-gradient(135deg, #E8C96A 0%, #C9A227 100%)' }}
                              className="px-3 py-1.5 rounded-lg text-[#070B14] font-semibold text-xs inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busyId === w.id}
                              onClick={() => {
                                setRejectTarget(w);
                                setReason('');
                              }}
                              className="px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-300 font-semibold text-xs inline-flex items-center gap-1"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Reject & Refund
                            </button>
                          </div>
                        ) : (
                          <span
                            className={`text-xs capitalize ${
                              w.status === 'approved' ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {w.status}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl border border-[#1E2A45] bg-[#111A30] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">Reject & Refund Withdrawal</h3>
              <button type="button" onClick={() => setRejectTarget(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-300">
              {formatNaira(rejectTarget.amount)} will be automatically refunded back to{' '}
              <strong>@{rejectTarget.username}</strong>’s {rejectTarget.source} wallet.
            </p>
            <form onSubmit={handleReject} className="space-y-4">
              <textarea
                required
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for rejecting withdrawal..."
                className="w-full rounded-xl border border-[#1E2A45] bg-[#070B14] px-3.5 py-2.5 text-sm text-white"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="px-4 py-2 rounded-xl border border-[#1E2A45] text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-rose-600 text-white font-semibold text-xs"
                >
                  Confirm Reject & Refund
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
