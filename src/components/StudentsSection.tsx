import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  History,
  Loader2,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { StudentRecord } from '../types.ts';

interface StudentsSectionProps {
  students: StudentRecord[];
  loading: boolean;
  publicBaseUrl: string;
  onRefresh: () => Promise<void>;
  onOpenAssignCard: (student: StudentRecord) => void;
  onOpenHistory: (studentId: number) => void;
  onPreviewScan: (grNumber: string, cardToken?: string | null) => void;
}

export function StudentsSection({
  students,
  loading,
  publicBaseUrl,
  onRefresh,
  onOpenAssignCard,
  onOpenHistory,
  onPreviewScan,
}: StudentsSectionProps) {
  // Registration form: strictly ONLY 3 fields (Student Name, GR Number, Contact Number)
  const [regName, setRegName] = useState('');
  const [regGr, setRegGr] = useState('');
  const [regContact, setRegContact] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regSuccess, setRegSuccess] = useState<{
    student: StudentRecord;
    url: string;
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Edit modal
  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editGr, setEditGr] = useState('');
  const [editContact, setEditContact] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete confirmation modal
  const [deletingStudent, setDeletingStudent] = useState<StudentRecord | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [actionError, setActionError] = useState<string | null>(null);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (statusFilter === 'ACTIVE' && !s.isActive) return false;
      if (statusFilter === 'INACTIVE' && s.isActive) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.grNumber.toLowerCase().includes(q) ||
        s.contactNumber.toLowerCase().includes(q)
      );
    });
  }, [students, searchQuery, statusFilter]);

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setRegError(null);
    setRegSuccess(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ student: StudentRecord; personalUrlPath: string }>(
        '/api/students',
        {
          method: 'POST',
          body: JSON.stringify({
            name: regName,
            grNumber: regGr,
            contactNumber: regContact,
          }),
        },
      );
      setRegName('');
      setRegGr('');
      setRegContact('');
      setRegSuccess({
        student: res.student,
        url: `${publicBaseUrl}${res.personalUrlPath}`,
      });
      await onRefresh();
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Failed to register student.');
    } finally {
      setSubmitting(false);
    }
  }

  function openEditModal(student: StudentRecord) {
    setEditingStudent(student);
    setEditName(student.name);
    setEditGr(student.grNumber);
    setEditContact(student.contactNumber);
    setEditError(null);
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingStudent) return;
    setEditSaving(true);
    setEditError(null);
    try {
      await apiFetch(`/api/students/${editingStudent.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName,
          grNumber: editGr,
          contactNumber: editContact,
        }),
      });
      setEditingStudent(null);
      await onRefresh();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to update student.');
    } finally {
      setEditSaving(false);
    }
  }

  async function handleToggleActive(student: StudentRecord) {
    setActionError(null);
    try {
      await apiFetch(`/api/students/${student.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !student.isActive }),
      });
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update student status.');
    }
  }

  async function handleConfirmDelete() {
    if (!deletingStudent) return;
    setDeleteBusy(true);
    setActionError(null);
    try {
      await apiFetch(`/api/students/${deletingStudent.id}`, {
        method: 'DELETE',
      });
      setDeletingStudent(null);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete student.');
    } finally {
      setDeleteBusy(false);
    }
  }

  async function copyUrl(student: StudentRecord) {
    const tokenSuffix = student.activeCard?.cardToken
      ? `?t=${encodeURIComponent(student.activeCard.cardToken)}`
      : '';
    const fullUrl = `${publicBaseUrl}/attendance/${encodeURIComponent(student.grNumber)}${tokenSuffix}`;
    await navigator.clipboard.writeText(fullUrl);
    setCopiedId(student.id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  return (
    <div className="space-y-8">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight">
              Register New Student
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Creates a permanent student record and personal attendance webpage automatically.
            </p>
          </div>
        </div>

        {regError && (
          <div className="mb-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
            {regError}
          </div>
        )}

        {regSuccess && (
          <div className="mb-5 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <Check className="w-4 h-4" />
                Registered {regSuccess.student.name} (GR {regSuccess.student.grNumber})
              </div>
              <div className="text-xs text-emerald-700 dark:text-emerald-400 font-mono break-all">
                Personal Page: {regSuccess.url}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenAssignCard(regSuccess.student)}
              className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-600 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <CreditCard className="w-3.5 h-3.5" />
              Assign NFC Card Now
            </button>
          </div>
        )}

        <form onSubmit={handleRegister} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <div>
            <label
              htmlFor="reg-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Student Name *
            </label>
            <input
              id="reg-name"
              type="text"
              required
              value={regName}
              onChange={(e) => setRegName(e.target.value)}
              placeholder="Rahul Sharma"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
            />
          </div>

          <div>
            <label
              htmlFor="reg-gr"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              GR Number *
            </label>
            <input
              id="reg-gr"
              type="text"
              required
              value={regGr}
              onChange={(e) => setRegGr(e.target.value)}
              placeholder="1001"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
            />
          </div>

          <div>
            <label
              htmlFor="reg-contact"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Contact Number *
            </label>
            <input
              id="reg-contact"
              type="tel"
              required
              value={regContact}
              onChange={(e) => setRegContact(e.target.value)}
              placeholder="9876543210"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="h-11 px-5 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-emerald-500 disabled:opacity-60 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <UserPlus className="w-4 h-4" />
            )}
            Register Student
          </button>
        </form>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight">
              Registered Students ({filteredStudents.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Search by Student Name, GR Number, or Contact Number
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, GR, or phone..."
                className="w-full sm:w-64 h-10 pl-10 pr-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    statusFilter === tab
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab === 'ACTIVE' ? 'Active' : 'Inactive'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {actionError && (
          <div className="mx-5 mt-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {actionError}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/50">
                <th className="py-3 px-5">GR Number</th>
                <th className="py-3 px-4">Student Name</th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">Personal Webpage</th>
                <th className="py-3 px-4">NFC Card</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    Loading student records...
                  </td>
                </tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    No students match the current search or filter.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => (
                  <tr
                    key={student.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-5 font-mono font-semibold tabular-nums">
                      {student.grNumber}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                      {student.name}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {student.contactNumber}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate max-w-[180px]">
                          /attendance/{student.grNumber}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyUrl(student)}
                          title="Copy attendance URL"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          {copiedId === student.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewScan(student.grNumber, student.activeCard?.cardToken)
                          }
                          title="Test open student webpage"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      {student.activeCard ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                          {student.activeCard.chipType}
                          {student.activeCard.cardUid ? ` · ${student.activeCard.cardUid}` : ''}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenAssignCard(student)}
                          className="text-slate-700 dark:text-slate-200 underline underline-offset-4 hover:text-emerald-600 font-medium flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          Assign Card
                        </button>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-semibold">
                      {student.isActive ? (
                        <span className="text-emerald-700 dark:text-emerald-400">Active</span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">Inactive</span>
                      )}
                    </td>
                    <td className="py-3.5 px-5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenHistory(student.id)}
                          title="Attendance History"
                          className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <History className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(student)}
                          title="Edit student"
                          className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(student)}
                          title={student.isActive ? 'Deactivate student' : 'Activate student'}
                          className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          {student.isActive ? (
                            <UserX className="w-4 h-4" />
                          ) : (
                            <UserCheck className="w-4 h-4 text-emerald-600" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingStudent(student)}
                          title="Delete student"
                          className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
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

      {editingStudent && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold">Edit Student Record</h3>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Student Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  GR Number
                </label>
                <input
                  type="text"
                  required
                  value={editGr}
                  onChange={(e) => setEditGr(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Contact Number
                </label>
                <input
                  type="tel"
                  required
                  value={editContact}
                  onChange={(e) => setEditContact(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  {editSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletingStudent && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
            <h3 className="font-display text-lg font-bold text-red-700 dark:text-red-400">
              Delete Student Record?
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
              This permanently deletes <span className="font-semibold">{deletingStudent.name}</span>{' '}
              (GR <span className="font-mono">{deletingStudent.grNumber}</span>), their assigned NFC
              cards, and all attendance history.
            </p>
            <div className="flex items-center justify-end gap-2 mt-6">
              <button
                type="button"
                onClick={() => setDeletingStudent(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-500 flex items-center gap-1.5"
              >
                {deleteBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
