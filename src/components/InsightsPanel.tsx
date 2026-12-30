import { useState, type FormEvent } from 'react';
import { Brain, Loader2, Send, Zap } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';

export function InsightsPanel() {
  const [mode, setMode] = useState<'fast' | 'deep'>('fast');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    answer: string;
    modelUsed: string;
    thinkingSummary?: string;
  } | null>(null);

  const presets = [
    {
      label: 'Who is absent today?',
      mode: 'fast' as const,
      prompt: 'Summarize today’s attendance count and list any students currently absent or pending.',
    },
    {
      label: '7-day absenteeism risk analysis',
      mode: 'deep' as const,
      prompt:
        'Perform a deep 7-day attendance analysis. Identify students below 75% attendance, detect recurring absenteeism patterns, and suggest follow-up steps.',
    },
  ];

  async function runQuery(q: string, targetMode: 'fast' | 'deep') {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        answer: string;
        modelUsed: string;
        thinkingSummary?: string;
      }>('/api/insights', {
        method: 'POST',
        body: JSON.stringify({ question: q, mode: targetMode }),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run attendance insights.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!question.trim()) return;
    await runQuery(question.trim(), mode);
  }

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight">
            Attendance Insights Assistant
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Query live PostgreSQL attendance records with low-latency summaries or high-thinking
            trend analysis.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setMode('fast')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              mode === 'fast'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            Low-Latency
          </button>
          <button
            type="button"
            onClick={() => setMode('deep')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              mode === 'deep'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Brain className="w-3.5 h-3.5" />
            High Thinking
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            disabled={loading}
            onClick={() => {
              setMode(p.mode);
              setQuestion(p.prompt);
              runQuery(p.prompt, p.mode);
            }}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            {p.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about daily turnout, chronic absences, or GR numbers..."
          className="flex-1 h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="h-11 px-5 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-emerald-500 disabled:opacity-60 flex items-center justify-center gap-2 whitespace-nowrap"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          Analyze
        </button>
      </form>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {result && (
        <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Response · {result.modelUsed}</span>
          </div>
          {result.thinkingSummary && (
            <details className="text-xs text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-white dark:bg-slate-900">
              <summary className="cursor-pointer font-medium text-slate-700 dark:text-slate-300">
                Reasoning Trace
              </summary>
              <p className="mt-2 whitespace-pre-wrap leading-relaxed">{result.thinkingSummary}</p>
            </details>
          )}
          <div className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
            {result.answer}
          </div>
        </div>
      )}
    </section>
  );
}
