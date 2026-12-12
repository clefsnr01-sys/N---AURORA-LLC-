import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Award,
  Bell,
  Crown,
  LayoutDashboard,
  LogOut,
  Menu,
  PlayCircle,
  Trophy,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useUserAuth } from '@/context/UserAuthContext';
import { userApi } from '@/lib/api';
import { formatRelativeTime } from '@/lib/format';

interface NotificationRow {
  id: string;
  type: string;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/watch', label: 'Watch & Earn', icon: PlayCircle },
  { to: '/plans', label: 'Memberships', icon: Crown },
  { to: '/referrals', label: 'Referrals', icon: Users },
  { to: '/video-wallet', label: 'Video Wallet', icon: Wallet },
  { to: '/referral-wallet', label: 'Referral Wallet', icon: Award },
  { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
  { to: '/profile', label: 'Profile', icon: User },
];

export default function UserLayout({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const { user, unreadNotifications, logout, refreshMe } = useUserAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [notifOpen, setNotifOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);

  useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname]);

  const loadNotifications = async () => {
    try {
      const res = await userApi.get<{ notifications: NotificationRow[] }>('/notifications');
      setNotifications(res.notifications);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (notifOpen) {
      void loadNotifications();
    }
  }, [notifOpen]);

  const handleMarkAllRead = async () => {
    try {
      await userApi.post('/notifications/read-all');
      await loadNotifications();
      await refreshMe();
    } catch {
      // ignore
    }
  };

  const handleMarkRead = async (id: string) => {
    try {
      await userApi.post(`/notifications/${id}/read`);
      await loadNotifications();
      await refreshMe();
    } catch {
      // ignore
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#060B16] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-slate-800/80 bg-[#09101E] sticky top-0 h-screen">
        <div className="h-16 px-6 flex items-center border-b border-slate-800/80">
          <Link to="/dashboard" className="font-display text-lg font-bold tracking-tight text-white">
            N-AURORA
          </Link>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/25'
                      : 'text-slate-300 hover:bg-slate-800/60 hover:text-white border border-transparent'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-3">
          <div className="px-2">
            <p className="text-sm font-medium text-white truncate">{user?.full_name}</p>
            <p className="text-xs text-slate-400 truncate">@{user?.username}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-300 hover:bg-rose-500/10 hover:text-rose-300 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-0">
        <header className="sticky top-0 z-30 h-14 lg:h-16 border-b border-slate-800/80 bg-[#060B16]/90 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/dashboard" className="lg:hidden font-display text-base font-bold text-white shrink-0">
              N-AURORA
            </Link>
            <span className="hidden lg:inline font-display text-lg font-semibold text-white truncate">
              {title}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label="Open notifications"
              className="relative min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl border border-slate-800 bg-[#0D1526] text-slate-300 hover:text-white hover:border-slate-700 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-cyan-500 text-slate-950 font-mono text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 animate-fade-in">
          <h1 className="lg:hidden font-display text-xl font-bold text-white mb-4">{title}</h1>
          {children}
        </main>
      </div>

      {/* Mobile Bottom Thumb Navigation (<= 15% viewport height) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-[#09101E]/95 backdrop-blur-md border-t border-slate-800 grid grid-cols-5 items-center">
        <NavLink
          to="/dashboard"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center h-full text-[10px] font-medium ${
              isActive ? 'text-cyan-400' : 'text-slate-400'
            }`
          }
        >
          <LayoutDashboard className="w-4 h-4 mb-0.5" />
          <span>Home</span>
        </NavLink>
        <NavLink
          to="/watch"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center h-full text-[10px] font-medium ${
              isActive ? 'text-cyan-400' : 'text-slate-400'
            }`
          }
        >
          <PlayCircle className="w-4 h-4 mb-0.5" />
          <span>Watch</span>
        </NavLink>
        <NavLink
          to="/plans"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center h-full text-[10px] font-medium ${
              isActive ? 'text-cyan-400' : 'text-slate-400'
            }`
          }
        >
          <Crown className="w-4 h-4 mb-0.5" />
          <span>Plans</span>
        </NavLink>
        <NavLink
          to="/video-wallet"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center h-full text-[10px] font-medium ${
              isActive ? 'text-cyan-400' : 'text-slate-400'
            }`
          }
        >
          <Wallet className="w-4 h-4 mb-0.5" />
          <span>Wallets</span>
        </NavLink>
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className="flex flex-col items-center justify-center h-full text-[10px] font-medium text-slate-400 hover:text-white"
        >
          <Menu className="w-4 h-4 mb-0.5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end">
          <div className="w-full rounded-t-3xl bg-[#0D1526] border-t border-slate-800 p-5 space-y-2">
            <div className="flex items-center justify-between mb-2">
              <p className="font-display font-semibold text-white">More Navigation</p>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="p-2 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {[
              { to: '/video-wallet', label: 'Video Wallet', icon: Wallet },
              { to: '/referral-wallet', label: 'Referral Wallet', icon: Award },
              { to: '/referrals', label: 'Referrals', icon: Users },
              { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
              { to: '/profile', label: 'Profile', icon: User },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#060B16] border border-slate-800 text-sm text-slate-200"
                >
                  <Icon className="w-4 h-4 text-cyan-400" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}

      {/* Notifications Slide-out Panel */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-md bg-[#0D1526] border-l border-slate-800 h-full flex flex-col">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-white">Notifications</h2>
                <p className="text-xs text-slate-400">{unreadNotifications} unread</p>
              </div>
              <div className="flex items-center gap-2">
                {unreadNotifications > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="text-xs text-cyan-400 hover:text-cyan-300 px-2.5 py-1.5 rounded-lg bg-cyan-500/10"
                  >
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  aria-label="Close notifications"
                  className="p-2 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">
                  No notifications yet. Payment updates and commission credits will appear here.
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => n.is_read === 0 && void handleMarkRead(n.id)}
                    className={`p-4 cursor-pointer transition-colors ${
                      n.is_read === 0 ? 'bg-cyan-500/5 hover:bg-cyan-500/10' : 'hover:bg-slate-800/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-white">{n.title}</p>
                      <span className="text-[11px] text-slate-500 shrink-0">
                        {formatRelativeTime(n.created_at)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
