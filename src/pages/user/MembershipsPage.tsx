import React, { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Check, Copy, ExternalLink, Loader2, MessageSquare, X } from 'lucide-react';
import UserLayout from '@/components/user/UserLayout';
import { userApi } from '@/lib/api';
import { formatDateShort, formatDateTime, formatNaira } from '@/lib/format';
import { useUserAuth } from '@/context/UserAuthContext';
import { useToast } from '@/components/Toast';

interface PlanRow {
  id: string;
  slug: string;
  name: string;
  short_name: string;
  price: number;
  per_video_reward: number;
  video_min_withdrawal: number;
  duration_days: number;
  daily_video_limit: number;
  daily_cap: number;
  benefits: string[];
  is_available: boolean;
}

interface PaymentRow {
  id: string;
  plan_id: string;
  plan_name: string;
  amount: number;
  reference: string;
  status: 'pending' | 'approved' | 'rejected';
  admin_note: string;
  reviewed_at: string | null;
  created_at: string;
  whatsappUrl?: string;
  whatsappNumber?: string;
}

interface PendingPaymentModalData {
  payment: {
    id: string;
    plan_name: string;
    amount: number;
    reference: string;
  };
  whatsappNumber: string;
  whatsappInternational?: string;
  whatsappUrl: string;
  whatsappMessage: string;
}

