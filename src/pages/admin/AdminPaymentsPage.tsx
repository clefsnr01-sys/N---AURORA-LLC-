import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Search, X, XCircle } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { adminApi } from '@/lib/api';
import { formatDateTime, formatNaira } from '@/lib/format';
import { useToast } from '@/components/Toast';

interface AdminPaymentRow {
  id: string;
  user_id: string;
  plan_id: string;
  amount: number;
  reference: string;
  status: 'pending' | 'approved' | 'rejected';
  admin_note: string;
  reviewed_at: string | null;
  created_at: string;
  full_name: string;
  username: string;
  email: string;
  phone: string;
  plan_name: string;
  duration_days: number;
}

export default function AdminPaymentsPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [q, setQ] = useState('');
  const [payments, setPayments] = useState<AdminPaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminPaymentRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadPayments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.get<{ payments: AdminPaymentRow[] }>(
        `/payments?status=${tab}&q=${encodeURIComponent(q)}`
      );
      setPayments(res.payments);
    } catch {
      // handled gracefully via state/auth redirect
    } finally {
      setLoading(false);
    }
  }, [tab, q]);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const handleApprove = async (p: AdminPaymentRow) => {
    setProcessingId(p.id);
    try {
      const res = await adminApi.post<{
        paymentReference: string;
        commissionGenerated: { amount: number } | null;
      }>(`/payments/${p.id}/approve`);
      showToast(
        res.commissionGenerated
          ? `Payment ${res.paymentReference} approved, plan activated, and ${formatNaira(res.commissionGenerated.amount)} (40%) commission generated.`
          : `Payment ${res.paymentReference} approved and ${p.plan_name} activated.`,
        'success'
      );
      await loadPayments();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Approval failed.', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setProcessingId(rejectTarget.id);
    try {
      await adminApi.post(`/payments/${rejectTarget.id}/reject`, { reason: rejectReason });
      showToast(`Payment ${rejectTarget.reference} rejected.`, 'info');
      setRejectTarget(null);
      setRejectReason('');
      await loadPayments();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Rejection failed.', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <AdminLayout title="Payment Verification">
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl border border-[#1E2A45] bg-[#111A30] w-fit">
            {(['pending', 'approved', 'rejected'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-4 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                  tab === t ? 'bg-[#C9A227] text-[#070B14] font-semibold' : 'text-slate-300 hover:text-white'
                }`}
              >
                {t} Payments
              </button>
            ))}
          </div>

          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search reference, email, username..."
              className="w-full rounded-xl border border-[#1E2A45] bg-[#111A30] pl-10 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#C9A227]"
            />
          </div>
        </div>

        <div className="rounded-2xl border border-[#1E2A45] bg-[#111A30] overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Loading payments...</div>
          ) : payments.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No {tab} payments found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-400 border-b border-[#1E2A45] bg-[#0B1120]">
                  <tr>
                    <th className="py-3 px-5 font-medium">Reference</th>
                    <th className="py-3 px-4 font-medium">Member</th>
                    <th className="py-3 px-4 font-medium">Selected Plan</th>
                    <th className="py-3 px-4 font-medium">Date</th>
                    <th className="py-3 px-4 font-medium text-right">Amount</th>
                    <th className="py-3 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2A45]">
                  {payments.map((p) => (
                    <tr key={p.id} className="hover:bg-[#0B1120]/40">
                      <td className="py-3.5 px-5 font-mono text-xs text-[#E8C96A] whitespace-nowrap">
                        {p.reference}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-white">{p.full_name}</div>
                        <div className="text-xs text-slate-400">
                          @{p.username} · {p.email}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-200">
                        <div>{p.plan_name}</div>
                        {p.admin_note && <div className="text-xs text-rose-300 mt-0.5">{p.admin_note}</div>}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-400 whitespace-nowrap">
                        {formatDateTime(p.created_at)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold text-white tabular-nums">
                        {formatNaira(p.amount)}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        {p.status === 'pending' ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={processingId === p.id}
                              onClick={() => void handleApprove(p)}
                              style={{ background: 'linear-gradient(135deg, #E8C96A 0%, #C9A227 100%)' }}
                              className="px-3 py-1.5 rounded-lg text-[#070B14] font-semibold text-xs inline-flex items-center gap-1 hover:opacity-95 disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              APPROVE PAYMENT
                            </button>
                            <button
                              type="button"
                              disabled={processingId === p.id}
                              onClick={() => {
                                setRejectTarget(p);
                                setRejectReason('');
                              }}
                              className="px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-300 font-semibold text-xs inline-flex items-center gap-1 hover:bg-rose-500/20 disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              REJECT PAYMENT
                            </button>
                          </div>
                        ) : (
                          <span
                            className={`text-xs font-medium capitalize ${
                              p.status === 'approved' ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {p.status}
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
              <h3 className="font-display text-lg font-bold text-white">Reject Payment</h3>
              <button type="button" onClick={() => setRejectTarget(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-300">
              Rejecting <span className="font-mono text-[#E8C96A]">{rejectTarget.reference}</span> for{' '}
              <strong>{rejectTarget.full_name}</strong> ({formatNaira(rejectTarget.amount)}).
            </p>
            <form onSubmit={handleRejectSubmit} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Rejection Reason</label>
                <textarea
                  required
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. No matching transfer received for this reference."
                  className="w-full rounded-xl border border-[#1E2A45] bg-[#070B14] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#C9A227]"
                />
              </div>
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
                  disabled={processingId === rejectTarget.id}
                  className="px-4 py-2 rounded-xl bg-rose-600 text-white font-semibold text-xs hover:bg-rose-500"
                >
                  Confirm Rejection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
