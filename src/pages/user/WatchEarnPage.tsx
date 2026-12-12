import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, Crown, Lock, Play, X } from 'lucide-react';
import UserLayout from '@/components/user/UserLayout';
import { userApi } from '@/lib/api';
import { formatNaira } from '@/lib/format';
import { useUserAuth, type ActiveMembership } from '@/context/UserAuthContext';
import { useToast } from '@/components/Toast';

interface VideoItem {
  id: string;
  title: string;
  sponsor: string;
  category: string;
  description: string;
  thumbnail_url: string;
  duration_seconds: number;
  completedToday: boolean;
}

interface VideosResponse {
  activeMembership: ActiveMembership | null;
  today: string;
  videosWatchedToday: number;
  dailyLimit: number;
  earnedToday: number;
  dailyCap: number;
  videos: VideoItem[];
}

export default function WatchEarnPage() {
  const { refreshMe } = useUserAuth();
  const { showToast } = useToast();
  const [data, setData] = useState<VideosResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const [activeVideo, setActiveVideo] = useState<VideoItem | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [totalSeconds, setTotalSeconds] = useState(0);
  const [claiming, setClaiming] = useState(false);

  const loadVideos = useCallback(async () => {
    try {
      const res = await userApi.get<VideosResponse>('/videos');
      setData(res);
    } catch {
      // handled gracefully via state/auth redirect
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadVideos();
  }, [loadVideos]);

  useEffect(() => {
    if (!activeVideo || secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeVideo, secondsLeft]);

  const handleStartVideo = async (video: VideoItem) => {
    try {
      const res = await userApi.post<{
        sessionToken: string;
        durationSeconds: number;
        rewardAmount: number;
      }>(`/videos/${video.id}/start`);
      setActiveVideo(video);
      setSessionToken(res.sessionToken);
      setSecondsLeft(res.durationSeconds);
      setTotalSeconds(res.durationSeconds);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to start video.', 'error');
    }
  };

  const handleClaim = async () => {
    if (!activeVideo || !sessionToken || secondsLeft > 0) return;
    setClaiming(true);
    try {
      const res = await userApi.post<{ rewardAmount: number; reference: string }>(
        `/videos/${activeVideo.id}/claim`,
        { sessionToken }
      );
      showToast(`Earned ${formatNaira(res.rewardAmount)} · Ref ${res.reference}`, 'success');
      setActiveVideo(null);
      setSessionToken(null);
      await loadVideos();
      await refreshMe();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not claim reward.', 'error');
    } finally {
      setClaiming(false);
    }
  };

  if (loading) {
    return (
      <UserLayout title="Watch & Earn">
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-72 rounded-2xl border border-slate-800 bg-[#0D1526] animate-pulse" />
          ))}
        </div>
      </UserLayout>
    );
  }

  const membership = data?.activeMembership || null;
  const limitReached = data ? data.videosWatchedToday >= data.dailyLimit : false;

  return (
    <UserLayout title="Watch & Earn">
      <div className="space-y-6">
        {!membership ? (
          <div className="rounded-2xl border border-amber-500/30 bg-[#0D1526] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-white">Active Subscription Required</h2>
                <p className="mt-1 text-sm text-slate-300 max-w-xl">
                  An active membership plan is required to earn daily Naira rewards from sponsor videos. Choose a plan and complete WhatsApp verification to unlock Watch & Earn.
                </p>
              </div>
            </div>
            <Link
              to="/plans"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-semibold text-sm whitespace-nowrap shrink-0"
            >
              <Crown className="w-4 h-4" />
              Browse Membership Plans
            </Link>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-800 bg-[#0D1526] p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-cyan-400 font-medium">{membership.plan_name} Rate</p>
              <p className="font-display text-xl font-bold text-white tabular-nums mt-0.5">
                {formatNaira(membership.per_video_reward)} per video · {formatNaira(data?.dailyCap)} daily cap
              </p>
            </div>
            <div className="text-left sm:text-right tabular-nums">
              <p className="text-xs text-slate-400">Today ({data?.today})</p>
              <p className="font-mono text-lg font-semibold text-emerald-400">
                {data?.videosWatchedToday} / {data?.dailyLimit} watched · {formatNaira(data?.earnedToday)} earned
              </p>
            </div>
          </div>
        )}

        {/* Video Grid */}
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {data?.videos.map((v) => (
            <div
              key={v.id}
              className="rounded-2xl border border-slate-800 bg-[#0D1526] overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="relative aspect-video bg-slate-900 overflow-hidden">
                  <img
                    src={v.thumbnail_url}
                    alt={v.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs text-slate-200">
                    <span className="font-medium">{v.sponsor}</span>
                    <span className="font-mono tabular-nums inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {v.duration_seconds}s
                    </span>
                  </div>
                </div>

                <div className="p-5">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span>{v.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-emerald-400">
                      {membership ? formatNaira(membership.per_video_reward) : 'Plan required'}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-display text-base font-semibold text-white leading-snug">
                    {v.title}
                  </h3>
                  <p className="mt-2 text-xs text-slate-400 leading-relaxed">{v.description}</p>
                </div>
              </div>

              <div className="px-5 pb-5">
                {v.completedToday ? (
                  <div className="w-full py-2.5 px-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 text-sm font-medium inline-flex items-center justify-center gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    Completed Today
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!membership || limitReached}
                    onClick={() => void handleStartVideo(v)}
                    className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-semibold text-sm hover:opacity-95 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 transition-opacity"
                  >
                    <Play className="w-4 h-4" />
                    {!membership
                      ? 'Subscription Required'
                      : limitReached
                        ? 'Daily Limit Reached'
                        : 'Watch & Earn'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Modal Video Player with Server-Verified Countdown */}
      {activeVideo && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-2xl w-full rounded-2xl border border-slate-700 bg-[#0D1526] overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs text-cyan-400">{activeVideo.sponsor}</p>
                <h3 className="font-display text-base font-semibold text-white truncate">{activeVideo.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveVideo(null);
                  setSessionToken(null);
                }}
                aria-label="Close video player"
                className="p-2 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative aspect-video bg-black overflow-hidden">
              <img
                src={activeVideo.thumbnail_url}
                alt={activeVideo.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-90"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/30 flex flex-col justify-between p-5">
                <div className="flex items-center justify-between text-xs text-slate-200">
                  <span>Sponsor Showcase Stream</span>
                  <span className="font-mono tabular-nums">
                    {secondsLeft > 0 ? `Verifying watch: ${secondsLeft}s` : 'Watch verified'}
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="h-2 rounded-full bg-slate-800/90 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-1000 ease-linear"
                      style={{
                        width: `${
                          totalSeconds > 0 ? Math.min(100, ((totalSeconds - secondsLeft) / totalSeconds) * 100) : 100
                        }%`,
                      }}
                    />
                  </div>
                  <p className="text-xs text-slate-300">{activeVideo.description}</p>
                </div>
              </div>
            </div>

            <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="text-sm">
                <p className="text-slate-300">
                  Reward:{' '}
                  <strong className="font-mono text-emerald-400 tabular-nums">
                    {formatNaira(membership?.per_video_reward)}
                  </strong>
                </p>
                <p className="text-xs text-slate-400">
                  {secondsLeft > 0
                    ? `Keep this player open for ${secondsLeft} more second${secondsLeft === 1 ? '' : 's'} to unlock reward.`
                    : 'Full duration elapsed. Claim your verified reward now.'}
                </p>
              </div>
              <button
                type="button"
                disabled={secondsLeft > 0 || claiming}
                onClick={handleClaim}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-semibold text-sm hover:opacity-95 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                {claiming
                  ? 'Crediting...'
                  : secondsLeft > 0
                    ? `Wait ${secondsLeft}s`
                    : `Claim ${formatNaira(membership?.per_video_reward)}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </UserLayout>
  );
}
