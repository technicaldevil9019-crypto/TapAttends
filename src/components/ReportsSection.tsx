import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  History,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { apiFetch, downloadAuthenticatedReport } from '../lib/api.ts';
import type { ReportResponse, StudentHistoryResponse } from '../types.ts';

interface ReportsSectionProps {
  defaultDateStr: string;
  selectedHistoryStudentId: number | null;
  onCloseHistory: () => void;
  onOpenHistory: (studentId: number) => void;
}

export function ReportsSection({
  defaultDateStr,
  selectedHistoryStudentId,
  onCloseHistory,
  onOpenHistory,
}: ReportsSectionProps) {
  const [reportType, setReportType] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [dateStr, setDateStr] = useState(defaultDateStr);
  const [monthStr, setMonthStr] = useState(defaultDateStr.slice(0, 7));
  const [search, setSearch] = useState('');
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<'csv' | 'xlsx' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [historyData, setHistoryData] = useState<StudentHistoryResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ type: reportType });
      if (reportType === 'monthly') {
        qs.set('month', monthStr);
      } else {
        qs.set('date', dateStr);
      }
      const data = await apiFetch<ReportResponse>(`/api/reports?${qs.toString()}`);
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load attendance report.');
    } finally {
      setLoading(false);
    }
  }, [reportType, dateStr, monthStr]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  useEffect(() => {
    if (!selectedHistoryStudentId) {
      setHistoryData(null);
      return;
    }
    let active = true;
    setHistoryLoading(true);
    apiFetch<StudentHistoryResponse>(`/api/students/${selectedHistoryStudentId}/history`)
      .then((res) => {
        if (active) setHistoryData(res);
      })
      .catch(() => {
        if (active) setHistoryData(null);
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedHistoryStudentId]);

  async function handleExport(format: 'csv' | 'xlsx') {
    setExporting(format);
    setError(null);
    try {
      const qs = new URLSearchParams({ type: reportType, format });
      if (reportType === 'monthly') {
        qs.set('month', monthStr);
      } else {
        qs.set('date', dateStr);
      }
      const filename = `attendance-${reportType}-${reportType === 'monthly' ? monthStr : dateStr}.${format}`;
      await downloadAuthenticatedReport(`/api/reports/export?${qs.toString()}`, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(null);
    }
  }

  const filteredRows = (report?.rows ?? []).filter((row) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      row.name.toLowerCase().includes(q) ||
      row.grNumber.toLowerCase().includes(q) ||
      row.contactNumber.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            {(['daily', 'weekly', 'monthly'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setReportType(t)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  reportType === t
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t === 'daily' ? 'Daily' : t === 'weekly' ? 'Weekly (7 Days)' : 'Monthly'}
              </button>
            ))}
          </div>

          {reportType === 'monthly' ? (
            <input
              type="month"
              value={monthStr}
              onChange={(e) => setMonthStr(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
            />
          ) : (
            <input
              type="date"
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
            />
          )}

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter students..."
              className="h-10 pl-8 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs w-48"
            />
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => handleExport('csv')}
            className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 whitespace-nowrap"
          >
            {exporting === 'csv' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            Export CSV
          </button>
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => handleExport('xlsx')}
            className="h-10 px-4 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-emerald-500 flex items-center gap-2 whitespace-nowrap"
          >
            {exporting === 'xlsx' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            Export Excel (.xlsx)
          </button>
        </div>
      </section>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight">
              {reportType === 'daily'
                ? `Daily Attendance Report · ${dateStr}`
                : reportType === 'weekly'
                  ? `7-Day Weekly Attendance Report · Ending ${dateStr}`
                  : `Monthly Attendance Report · ${monthStr}`}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Click any student&apos;s history icon to inspect individual day-by-day records.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/50">
                <th className="py-3 px-5">GR Number</th>
                <th className="py-3 px-4">Student Name</th>
                <th className="py-3 px-4 text-right">Present</th>
                <th className="py-3 px-4 text-right">Absent</th>
                <th className="py-3 px-4 text-right">Rate</th>
                {reportType === 'daily' ? (
                  <th className="py-3 px-4">Daily Status</th>
                ) : (
                  <th className="py-3 px-4">Recent Days</th>
                )}
                <th className="py-3 px-5 text-right">History</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    Generating report...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    No matching student attendance records found.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr
                    key={row.studentId}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-5 font-mono font-semibold tabular-nums">
                      {row.grNumber}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                      {row.name}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                      {row.presentDays}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-red-600 dark:text-red-400 font-semibold">
                      {row.absentDays}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold">
                      {row.attendancePercentage}%
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      {reportType === 'daily' ? (
                        (() => {
                          const st = row.dailyBreakdown[report?.dates[0] ?? dateStr] || 'PENDING';
                          return (
                            <span
                              className={`font-semibold inline-flex items-center gap-1 ${
                                st === 'PRESENT'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : st === 'ABSENT'
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {st === 'PRESENT' ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : st === 'ABSENT' ? (
                                <X className="w-3.5 h-3.5" />
                              ) : null}
                              {st}
                            </span>
                          );
                        })()
                      ) : (
                        <div className="flex items-center gap-1 font-mono text-[11px]">
                          {(report?.dates ?? []).slice(-7).map((d) => {
                            const st = row.dailyBreakdown[d] || 'PENDING';
                            return (
                              <span
                                key={d}
                                title={`${d}: ${st}`}
                                className={`w-5 h-5 rounded flex items-center justify-center font-bold ${
                                  st === 'PRESENT'
                                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                    : st === 'ABSENT'
                                      ? 'bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                }`}
                              >
                                {st === 'PRESENT' ? 'P' : st === 'ABSENT' ? 'A' : '·'}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenHistory(row.studentId)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                      >
                        <History className="w-3.5 h-3.5" />
                        View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedHistoryStudentId !== null && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[85vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col overflow-hidden">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold">
                  {historyData ? historyData.student.name : 'Student Attendance History'}
                </h3>
                {historyData && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                    GR {historyData.student.grNumber} · {historyData.student.contactNumber}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onCloseHistory}
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {historyLoading ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  Loading attendance history...
                </div>
              ) : historyData ? (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Present Days</div>
                      <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                        {historyData.summary.presentDays}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Absent Days</div>
                      <div className="text-xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400 mt-1">
                        {historyData.summary.absentDays}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Attendance Rate</div>
                      <div className="text-xl font-bold font-mono tabular-nums mt-1">
                        {historyData.summary.rate}%
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                      Recorded Daily Log
                    </h4>
                    {historyData.records.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500 border border-slate-200 dark:border-slate-800 rounded-xl">
                        No attendance records logged for this student yet.
                      </div>
                    ) : (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                              <th className="py-2.5 px-4">Date (IST)</th>
                              <th className="py-2.5 px-4">Status</th>
                              <th className="py-2.5 px-4">Method</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {historyData.records.map((rec) => (
                              <tr key={rec.id}>
                                <td className="py-2.5 px-4 font-mono tabular-nums">
                                  {rec.attendanceDate}
                                </td>
                                <td
                                  className={`py-2.5 px-4 font-semibold ${
                                    rec.status === 'PRESENT'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-red-600 dark:text-red-400'
                                  }`}
                                >
                                  {rec.status}
                                </td>
                                <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400">
                                  {rec.markedVia === 'AUTO_ABSENT'
                                    ? 'Automatic 3:00 PM Cutoff'
                                    : rec.markedVia === 'NFC'
                                      ? 'NFC Card Scan'
                                      : rec.markedVia}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="py-8 text-center text-sm text-red-600">
                  Unable to load student history.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
