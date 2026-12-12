import React, { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import UserLayout from '@/components/user/UserLayout';
import { userApi } from '@/lib/api';
import { formatNaira } from '@/lib/format';

interface LeaderEntry {
  rank: number;
  id: string;
  full_name: string;
  username: string;
  is_npc: boolean;
  total_earned: number;
  isCurrentUser?: boolean;
}

interface LeaderboardResponse {
  entries: LeaderEntry[];
  currentUserEntry: LeaderEntry | null;
  totalParticipants: number;
}

export default function LeaderboardPage() {
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void userApi
      .get<LeaderboardResponse>('/leaderboard')
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <UserLayout title="Leaderboard">
        <div className="h-64 rounded-2xl border border-slate-800 bg-[#0D1526] animate-pulse" />
      </UserLayout>
    );
  }

  return (
    <UserLayout title="Leaderboard">
      <div className="space-y-6">
        {data.currentUserEntry && (
          <div className="rounded-2xl border border-cyan-500/40 bg-gradient-to-r from-[#0D1526] to-[#0A1E30] p-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
                <Trophy className="w-5 h-5 text-cyan-400" />
              </div>
              <div>
                <p className="text-xs text-cyan-300 font-medium">Your Live Ranking</p>
                <p className="font-display text-lg font-bold text-white">
                  Rank #{data.currentUserEntry.rank} of {data.totalParticipants}
                </p>
              </div>
            </div>
            <div className="text-right tabular-nums">
              <p className="text-xs text-slate-400">Total Earned</p>
              <p className="font-mono text-xl font-bold text-emerald-400">
                {formatNaira(data.currentUserEntry.total_earned)}
              </p>
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-slate-800 bg-[#0D1526] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-white">
              Top {data.entries.length} Earners
            </h2>
            <span className="text-xs text-slate-400 tabular-nums">
              Combined Video & Referral Earnings
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-400 border-b border-slate-800 bg-[#09101E]">
                <tr>
                  <th className="py-3 px-6 font-medium w-20">Rank</th>
                  <th className="py-3 px-4 font-medium">Member</th>
                  <th className="py-3 px-6 font-medium text-right">Total Earnings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {data.entries.map((row) => (
                  <tr
                    key={row.id}
                    className={row.isCurrentUser ? 'bg-cyan-500/10' : 'hover:bg-slate-800/20'}
                  >
                    <td className="py-2.5 px-6 font-mono text-xs font-semibold tabular-nums text-slate-300">
                      #{row.rank}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="font-medium text-white">{row.full_name}</span>
                      <span className="ml-2 text-xs text-slate-400">{row.username}</span>
                    </td>
                    <td className="py-2.5 px-6 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                      {formatNaira(row.total_earned)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </UserLayout>
  );
}
