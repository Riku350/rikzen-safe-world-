import React, { useMemo, useState } from 'react';
import {
  Shield,
  Plus,
  Search,
  Lock,
  Eye,
  EyeOff,
  Copy,
  Edit3,
  Trash2,
  ExternalLink,
  X,
  KeyRound,
  AlertTriangle,
} from 'lucide-react';
import { motion } from 'motion/react';
import { deleteDoc, deleteField, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import { apiDecryptSecret, apiEncryptSecret } from '../lib/api';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  formatTimestamp,
  generateSafeDocId,
  isValidEmailOptional,
  LIMITS,
  sanitizeHttpUrl,
  sanitizeString,
} from '../lib/validation';
import { VAULT_CATEGORIES, type VaultCategory, type VaultRecord } from '../types';

export function SecureVaultView() {
  const { firebaseUser, vaultRecords, logActivity, pushToast } = useApp();

  const [selectedCategory, setSelectedCategory] = useState<'All' | VaultCategory>('All');
  const [searchTerm, setSearchTerm] = useState('');

  // Modal state for Add / Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<VaultRecord | null>(null);
  const [category, setCategory] = useState<VaultCategory>('Google AI Studio');
  const [title, setTitle] = useState('');
  const [accountEmail, setAccountEmail] = useState('');
  const [accountUrl, setAccountUrl] = useState('');
  const [username, setUsername] = useState('');
  const [projectNotes, setProjectNotes] = useState('');
  const [secretInput, setSecretInput] = useState('');
  const [clearExistingSecret, setClearExistingSecret] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Decrypted secret ephemeral state (held strictly in memory, auto-cleared in 20s)
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, string>>({});
  const [decryptingId, setDecryptingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VaultRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of VAULT_CATEGORIES) map[c] = 0;
    for (const r of vaultRecords) {
      map[r.category] = (map[r.category] || 0) + 1;
    }
    return map;
  }, [vaultRecords]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return vaultRecords.filter((rec) => {
      if (selectedCategory !== 'All' && rec.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        rec.title.toLowerCase().includes(q) ||
        rec.category.toLowerCase().includes(q) ||
        (rec.accountEmail || '').toLowerCase().includes(q) ||
        (rec.accountUrl || '').toLowerCase().includes(q) ||
        (rec.username || '').toLowerCase().includes(q) ||
        (rec.projectNotes || '').toLowerCase().includes(q)
      );
    });
  }, [vaultRecords, selectedCategory, searchTerm]);

  const openCreateModal = (initialCat?: VaultCategory) => {
    setEditingRecord(null);
    setCategory(initialCat || (selectedCategory !== 'All' ? selectedCategory : 'Google AI Studio'));
    setTitle('');
    setAccountEmail('');
    setAccountUrl('');
    setUsername('');
    setProjectNotes('');
    setSecretInput('');
    setClearExistingSecret(false);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (rec: VaultRecord) => {
    setEditingRecord(rec);
    setCategory(rec.category);
    setTitle(rec.title);
    setAccountEmail(rec.accountEmail || '');
    setAccountUrl(rec.accountUrl || '');
    setUsername(rec.username || '');
    setProjectNotes(rec.projectNotes || '');
    setSecretInput('');
    setClearExistingSecret(false);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setFormError(null);

    const cleanTitle = sanitizeString(title, LIMITS.TITLE);
    if (!cleanTitle) {
      setFormError('Record title is required.');
      return;
    }
    if (!isValidEmailOptional(accountEmail)) {
      setFormError('Please enter a valid account email address.');
      return;
    }
    const cleanUrl = accountUrl.trim() ? sanitizeHttpUrl(accountUrl) : '';
    if (accountUrl.trim() && !cleanUrl) {
      setFormError('Account URL must start with http:// or https://.');
      return;
    }

    setSaving(true);
    const uid = firebaseUser.uid;
    const isEdit = Boolean(editingRecord);
    const recordId = editingRecord ? editingRecord.id : generateSafeDocId('vlt');
    const path = `users/${uid}/vaultRecords/${recordId}`;

    try {
      let encryptedSecret = editingRecord?.encryptedSecret;
      let hasEncryptedSecret = Boolean(editingRecord?.hasEncryptedSecret);

      if (secretInput.trim().length > 0) {
        // Encrypt strictly on the backend using AES-256-GCM bound to uid:recordId
        encryptedSecret = await apiEncryptSecret(recordId, secretInput.trim());
        hasEncryptedSecret = true;
      } else if (clearExistingSecret) {
        encryptedSecret = undefined;
        hasEncryptedSecret = false;
      }

      const baseFields = {
        category,
        title: cleanTitle,
        accountEmail: sanitizeString(accountEmail, LIMITS.EMAIL),
        accountUrl: cleanUrl,
        username: sanitizeString(username, LIMITS.USERNAME),
        projectNotes: sanitizeString(projectNotes, LIMITS.VAULT_NOTES),
        hasEncryptedSecret,
        updatedAt: serverTimestamp(),
      };

      if (isEdit) {
        await updateDoc(doc(db, path), {
          ...baseFields,
          encryptedSecret: hasEncryptedSecret && encryptedSecret ? encryptedSecret : deleteField(),
        });
        pushToast('success', 'Vault Record Updated', `${cleanTitle} saved securely.`);
      } else {
        const createPayload: Record<string, unknown> = {
          ownerId: uid,
          ...baseFields,
          createdAt: serverTimestamp(),
        };
        if (hasEncryptedSecret && encryptedSecret) {
          createPayload.encryptedSecret = encryptedSecret;
        }
        await setDoc(doc(db, path), createPayload);
        await logActivity(
          'vault_access',
          `Created encrypted vault entry "${cleanTitle}" (${category})`
        );
        pushToast(
          'success',
          'Saved to Secure Vault',
          hasEncryptedSecret ? 'Secret encrypted with AES-256-GCM.' : `${cleanTitle} stored.`
        );
      }

      setSecretInput('');
      setModalOpen(false);
    } catch (error) {
      if (error instanceof Error && error.message.includes('Firestore')) {
        handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
      }
      setFormError(error instanceof Error ? error.message : 'Unable to save vault record.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleReveal = async (rec: VaultRecord) => {
    if (revealedSecrets[rec.id]) {
      setRevealedSecrets((prev) => {
        const next = { ...prev };
        delete next[rec.id];
        return next;
      });
      return;
    }

    if (!rec.hasEncryptedSecret || !rec.encryptedSecret) return;
    setDecryptingId(rec.id);
    try {
      const plaintext = await apiDecryptSecret(rec.id, rec.encryptedSecret);
      setRevealedSecrets((prev) => ({ ...prev, [rec.id]: plaintext }));
      await logActivity('vault_access', `Decrypted secret for "${rec.title}"`);

      // Automatically mask decrypted secret after 20 seconds
      window.setTimeout(() => {
        setRevealedSecrets((prev) => {
          const next = { ...prev };
          delete next[rec.id];
          return next;
        });
      }, 20_000);
    } catch (error) {
      pushToast(
        'error',
        'Decryption Blocked',
        error instanceof Error ? error.message : 'Could not decrypt secret.'
      );
    } finally {
      setDecryptingId(null);
    }
  };

  const handleCopy = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      pushToast('success', `${label} Copied`, 'Copied to clipboard.');
    } catch {
      pushToast('error', 'Clipboard Error', 'Unable to copy.');
    }
  };

  const handleDelete = async () => {
    if (!firebaseUser || !deleteTarget) return;
    setDeleting(true);
    const path = `users/${firebaseUser.uid}/vaultRecords/${deleteTarget.id}`;
    try {
      await deleteDoc(doc(db, path));
      pushToast('success', 'Vault Record Deleted', `${deleteTarget.title} removed.`);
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
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Secure Vault
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Store account credentials, API secrets, and recovery keys with AES-256-GCM server-side encryption.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal()}
          className="min-h-[44px] px-5 py-2.5 rounded-xl rsw-gradient-btn text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Vault Record
        </button>
      </div>

      {/* Category Filter Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedCategory('All')}
          className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all border ${
            selectedCategory === 'All'
              ? 'rsw-gradient-btn text-white border-transparent'
              : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300 hover:text-blue-600'
          }`}
        >
          All Categories ({vaultRecords.length})
        </button>
        {VAULT_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all border ${
              selectedCategory === cat
                ? 'rsw-gradient-btn text-white border-transparent'
                : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300 hover:text-blue-600'
            }`}
          >
            {cat} ({categoryCounts[cat] || 0})
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search vault titles, Gmail addresses, URLs, usernames, or notes..."
          className="w-full min-h-[46px] pl-11 pr-4 py-2.5 rounded-2xl bg-white border border-slate-200/90 shadow-xs text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition-all"
        />
      </div>

      {/* Vault Records Grid */}
      {filteredRecords.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-12 text-center">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 mx-auto mb-4 flex items-center justify-center">
            <Shield className="w-7 h-7" />
          </div>
          <h3 className="font-display text-lg font-bold text-slate-900">
            {selectedCategory === 'All'
              ? 'Your Secure Vault has no records yet'
              : `No records in ${selectedCategory}`}
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Store account emails, service URLs, API keys, credentials, or recovery notes protected by owner-only access and AES-256-GCM encryption.
          </p>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="mt-5 px-5 py-2.5 rounded-xl rsw-gradient-btn text-white text-sm font-semibold"
          >
            Add First Vault Record
          </button>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {filteredRecords.map((rec, idx) => {
            const revealed = revealedSecrets[rec.id];
            return (
              <motion.article
                key={rec.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: Math.min(idx * 0.03, 0.2) }}
                className="rounded-3xl bg-white border border-slate-200/90 shadow-sm hover:shadow-md hover:border-blue-200 transition-all p-5 sm:p-6 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-blue-600">
                        {rec.category} · Updated {formatTimestamp(rec.updatedAt)}
                      </p>
                      <h3 className="font-display font-bold text-lg text-slate-900 mt-0.5 truncate">
                        {rec.title}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(rec)}
                        aria-label="Edit vault record"
                        className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 hover:text-blue-600 transition-colors"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(rec)}
                        aria-label="Delete vault record"
                        className="p-2 rounded-xl hover:bg-rose-50 text-rose-500 hover:text-rose-600 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Structured Metadata */}
                  <div className="space-y-2 text-xs">
                    {rec.accountEmail && (
                      <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-100">
                        <span className="text-slate-500 shrink-0 font-medium">Email</span>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-slate-800 truncate">{rec.accountEmail}</span>
                          <button
                            type="button"
                            onClick={() => void handleCopy(rec.accountEmail!, 'Email')}
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-blue-600"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {rec.username && (
                      <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-100">
                        <span className="text-slate-500 shrink-0 font-medium">Username</span>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-slate-800 truncate">{rec.username}</span>
                          <button
                            type="button"
                            onClick={() => void handleCopy(rec.username!, 'Username')}
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-blue-600"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {rec.accountUrl && (
                      <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-100">
                        <span className="text-slate-500 shrink-0 font-medium">Account URL</span>
                        <a
                          href={rec.accountUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-blue-600 inline-flex items-center gap-1 truncate hover:underline"
                        >
                          <span className="truncate max-w-[210px]">{rec.accountUrl}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </div>
                    )}
                  </div>

                  {/* Encrypted Secret Box */}
                  {rec.hasEncryptedSecret && (
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-blue-600" />
                          AES-256-GCM Encrypted Secret
                        </span>
                        <div className="flex items-center gap-1.5">
                          {revealed && (
                            <button
                              type="button"
                              onClick={() => void handleCopy(revealed, 'Secret')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <Copy className="w-3 h-3" /> Copy
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={decryptingId === rec.id}
                            onClick={() => void handleToggleReveal(rec)}
                            className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            {decryptingId === rec.id ? (
                              'Decrypting...'
                            ) : revealed ? (
                              <>
                                <EyeOff className="w-3 h-3" /> Hide
                              </>
                            ) : (
                              <>
                                <Eye className="w-3 h-3" /> Reveal
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <p className="font-mono text-xs break-all select-all text-slate-900 bg-white border border-slate-200/70 rounded-xl px-3 py-2">
                        {revealed ? revealed : '••••••••••••••••••••••••••••••'}
                      </p>
                      {revealed && (
                        <p className="text-[10px] text-slate-500">
                          Auto-hides after 20 seconds for screen privacy.
                        </p>
                      )}
                    </div>
                  )}

                  {rec.projectNotes && (
                    <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed bg-slate-50 border border-slate-100 p-3.5 rounded-2xl">
                      {rec.projectNotes}
                    </p>
                  )}
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Vault Record Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            className="max-w-xl w-full rounded-3xl bg-white border border-slate-200 p-6 sm:p-7 shadow-2xl my-8 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {editingRecord ? 'Edit Vault Record' : 'New Encrypted Vault Record'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-600 font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-slate-700">
                    Category *
                  </span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as VaultCategory)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-sm focus:bg-white focus:outline-none focus:border-blue-500"
                  >
                    {VAULT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-slate-700">
                    Record Title *
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.TITLE}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Production Firebase Console"
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-sm focus:bg-white focus:outline-none focus:border-blue-500"
                  />
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-slate-700">
                    Account Email
                  </span>
                  <input
                    type="email"
                    maxLength={LIMITS.EMAIL}
                    value={accountEmail}
                    onChange={(e) => setAccountEmail(e.target.value)}
                    placeholder="dev@gmail.com"
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-sm font-mono focus:bg-white focus:outline-none focus:border-blue-500"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-slate-700">
                    Username / Handle
                  </span>
                  <input
                    type="text"
                    maxLength={LIMITS.USERNAME}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Optional handle or account ID"
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-sm font-mono focus:bg-white focus:outline-none focus:border-blue-500"
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-700">
                  Account URL
                </span>
                <input
                  type="text"
                  maxLength={LIMITS.URL}
                  value={accountUrl}
                  onChange={(e) => setAccountUrl(e.target.value)}
                  placeholder="https://console.firebase.google.com"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-sm font-mono focus:bg-white focus:outline-none focus:border-blue-500"
                />
              </label>

              <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200/80 space-y-2">
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-blue-700 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    Password / API Key / Private Secret (AES-256-GCM Encrypted)
                  </span>
                  <textarea
                    rows={2}
                    maxLength={8000}
                    value={secretInput}
                    onChange={(e) => setSecretInput(e.target.value)}
                    placeholder={
                      editingRecord?.hasEncryptedSecret
                        ? 'Leave blank to keep existing encrypted secret, or enter a new secret to re-encrypt...'
                        : 'Enter password, API secret, or recovery key (encrypted on backend before saving)...'
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-blue-200 text-slate-900 text-xs font-mono focus:outline-none focus:border-blue-500"
                  />
                </label>

                {editingRecord?.hasEncryptedSecret && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clearExistingSecret}
                      onChange={(e) => setClearExistingSecret(e.target.checked)}
                      className="rounded accent-rose-600"
                    />
                    Remove stored encrypted secret from this record
                  </label>
                )}
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-700">
                  Project Notes / Recovery Instructions
                </span>
                <textarea
                  rows={3}
                  maxLength={LIMITS.VAULT_NOTES}
                  value={projectNotes}
                  onChange={(e) => setProjectNotes(e.target.value)}
                  placeholder="Non-secret notes, environment labels, or backup checklist..."
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-sm focus:bg-white focus:outline-none focus:border-blue-500"
                />
              </label>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl rsw-gradient-btn text-white text-sm font-semibold disabled:opacity-60"
                >
                  {saving ? 'Encrypting & Saving...' : 'Save Securely'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="max-w-md w-full rounded-3xl bg-white border border-slate-200 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900">Delete Vault Record?</h3>
            </div>
            <p className="text-sm text-slate-600">
              Permanently remove <span className="font-semibold text-slate-900">{deleteTarget.title}</span> and its encrypted payload?
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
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
