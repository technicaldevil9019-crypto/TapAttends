import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  CreditCard,
  Loader2,
  Moon,
  Phone,
  ShieldAlert,
  Sun,
  User,
  X,
} from 'lucide-react';
import type { ScanOutcome } from '../types.ts';

interface StudentAttendancePageProps {
  grNumber: string;
  nfcToken?: string;
  isDark: boolean;
  onToggleTheme: () => void;
  onNavigateAdmin: () => void;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function StudentAttendancePage({
  grNumber,
  nfcToken,
  isDark,
  onToggleTheme,
  onNavigateAdmin,
}: StudentAttendancePageProps) {
  const [loading, setLoading] = useState(true);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const decodedGr = safeDecode(grNumber);

  useEffect(() => {
    let active = true;

    async function submitAutomaticAttendance() {
      setLoading(true);
      setNetworkError(null);
      try {
        const res = await fetch('/api/attendance/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            grNumber: decodedGr,
            token: nfcToken,
          }),
        });
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error('Unexpected server response.');
        }
        const data = (await res.json()) as ScanOutcome;
        if (active) {
          setOutcome(data);
        }
      } catch {
        if (active) {
          setNetworkError('Unable to reach the attendance server. Please check your connection.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    submitAutomaticAttendance();
    return () => {
      active = false;
    };
  }, [decodedGr, nfcToken]);

  const isSuccess = outcome?.code === 'PRESENT' || outcome?.code === 'ALREADY_PRESENT';
  const isClosed = outcome?.code === 'CLOSED';
  const isNotOpen = outcome?.code === 'NOT_OPEN';
  const isInvalid = outcome?.code === 'INVALID_STUDENT' || outcome?.code === 'INVALID_CARD';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between transition-colors">
      <header className="w-full max-w-2xl mx-auto px-5 pt-5 pb-2 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center">
            <CreditCard className="w-4 h-4" />
          </div>
          <span className="font-display font-bold text-base tracking-tight whitespace-nowrap">
            CampusTap
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle color theme"
            className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onNavigateAdmin}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            Admin Portal
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-6">
        <div className="w-full max-w-md">
          {loading ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 text-center animate-settle">
              <div className="w-20 h-20 rounded-full bg-slate-100 dark:bg-slate-800 mx-auto flex items-center justify-center mb-6">
                <Loader2 className="w-9 h-9 text-slate-700 dark:text-slate-200 animate-spin" />
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight">
                Verifying NFC Card
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
                Recording daily attendance automatically for GR{' '}
                <span className="font-mono font-medium text-slate-700 dark:text-slate-200">
                  {decodeURIComponent(grNumber)}
                </span>
              </p>
            </div>
          ) : networkError ? (
            <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-3xl p-8 text-center animate-settle">
              <div className="w-20 h-20 rounded-full bg-red-50 dark:bg-red-950/60 mx-auto flex items-center justify-center mb-6">
                <AlertTriangle className="w-10 h-10 text-red-600 dark:text-red-400" />
              </div>
              <h1 className="font-display text-2xl font-bold text-red-700 dark:text-red-400">
                CONNECTION ERROR
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-3">{networkError}</p>
            </div>
          ) : outcome ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden animate-settle">
              <div
                className={`px-6 pt-10 pb-8 text-center ${
                  isSuccess
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-emerald-100 dark:border-emerald-900/50'
                    : isNotOpen
                      ? 'bg-amber-50/70 dark:bg-amber-950/30 border-b border-amber-100 dark:border-amber-900/50'
                      : 'bg-red-50/70 dark:bg-red-950/30 border-b border-red-100 dark:border-red-900/50'
                }`}
              >
                <div
                  className={`w-24 h-24 rounded-full mx-auto flex items-center justify-center mb-5 ${
                    isSuccess
                      ? 'bg-emerald-600 text-white'
                      : isNotOpen
                        ? 'bg-amber-500 text-white'
                        : 'bg-red-600 text-white'
                  }`}
                >
                  {isSuccess ? (
                    <Check className="w-12 h-12 stroke-[3]" />
                  ) : isNotOpen ? (
                    <Clock className="w-11 h-11" />
                  ) : outcome.code === 'INVALID_CARD' ? (
                    <ShieldAlert className="w-11 h-11" />
                  ) : (
                    <X className="w-12 h-12 stroke-[3]" />
                  )}
                </div>

                <h1
                  className={`font-display text-3xl font-extrabold tracking-tight ${
                    isSuccess
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : isNotOpen
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {outcome.title}
                </h1>
                <p className="text-base text-slate-700 dark:text-slate-200 mt-2.5 max-w-xs mx-auto leading-relaxed">
                  {outcome.message}
                </p>
              </div>

              <div className="p-6 space-y-4">
                {outcome.student ? (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    <div className="py-3 flex items-center justify-between gap-4">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-2">
                        <User className="w-3.5 h-3.5" />
                        Student Name
                      </span>
                      <span className="text-sm font-semibold text-right text-slate-900 dark:text-white">
                        {outcome.student.name}
                      </span>
                    </div>

                    <div className="py-3 flex items-center justify-between gap-4">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-2">
                        <CreditCard className="w-3.5 h-3.5" />
                        GR Number
                      </span>
                      <span className="text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {outcome.student.grNumber}
                      </span>
                    </div>

                    <div className="py-3 flex items-center justify-between gap-4">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5" />
                        Contact Number
                      </span>
                      <span className="text-sm font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {outcome.student.contactNumber}
                      </span>
                    </div>

                    <div className="py-3 flex items-center justify-between gap-4">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5" />
                        Current Date
                      </span>
                      <span className="text-sm font-medium text-slate-900 dark:text-white">
                        {outcome.dateDisplay}
                      </span>
                    </div>

                    <div className="pt-3 flex items-center justify-between gap-4">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Attendance Status
                      </span>
                      <span
                        className={`text-sm font-bold tracking-tight ${
                          outcome.attendanceStatus === 'PRESENT'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : outcome.attendanceStatus === 'PENDING'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {outcome.attendanceStatus}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="py-4 text-center space-y-2">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Queried GR Number:{' '}
                      <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                        {decodeURIComponent(grNumber)}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Date: <span className="font-medium">{outcome.dateDisplay}</span>
                    </div>
                  </div>
                )}

                {(isClosed || isInvalid) && (
                  <p className="text-xs text-center text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                    Attendance window: 8:00 AM to 3:00 PM IST
                  </p>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </main>

      <footer className="py-4 px-5 text-center text-xs text-slate-500 dark:text-slate-400">
        NFC Smart Attendance System · Automatic Daily Verification
      </footer>
    </div>
  );
}
