import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { ArrowLeft, Save, Upload, QrCode, Globe } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import {
  compressImageToDataUrl,
  generateSafeDocId,
  isValidEmailOptional,
  LIMITS,
  sanitizeHttpUrl,
  sanitizeString,
} from '../lib/validation';
import { WEBSITE_CATEGORIES, type WebsiteStatus } from '../types';
import { QrCodeImage } from './QrCodeImage';

export function AddWebsiteView() {
  const {
    firebaseUser,
    editingWebsite,
    setEditingWebsite,
    prefillWebsiteUrl,
    setPrefillWebsiteUrl,
    setActiveSection,
    logActivity,
    pushToast,
  } = useApp();

  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(WEBSITE_CATEGORIES[0]);
  const [status, setStatus] = useState<WebsiteStatus>('active');
  const [adminPanelUrl, setAdminPanelUrl] = useState('');
  const [googleAiStudioEmail, setGoogleAiStudioEmail] = useState('');
  const [chatgptEmail, setChatgptEmail] = useState('');
  const [netlifyEmail, setNetlifyEmail] = useState('');
  const [firebaseEmail, setFirebaseEmail] = useState('');
  const [githubEmail, setGithubEmail] = useState('');
  const [chatgptPrompt, setChatgptPrompt] = useState('');
  const [projectNotes, setProjectNotes] = useState('');

  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (editingWebsite) {
      setName(editingWebsite.name || '');
      setUrl(editingWebsite.url || '');
      setLogoUrl(editingWebsite.logoUrl || '');
      setDescription(editingWebsite.description || '');
      setCategory(editingWebsite.category || WEBSITE_CATEGORIES[0]);
      setStatus(editingWebsite.status || 'active');
      setAdminPanelUrl(editingWebsite.adminPanelUrl || '');
      setGoogleAiStudioEmail(editingWebsite.googleAiStudioEmail || '');
      setChatgptEmail(editingWebsite.chatgptEmail || '');
      setNetlifyEmail(editingWebsite.netlifyEmail || '');
      setFirebaseEmail(editingWebsite.firebaseEmail || '');
      setGithubEmail(editingWebsite.githubEmail || '');
      setChatgptPrompt(editingWebsite.chatgptPrompt || '');
      setProjectNotes(editingWebsite.projectNotes || '');
    } else {
      setName('');
      setUrl(prefillWebsiteUrl || '');
      setLogoUrl('');
      setDescription('');
      setCategory(WEBSITE_CATEGORIES[0]);
      setStatus('active');
      setAdminPanelUrl('');
      setGoogleAiStudioEmail('');
      setChatgptEmail('');
      setNetlifyEmail('');
      setFirebaseEmail('');
      setGithubEmail('');
      setChatgptPrompt('');
      setProjectNotes('');
    }
    setFormError(null);
  }, [editingWebsite, prefillWebsiteUrl]);

  const previewUrl = sanitizeHttpUrl(url);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploadingLogo(true);
    try {
      const storageRef = ref(
        storage,
        `users/${firebaseUser.uid}/logos/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      );
      await uploadBytes(storageRef, file);
      const downloadUrl = await getDownloadURL(storageRef);
      setLogoUrl(downloadUrl);
      pushToast('success', 'Logo Uploaded', 'Stored securely in Firebase Storage.');
    } catch {
      try {
        const compressed = await compressImageToDataUrl(file, 160);
        setLogoUrl(compressed);
        pushToast('success', 'Logo Ready', 'Optimized and attached to your website record.');
      } catch (err) {
        pushToast('error', 'Upload Failed', err instanceof Error ? err.message : 'Invalid image file.');
      }
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setFormError(null);

    const cleanName = sanitizeString(name, LIMITS.WEBSITE_NAME);
    const cleanUrl = sanitizeHttpUrl(url);
    const cleanAdminUrl = adminPanelUrl.trim() ? sanitizeHttpUrl(adminPanelUrl) : '';

    if (!cleanName) {
      setFormError('Website name is required.');
      return;
    }
    if (!cleanUrl) {
      setFormError('Please enter a valid http:// or https:// website URL.');
      return;
    }
    if (adminPanelUrl.trim() && !cleanAdminUrl) {
      setFormError('Admin panel URL must be a valid http:// or https:// URL.');
      return;
    }

    const emailsToCheck = [
      { label: 'Google AI Studio / Login Email', value: googleAiStudioEmail },
      { label: 'ChatGPT Gmail', value: chatgptEmail },
      { label: 'Netlify Gmail', value: netlifyEmail },
      { label: 'Firebase Gmail', value: firebaseEmail },
      { label: 'GitHub Gmail', value: githubEmail },
    ];
    for (const item of emailsToCheck) {
      if (!isValidEmailOptional(item.value)) {
        setFormError(`${item.label} must be a valid email address.`);
        return;
      }
    }

    setSaving(true);
    const uid = firebaseUser.uid;
    const isEdit = Boolean(editingWebsite);
    const docId = editingWebsite ? editingWebsite.id : generateSafeDocId('web');
    const path = `users/${uid}/websites/${docId}`;

    const commonPayload = {
      name: cleanName,
      url: cleanUrl,
      logoUrl: sanitizeString(logoUrl, LIMITS.PHOTO_URL),
      description: sanitizeString(description, LIMITS.DESCRIPTION),
      category: sanitizeString(category, LIMITS.CATEGORY),
      adminPanelUrl: cleanAdminUrl,
      googleAiStudioEmail: sanitizeString(googleAiStudioEmail, LIMITS.EMAIL),
      chatgptEmail: sanitizeString(chatgptEmail, LIMITS.EMAIL),
      netlifyEmail: sanitizeString(netlifyEmail, LIMITS.EMAIL),
      firebaseEmail: sanitizeString(firebaseEmail, LIMITS.EMAIL),
      githubEmail: sanitizeString(githubEmail, LIMITS.EMAIL),
      chatgptPrompt: sanitizeString(chatgptPrompt, LIMITS.WEBSITE_PROMPT),
      projectNotes: sanitizeString(projectNotes, LIMITS.NOTES),
      status,
      qrCodeValue: cleanUrl,
      updatedAt: serverTimestamp(),
    };

    try {
      if (isEdit) {
        await updateDoc(doc(db, path), commonPayload);
        pushToast('success', 'Website Updated', `${cleanName} changes saved.`);
      } else {
        await setDoc(doc(db, path), {
          ownerId: uid,
          ...commonPayload,
          createdAt: serverTimestamp(),
        });

        const qrId = generateSafeDocId('qr');
        await setDoc(doc(db, `users/${uid}/qrRecords/${qrId}`), {
          ownerId: uid,
          label: `${cleanName} — Website QR`,
          qrType: 'website',
          payload: cleanUrl,
          linkedEntityId: docId,
          createdAt: serverTimestamp(),
        });

        await logActivity('website_added', `Added website "${cleanName}" with auto-generated QR code`);
        pushToast('success', 'Website Saved', `${cleanName} ID Card and QR code are ready.`);
      }

      setEditingWebsite(null);
      setPrefillWebsiteUrl(null);
      setActiveSection('websites');
    } catch (error) {
      handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 focus:border-blue-500 focus:bg-white focus:outline-none text-sm text-slate-900';

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            setEditingWebsite(null);
            setPrefillWebsiteUrl(null);
            setActiveSection('websites');
          }}
          className="min-h-[42px] min-w-[42px] rounded-xl bg-white border border-slate-200 hover:border-blue-400 inline-flex items-center justify-center text-slate-700 shadow-sm"
          aria-label="Back to My Websites"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {editingWebsite ? `Edit ${editingWebsite.name}` : 'Add Website & Project'}
          </h2>
          <p className="text-xs text-slate-500">
            Save website URL, platform/category, login emails, notes, and auto-generate a large Website ID Card & QR code.
          </p>
        </div>
      </div>

      {formError && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700">
          {formError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 space-y-4">
            <h3 className="font-display font-bold text-base text-slate-900">Website Information</h3>

            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-600">Website Name *</span>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.WEBSITE_NAME}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Rikzen Commerce Portal"
                  className={inputClass}
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-600">Website URL *</span>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.URL}
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://yourproject.com"
                  className={`${inputClass} font-mono`}
                />
              </label>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-600">Category / Platform</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className={inputClass}
                >
                  {WEBSITE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-600">Project Status</span>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as WebsiteStatus)}
                  className={inputClass}
                >
                  <option value="active">Active</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="archived">Archived</option>
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-600">Admin Panel URL</span>
                <input
                  type="text"
                  maxLength={LIMITS.URL}
                  value={adminPanelUrl}
                  onChange={(e) => setAdminPanelUrl(e.target.value)}
                  placeholder="https://admin.yourproject.com"
                  className={`${inputClass} font-mono`}
                />
              </label>
            </div>

            <div className="grid sm:grid-cols-12 gap-4 items-end">
              <label className="sm:col-span-8 block space-y-1.5">
                <span className="text-xs font-semibold text-slate-600">
                  Website Logo URL (or upload)
                </span>
                <input
                  type="text"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://example.com/logo.png"
                  className={inputClass}
                />
              </label>

              <div className="sm:col-span-4">
                <label className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors">
                  <Upload className="w-4 h-4" />
                  <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    disabled={uploadingLogo}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-600">Website Description</span>
              <textarea
                rows={3}
                maxLength={LIMITS.DESCRIPTION}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief overview of what this website or project does..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:border-blue-500 focus:bg-white focus:outline-none text-sm text-slate-900"
              />
            </label>
          </section>

          <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 space-y-4">
            <h3 className="font-display font-bold text-base text-slate-900">
              Saved Login & Platform Account Emails
            </h3>
            <div className="grid sm:grid-cols-2 gap-4">
              {[
                { label: 'Google AI Studio / Primary Login Email', value: googleAiStudioEmail, setter: setGoogleAiStudioEmail },
                { label: 'ChatGPT Account Email', value: chatgptEmail, setter: setChatgptEmail },
                { label: 'Netlify Email', value: netlifyEmail, setter: setNetlifyEmail },
                { label: 'Firebase Email', value: firebaseEmail, setter: setFirebaseEmail },
                { label: 'GitHub Email', value: githubEmail, setter: setGithubEmail },
              ].map((field) => (
                <label key={field.label} className="block space-y-1.5">
                  <span className="text-xs font-semibold text-slate-600">{field.label}</span>
                  <input
                    type="email"
                    maxLength={LIMITS.EMAIL}
                    value={field.value}
                    onChange={(e) => field.setter(e.target.value)}
                    placeholder="account@gmail.com"
                    className={`${inputClass} font-mono`}
                  />
                </label>
              ))}
            </div>
          </section>

          <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 space-y-4">
            <h3 className="font-display font-bold text-base text-slate-900">
              Development Prompt & Important Notes
            </h3>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-600">
                ChatGPT / AI Studio Development Prompt
              </span>
              <textarea
                rows={4}
                maxLength={LIMITS.WEBSITE_PROMPT}
                value={chatgptPrompt}
                onChange={(e) => setChatgptPrompt(e.target.value)}
                placeholder="Paste the exact prompt used to generate or build this website..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:border-blue-500 focus:bg-white focus:outline-none text-xs font-mono text-slate-900"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-600">
                Important Notes & Deployment Details
              </span>
              <textarea
                rows={4}
                maxLength={LIMITS.NOTES}
                value={projectNotes}
                onChange={(e) => setProjectNotes(e.target.value)}
                placeholder="DNS records, hosting notes, renewal dates, platform credentials notes..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:border-blue-500 focus:bg-white focus:outline-none text-sm text-slate-900"
              />
            </label>
          </section>
        </div>

        {/* Right Live Large Website ID Card Preview */}
        <div className="lg:col-span-4 space-y-5">
          <div className="rounded-3xl bg-white border border-slate-200 shadow-lg shadow-slate-900/[0.04] overflow-hidden sticky top-20">
            <div className="h-1.5 bg-gradient-to-r from-blue-600 to-sky-400" />
            <div className="p-6 space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center overflow-hidden shrink-0">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt="Website logo preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Globe className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="font-display font-bold text-lg text-slate-900 truncate">
                    {name.trim() || 'Untitled Website'}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {category} · <span className="capitalize text-blue-600 font-semibold">{status}</span>
                  </p>
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col items-center gap-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-blue-600">
                  <QrCode className="w-4 h-4" />
                  <span>Live Print-Sharp Website QR</span>
                </div>
                {previewUrl ? (
                  <QrCodeImage value={previewUrl} size={200} alt="Live website QR preview" />
                ) : (
                  <div className="w-[200px] h-[200px] rounded-2xl border-2 border-dashed border-slate-300 bg-white flex items-center justify-center text-center p-4 text-xs text-slate-400">
                    Enter a valid Website URL to preview its large QR code
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[48px] px-5 py-3 rounded-2xl rsw-gradient-btn text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {saving
                  ? 'Saving Record...'
                  : editingWebsite
                    ? 'Save Website Changes'
                    : 'Save Website & Generate QR'}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
