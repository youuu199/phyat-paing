import { useState, useEffect, useCallback, createContext, useContext } from 'react';

export interface AdminSession {
  email: string;
  source: 'env' | 'user';
  role: 'admin' | 'superadmin';
}

interface AdminAuthContextValue {
  admin: AdminSession | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  adminFetch: (path: string, options?: RequestInit) => Promise<Response>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

const ADMIN_TOKEN_KEY = 'phyat_paing_admin_token';

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used within AdminAuthProvider');
  return ctx;
}

async function safeJSON(res: Response) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    if (!res.ok) throw new Error(`Server error (${res.status})`);
    throw new Error('Invalid JSON response from server');
  }
}

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [admin, setAdmin] = useState<AdminSession | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem(ADMIN_TOKEN_KEY);
    if (!stored) {
      setLoading(false);
      return;
    }

    (async () => {
      try {
        const res = await fetch('/api/v1/admin/auth/me', {
          headers: { Authorization: `Bearer ${stored}` },
        });
        if (!res.ok) throw new Error('Invalid admin session');
        const data = await safeJSON(res);
        setToken(stored);
        setAdmin(data);
      } catch {
        localStorage.removeItem(ADMIN_TOKEN_KEY);
        setToken(null);
        setAdmin(null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const adminFetch = useCallback(
    async (path: string, options: RequestInit = {}) => {
      const headers = {
        ...(options.headers || {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
      const res = await fetch(path, { ...options, headers });
      if (res.status === 401) {
        localStorage.removeItem(ADMIN_TOKEN_KEY);
        setToken(null);
        setAdmin(null);
      }
      return res;
    },
    [token]
  );

  const login = useCallback(async (email: string, password: string) => {
    const res = await fetch('/api/v1/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await safeJSON(res);
    if (!res.ok) {
      throw new Error(data.error || 'Admin login failed');
    }
    // Enforce mutually exclusive sessions — clear any active user session
    localStorage.removeItem('bill_organizer_token');
    fetch('/api/v1/auth/logout', { method: 'POST' }).catch(() => {});
    window.dispatchEvent(new Event('user-session-cleared'));

    localStorage.setItem(ADMIN_TOKEN_KEY, data.token);
    setToken(data.token);
    setAdmin(data.admin);
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/v1/admin/auth/logout', { method: 'POST' });
    } catch {
      // ignore network error on logout
    }
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    setToken(null);
    setAdmin(null);
  }, []);

  return (
    <AdminAuthContext.Provider value={{ admin, token, loading, login, logout, adminFetch }}>
      {children}
    </AdminAuthContext.Provider>
  );
}
