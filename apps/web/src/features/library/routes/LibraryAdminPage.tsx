import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, Plus, ShieldCheck } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  MAX_BOOK_COVER_BYTES,
  MAX_BOOK_PDF_BYTES,
  formatBytes,
  validateBookForPublish,
  type BookAuditEntry,
  type BookCollection,
  type BookSummary,
} from '@christian-hub/shared';
import { useAuth } from '../../../context/AuthContext';
import { ReadingRoomShell } from '../components/ReadingRoomShell';
import {
  getCollections,
  getLibraryCatalog,
  listBookAuditLogs,
  reorderCollections,
  saveAdminBook,
  saveCollection,
} from '../data/library-repository';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/**
 * Library Administration (`/admin/library`) — SRS §3, §4.8, §5.3:
 * - Create, edit, publish, unpublish books (LIB-ADM-01)
 * - Require license type & attribution before publishing (LIB-ADM-02)
 * - Check PDF/cover MIME & size and extract real page count via pdf.js (LIB-ADM-03)
 * - Create & order curated shelves (LIB-ADM-04)
 * - Audit trail of who changed books/prices/publication state (LIB-ADM-05)
 * - Aggregate counts without exposing private reading history (LIB-ADM-06)
 */
export function LibraryAdminPage() {
  const { authUser } = useAuth();
  const actor = authUser?.email?.split('@')[0] ?? 'Admin';

  const [books, setBooks] = useState<BookSummary[]>([]);
  const [collections, setCollections] = useState<BookCollection[]>(() => getCollections(true));
  const [auditLogs, setAuditLogs] = useState<BookAuditEntry[]>(() => listBookAuditLogs());
  const [tab, setTab] = useState<'books' | 'shelves' | 'audit'>('books');

  // Book editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [category, setCategory] = useState('Classics');
  const [language, setLanguage] = useState('en');
  const [description, setDescription] = useState('');
  const [isFree, setIsFree] = useState(true);
  const [priceDollars, setPriceDollars] = useState('0');
  const [licenseType, setLicenseType] = useState<'public_domain' | 'creative_commons' | 'publisher_licensed'>('public_domain');
  const [attribution, setAttribution] = useState('');
  const [pageCount, setPageCount] = useState(1);
  const [fileSizeBytes, setFileSizeBytes] = useState<number | null>(null);
  const [publishNow, setPublishNow] = useState(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  // Curated shelf creator state
  const [shelfTitle, setShelfTitle] = useState('');
  const [shelfDesc, setShelfDesc] = useState('');

  const reload = useCallback(async () => {
    const res = await getLibraryCatalog({ includeUnpublished: true });
    setBooks(res.books);
    setCollections(getCollections(true));
    setAuditLogs(listBookAuditLogs());
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const handlePdfInspect = async (file: File | null) => {
    if (!file) return;
    setFormErrors([]);
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setFormErrors(['Selected file must be a PDF document.']);
      return;
    }
    if (file.size > MAX_BOOK_PDF_BYTES) {
      setFormErrors([`PDF exceeds maximum allowed size (${formatBytes(MAX_BOOK_PDF_BYTES)}).`]);
      return;
    }
    setFileSizeBytes(file.size);
    try {
      const data = await file.arrayBuffer();
      const doc = await pdfjsLib.getDocument({ data }).promise;
      setPageCount(doc.numPages);
      setNotice(`Validated PDF: ${doc.numPages} page(s), ${formatBytes(file.size)}.`);
    } catch {
      setFormErrors(['Could not read PDF page count. Ensure the file is a valid PDF.']);
    }
  };

  const handleCoverInspect = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormErrors(['Cover must be an image file (JPEG, PNG, or WebP).']);
      return;
    }
    if (file.size > MAX_BOOK_COVER_BYTES) {
      setFormErrors([`Cover exceeds maximum size (${formatBytes(MAX_BOOK_COVER_BYTES)}).`]);
      return;
    }
    setNotice(`Validated cover image (${formatBytes(file.size)}).`);
  };

  const handleSaveBook = (e: FormEvent) => {
    e.preventDefault();
    const priceCents = isFree ? 0 : Math.round((Number.parseFloat(priceDollars) || 0) * 100);
    if (publishNow) {
      const check = validateBookForPublish({
        title,
        author,
        category,
        license_type: licenseType,
        attribution,
        is_free: isFree,
        price_cents: priceCents,
      });
      if (!check.valid) {
        setFormErrors(check.errors);
        return;
      }
    } else if (!title.trim() || !author.trim()) {
      setFormErrors(['Title and author are required even for drafts.']);
      return;
    }
    setFormErrors([]);

    const book: BookSummary = {
      id: editingId ?? `book-${crypto.randomUUID().slice(0, 8)}`,
      title: title.trim(),
      author: author.trim(),
      category: category.trim(),
      language,
      description: description.trim(),
      page_count: Math.max(1, pageCount),
      has_text_layer: true,
      is_free: isFree,
      price_cents: priceCents,
      currency: 'USD',
      pdf_url: null,
      license_type: licenseType,
      attribution: attribution.trim(),
      file_size_bytes: fileSizeBytes,
      is_published: publishNow,
      cover_theme: 'midnight',
      publish_year: String(new Date().getFullYear()),
    };

    saveAdminBook(
      book,
      actor,
      editingId ? (publishNow ? 'published' : 'updated') : publishNow ? 'published' : 'created',
      publishNow ? 'Published book with recorded license attribution.' : 'Saved draft.'
    );
    setEditingId(null);
    setTitle('');
    setAuthor('');
    setDescription('');
    setAttribution('');
    setNotice(publishNow ? `"${book.title}" published.` : `"${book.title}" saved as draft.`);
    void reload();
  };

  const publishedCount = books.filter((b) => b.is_published !== false).length;
  const freeCount = books.filter((b) => b.is_free && b.is_published !== false).length;

  return (
    <ReadingRoomShell>
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link to="/library" className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-accent hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Library
          </Link>
          <h2 className="text-3xl font-bold tracking-tight text-primary">Library administration</h2>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-answered">
          <ShieldCheck className="h-4 w-4" /> Rights required before publishing
        </span>
      </div>

      {/* Aggregate Privacy-Safe Stats (LIB-ADM-06) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-[11px] text-secondary">Total titles</p>
          <p className="mt-1 text-2xl font-bold text-primary tabular-nums">{books.length}</p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-[11px] text-secondary">Published</p>
          <p className="mt-1 text-2xl font-bold text-answered tabular-nums">{publishedCount}</p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-[11px] text-secondary">Free library</p>
          <p className="mt-1 text-2xl font-bold text-accent tabular-nums">{freeCount}</p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-[11px] text-secondary">Curated shelves</p>
          <p className="mt-1 text-2xl font-bold text-primary tabular-nums">{collections.length}</p>
        </div>
      </div>

      <nav className="flex flex-wrap gap-2">
        {(
          [
            ['books', 'Books & Rights'],
            ['shelves', 'Curated Shelves'],
            ['audit', `Audit Log (${auditLogs.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-[42px] rounded-full border px-4 text-xs font-semibold ${
              tab === id ? 'border-accent bg-accent text-accent-ink' : 'border-border bg-surface text-secondary'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {notice && (
        <p role="status" className="rounded-2xl bg-answered/10 px-4 py-2.5 text-xs font-medium text-answered">
          {notice}
        </p>
      )}
      {formErrors.length > 0 && (
        <ul role="alert" className="list-disc space-y-1 rounded-2xl border border-danger/30 bg-danger/10 py-3 pl-8 pr-4 text-xs text-danger">
          {formErrors.map((err) => <li key={err}>{err}</li>)}
        </ul>
      )}

      {tab === 'books' && (
        <div className="space-y-6">
          <form onSubmit={handleSaveBook} className="space-y-4 rounded-3xl border border-border bg-surface p-5 text-xs">
            <h3 className="text-sm font-bold text-primary">
              {editingId ? 'Edit book' : 'Add new book'}
            </h3>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-semibold text-secondary">Title</span>
                <input value={title} onChange={(e) => setTitle(e.target.value)} className="min-h-[42px] w-full rounded-xl border border-border bg-canvas px-3 text-primary" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-secondary">Author</span>
                <input value={author} onChange={(e) => setAuthor(e.target.value)} className="min-h-[42px] w-full rounded-xl border border-border bg-canvas px-3 text-primary" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-secondary">Category</span>
                <input value={category} onChange={(e) => setCategory(e.target.value)} className="min-h-[42px] w-full rounded-xl border border-border bg-canvas px-3 text-primary" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-secondary">Language</span>
                <select value={language} onChange={(e) => setLanguage(e.target.value)} className="min-h-[42px] w-full rounded-xl border border-border bg-canvas px-3 text-primary">
                  <option value="en">English</option>
                  <option value="am">አማርኛ (Amharic)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-secondary">License type (required to publish)</span>
                <select value={licenseType} onChange={(e) => setLicenseType(e.target.value as typeof licenseType)} className="min-h-[42px] w-full rounded-xl border border-border bg-canvas px-3 text-primary">
                  <option value="public_domain">Public domain</option>
                  <option value="creative_commons">Creative Commons</option>
                  <option value="publisher_licensed">Publisher licensed</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-secondary">Attribution (required to publish)</span>
                <input value={attribution} onChange={(e) => setAttribution(e.target.value)} placeholder="e.g. Public Domain / Publisher name" className="min-h-[42px] w-full rounded-xl border border-border bg-canvas px-3 text-primary" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-secondary">Inspect PDF (checks type, size &amp; pages)</span>
                <input type="file" accept="application/pdf" onChange={(e) => void handlePdfInspect(e.target.files?.[0] ?? null)} className="block w-full text-secondary" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-secondary">Inspect cover image</span>
                <input type="file" accept="image/*" onChange={(e) => handleCoverInspect(e.target.files?.[0] ?? null)} className="block w-full text-secondary" />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-semibold text-secondary">Description</span>
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-primary" />
            </label>

            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-primary">
                <input type="checkbox" checked={isFree} onChange={(e) => setIsFree(e.target.checked)} className="accent-accent" />
                Free book
              </label>
              {!isFree && (
                <label className="flex items-center gap-2">
                  <span className="text-secondary">Price (USD)</span>
                  <input type="number" step="0.01" min="0" value={priceDollars} onChange={(e) => setPriceDollars(e.target.value)} className="w-24 rounded-xl border border-border bg-canvas px-2 py-1 text-primary" />
                </label>
              )}
              <label className="flex items-center gap-2 text-primary">
                <input type="checkbox" checked={publishNow} onChange={(e) => setPublishNow(e.target.checked)} className="accent-accent" />
                Publish immediately
              </label>
            </div>

            <button type="submit" className="min-h-[44px] rounded-full bg-accent px-6 text-xs font-semibold text-accent-ink">
              {publishNow ? 'Validate & Publish' : 'Save Draft'}
            </button>
          </form>

          <div className="space-y-2">
            {books.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-4 py-3 text-xs">
                <div>
                  <p className="font-bold text-primary">{b.title}</p>
                  <p className="text-secondary">
                    {b.author} · {b.is_published === false ? 'Draft' : 'Published'} · {(b.license_type ?? 'public_domain').replace(/_/g, ' ')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextPub = b.is_published === false;
                      if (nextPub) {
                        const check = validateBookForPublish(b);
                        if (!check.valid) {
                          setFormErrors(check.errors);
                          return;
                        }
                      }
                      saveAdminBook(
                        { ...b, is_published: nextPub },
                        actor,
                        nextPub ? 'published' : 'unpublished',
                        nextPub ? 'Published book.' : 'Unpublished book.'
                      );
                      void reload();
                    }}
                    className="min-h-[38px] rounded-full border border-border px-3.5 font-semibold text-primary hover:border-accent"
                  >
                    {b.is_published === false ? 'Publish' : 'Unpublish'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(b.id);
                      setTitle(b.title);
                      setAuthor(b.author);
                      setCategory(b.category);
                      setLanguage(b.language);
                      setDescription(b.description);
                      setIsFree(b.is_free);
                      setPriceDollars(String((b.price_cents / 100).toFixed(2)));
                      setLicenseType(b.license_type ?? 'public_domain');
                      setAttribution(b.attribution ?? '');
                      setPageCount(b.page_count);
                      setFileSizeBytes(b.file_size_bytes ?? null);
                      setPublishNow(b.is_published !== false);
                    }}
                    className="min-h-[38px] rounded-full border border-border px-3.5 font-semibold text-accent"
                  >
                    Edit
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'shelves' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!shelfTitle.trim()) return;
              saveCollection(
                {
                  id: `col-${crypto.randomUUID().slice(0, 8)}`,
                  slug: shelfTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                  title: shelfTitle.trim(),
                  description: shelfDesc.trim(),
                  display_order: collections.length + 1,
                  book_ids: books.slice(0, 3).map((b) => b.id),
                  is_published: true,
                },
                actor
              );
              setShelfTitle('');
              setShelfDesc('');
              setCollections(getCollections(true));
              setNotice('Created curated shelf.');
            }}
            className="grid gap-2 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-[1fr,1fr,auto]"
          >
            <input value={shelfTitle} onChange={(e) => setShelfTitle(e.target.value)} placeholder="New curated shelf title…" className="min-h-[42px] rounded-xl border border-border bg-canvas px-3 text-xs text-primary" />
            <input value={shelfDesc} onChange={(e) => setShelfDesc(e.target.value)} placeholder="Short description…" className="min-h-[42px] rounded-xl border border-border bg-canvas px-3 text-xs text-primary" />
            <button type="submit" className="inline-flex min-h-[42px] items-center justify-center gap-1 rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink">
              <Plus className="h-4 w-4" /> Add shelf
            </button>
          </form>

          <div className="space-y-2">
            {collections.map((col, idx) => (
              <div key={col.id} className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-4 py-3 text-xs">
                <div>
                  <p className="font-bold text-primary">
                    {idx + 1}. {col.title}
                  </p>
                  <p className="text-secondary">{col.book_ids.length} books</p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Move ${col.title} up`}
                    disabled={idx === 0}
                    onClick={() => setCollections(reorderCollections(col.id, 'up'))}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-border disabled:opacity-30"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${col.title} down`}
                    disabled={idx === collections.length - 1}
                    onClick={() => setCollections(reorderCollections(col.id, 'down'))}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-border disabled:opacity-30"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-2 rounded-3xl border border-border bg-surface p-5 text-xs">
          {auditLogs.length === 0 ? (
            <p className="text-secondary">No library edits logged yet on this device.</p>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-canvas px-3.5 py-2.5">
                <div>
                  <p className="font-semibold text-primary">
                    {log.book_title} · <span className="text-accent">{log.action}</span>
                  </p>
                  <p className="text-secondary">{log.summary}</p>
                </div>
                <span className="text-secondary tabular-nums">
                  {log.actor_display} · {log.created_at.slice(0, 16).replace('T', ' ')}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
    </ReadingRoomShell>
  );
}
