import React, { useCallback, useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeftRight,
  Banknote,
  Bell,
  CheckCircle,
  Crown,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Shield,
  Users,
  UserCheck,
  X,
} from 'lucide-react';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { adminApi } from '@/lib/api';
import { formatRelativeTime } from '@/lib/format';

interface AdminNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

const ADMIN_NAV = [
  { to: '/admin/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/plans', label: 'Membership Plans', icon: Crown },
  { to: '/admin/payments', label: 'Payments', icon: CheckCircle },
  { to: '/admin/withdrawals', label: 'Withdrawals', icon: Banknote },
  { to: '/admin/referrals', label: 'Referrals & 40%', icon: UserCheck },
  { to: '/admin/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/admin/audit-logs', label: 'Activity Log', icon: Activity },
  { to: '/admin/security', label: 'Change Password', icon: KeyRound },
];

export default function AdminLayout({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const { admin, unreadNotifications, logout, refreshAdmin } = useAdminAuth();
  const navigate = useNavigate();

  const [mobileMenu, setMobileMenu] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [unread, setUnread] = useState(unreadNotifications);

  useEffect(() => {
    setUnread(unreadNotifications);
  }, [unreadNotifications]);

  const pollNotifications = useCallback(async () => {
    try {
      const res = await adminApi.get<{ notifications: AdminNotification[]; unreadCount: number }>('/notifications');
      setNotifications(res.notifications);
      setUnread(res.unreadCount);
    } catch {
      // ignore polling failures
    }
  }, []);

  useEffect(() => {
    void pollNotifications();
    const id = window.setInterval(() => {
      void pollNotifications();
    }, 15000);
    return () => window.clearInterval(id);
  }, [pollNotifications]);

  const handleMarkRead = async (id: string) => {
    try {
      await adminApi.post(`/notifications/${id}/read`);
      await pollNotifications();
      await refreshAdmin();
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await adminApi.post('/notifications/read-all');
      await pollNotifications();
      await refreshAdmin();
    } catch {
      // ignore
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-[#1E2A45] bg-[#0B1120] sticky top-0 h-screen">
        <div className="h-16 px-6 flex items-center gap-2.5 border-b border-[#1E2A45]">
          <Shield className="w-5 h-5 text-[#E8C96A] shrink-0" />
          <span className="font-display text-base font-bold tracking-tight text-white">
            N-AURORA ADMIN
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#C9A227]/15 text-[#E8C96A] border border-[#C9A227]/35'
                      : 'text-slate-300 hover:bg-[#111A30] hover:text-white border border-transparent'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#1E2A45] space-y-3">
          <div className="px-2">
            <p className="text-xs text-[#E8C96A] font-medium">Super Admin</p>
            <p className="text-xs text-slate-400 truncate mt-0.5">{admin?.email}</p>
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
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 border-b border-[#1E2A45] bg-[#070B14]/90 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenu(true)}
              aria-label="Open admin menu"
              className="lg:hidden p-2 rounded-lg border border-[#1E2A45] bg-[#111A30] text-slate-300"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="font-display text-lg font-semibold text-white truncate">{title}</h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <NavLink
              to="/admin/security"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#C9A227]/40 bg-[#111A30] text-xs font-medium text-[#E8C96A] hover:bg-[#C9A227]/15 transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Change Password</span>
            </NavLink>
            <button
              type="button"
              onClick={() => {
                setNotifOpen(true);
                void pollNotifications();
              }}
              aria-label="Open admin notifications"
              className="relative min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl border border-[#1E2A45] bg-[#111A30] text-slate-200 hover:border-[#C9A227]/50 transition-colors"
            >
              <Bell className="w-4 h-4 text-[#E8C96A]" />
              {unread > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E8C96A] text-[#070B14] font-mono text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 animate-fade-in">
          {children}
        </main>
      </div>

      {/* Mobile Drawer */}
      {mobileMenu && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex">
          <div className="w-72 bg-[#0B1120] border-r border-[#1E2A45] h-full flex flex-col p-4">
            <div className="flex items-center justify-between pb-4 border-b border-[#1E2A45]">
              <span className="font-display font-bold text-[#E8C96A]">N-AURORA ADMIN</span>
              <button type="button" onClick={() => setMobileMenu(false)} className="p-1.5 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-4 space-y-1 overflow-y-auto">
              {ADMIN_NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenu(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                        isActive
                          ? 'bg-[#C9A227]/15 text-[#E8C96A] border border-[#C9A227]/35'
                          : 'text-slate-300'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm text-rose-300 bg-rose-500/10"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}

      {/* Admin Notifications Slide-Out */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-md bg-[#111A30] border-l border-[#1E2A45] h-full flex flex-col">
            <div className="p-4 border-b border-[#1E2A45] flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-white">Executive Alerts</h2>
                <p className="text-xs text-slate-400">{unread} unread · polls every 15s</p>
              </div>
              <div className="flex items-center gap-2">
                {unread > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="text-xs text-[#E8C96A] px-2.5 py-1 rounded-lg bg-[#C9A227]/15"
                  >
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  aria-label="Close notifications"
                  className="p-1.5 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[#1E2A45]">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">
                  No administrative alerts yet.
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => n.is_read === 0 && void handleMarkRead(n.id)}
                    className={`p-4 cursor-pointer transition-colors ${
                      n.is_read === 0 ? 'bg-[#C9A227]/10 hover:bg-[#C9A227]/15' : 'hover:bg-[#0B1120]/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-white">{n.title}</p>
                      <span className="text-[11px] text-slate-400 shrink-0">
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
