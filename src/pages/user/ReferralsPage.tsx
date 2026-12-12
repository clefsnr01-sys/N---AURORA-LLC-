import React, { useEffect, useState } from 'react';
import { Copy, Users } from 'lucide-react';
import UserLayout from '@/components/user/UserLayout';
import { userApi } from '@/lib/api';
import { formatDateShort, formatNaira } from '@/lib/format';
import { useToast } from '@/components/Toast';

interface ReferralsResponse {
  referralCode: string;
  referredUsers: Array<{
    id: string;
    full_name: string;
    username: string;
    status: string;
    created_at: string;
    active_plan_name: string | null;
  }>;
  commissions: Array<{
    id: string;
    plan_name: string;
    commission_amount: number;
    status: string;
    referred_username: string;
    created_at: string;
  }>;
}

export default function ReferralsPage() {
  const { showToast } = useToast();
  const [data, setData] = useState<ReferralsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void userApi
      .get<ReferralsResponse>('/referrals')
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <UserLayout title="Referrals">
        <div className="h-48 rounded-2xl border border-slate-800 bg-[#0D1526] animate-pulse" />
      </UserLayout>
    );
  }

  const shareUrl = `${window.location.origin}/#/register?ref=${data.referralCode}`;
  const activeCount = data.referredUsers.filter((u) => Boolean(u.active_plan_name)).length;
  const totalEarned = data.commissions
    .filter((c) => c.status === 'paid')
    .reduce((acc, c) => acc + c.commission_amount, 0);

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copied to clipboard.`, 'success');
    } catch {
      showToast('Copy failed.', 'error');
    }
  };

  return (
    <UserLayout title="Referrals">
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-800 bg-[#0D1526] p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-white">Your 40% Referral Link</h2>
              <p className="text-xs text-slate-400 mt-1">
                Earn a fixed 40% commission on every approved membership payment made by members you invite.
              </p>
            </div>
            <Users className="w-5 h-5 text-emerald-400 shrink-0" />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#060B16] px-4 py-3">
              <div>
                <p className="text-[11px] text-slate-400">Referral Code</p>
                <p className="font-mono text-base font-bold text-cyan-300">{data.referralCode}</p>
              </div>
              <button
                type="button"
                onClick={() => void copy(data.referralCode, 'Referral code')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-200 hover:bg-slate-700 inline-flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#060B16] px-4 py-3 min-w-0">
              <div className="min-w-0">
                <p className="text-[11px] text-slate-400">Invite Link</p>
                <p className="font-mono text-xs text-slate-200 truncate">{shareUrl}</p>
              </div>
              <button
                type="button"
                onClick={() => void copy(shareUrl, 'Invite link')}
                className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-xs hover:bg-emerald-400 inline-flex items-center gap-1.5 shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Link
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-2 border-t border-slate-800/80 tabular-nums">
            <div>
              <p className="text-xs text-slate-400">Total Referred</p>
              <p className="font-display text-xl font-bold text-white">{data.referredUsers.length}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Active Subscribers</p>
              <p className="font-display text-xl font-bold text-cyan-400">{activeCount}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Paid Commissions</p>
              <p className="font-display text-xl font-bold text-emerald-400">{formatNaira(totalEarned)}</p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0D1526] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800">
            <h3 className="font-display text-base font-semibold text-white">Referred Members</h3>
          </div>
          {data.referredUsers.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              You haven’t referred anyone yet. Share your link above to start earning 40% commissions.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-400 border-b border-slate-800 bg-[#09101E]">
                  <tr>
                    <th className="py-3 px-6 font-medium">Member</th>
                    <th className="py-3 px-4 font-medium">Joined</th>
                    <th className="py-3 px-4 font-medium">Account Status</th>
                    <th className="py-3 px-6 font-medium text-right">Membership</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.referredUsers.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 px-6">
                        <div className="font-medium text-white">{u.full_name}</div>
                        <div className="text-xs text-slate-400">@{u.username}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-400">{formatDateShort(u.created_at)}</td>
                      <td className="py-3 px-4 text-xs capitalize text-slate-300">{u.status}</td>
                      <td className="py-3 px-6 text-right text-xs">
                        {u.active_plan_name ? (
                          <span className="text-emerald-400 font-medium">{u.active_plan_name}</span>
                        ) : (
                          <span className="text-slate-500">Inactive</span>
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
    </UserLayout>
  );
}
