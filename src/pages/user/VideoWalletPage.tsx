import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, Crown, Loader2, Wallet } from 'lucide-react';
import UserLayout from '@/components/user/UserLayout';
import { userApi } from '@/lib/api';
import { formatDateTime, formatNaira } from '@/lib/format';
import { useUserAuth, type ActiveMembership, type WalletData } from '@/context/UserAuthContext';
import { useToast } from '@/components/Toast';

interface VideoWalletResponse {
  wallet: WalletData;
  activeMembership: ActiveMembership | null;
  transactions: Array<{
    id: string;
    tx_type: string;
    direction: 'credit' | 'debit';
    amount: number;
    balance_before: number;
    balance_after: number;
    reference: string;
    description: string;
    status: string;
    created_at: string;
  }>;
  withdrawals: Array<{
    id: string;
    amount: number;
    bank_name: string;
    account_number: string;
    account_name: string;
    reference: string;
    status: 'pending' | 'approved' | 'rejected';
    admin_note: string;
    created_at: string;
  }>;
}

export default function VideoWalletPage() {
  const { user, refreshMe } = useUserAuth();
  const { showToast } = useToast();

  const [data, setData] = useState<VideoWalletResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [amount, setAmount] = useState('');
  const [bankName, setBankName] = useState(user?.bank_name || '');
  const [accountNumber, setAccountNumber] = useState(user?.account_number || '');
  const [accountName, setAccountName] = useState(user?.account_name || '');

  const loadData = useCallback(async () => {
    try {
      const res = await userApi.get<VideoWalletResponse>('/wallets/video');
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

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await userApi.post<{ ok: boolean; withdrawal: { reference: string } }>('/withdrawals', {
        source: 'video',
        amount: Number(amount),
        bankName,
        accountNumber,
        accountName,
      });
      showToast(`Video withdrawal submitted · Ref ${res.withdrawal.reference}`, 'success');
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
      <UserLayout title="Video Wallet">
        <div className="h-48 rounded-2xl border border-slate-800 bg-[#0D1526] animate-pulse" />
      </UserLayout>
    );
  }

  const { wallet, activeMembership, transactions, withdrawals } = data;
  const minWithdrawal = activeMembership?.video_min_withdrawal ?? 0;

  return (
    <UserLayout title="Video Wallet">
      <div className="space-y-6">
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Balance & Plan Rules */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-800 bg-[#0D1526] p-6">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Available Video Earnings</span>
                <Wallet className="w-4 h-4 text-cyan-400" />
              </div>
              <p className="mt-2 font-display text-3xl font-bold text-white tabular-nums">
                {formatNaira(wallet.available_balance)}
              </p>
              <div className="mt-4 pt-4 border-t border-slate-800 space-y-2 text-xs text-slate-300 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-400">Lifetime Video Earned</span>
                  <span className="font-mono text-emerald-400">{formatNaira(wallet.total_video_earned)}</span>
                </div>
                {activeMembership ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Active Plan</span>
                      <span className="font-medium text-white">{activeMembership.plan_name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Per-Video Reward</span>
                      <span className="font-mono text-white">{formatNaira(activeMembership.per_video_reward)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Daily Cap (5 videos)</span>
                      <span className="font-mono text-white">
                        {formatNaira(activeMembership.per_video_reward * activeMembership.daily_video_limit)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Plan Min. Withdrawal</span>
                      <span className="font-mono text-cyan-400">{formatNaira(minWithdrawal)}</span>
                    </div>
                  </>
                ) : (
                  <div className="pt-2">
                    <Link
                      to="/plans"
                      className="inline-flex items-center gap-1.5 text-cyan-400 hover:text-cyan-300 font-medium"
                    >
                      <Crown className="w-3.5 h-3.5" />
                      Activate a membership plan to unlock withdrawals
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Withdrawal Request Form */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#0D1526] p-6">
            <h2 className="font-display text-lg font-semibold text-white">Withdraw Video Earnings</h2>
            <p className="text-xs text-slate-400 mt-1">
              Video wallet withdrawals enforce your active plan’s minimum threshold. Rejected requests are automatically refunded.
            </p>

            <form onSubmit={handleWithdraw} className="mt-5 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Amount (₦)</label>
                  <input
                    type="number"
                    required
                    min={minWithdrawal || 1}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={minWithdrawal ? `Min ${formatNaira(minWithdrawal)}` : 'Enter amount'}
                    className="w-full rounded-xl border border-slate-700 bg-[#060B16] px-3.5 py-2.5 font-mono text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Bank Name</label>
                  <input
                    type="text"
                    required
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="e.g. GTBank, Access Bank, OPay"
                    className="w-full rounded-xl border border-slate-700 bg-[#060B16] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-500"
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
                    className="w-full rounded-xl border border-slate-700 bg-[#060B16] px-3.5 py-2.5 font-mono text-sm text-white focus:outline-none focus:border-cyan-500"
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
                    className="w-full rounded-xl border border-slate-700 bg-[#060B16] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !activeMembership}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-semibold text-sm hover:opacity-95 disabled:opacity-40 inline-flex items-center gap-2"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowDownLeft className="w-4 h-4" />}
                Request Video Withdrawal
              </button>
            </form>
          </div>
        </div>

        {/* Video Withdrawal History */}
        <div className="rounded-2xl border border-slate-800 bg-[#0D1526] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800">
            <h3 className="font-display text-base font-semibold text-white">Video Withdrawal History</h3>
          </div>
          {withdrawals.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No video withdrawal requests yet.</div>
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
                        <div>{w.bank_name} · {w.account_number}</div>
                        <div className="text-xs text-slate-500">{w.account_name}</div>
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

        {/* Video Earnings History */}
        <div className="rounded-2xl border border-slate-800 bg-[#0D1526] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800">
            <h3 className="font-display text-base font-semibold text-white">Video Wallet Ledger</h3>
          </div>
          {transactions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No video wallet transactions yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-400 border-b border-slate-800 bg-[#09101E]">
                  <tr>
                    <th className="py-3 px-6 font-medium">Reference</th>
                    <th className="py-3 px-4 font-medium">Description</th>
                    <th className="py-3 px-4 font-medium">Before / After</th>
                    <th className="py-3 px-6 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-3 px-6 font-mono text-xs text-slate-300">
                        <div>{tx.reference}</div>
                        <div className="text-[11px] text-slate-500">{formatDateTime(tx.created_at)}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-200">{tx.description}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-400 tabular-nums">
                        {formatNaira(tx.balance_before)} → {formatNaira(tx.balance_after)}
                      </td>
                      <td
                        className={`py-3 px-6 text-right font-mono font-medium tabular-nums ${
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
