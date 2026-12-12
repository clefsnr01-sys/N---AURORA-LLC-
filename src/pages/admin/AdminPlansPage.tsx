import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, Loader2, X } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { adminApi } from '@/lib/api';
import { formatNaira } from '@/lib/format';
import { useToast } from '@/components/Toast';

interface AdminPlanRow {
  id: string;
  name: string;
  short_name: string;
  price: number;
  per_video_reward: number;
  video_min_withdrawal: number;
  duration_days: number;
  daily_video_limit: number;
  is_available: boolean;
  total_subscribers: number;
  active_subscribers: number;
  pending_activations: number;
}

export default function AdminPlansPage() {
  const { showToast } = useToast();
  const [plans, setPlans] = useState<AdminPlanRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<AdminPlanRow | null>(null);
  const [price, setPrice] = useState('');
  const [perVideoReward, setPerVideoReward] = useState('');
  const [videoMinWithdrawal, setVideoMinWithdrawal] = useState('');
  const [durationDays, setDurationDays] = useState('');
  const [saving, setSaving] = useState(false);

  const loadPlans = useCallback(async () => {
    try {
      const res = await adminApi.get<{ plans: AdminPlanRow[] }>('/plans');
      setPlans(res.plans);
    } catch {
      // handled gracefully via state/auth redirect
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const toggleAvailability = async (plan: AdminPlanRow) => {
    try {
      await adminApi.patch(`/plans/${plan.id}`, { isAvailable: !plan.is_available });
      showToast(`${plan.name} marked ${!plan.is_available ? 'available' : 'unavailable'}.`, 'success');
      await loadPlans();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update plan.', 'error');
    }
  };

  const openEdit = (plan: AdminPlanRow) => {
    setEditing(plan);
    setPrice(String(plan.price));
    setPerVideoReward(String(plan.per_video_reward));
    setVideoMinWithdrawal(String(plan.video_min_withdrawal));
    setDurationDays(String(plan.duration_days));
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await adminApi.patch(`/plans/${editing.id}`, {
        price: Number(price),
        perVideoReward: Number(perVideoReward),
        videoMinWithdrawal: Number(videoMinWithdrawal),
        durationDays: Number(durationDays),
      });
      showToast(`${editing.name} updated.`, 'success');
      setEditing(null);
      await loadPlans();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save plan changes.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout title="Membership Plans">
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-56 rounded-2xl border border-[#1E2A45] bg-[#111A30] animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {plans.map((p) => (
            <div
              key={p.id}
              className="rounded-2xl border border-[#1E2A45] bg-[#111A30] p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-white">{p.name}</h2>
                    <p className="font-display text-2xl font-bold text-[#E8C96A] mt-1 tabular-nums">
                      {formatNaira(p.price)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleAvailability(p)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium ${
                      p.is_available
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {p.is_available ? 'Available' : 'Disabled'}
                  </button>
                </div>

                <div className="mt-4 pt-4 border-t border-[#1E2A45] space-y-1.5 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Per-Video Rate</span>
                    <span className="font-mono text-white">{formatNaira(p.per_video_reward)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Video Min. Withdrawal</span>
                    <span className="font-mono text-white">{formatNaira(p.video_min_withdrawal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Total Subscribers</span>
                    <span className="font-mono text-slate-200">{p.total_subscribers}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Active Subscribers</span>
                    <span className="font-mono text-emerald-400">{p.active_subscribers}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Pending Activations</span>
                    <span className="font-mono text-amber-400">{p.pending_activations}</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => openEdit(p)}
                className="mt-5 w-full py-2 px-3.5 rounded-xl border border-[#1E2A45] bg-[#070B14] text-xs font-medium text-slate-200 hover:border-[#C9A227] inline-flex items-center justify-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5 text-[#E8C96A]" />
                Edit Plan Rates
              </button>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl border border-[#1E2A45] bg-[#111A30] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">Edit {editing.name}</h3>
              <button type="button" onClick={() => setEditing(null)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={saveEdit} className="space-y-3.5">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Price (₦)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full rounded-xl border border-[#1E2A45] bg-[#070B14] px-3.5 py-2.5 font-mono text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Per-Video Reward (₦)</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={perVideoReward}
                  onChange={(e) => setPerVideoReward(e.target.value)}
                  className="w-full rounded-xl border border-[#1E2A45] bg-[#070B14] px-3.5 py-2.5 font-mono text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Video Minimum Withdrawal (₦)</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={videoMinWithdrawal}
                  onChange={(e) => setVideoMinWithdrawal(e.target.value)}
                  className="w-full rounded-xl border border-[#1E2A45] bg-[#070B14] px-3.5 py-2.5 font-mono text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Duration (Days)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={durationDays}
                  onChange={(e) => setDurationDays(e.target.value)}
                  className="w-full rounded-xl border border-[#1E2A45] bg-[#070B14] px-3.5 py-2.5 font-mono text-sm text-white"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                style={{ background: 'linear-gradient(135deg, #E8C96A 0%, #C9A227 100%)' }}
                className="w-full py-2.5 px-4 rounded-xl text-[#070B14] font-semibold text-sm inline-flex items-center justify-center gap-2"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Plan Rates
              </button>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
