import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { adminApi, setAdminToken, setUnauthorizedHandlers } from '@/lib/api';

export interface AdminProfile {
  id: string;
  full_name: string;
  username: string;
  email: string;
  phone: string;
  role: 'admin';
  status: string;
  created_at: string;
}

interface AdminAuthContextValue {
  admin: AdminProfile | null;
  unreadNotifications: number;
  loading: boolean;
  refreshAdmin: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<string>;
  logout: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [loading, setLoading] = useState(true);

  const clearAdminState = useCallback(() => {
    setAdmin(null);
    setUnreadNotifications(0);
  }, []);

  const refreshAdmin = useCallback(async () => {
    try {
      const data = await adminApi.get<{
        authenticated: boolean;
        admin: AdminProfile | null;
        unreadNotifications?: number;
      }>('/session');
      if (!data.authenticated || data.admin?.role !== 'admin') {
        setAdminToken(null);
        clearAdminState();
        return;
      }
      setAdmin(data.admin);
      setUnreadNotifications(data.unreadNotifications ?? 0);
    } catch {
      clearAdminState();
    } finally {
      setLoading(false);
    }
  }, [clearAdminState]);

  useEffect(() => {
    setUnauthorizedHandlers({ onAdminUnauthorized: clearAdminState });
    void refreshAdmin();
  }, [clearAdminState, refreshAdmin]);

  const login = async (identifier: string, password: string) => {
    const res = await adminApi.post<{ token: string; admin: AdminProfile }>('/login', { identifier, password });
    setAdminToken(res.token);
    await refreshAdmin();
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    const res = await adminApi.post<{ ok: boolean; token: string; message: string }>('/change-password', {
      currentPassword,
      newPassword,
    });
    setAdminToken(res.token);
    await refreshAdmin();
    return res.message;
  };

  const logout = async () => {
    try {
      await adminApi.post('/logout');
    } finally {
      setAdminToken(null);
      setAdmin(null);
      setUnreadNotifications(0);
    }
  };

  return (
    <AdminAuthContext.Provider value={{ admin, unreadNotifications, loading, refreshAdmin, login, changePassword, logout }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used within AdminAuthProvider');
  return ctx;
}
