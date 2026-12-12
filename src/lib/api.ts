const USER_TOKEN_KEY = 'naurora_user_token';
const ADMIN_TOKEN_KEY = 'naurora_admin_token';

function readStoredToken(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStoredToken(key: string, token: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (token) {
      window.sessionStorage.setItem(key, token);
    } else {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // ignore storage access issues
  }
}

let userBearerToken: string | null = readStoredToken(USER_TOKEN_KEY);
let adminBearerToken: string | null = readStoredToken(ADMIN_TOKEN_KEY);

let onUserUnauthorized: (() => void) | null = null;
let onAdminUnauthorized: (() => void) | null = null;

export function setUnauthorizedHandlers(handlers: {
  onUserUnauthorized?: () => void;
  onAdminUnauthorized?: () => void;
}): void {
  if (handlers.onUserUnauthorized) onUserUnauthorized = handlers.onUserUnauthorized;
  if (handlers.onAdminUnauthorized) onAdminUnauthorized = handlers.onAdminUnauthorized;
}

export function setUserToken(token: string | null): void {
  userBearerToken = token;
  writeStoredToken(USER_TOKEN_KEY, token);
}

export function setAdminToken(token: string | null): void {
  adminBearerToken = token;
  writeStoredToken(ADMIN_TOKEN_KEY, token);
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  scope: 'user' | 'admin'
): Promise<T> {
  const token = scope === 'admin' ? adminBearerToken : userBearerToken;
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'fetch');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    if (
      res.status === 401 &&
      !url.endsWith('/login') &&
      !url.endsWith('/register') &&
      !url.endsWith('/session')
    ) {
      if (scope === 'admin') {
        setAdminToken(null);
        onAdminUnauthorized?.();
      } else {
        setUserToken(null);
        onUserUnauthorized?.();
      }
    }
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const userApi = {
  get: <T>(path: string) => requestJson<T>(`/api${path}`, { method: 'GET' }, 'user'),
  post: <T>(path: string, body?: unknown) =>
    requestJson<T>(
      `/api${path}`,
      { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined },
      'user'
    ),
  patch: <T>(path: string, body?: unknown) =>
    requestJson<T>(
      `/api${path}`,
      { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined },
      'user'
    ),
};

export const adminApi = {
  get: <T>(path: string) => requestJson<T>(`/api/admin${path}`, { method: 'GET' }, 'admin'),
  post: <T>(path: string, body?: unknown) =>
    requestJson<T>(
      `/api/admin${path}`,
      { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined },
      'admin'
    ),
  patch: <T>(path: string, body?: unknown) =>
    requestJson<T>(
      `/api/admin${path}`,
      { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined },
      'admin'
    ),
};
