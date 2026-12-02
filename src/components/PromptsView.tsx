import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  Plus,
  Search,
  Star,
  Copy,
  Edit3,
  Trash2,
  X,
  Check,
  AlertTriangle,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatTimestamp, generateSafeDocId, LIMITS, sanitizeString } from '../lib/validation';
import { PROMPT_CATEGORIES, type AiPromptRecord, type PromptPlatform } from '../types';

export function PromptsView() {
  const { firebaseUser, prompts, pushToast } = useApp();

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [platformFilter, setPlatformFilter] = useState<'All' | PromptPlatform>('All');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState<AiPromptRecord | null>(null);
  const [title, setTitle] = useState('');
  const [projectName, setProjectName] = useState('');
  const [platform, setPlatform] = useState<PromptPlatform>('Google AI Studio');
  const [category, setCategory] = useState(PROMPT_CATEGORIES[0]);
  const [promptText, setPromptText] = useState('');
  const [isFavorite, setIsFavorite] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<AiPromptRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredPrompts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return prompts.filter((p) => {
      if (favoritesOnly && !p.isFavorite) return false;
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (platformFilter !== 'All' && p.platform !== platformFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.projectName.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.promptText.toLowerCase().includes(q)
      );
    });
  }, [prompts, searchTerm, categoryFilter, platformFilter, favoritesOnly]);

  const openNewModal = () => {
    setEditingPrompt(null);
    setTitle('');
    setProjectName('');
    setPlatform('Google AI Studio');
    setCategory(PROMPT_CATEGORIES[0]);
    setPromptText('');
    setIsFavorite(false);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (p: AiPromptRecord) => {
    setEditingPrompt(p);
    setTitle(p.title);
    setProjectName(p.projectName);
    setPlatform(p.platform);
    setCategory(p.category);
    setPromptText(p.promptText);
    setIsFavorite(p.isFavorite);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setFormError(null);

    const cleanTitle = sanitizeString(title, LIMITS.TITLE);
    const cleanProject = sanitizeString(projectName, LIMITS.PROJECT_NAME);
    const cleanPrompt = sanitizeString(promptText, LIMITS.PROMPT_TEXT);

    if (!cleanTitle || !cleanProject || !cleanPrompt) {
      setFormError('Prompt title, project name, and prompt text are all required.');
      return;
    }

    setSaving(true);
    const uid = firebaseUser.uid;
    const isEdit = Boolean(editingPrompt);
    const docId = editingPrompt ? editingPrompt.id : generateSafeDocId('prm');
    const path = `users/${uid}/prompts/${docId}`;

    try {
      if (isEdit) {
        await updateDoc(doc(db, path), {
          title: cleanTitle,
          projectName: cleanProject,
          platform,
          category: sanitizeString(category, LIMITS.CATEGORY),
          promptText: cleanPrompt,
          isFavorite,
          updatedAt: serverTimestamp(),
        });
        pushToast('success', 'Prompt Updated', `"${cleanTitle}" changes saved.`);
      } else {
        await setDoc(doc(db, path), {
          ownerId: uid,
          title: cleanTitle,
          projectName: cleanProject,
          platform,
          category: sanitizeString(category, LIMITS.CATEGORY),
          promptText: cleanPrompt,
          isFavorite,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pushToast('success', 'Prompt Saved', `"${cleanTitle}" added to your AI Prompt Manager.`);
      }
      setModalOpen(false);
    } catch (error) {
      handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFavorite = async (p: AiPromptRecord) => {
    if (!firebaseUser) return;
    const path = `users/${firebaseUser.uid}/prompts/${p.id}`;
    try {
      await updateDoc(doc(db, path), {
        isFavorite: !p.isFavorite,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const handleCopyPrompt = async (p: AiPromptRecord) => {
    try {
      await navigator.clipboard.writeText(p.promptText);
      setCopiedId(p.id);
      pushToast('success', 'Prompt Copied', `"${p.title}" copied to clipboard.`);
      window.setTimeout(() => setCopiedId((prev) => (prev === p.id ? null : prev)), 1800);
    } catch {
      pushToast('error', 'Copy Failed', 'Clipboard permission unavailable.');
    }
  };

  const handleDelete = async () => {
    if (!firebaseUser || !deleteTarget) return;
    setDeleting(true);
    const path = `users/${firebaseUser.uid}/prompts/${deleteTarget.id}`;
    try {
      await deleteDoc(doc(db, path));
      pushToast('success', 'Prompt Deleted', `"${deleteTarget.title}" removed.`);
      setDeleteTarget(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">AI Prompt Manager</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Save, search, favorite, and reuse your ChatGPT and Google AI Studio engineering prompts.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewModal}
          className="min-h-[44px] px-5 py-2.5 rounded-xl rsw-gradient-btn text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Prompt
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="rounded-2xl rsw-surface p-4 flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search prompt titles, project names, or prompt text..."
            className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-xl bg-slate-100/80 dark:bg-white/5 text-sm focus:outline-none focus:border-[#7C3AED] border border-transparent"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value as 'All' | PromptPlatform)}
            aria-label="Filter by AI platform"
            className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-100/80 dark:bg-[#1E1942] border border-slate-200/70 dark:border-white/10 text-xs font-medium focus:outline-none"
          >
            <option value="All">All Platforms</option>
            <option value="Google AI Studio">Google AI Studio</option>
            <option value="ChatGPT">ChatGPT</option>
            <option value="Both">Both</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-100/80 dark:bg-[#1E1942] border border-slate-200/70 dark:border-white/10 text-xs font-medium focus:outline-none"
          >
            <option value="All">All Categories</option>
            {PROMPT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setFavoritesOnly((f) => !f)}
            className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              favoritesOnly
                ? 'bg-[#EC4899] text-white'
                : 'bg-slate-100/80 dark:bg-white/5 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-current' : ''}`} />
            Favorites
          </button>
        </div>
      </div>

      {/* Prompt Cards */}
      {filteredPrompts.length === 0 ? (
        <div className="rounded-3xl rsw-surface p-12 text-center">
          <Sparkles className="w-10 h-10 text-[#EC4899] mx-auto mb-3 opacity-85" />
          <h3 className="font-display text-lg font-semibold">
            {prompts.length === 0 ? 'No saved prompts yet' : 'No matching prompts'}
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            Store your best ChatGPT and Google AI Studio prompts organized by project so you never lose a winning blueprint.
          </p>
          {prompts.length === 0 && (
            <button
              type="button"
              onClick={openNewModal}
              className="mt-5 px-5 py-2.5 rounded-xl rsw-gradient-btn text-white text-sm font-semibold"
            >
              Save First Prompt
            </button>
          )}
        </div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-5">
          {filteredPrompts.map((p) => (
            <article key={p.id} className="rounded-2xl rsw-surface p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-[#7C3AED] dark:text-[#06B6D4] font-medium truncate">
                      {p.projectName} · {p.platform} · {p.category}
                    </p>
                    <h3 className="font-display font-semibold text-base mt-0.5 truncate">
                      {p.title}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleToggleFavorite(p)}
                    aria-label={p.isFavorite ? 'Remove from favorites' : 'Mark as favorite'}
                    className={`p-2 rounded-xl transition-colors shrink-0 ${
                      p.isFavorite
                        ? 'text-[#EC4899] bg-[#EC4899]/12'
                        : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10'
                    }`}
                  >
                    <Star className={`w-4 h-4 ${p.isFavorite ? 'fill-current' : ''}`} />
                  </button>
                </div>

                <pre className="p-3.5 rounded-xl bg-slate-100/80 dark:bg-[#100D25] border border-slate-200/70 dark:border-white/8 text-xs font-mono whitespace-pre-wrap max-h-44 overflow-y-auto leading-relaxed">
                  {p.promptText}
                </pre>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-white/8">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Created {formatTimestamp(p.createdAt)}
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt(p)}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#7C3AED]/12 text-[#7C3AED] dark:text-[#C4B5FD] hover:bg-[#7C3AED]/20 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    {copiedId === p.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === p.id ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(p)}
                    aria-label="Edit prompt"
                    className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-white/6 hover:bg-slate-200/70 dark:hover:bg-white/12 inline-flex items-center justify-center"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(p)}
                    aria-label="Delete prompt"
                    className="min-h-[36px] min-w-[36px] rounded-xl bg-[#EC4899]/10 hover:bg-[#EC4899]/20 text-[#EC4899] inline-flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            className="max-w-2xl w-full rounded-3xl rsw-surface p-6 sm:p-7 shadow-2xl my-8 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-display text-lg font-bold">
                {editingPrompt ? 'Edit AI Prompt' : 'Save AI Prompt'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 rounded-xl bg-[#EC4899]/12 border border-[#EC4899]/30 px-3.5 py-2.5 text-xs text-[#EC4899]">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Prompt Title *
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.TITLE}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Firebase RBAC Architecture Prompt"
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100/80 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 text-sm focus:outline-none focus:border-[#7C3AED]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Project Name *
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.PROJECT_NAME}
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    placeholder="e.g. RIKZEN SAFE WORLD"
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100/80 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 text-sm focus:outline-none focus:border-[#7C3AED]"
                  />
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Platform
                  </span>
                  <select
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value as PromptPlatform)}
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100/80 dark:bg-[#1E1942] border border-slate-200/70 dark:border-white/10 text-sm focus:outline-none"
                  >
                    <option value="Google AI Studio">Google AI Studio</option>
                    <option value="ChatGPT">ChatGPT</option>
                    <option value="Both">Both</option>
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Category
                  </span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100/80 dark:bg-[#1E1942] border border-slate-200/70 dark:border-white/10 text-sm focus:outline-none"
                  >
                    {PROMPT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Complete Prompt *
                </span>
                <textarea
                  rows={8}
                  required
                  maxLength={LIMITS.PROMPT_TEXT}
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  placeholder="Write or paste the complete prompt here..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/80 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 text-xs font-mono focus:outline-none focus:border-[#7C3AED]"
                />
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFavorite}
                  onChange={(e) => setIsFavorite(e.target.checked)}
                  className="rounded accent-[#EC4899]"
                />
                Mark as Favorite Prompt
              </label>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-white/8 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl rsw-gradient-btn text-white text-sm font-semibold disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingPrompt ? 'Save Changes' : 'Save Prompt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="max-w-md w-full rounded-3xl rsw-surface p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-[#EC4899]/15 text-[#EC4899] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-bold">Delete Prompt?</h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Permanently delete <span className="font-semibold">{deleteTarget.title}</span>?
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-white/8 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="px-4 py-2 rounded-xl bg-[#EC4899] text-white text-sm font-semibold"
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