function redirectToWhatsApp(url: string) {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export default function MembershipsPage() {
  const { activeMembership } = useUserAuth();
  const { showToast } = useToast();
  const location = useLocation();
  const selectedPlanParam = new URLSearchParams(location.search).get('plan');

  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [modalData, setModalData] = useState<PendingPaymentModalData | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [plansRes, payRes] = await Promise.all([
        userApi.get<{ plans: PlanRow[] }>('/plans'),
        userApi.get<{ payments: PaymentRow[] }>('/payments'),
      ]);
      setPlans(plansRes.plans);
      setPayments(payRes.payments);
    } catch {
      // handled gracefully via state/auth redirect
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!loading && selectedPlanParam) {
      const el = document.getElementById(`plan-card-${selectedPlanParam}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }, [loading, selectedPlanParam]);

  const handlePayNow = async (plan: PlanRow) => {
    setSubmittingId(plan.id);
    try {
      const res = await userApi.post<PendingPaymentModalData>('/payments/create', { planId: plan.id });
      setModalData(res);
      showToast(`Redirecting to WhatsApp (${res.whatsappNumber}) for Ref ${res.payment.reference}.`, 'info');
      redirectToWhatsApp(res.whatsappUrl);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to initiate payment.', 'error');
    } finally {
      setSubmittingId(null);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copied.`, 'success');
    } catch {
      showToast('Copy failed. Please copy manually.', 'error');
    }
  };

  if (loading) {
    return (
      <UserLayout title="Memberships">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-64 rounded-2xl border border-slate-800 bg-[#0D1526] animate-pulse" />
          ))}
        </div>
      </UserLayout>
    );
  }

  return (
    <UserLayout title="Memberships">
      <div className="space-y-8">
        {activeMembership && (
          <div className="rounded-2xl border border-emerald-500/30 bg-[#0D1526] p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-emerald-400 font-medium">Current Active Membership</p>
              <h2 className="font-display text-xl font-bold text-white mt-0.5">
                {activeMembership.plan_name}
              </h2>
              <p className="text-xs text-slate-400 mt-1 tabular-nums">
                {formatNaira(activeMembership.per_video_reward)}/video · Min withdrawal{' '}
                {formatNaira(activeMembership.video_min_withdrawal)} · Valid until{' '}
                {formatDateShort(activeMembership.expires_at)}
              </p>
            </div>
          </div>
        )}

        {/* 8 Membership Plans */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {plans.map((plan) => {
            const isCurrent = activeMembership?.plan_id === plan.id;
            const isHighlighted = selectedPlanParam === plan.id;
            return (
              <div
                id={`plan-card-${plan.id}`}
                key={plan.id}
                className={`rounded-2xl border p-5 flex flex-col justify-between bg-[#0D1526] transition-colors ${
                  isCurrent
                    ? 'border-emerald-500/50'
                    : isHighlighted
                      ? 'border-cyan-400 ring-1 ring-cyan-400/30'
                      : 'border-slate-800'
                }`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-lg font-semibold text-white">{plan.name}</h3>
                    <span className="font-mono text-xs text-emerald-400 tabular-nums">
                      {formatNaira(plan.per_video_reward)}/vid
                    </span>
                  </div>
                  <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
                    {formatNaira(plan.price)}
                  </p>
                  <p className="mt-1 text-xs text-slate-400 tabular-nums">
                    {plan.duration_days} days · Cap {formatNaira(plan.daily_cap)}/day
                  </p>

                  <ul className="mt-4 space-y-2 border-t border-slate-800 pt-4">
                    {plan.benefits.map((b, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs text-slate-300 leading-relaxed">
                        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5">
                  <button
                    type="button"
                    disabled={!plan.is_available || submittingId === plan.id}
                    onClick={() => void handlePayNow(plan)}
                    className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-semibold text-sm hover:opacity-95 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 transition-opacity whitespace-nowrap"
                  >
                    {submittingId === plan.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <MessageSquare className="w-4 h-4 shrink-0" />
                    )}
                    {!plan.is_available
                      ? 'Unavailable'
                      : isCurrent
                        ? 'Renew via WhatsApp'
                        : 'Subscribe via WhatsApp'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Payment Verification History */}
        <div className="rounded-2xl border border-slate-800 bg-[#0D1526] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800">
            <h3 className="font-display text-base font-semibold text-white">Membership Payment History</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Payments remain pending until verified via WhatsApp (08025901567) and approved by the N-AURORA administrator.
            </p>
          </div>
          {payments.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No payment requests submitted yet. Select a plan above to start.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-400 border-b border-slate-800 bg-[#09101E]">
                  <tr>
                    <th className="py-3 px-6 font-medium">Reference</th>
                    <th className="py-3 px-4 font-medium">Plan</th>
                    <th className="py-3 px-4 font-medium">Date</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium">Verification</th>
                    <th className="py-3 px-6 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {payments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-800/25">
                      <td className="py-3 px-6 font-mono text-xs text-slate-200 whitespace-nowrap">
                        {p.reference}
                      </td>
                      <td className="py-3 px-4 text-slate-200">
                        <div>{p.plan_name}</div>
                        {p.admin_note && <div className="text-xs text-slate-400 mt-0.5">{p.admin_note}</div>}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-400 whitespace-nowrap">
                        {formatDateTime(p.created_at)}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium capitalize">
                        <span
                          className={
                            p.status === 'approved'
                              ? 'text-emerald-400'
                              : p.status === 'pending'
                                ? 'text-amber-400'
                                : 'text-rose-400'
                          }
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        {p.status === 'pending' && p.whatsappUrl ? (
                          <a
                            href={p.whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 font-medium"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Chat Admin (08025901567)
                          </a>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-3 px-6 text-right font-mono font-semibold text-white tabular-nums">
                        {formatNaira(p.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* WhatsApp Manual Payment Verification Modal */}
      {modalData && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-lg w-full rounded-2xl border border-slate-700 bg-[#0D1526] p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-amber-400">Payment Status: Pending Verification</p>
                <h3 className="font-display text-xl font-bold text-white mt-1">
                  Verify Payment on WhatsApp
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalData(null)}
                aria-label="Close modal"
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#060B16] p-4 space-y-2.5 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Selected Plan</span>
                <span className="font-medium text-white">{modalData.payment.plan_name}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Amount Due</span>
                <span className="font-mono font-bold text-emerald-400 tabular-nums">
                  {formatNaira(modalData.payment.amount)}
                </span>
              </div>
              <div className="flex justify-between items-center gap-3">
                <span className="text-slate-400">Payment Reference</span>
                <button
                  type="button"
                  onClick={() => void copyText(modalData.payment.reference, 'Reference')}
                  className="inline-flex items-center gap-1.5 font-mono text-xs text-cyan-300 hover:text-cyan-200"
                >
                  <span>{modalData.payment.reference}</span>
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Admin WhatsApp</span>
                <span className="font-mono text-white">
                  {modalData.whatsappNumber}
                  {modalData.whatsappInternational && modalData.whatsappInternational !== modalData.whatsappNumber
                    ? ` (${modalData.whatsappInternational})`
                    : ''}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              We are redirecting you to WhatsApp chat with our verification admin ({modalData.whatsappNumber}). If WhatsApp did not open automatically, click the button below to send your pre-filled verification message. Your plan activates once the admin verifies your transfer.
            </p>

            <div className="flex flex-col sm:flex-row gap-3">
              <a
                href={modalData.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm hover:bg-emerald-400 transition-colors whitespace-nowrap"
              >
                <MessageSquare className="w-4 h-4" />
                Open WhatsApp ({modalData.whatsappNumber})
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => void copyText(modalData.whatsappMessage, 'WhatsApp message')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-700 text-slate-200 text-sm font-medium hover:border-slate-500 whitespace-nowrap"
              >
                <Copy className="w-4 h-4" />
                Copy Details
              </button>
            </div>
          </div>
        </div>
      )}
    </UserLayout>
  );
}
