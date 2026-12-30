import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AdminAuthScreen } from './components/AdminAuthScreen.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { StudentAttendancePage } from './components/StudentAttendancePage.tsx';
import { apiFetch, getAuthToken, setAuthToken } from './lib/api.ts';
import type { AdminUser, AuthStatus } from './types.ts';

function parseRoute(pathname: string, search: string) {
  const match = pathname.match(/^\/attendance\/([^/]+)\/?$/);
  if (match && match[1]) {
    const params = new URLSearchParams(search);
    return {
      view: 'attendance' as const,
      grNumber: match[1],
      token: params.get('t') || undefined,
    };
  }
  return { view: 'admin' as const };
}

export default function App() {
  const [route, setRoute] = useState(() =>
    parseRoute(window.location.pathname, window.location.search),
  );
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('campustap_theme') === 'dark';
  });

  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem('campustap_theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRoute(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadAuthState = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const status = await apiFetch<AuthStatus>('/api/auth/status');
      setAuthStatus(status);
      if (getAuthToken()) {
        try {
          const me = await apiFetch<{ admin: AdminUser }>('/api/auth/me');
          setAdminUser(me.admin);
        } catch {
          setAuthToken(null);
          setAdminUser(null);
        }
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to reach server.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    if (route.view === 'admin') {
      loadAuthState();
    }
  }, [route.view, loadAuthState]);

  function navigateToAttendance(grNumber: string, cardToken?: string | null) {
    const qs = cardToken ? `?t=${encodeURIComponent(cardToken)}` : '';
    const nextUrl = `/attendance/${encodeURIComponent(grNumber)}${qs}`;
    window.history.pushState({}, '', nextUrl);
    setRoute(parseRoute(window.location.pathname, window.location.search));
  }

  function navigateToAdmin() {
    window.history.pushState({}, '', '/');
    setRoute({ view: 'admin' });
  }

  if (route.view === 'attendance') {
    return (
      <StudentAttendancePage
        grNumber={route.grNumber}
        nfcToken={route.token}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        onNavigateAdmin={navigateToAdmin}
      />
    );
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-slate-600 dark:text-slate-300" />
      </div>
    );
  }

  if (authError || !authStatus) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center space-y-3">
          <h1 className="font-display font-bold text-lg text-red-700 dark:text-red-400">
            Server Connection Unavailable
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {authError || 'Could not initialize authentication status.'}
          </p>
          <button
            type="button"
            onClick={loadAuthState}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-semibold"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!adminUser) {
    return (
      <AdminAuthScreen
        authStatus={authStatus}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        onAuthenticated={(admin) => setAdminUser(admin)}
      />
    );
  }

  return (
    <AdminDashboard
      admin={adminUser}
      isDark={isDark}
      onToggleTheme={() => setIsDark((d) => !d)}
      onLogout={() => {
        setAdminUser(null);
        loadAuthState();
      }}
      onPreviewScan={navigateToAttendance}
    />
  );
}
