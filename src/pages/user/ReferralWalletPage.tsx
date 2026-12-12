import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDownLeft, Award, Loader2 } from 'lucide-react';
import UserLayout from '@/components/user/UserLayout';
import { userApi } from '@/lib/api';
import { formatDateTime, formatNaira } from '@/lib/format';
import { useUserAuth, type WalletData } from '@/context/UserAuthContext';
import { useToast } from '@/components/Toast';

interface ReferralWalletResponse {
  wallet: WalletData;
  commissions: Array<{
    id: string;
    plan_name: string;
    payment_amount: number;
    commission_rate: number;
    commission_amount: number;
    status: 'pending' | 'requested' | 'approved' | 'paid' | 'rejected';
    payout_reference: string | null;
    admin_note: string;
    created_at: string;
    referred_name: string;
    referred_username: string;
  }>;
  withdrawals: Array<{
    id: string;
    amount: number;
    bank_name: string;
    account_number: string;
    account_name: string;
    reference: string;
    status: 'pending' | 'approved' | 'rejected';
    created_at: string;
  }>;
}

export default function ReferralWalletPage() {
  const { user, refreshMe } = useUserAuth();
  const { showToast } = useToast();

  const [data, setData] = useState<ReferralWalletResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [requestingId, setRequestingId] = useState<string | null>(null);

  const [amount, setAmount] = useState('');
  const [bankName, setBankName] = useState(user?.bank_name || '');
  const [accountNumber, setAccountNumber] = useState(user?.account_number || '');
  const [accountName, setAccountName] = useState(user?.account_name || '');

  const loadData = useCallback(async () => {
    try {
      const res = await userApi.get<ReferralWalletResponse>('/wallets/referral');
      setData(res);
    } catch {
      // handled gracefully via state/auth redirect
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (user) {
      if (!bankName && user.bank_name) setBankName(user.bank_name);
      if (!accountNumber && user.account_number) setAccountNumber(user.account_number);
      if (!accountName && user.account_name) setAccountName(user.account_name);
    }
  }, [user, bankName, accountNumber, accountName]);

  const handleRequestPayout = async (commissionId: string) => {
    setRequestingId(commissionId);
    try {
      const res = await userApi.post<{ payoutReference: string }>(`/referrals/payouts/${commissionId}/request`);
      showToast(`Commission payout requested · Ref ${res.payoutReference}`, 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to request payout.', 'error');
    } finally {
      setRequestingId(null);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await userApi.post<{ withdrawal: { reference: string } }>('/withdrawals', {
        source: 'referral',
        amount: Number(amount),
        bankName,
        accountNumber,
        accountName,
      });
      showToast(`Referral withdrawal submitted · Ref ${res.withdrawal.reference}`, 'success');
      setAmount('');
      await Promise.all([loadData(), refreshMe()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Withdrawal failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || !data) {
    return (
      <UserLayout title="Referral Wallet">
        <div className="h-48 rounded-2xl border border-slate-800 bg-[#0D1526] animate-pulse" />
      </UserLayout>
    );
  }

  const { wallet, commissions, withdrawals } = data;

  return (
    <UserLayout title="Referral Wallet">
      <div className="space-y-6">
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-800 bg-[#0D1526] p-6 h-full flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Referral Commission Balance</span>
                  <Award className="w-4 h-4 text-emerald-400" />
                </div>
                <p className="mt-2 font-display text-3xl font-bold text-emerald-400 tabular-nums">
                  {formatNaira(wallet.referral_balance)}
                </p>
                <p className="mt-2 text-xs text-slate-300">
                  Withdraw any available amount anytime — <strong className="text-white">no minimum threshold</strong>.
                </p>
              </div>
              <div className="mt-5 pt-4 border-t border-slate-800 space-y-2 text-xs text-slate-400 tabular-nums">
                <div className="flex justify-between">
                  <span>Total Referral Commissions Paid</span>
                  <span className="font-mono text-white">{formatNaira(wallet.total_referral_earned)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Commission Rate</span>
                  <span className="font-mono text-emerald-400">40% Fixed</span>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#0D1526] p-6">
            <h2 className="font-display text-lg font-semibold text-white">Withdraw Referral Balance</h2>
            <p className="text-xs text-slate-400 mt-1">
              No minimum withdrawal limit applies to your Referral Wallet.
            </p>
            <form onSubmit={handleWithdraw} className="mt-5 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Amount (₦)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Any amount (no minimum)"
                    className="w-full rounded-xl border border-slate-700 bg-[#060B16] px-3.5 py-2.5 font-mono text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Bank Name</label>
                  <input
                    type="text"
                    required
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="e.g. GTBank, Zenith, PalmPay"
                    className="w-full rounded-xl border border-slate-700 bg-[#060B16] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Account Number (10 digits)</label>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    pattern="\d{10}"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="0123456789"
                    className="w-full rounded-xl border border-slate-700 bg-[#060B16] px-3.5 py-2.5 font-mono text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Account Name</label>
                  <input
                    type="text"
                    required
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    placeholder="Full bank account name"
                    className="w-full rounded-xl border border-slate-700 bg-[#060B16] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || wallet.referral_balance <= 0}
                className="px-6 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm hover:bg-emerald-400 disabled:opacity-40 inline-flex items-center gap-2"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowDownLeft className="w-4 h-4" />}
                Withdraw Referral Earnings
              </button>
            </form>
          </div>
        </div>

        {/* Referral Commissions (40%) */}
        <div className="rounded-2xl border border-slate-800 bg-[#0D1526] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800">
            <h3 className="font-display text-base font-semibold text-white">Referral Commissions (40%)</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Click Request Payout on eligible commissions to submit them for administrator approval and crediting.
            </p>
          </div>
          {commissions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No referral commissions yet. Commissions appear here once your invite’s membership payment is approved.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-400 border-b border-slate-800 bg-[#09101E]">
                  <tr>
                    <th className="py-3 px-6 font-medium">Referred Member</th>
                    <th className="py-3 px-4 font-medium">Plan Purchased</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">40% Commission</th>
                    <th className="py-3 px-6 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {commissions.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 px-6">
                        <div className="font-medium text-white">{c.referred_name}</div>
                        <div className="text-xs text-slate-400">@{c.referred_username}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-300">
                        <div>{c.plan_name}</div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          Plan fee: {formatNaira(c.payment_amount)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs capitalize">
                        <span
                          className={
                            c.status === 'paid'
                              ? 'text-emerald-400'
                              : c.status === 'rejected'
                                ? 'text-rose-400'
                                : 'text-amber-400'
                          }
                        >
                          {c.status === 'pending' ? 'Ready to request' : c.status}
                        </span>
                        {c.payout_reference && (
                          <div className="font-mono text-[11px] text-slate-500">{c.payout_reference}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                        {formatNaira(c.commission_amount)}
                      </td>
                      <td className="py-3 px-6 text-right">
                        {c.status === 'pending' ? (
                          <button
                            type="button"
                            disabled={requestingId === c.id}
                            onClick={() => void handleRequestPayout(c.id)}
                            className="px-3.5 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-xs font-semibold hover:bg-cyan-500/25 whitespace-nowrap"
                          >
                            {requestingId === c.id ? 'Requesting...' : 'Request Payout'}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-500">{formatDateTime(c.created_at)}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Referral Withdrawal History */}
        <div className="rounded-2xl border border-slate-800 bg-[#0D1526] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800">
            <h3 className="font-display text-base font-semibold text-white">Referral Withdrawal History</h3>
          </div>
          {withdrawals.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No referral withdrawals yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-400 border-b border-slate-800 bg-[#09101E]">
                  <tr>
                    <th className="py-3 px-6 font-medium">Reference</th>
                    <th className="py-3 px-4 font-medium">Bank Account</th>
                    <th className="py-3 px-4 font-medium">Date</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-6 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {withdrawals.map((w) => (
                    <tr key={w.id}>
                      <td className="py-3 px-6 font-mono text-xs text-slate-200">{w.reference}</td>
                      <td className="py-3 px-4 text-slate-300">
                        {w.bank_name} · {w.account_number} ({w.account_name})
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-400 whitespace-nowrap">
                        {formatDateTime(w.created_at)}
                      </td>
                      <td className="py-3 px-4 text-xs capitalize">
                        <span
                          className={
                            w.status === 'approved'
                              ? 'text-emerald-400'
                              : w.status === 'pending'
                                ? 'text-amber-400'
                                : 'text-rose-400'
                          }
                        >
                          {w.status}
                        </span>
                      </td>
                      <td className="py-3 px-6 text-right font-mono font-semibold text-white tabular-nums">
                        {formatNaira(w.amount)}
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
