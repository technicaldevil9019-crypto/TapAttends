import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  Clock,
  CreditCard,
  ExternalLink,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import type {
  AdminUser,
  DashboardData,
  NfcCardRecord,
  StudentRecord,
  SystemSettingsResponse,
} from '../types.ts';
import { InsightsPanel } from './InsightsPanel.tsx';
import { NfcCardsSection } from './NfcCardsSection.tsx';
import { ReportsSection } from './ReportsSection.tsx';
import { StudentsSection } from './StudentsSection.tsx';

type NavTab = 'overview' | 'students' | 'cards' | 'reports' | 'settings';

interface AdminDashboardProps {
  admin: AdminUser;
  isDark: boolean;
  onToggleTheme: () => void;
  onLogout: () => void;
  onPreviewScan: (grNumber: string, cardToken?: string | null) => void;
}

export function AdminDashboard({
  admin,
  isDark,
  onToggleTheme,
  onLogout,
  onPreviewScan,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [cards, setCards] = useState<NfcCardRecord[]>([]);
  const [settings, setSettings] = useState<SystemSettingsResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Overview filters
  const [rosterView, setRosterView] = useState<'ALL' | 'PRESENT' | 'ABSENT'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDate, setSelectedDate] = useState<string>('');

  // Cross-tab helpers
  const [assignTargetStudentId, setAssignTargetStudentId] = useState<number | null>(null);
  const [historyStudentId, setHistoryStudentId] = useState<number | null>(null);

  // Settings actions
  const [reconciling, setReconciling] = useState(false);
  const [reconcileMessage, setReconcileMessage] = useState<string | null>(null);

  const loadAll = useCallback(async (targetDate?: string) => {
    setError(null);
    try {
      const dashUrl = targetDate
        ? `/api/dashboard?date=${encodeURIComponent(targetDate)}`
        : '/api/dashboard';
      const [dashRes, studRes, cardRes, setRes] = await Promise.all([
        apiFetch<DashboardData>(dashUrl),
        apiFetch<{ students: StudentRecord[] }>('/api/students'),
        apiFetch<{ cards: NfcCardRecord[] }>('/api/cards'),
        apiFetch<SystemSettingsResponse>('/api/settings'),
      ]);
      setDashboard(dashRes);
      if (!targetDate) {
        setSelectedDate(dashRes.dateStr);
      }
      setStudents(studRes.students);
      setCards(cardRes.cards);
      setSettings(setRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredRoster = useMemo(() => {
    const list = dashboard?.roster ?? [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((item) => {
      if (!item.isActive && rosterView !== 'ALL') return false;
      if (rosterView === 'PRESENT' && item.attendanceStatus !== 'PRESENT') return false;
      if (rosterView === 'ABSENT' && item.attendanceStatus !== 'ABSENT') return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.grNumber.toLowerCase().includes(q) ||
        item.contactNumber.toLowerCase().includes(q)
      );
    });
  }, [dashboard, rosterView, searchQuery]);

  async function handleUpdateSetting(patch: {
    requireNfcToken?: boolean;
    scheduleMode?: 'STRICT_IST' | 'EXTENDED_PREVIEW';
    publicBaseUrl?: string;
  }) {
    setError(null);
    try {
      const updated = await apiFetch<SystemSettingsResponse>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setSettings(updated);
      await loadAll(selectedDate || undefined);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update settings.';
      setError(msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  }

  const effectivePublicBaseUrl =
    settings?.publicBaseUrl?.trim() ||
    (typeof window !== 'undefined' ? window.location.origin : '');

  async function handleRunReconcile(force = false) {
    setReconciling(true);
    setReconcileMessage(null);
    setError(null);
    try {
      const res = await apiFetch<{ markedAbsent: number; dateStr: string }>(
        '/api/attendance/reconcile-absent',
        {
          method: 'POST',
          body: JSON.stringify({
            dateStr: selectedDate || dashboard?.dateStr,
            force,
          }),
        },
      );
      setReconcileMessage(
        `Reconciled ${res.dateStr}: ${res.markedAbsent} unrecorded active student(s) marked ABSENT.`,
      );
      await loadAll(selectedDate || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run absent reconciliation.');
    } finally {
      setReconciling(false);
    }
  }

  function handleSignOut() {
    setAuthToken(null);
    onLogout();
  }

  const navItems: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'students', label: 'Students', icon: Users },
    { id: 'cards', label: 'NFC Cards', icon: CreditCard },
    { id: 'reports', label: 'History & Reports', icon: BarChart3 },
    { id: 'settings', label: 'Schedule & Security', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex transition-colors">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white flex items-center justify-center">
            <CreditCard className="w-4 h-4" />
          </div>
          <span className="font-display font-bold text-base tracking-tight whitespace-nowrap">
            CampusTap
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-emerald-600 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="px-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {admin.name}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {admin.email}
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-black/50 backdrop-blur-sm flex">
          <div className="w-72 bg-white dark:bg-slate-900 h-full p-4 flex flex-col justify-between border-r border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex items-center justify-between pb-4 mb-3 border-b border-slate-200 dark:border-slate-800">
                <span className="font-display font-bold text-base">CampusTap</span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="p-2 rounded-lg text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`w-full px-3.5 py-3 rounded-xl text-sm font-medium flex items-center gap-3 ${
                        active
                          ? 'bg-slate-900 text-white dark:bg-emerald-600'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
          <div className="flex-1" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-8 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-base sm:text-lg tracking-tight truncate">
                {navItems.find((n) => n.id === activeTab)?.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {dashboard && (
              <div className="hidden md:flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 pr-2">
                <span>{dashboard.displayDate}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{dashboard.istTime24} IST</span>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-semibold ${
                    dashboard.windowState === 'OPEN'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {dashboard.windowState === 'OPEN'
                    ? 'Window Open'
                    : dashboard.windowState === 'BEFORE_OPEN'
                      ? 'Opens 08:00 AM'
                      : 'Closed (Auto-Absent)'}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => loadAll(selectedDate || undefined)}
              title="Refresh data"
              className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle color theme"
              className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-8">
          {error && (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {activeTab === 'overview' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Total Students
                  </div>
                  <div className="font-display text-3xl font-bold font-mono tabular-nums mt-2">
                    {loading ? '—' : (dashboard?.stats.totalStudents ?? 0)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Active enrolled cards
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Present Today
                  </div>
                  <div className="font-display text-3xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-2">
                    {loading ? '—' : (dashboard?.stats.presentToday ?? 0)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Verified NFC check-ins
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Absent Today
                  </div>
                  <div className="font-display text-3xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400 mt-2">
                    {loading ? '—' : (dashboard?.stats.absentToday ?? 0)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {dashboard?.stats.pendingToday
                      ? `${dashboard.stats.pendingToday} pending before 3:00 PM`
                      : 'Auto-absent synced after 3:00 PM'}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Attendance Percentage
                  </div>
                  <div className="font-display text-3xl font-bold font-mono tabular-nums mt-2">
                    {loading ? '—' : `${dashboard?.stats.attendancePercentage ?? 0}%`}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Window: 8:00 AM – 3:00 PM IST
                  </div>
                </div>
              </div>

              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                      {(
                        [
                          { id: 'ALL', label: 'All Students' },
                          { id: 'PRESENT', label: 'Present Students' },
                          { id: 'ABSENT', label: 'Absent Students' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setRosterView(tab.id)}
                          className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                            rosterView === tab.id
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => {
                        setSelectedDate(e.target.value);
                        loadAll(e.target.value);
                      }}
                      className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                    />
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="relative flex-1 sm:flex-initial">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search name, GR, contact..."
                        className="w-full sm:w-64 h-10 pl-10 pr-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('students')}
                      className="h-10 px-4 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-emerald-500 whitespace-nowrap shrink-0"
                    >
                      Register Student
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/50">
                        <th className="py-3 px-5">GR Number</th>
                        <th className="py-3 px-4">Student Name</th>
                        <th className="py-3 px-4">Contact Number</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Method</th>
                        <th className="py-3 px-5 text-right">NFC Page</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                      {loading ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-12 text-center text-slate-500 dark:text-slate-400"
                          >
                            Loading daily attendance...
                          </td>
                        </tr>
                      ) : filteredRoster.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-12 text-center text-slate-500 dark:text-slate-400"
                          >
                            No students found for this view. Register students in the Students tab
                            to begin tracking.
                          </td>
                        </tr>
                      ) : (
                        filteredRoster.map((item) => (
                          <tr
                            key={item.id}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="py-3.5 px-5 font-mono font-semibold tabular-nums">
                              {item.grNumber}
                            </td>
                            <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                              {item.name}
                              {!item.isActive && (
                                <span className="ml-2 text-xs text-slate-400">(Inactive)</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {item.contactNumber}
                            </td>
                            <td className="py-3.5 px-4 text-xs font-bold">
                              {item.attendanceStatus === 'PRESENT' ? (
                                <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                                  <Check className="w-3.5 h-3.5" />
                                  PRESENT
                                </span>
                              ) : item.attendanceStatus === 'ABSENT' ? (
                                <span className="text-red-600 dark:text-red-400 inline-flex items-center gap-1.5">
                                  <X className="w-3.5 h-3.5" />
                                  ABSENT
                                </span>
                              ) : (
                                <span className="text-amber-700 dark:text-amber-400 inline-flex items-center gap-1.5">
                                  <Clock className="w-3.5 h-3.5" />
                                  PENDING
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400">
                              {item.markedVia === 'NFC'
                                ? 'NFC Scan'
                                : item.markedVia === 'AUTO_ABSENT'
                                  ? 'Auto 3:00 PM'
                                  : 'Awaiting Scan'}
                            </td>
                            <td className="py-3.5 px-5 text-right">
                              <button
                                type="button"
                                onClick={() => onPreviewScan(item.grNumber, item.cardToken)}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                              >
                                <ExternalLink className="w-3 h-3" />
                                Open Scan Page
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <InsightsPanel />
            </>
          )}

          {activeTab === 'students' && (
            <StudentsSection
              students={students}
              loading={loading}
              publicBaseUrl={effectivePublicBaseUrl}
              onRefresh={() => loadAll(selectedDate || undefined)}
              onOpenAssignCard={(student) => {
                setAssignTargetStudentId(student.id);
                setActiveTab('cards');
              }}
              onOpenHistory={(studentId) => {
                setHistoryStudentId(studentId);
                setActiveTab('reports');
              }}
              onPreviewScan={onPreviewScan}
            />
          )}

          {activeTab === 'cards' && (
            <NfcCardsSection
              students={students}
              cards={cards}
              initialStudentId={assignTargetStudentId}
              publicBaseUrl={effectivePublicBaseUrl}
              configuredPublicBaseUrl={settings?.publicBaseUrl ?? ''}
              onSavePublicBaseUrl={async (url) => {
                await handleUpdateSetting({ publicBaseUrl: url });
              }}
              onRefresh={() => loadAll(selectedDate || undefined)}
              onPreviewScan={onPreviewScan}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsSection
              defaultDateStr={dashboard?.dateStr || selectedDate || '2026-12-29'}
              selectedHistoryStudentId={historyStudentId}
              onCloseHistory={() => setHistoryStudentId(null)}
              onOpenHistory={(studentId) => setHistoryStudentId(studentId)}
            />
          )}

          {activeTab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold">
                      Daily Attendance Schedule (Asia/Kolkata)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Automated 8:00 AM – 3:00 PM IST attendance window and 3:00 PM absent cutoff.
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  <div className="py-3 flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Current IST Time</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {settings?.ist.displayDate} · {settings?.ist.time24} IST
                    </span>
                  </div>
                  <div className="py-3 flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Daily Open Window</span>
                    <span className="font-mono font-semibold">08:00 AM – 03:00 PM IST</span>
                  </div>
                  <div className="py-3 flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Schedule Mode</span>
                    <select
                      value={settings?.scheduleMode ?? 'STRICT_IST'}
                      onChange={(e) =>
                        handleUpdateSetting({
                          scheduleMode: e.target.value as 'STRICT_IST' | 'EXTENDED_PREVIEW',
                        })
                      }
                      className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
                    >
                      <option value="STRICT_IST">Strict 8:00 AM – 3:00 PM IST (Production)</option>
                      <option value="EXTENDED_PREVIEW">
                        Extended Testing Window (Allow Anytime Testing)
                      </option>
                    </select>
                  </div>
                </div>

                {reconcileMessage && (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
                    {reconcileMessage}
                  </div>
                )}

                <div className="pt-2 flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={reconciling}
                    onClick={() => handleRunReconcile(false)}
                    className="h-10 px-4 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-emerald-500 flex items-center gap-2"
                  >
                    {reconciling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Run 3:00 PM Auto-Absent Sync
                  </button>
                  <button
                    type="button"
                    disabled={reconciling}
                    onClick={() => handleRunReconcile(true)}
                    className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Force Mark Remaining Absent Today
                  </button>
                </div>
              </section>

              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold">NFC Card Verification Policy</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Controls whether student attendance URLs require an active cryptographic NFC
                      card token.
                    </p>
                  </div>
                </div>

                <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings?.requireNfcToken ?? true}
                    onChange={(e) => handleUpdateSetting({ requireNfcToken: e.target.checked })}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                  />
                  <div>
                    <div className="text-sm font-semibold">
                      Require Active NFC Card Token (?t=...)
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Recommended. Prevents anyone from marking attendance merely by guessing{' '}
                      <code className="font-mono">/attendance/1001</code>. Only stickers programmed
                      with an active, unrevoked card token are accepted.
                    </p>
                  </div>
                </label>

                <div className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed space-y-2">
                  <p>
                    <strong>Honest Hardware Limitation:</strong> Standard NTAG213/215/216 NFC
                    stickers store static URLs. If a student copies the full URL containing{' '}
                    <code className="font-mono">?t=...</code> from their phone browser and sends it
                    to another person, a standard mobile browser cannot distinguish a remote tap from
                    a physical sticker tap.
                  </p>
                  <p>
                    <strong>Production Upgrades:</strong> To eliminate URL sharing completely, pair
                    this backend with <strong>NTAG424 DNA</strong> tags (which generate a one-time
                    AES-CMAC signature per tap) or a dedicated school Android Kiosk app reading the
                    card&apos;s hardware UID via <code className="font-mono">NfcAdapter</code>.
                  </p>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
