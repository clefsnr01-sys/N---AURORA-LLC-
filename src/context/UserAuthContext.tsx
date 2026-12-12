import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { setUnauthorizedHandlers, setUserToken, userApi } from '@/lib/api';

export interface UserProfile {
  id: string;
  full_name: string;
  username: string;
  email: string;
  phone: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended' | 'deactivated';
  referral_code: string;
  referred_by: string | null;
  bank_name: string;
  account_number: string;
  account_name: string;
  created_at: string;
}

export interface WalletData {
  id: string;
  user_id: string;
  available_balance: number;
  referral_balance: number;
  total_video_earned: number;
  total_referral_earned: number;
  total_withdrawn: number;
  updated_at: string;
}

export interface ActiveMembership {
  membership_id: string;
  plan_id: string;
  membership_status: string;
  activated_at: string;
  expires_at: string;
  plan_name: string;
  plan_short_name: string;
  plan_slug: string;
  plan_price: number;
  per_video_reward: number;
  video_min_withdrawal: number;
  daily_video_limit: number;
  duration_days: number;
}

interface UserAuthContextValue {
  user: UserProfile | null;
  wallet: WalletData | null;
  activeMembership: ActiveMembership | null;
  unreadNotifications: number;
  loading: boolean;
  refreshMe: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<void>;
  register: (payload: {
    fullName: string;
    username: string;
    email: string;
    phone: string;
    password: string;
    referralCode?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
}

const UserAuthContext = createContext<UserAuthContextValue | null>(null);

export function UserAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [activeMembership, setActiveMembership] = useState<ActiveMembership | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [loading, setLoading] = useState(true);

  const clearAuthState = useCallback(() => {
    setUser(null);
    setWallet(null);
    setActiveMembership(null);
    setUnreadNotifications(0);
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const data = await userApi.get<{
        authenticated: boolean;
        user: UserProfile | null;
        wallet?: WalletData | null;
        activeMembership?: ActiveMembership | null;
        unreadNotifications?: number;
      }>('/auth/session');

      if (!data.authenticated || !data.user) {
        setUserToken(null);
        clearAuthState();
        return;
      }

      setUser(data.user);
      setWallet(data.wallet ?? null);
      setActiveMembership(data.activeMembership ?? null);
      setUnreadNotifications(data.unreadNotifications ?? 0);
    } catch {
      clearAuthState();
    } finally {
      setLoading(false);
    }
  }, [clearAuthState]);

  useEffect(() => {
    setUnauthorizedHandlers({ onUserUnauthorized: clearAuthState });
    void refreshMe();
  }, [clearAuthState, refreshMe]);

  const login = async (identifier: string, password: string) => {
    const res = await userApi.post<{
      token: string;
      user: UserProfile;
      wallet?: WalletData;
      activeMembership?: ActiveMembership | null;
      unreadNotifications?: number;
    }>('/auth/login', { identifier, password });
    setUserToken(res.token);
    setUser(res.user);
    if (res.wallet) {
      setWallet(res.wallet);
      setActiveMembership(res.activeMembership ?? null);
      setUnreadNotifications(res.unreadNotifications ?? 0);
      setLoading(false);
    } else {
      await refreshMe();
    }
  };

  const register = async (payload: {
    fullName: string;
    username: string;
    email: string;
    phone: string;
    password: string;
    referralCode?: string;
  }) => {
    const res = await userApi.post<{
      token: string;
      user: UserProfile;
      wallet?: WalletData;
      activeMembership?: ActiveMembership | null;
      unreadNotifications?: number;
    }>('/auth/register', payload);
    setUserToken(res.token);
    setUser(res.user);
    if (res.wallet) {
      setWallet(res.wallet);
      setActiveMembership(res.activeMembership ?? null);
      setUnreadNotifications(res.unreadNotifications ?? 0);
      setLoading(false);
    } else {
      await refreshMe();
    }
  };

  const logout = async () => {
    try {
      await userApi.post('/auth/logout');
    } finally {
      setUserToken(null);
      setUser(null);
      setWallet(null);
      setActiveMembership(null);
      setUnreadNotifications(0);
    }
  };

  return (
    <UserAuthContext.Provider
      value={{
        user,
        wallet,
        activeMembership,
        unreadNotifications,
        loading,
        refreshMe,
        login,
        register,
        logout,
      }}
    >
      {children}
    </UserAuthContext.Provider>
  );
}

export function useUserAuth() {
  const ctx = useContext(UserAuthContext);
  if (!ctx) throw new Error('useUserAuth must be used within UserAuthProvider');
  return ctx;
}
