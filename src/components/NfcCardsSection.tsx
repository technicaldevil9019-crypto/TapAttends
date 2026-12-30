import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  Power,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wifi,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { NfcCardRecord, StudentRecord } from '../types.ts';

interface NfcCardsSectionProps {
  students: StudentRecord[];
  cards: NfcCardRecord[];
  initialStudentId?: number | null;
  publicBaseUrl: string;
  configuredPublicBaseUrl: string;
  onSavePublicBaseUrl: (url: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onPreviewScan: (grNumber: string, cardToken?: string | null) => void;
}

export function NfcCardsSection({
  students,
  cards,
  initialStudentId,
  publicBaseUrl,
  configuredPublicBaseUrl,
  onSavePublicBaseUrl,
  onRefresh,
  onPreviewScan,
}: NfcCardsSectionProps) {
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    initialStudentId ? String(initialStudentId) : '',
  );
  const [chipType, setChipType] = useState<'NTAG213' | 'NTAG215' | 'NTAG216'>('NTAG215');
  const [cardUid, setCardUid] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successUrl, setSuccessUrl] = useState<string | null>(null);
  const [copiedCardId, setCopiedCardId] = useState<number | null>(null);
  const [writingCardId, setWritingCardId] = useState<number | null>(null);
  const [webNfcMessage, setWebNfcMessage] = useState<string | null>(null);
  const [baseUrlInput, setBaseUrlInput] = useState(configuredPublicBaseUrl);
  const [savingBaseUrl, setSavingBaseUrl] = useState(false);
  const [baseUrlSavedMsg, setBaseUrlSavedMsg] = useState<string | null>(null);

  const isDevPreviewOrigin =
    typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');

  const webNfcSupported = typeof window !== 'undefined' && 'NDEFReader' in window;

  const activeStudents = useMemo(() => students.filter((s) => s.isActive), [students]);

  function buildFullNfcUrl(grNumber: string, cardToken: string) {
    return `${publicBaseUrl}/attendance/${encodeURIComponent(grNumber)}?t=${encodeURIComponent(cardToken)}`;
  }

  async function handleSaveBaseUrl(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBaseUrlSavedMsg(null);
    setSavingBaseUrl(true);
    try {
      await onSavePublicBaseUrl(baseUrlInput);
      setBaseUrlSavedMsg('Public NFC Base URL saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save Public NFC Base URL.');
    } finally {
      setSavingBaseUrl(false);
    }
  }

  async function handleAssign(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessUrl(null);
    if (!selectedStudentId) {
      setError('Please select a student.');
      return;
    }

    setAssigning(true);
    try {
      const res = await apiFetch<{ card: NfcCardRecord; nfcUrlPath: string }>('/api/cards/assign', {
        method: 'POST',
        body: JSON.stringify({
          studentId: Number(selectedStudentId),
          chipType,
          cardUid: cardUid.trim() || undefined,
          replaceExisting,
        }),
      });
      setCardUid('');
      setReplaceExisting(false);
      setSuccessUrl(`${publicBaseUrl}${res.nfcUrlPath}`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign NFC card.');
    } finally {
      setAssigning(false);
    }
  }

  async function handleReplace(card: NfcCardRecord) {
    setError(null);
    setSuccessUrl(null);
    try {
      const res = await apiFetch<{ card: NfcCardRecord; nfcUrlPath: string | null }>(
        `/api/cards/${card.id}/replace`,
        {
          method: 'POST',
          body: JSON.stringify({ chipType: card.chipType }),
        },
      );
      if (res.nfcUrlPath) {
        setSuccessUrl(`${publicBaseUrl}${res.nfcUrlPath}`);
      }
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to replace NFC card.');
    }
  }

  async function handleToggleCardStatus(card: NfcCardRecord) {
    setError(null);
    try {
      await apiFetch(`/api/cards/${card.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !card.isActive }),
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update NFC card status.');
    }
  }

  async function handleCopyCardUrl(card: NfcCardRecord) {
    const url = buildFullNfcUrl(card.grNumber, card.cardToken);
    await navigator.clipboard.writeText(url);
    setCopiedCardId(card.id);
    setTimeout(() => setCopiedCardId(null), 1800);
  }

  async function handleWriteWebNfc(card: NfcCardRecord) {
    setWebNfcMessage(null);
    setError(null);
    const url = buildFullNfcUrl(card.grNumber, card.cardToken);
    try {
      setWritingCardId(card.id);
      const NdefReaderCtor = (window as unknown as {
        NDEFReader: new () => { write: (msg: unknown) => Promise<void> };
      }).NDEFReader;
      const ndef = new NdefReaderCtor();
      await ndef.write({
        records: [{ recordType: 'url', data: url }],
      });
      setWebNfcMessage(`Successfully wrote NFC tag for ${card.studentName} (GR ${card.grNumber}).`);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Web NFC write failed: ${err.message}. Hold the sticker flat against the phone back or use NFC Tools.`
          : 'Web NFC write failed.',
      );
    } finally {
      setWritingCardId(null);
    }
  }

  return (
    <div className="space-y-8">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold tracking-tight">
              Public NFC Card Base URL
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              All copied and written NFC sticker URLs use this public domain so student phones open
              attendance directly without any sign-in screen.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-600 dark:text-slate-300">
            Active Base: {publicBaseUrl}
          </span>
        </div>

        {isDevPreviewOrigin && !configuredPublicBaseUrl && (
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
            You are viewing the private developer preview URL (<code className="font-mono">ais-dev-...</code>).
            Opening <code className="font-mono">ais-dev-...</code> on another smartphone prompts for Google
            sign-in. Publish your app to get a public URL, then either open the Admin Portal on that
            published URL or paste it below so every NFC sticker opens directly on all devices.
          </div>
        )}

        {baseUrlSavedMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
            {baseUrlSavedMsg}
          </div>
        )}

        <form onSubmit={handleSaveBaseUrl} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="url"
            value={baseUrlInput}
            onChange={(e) => setBaseUrlInput(e.target.value)}
            placeholder="https://your-published-app.run.app (leave blank to use current domain)"
            className="flex-1 h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
          />
          <button
            type="submit"
            disabled={savingBaseUrl}
            className="h-10 px-4 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-emerald-500 disabled:opacity-60 whitespace-nowrap"
          >
            {savingBaseUrl ? 'Saving...' : 'Save Base URL'}
          </button>
        </form>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
          <h2 className="font-display text-lg font-bold tracking-tight mb-1">
            Assign NFC Sticker to Student
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
            Generates a unique cryptographic NFC URL ready to write onto NTAG213, NTAG215, or
            NTAG216 stickers.
          </p>

          {error && (
            <div className="mb-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {webNfcMessage && (
            <div className="mb-4 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-700 dark:text-emerald-300">
              {webNfcMessage}
            </div>
          )}

          {successUrl && (
            <div className="mb-5 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 space-y-2">
              <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                NFC Card Token Issued — Write this exact URL to the sticker:
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 text-xs font-mono bg-white dark:bg-slate-950 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2 break-all text-slate-800 dark:text-slate-200">
                  {successUrl}
                </code>
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(successUrl)}
                  className="px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-600 shrink-0"
                >
                  Copy
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleAssign} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Select Student *
                </label>
                <select
                  required
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="">Choose a student...</option>
                  {activeStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.grNumber} — {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  NFC Chip Type
                </label>
                <select
                  value={chipType}
                  onChange={(e) =>
                    setChipType(e.target.value as 'NTAG213' | 'NTAG215' | 'NTAG216')
                  }
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="NTAG213">NTAG213 (144 bytes)</option>
                  <option value="NTAG215">NTAG215 (504 bytes)</option>
                  <option value="NTAG216">NTAG216 (888 bytes)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Physical Sticker Serial / UID (Optional)
              </label>
              <input
                type="text"
                value={cardUid}
                onChange={(e) => setCardUid(e.target.value)}
                placeholder="e.g. 04:A2:3F:81:5C:90:80 (prevents duplicate card reuse)"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={replaceExisting}
                onChange={(e) => setReplaceExisting(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
              />
              Replace &amp; revoke existing active NFC card if this student already has one
            </label>

            <button
              type="submit"
              disabled={assigning}
              className="h-11 px-5 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-emerald-500 disabled:opacity-60 transition-colors flex items-center gap-2"
            >
              {assigning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CreditCard className="w-4 h-4" />
              )}
              Generate &amp; Assign NFC Card
            </button>
          </form>
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4 text-slate-700 dark:text-slate-200" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base">
                Programming Stickers with NFC Tools (Android)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Supports NTAG213, NTAG215, and NTAG216 stickers
              </p>
            </div>
          </div>

          <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 list-decimal list-inside leading-relaxed">
            <li>Install <strong>NFC Tools</strong> from Google Play Store on an NFC-enabled Android phone.</li>
            <li>Copy the student&apos;s assigned NFC URL (includes the <code className="font-mono">?t=</code> security token).</li>
            <li>Open NFC Tools → <strong>Write</strong> → <strong>Add a record</strong> → <strong>URL / URI</strong>.</li>
            <li>Paste the complete URL (including <code className="font-mono">https://</code>) and tap <strong>OK</strong>.</li>
            <li>Tap <strong>Write</strong> and hold the blank NFC sticker against the back of the phone.</li>
            <li>Attach the sticker onto the student&apos;s physical ID card. Scanning it automatically opens their page and marks PRESENT.</li>
          </ol>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Physical NFC Security Architecture
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Standard NTAG213/215/216 stickers store static NDEF URLs—meaning someone who copies
              the full URL could open it remotely. To mitigate this, CampusTap binds every sticker
              to a revocable 192-bit card token (<code className="font-mono">?t=...</code>) and
              rejects GR-only URLs. For strict anti-cloning in production, upgrade tags to{' '}
              <strong>NTAG424 DNA</strong> (cryptographic rolling CMAC per tap) or scan cards on a
              school-owned Android kiosk app reading the hardware UID via{' '}
              <code className="font-mono">android.nfc.NfcAdapter</code>.
            </p>
          </div>
        </section>
      </div>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight">
              Assigned NFC Cards ({cards.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Each active card carries a unique cryptographic token; replacing or deactivating revokes
              old stickers immediately.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/50">
                <th className="py-3 px-5">Student</th>
                <th className="py-3 px-4">Chip / UID</th>
                <th className="py-3 px-4">Assigned NFC URL</th>
                <th className="py-3 px-4">Card Status</th>
                <th className="py-3 px-5 text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {cards.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    No NFC cards assigned yet. Assign a card above after registering a student.
                  </td>
                </tr>
              ) : (
                cards.map((card) => (
                  <tr
                    key={card.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {card.studentName}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        GR {card.grNumber}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {card.chipType}
                      </div>
                      <div className="font-mono text-slate-500 dark:text-slate-400">
                        {card.cardUid || 'No UID logged'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate max-w-[240px]">
                          /attendance/{card.grNumber}?t={card.cardToken.slice(0, 10)}…
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyCardUrl(card)}
                          title="Copy full NFC URL"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {copiedCardId === card.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onPreviewScan(card.grNumber, card.cardToken)}
                          title="Simulate scanning this NFC card"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-semibold">
                      {card.isActive ? (
                        <span className="text-emerald-700 dark:text-emerald-400">Active</span>
                      ) : (
                        <span className="text-red-600 dark:text-red-400">Deactivated</span>
                      )}
                    </td>
                    <td className="py-3.5 px-5">
                      <div className="flex items-center justify-end gap-2">
                        {webNfcSupported && card.isActive && (
                          <button
                            type="button"
                            onClick={() => handleWriteWebNfc(card)}
                            disabled={writingCardId === card.id}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
                          >
                            {writingCardId === card.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Wifi className="w-3 h-3" />
                            )}
                            Write Tag
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleReplace(card)}
                          title="Replace with a new card token"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Replace
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleCardStatus(card)}
                          title={card.isActive ? 'Deactivate card' : 'Reactivate card'}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
                        >
                          <Power className="w-3 h-3" />
                          {card.isActive ? 'Disable' : 'Enable'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
