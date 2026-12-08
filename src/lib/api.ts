// Isolated in-memory token holders (never stored in localStorage or sessionStorage)
let userBearerToken: string | null = null;
let adminBearerToken: string | null = null;

export function setUserToken(token: string | null): void {
  userBearerToken = token;
}

export function setAdminToken(token: string | null): void {
  adminBearerToken = token;
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token: string | null = null
): Promise<T> {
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
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const userApi = {
  get: <T>(path: string) => requestJson<T>(`/api${path}`, { method: 'GET' }, userBearerToken),
  post: <T>(path: string, body?: unknown) =>
    requestJson<T>(
      `/api${path}`,
      { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined },
      userBearerToken
    ),
  patch: <T>(path: string, body?: unknown) =>
    requestJson<T>(
      `/api${path}`,
      { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined },
      userBearerToken
    ),
};

export const adminApi = {
  get: <T>(path: string) => requestJson<T>(`/api/admin${path}`, { method: 'GET' }, adminBearerToken),
  post: <T>(path: string, body?: unknown) =>
    requestJson<T>(
      `/api/admin${path}`,
      { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined },
      adminBearerToken
    ),
  patch: <T>(path: string, body?: unknown) =>
    requestJson<T>(
      `/api/admin${path}`,
      { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined },
      adminBearerToken
    ),
};
