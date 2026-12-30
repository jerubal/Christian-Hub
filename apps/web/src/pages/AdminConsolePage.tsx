import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ShieldAlert, ShieldCheck, Trash2, UploadCloud } from 'lucide-react';
import {
  formatPrice,
  validateMediaUploadMeta,
  type LicenseType,
} from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';
import {
  listLocalReports,
  saveLocalReports,
  type LocalReportRecord,
} from '../lib/community-store';
import { supabase } from '../lib/supabase';

type AdminTab = 'reports' | 'orders' | 'youtube' | 'catalog' | 'audit';

interface AdminOrderRow {
  id: string;
  total_cents: number;
  currency: string;
  status: string;
  created_at: string;
  book_title: string;
}

interface ChannelRow {
  id: string;
  youtube_channel_id: string;
  name: string;
  default_category: string;
  is_active: boolean;
  sync_error_count: number;
  last_synced_at: string | null;
}

interface AuditRow {
  id: number;
  action: string;
  target_type: string;
  target_id: string | null;
  created_at: string;
}

interface ReportContextMessage {
  message_id: string;
  author_display: string;
  is_anonymous: boolean;
  is_flagged: boolean;
  body: string;
  created_at: string;
}

interface CatalogDraftRow {
  id: string;
  kind: 'audio_track' | 'playlist' | 'reading_plan' | 'book';
  title: string;
  license_type: LicenseType;
  attribution: string;
  is_published: boolean;
}

interface SyncRunRow {
  id: string;
  channels_checked: number;
  videos_upserted: number;
  quota_used: number;
  quota_limit: number;
  error_message: string | null;
  ran_at: string;
}

interface YouTubeVideoAdminRow {
  id: string;
  title: string;
  category: string;
  hidden_by_admin: boolean;
  embed_error_count: number;
}

interface ActiveSanctionRow {
  id: string;
  type: 'mute' | 'ban';
  reason: string;
  expires_at: string | null;
  created_at: string;
}

export function AdminConsolePage() {
  const { role, authUser } = useAuth();
  const isAdmin = role === 'admin';

  const [tab, setTab] = useState<AdminTab>('reports');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Reports state (FR-ADM-04)
  const [reports, setReports] = useState<LocalReportRecord[]>([]);
  const [contextByReport, setContextByReport] = useState<Record<string, ReportContextMessage[]>>({});
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [muteDurationHours, setMuteDurationHours] = useState<number>(24);
  const [revealReason, setRevealReason] = useState('');
  const [revealedResult, setRevealedResult] = useState<string | null>(null);
  const [catalogRows, setCatalogRows] = useState<CatalogDraftRow[]>([]);
  const [catalogKind, setCatalogKind] = useState<CatalogDraftRow['kind']>('audio_track');

  // YouTube channels, quota telemetry & video moderation state (FR-ADM-01)
  const [channels, setChannels] = useState<ChannelRow[]>([]);
  const [syncRuns, setSyncRuns] = useState<SyncRunRow[]>([]);
  const [ytVideos, setYtVideos] = useState<YouTubeVideoAdminRow[]>([]);
  const [newChannelId, setNewChannelId] = useState('');
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelCat, setNewChannelCat] = useState('preaching');

  // Active Sanctions state (FR-ADM-04)
  const [activeSanctions, setActiveSanctions] = useState<ActiveSanctionRow[]>([]);

  // Catalog upload validation & real R2 quarantine upload state (FR-ADM-02, 03)
  const [mediaKind, setMediaKind] = useState<'audio' | 'pdf'>('pdf');
  const [mediaTitle, setMediaTitle] = useState('');
  const [mediaAuthor, setMediaAuthor] = useState('');
  const [mediaMime, setMediaMime] = useState('application/pdf');
  const [mediaSizeMb, setMediaSizeMb] = useState('4.5');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaSha256, setMediaSha256] = useState<string>('');
  const [licenseType, setLicenseType] = useState<LicenseType | ''>('');
  const [attribution, setAttribution] = useState('');
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);

  // Audit log & Orders state (FR-ADM-05, FR-LIB-05)
  const [auditLogs, setAuditLogs] = useState<AuditRow[]>([]);
  const [adminOrders, setAdminOrders] = useState<AdminOrderRow[]>([]);
  const [refundReason, setRefundReason] = useState('Customer requested refund');

  const loadReports = useCallback(async () => {
    if (supabase) {
      const { data, error: err } = await supabase
        .from('message_reports')
        .select('id, message_id, reason_code, notes, status, created_at')
        .order('created_at', { ascending: false })
        .limit(50);
      if (!err && data) {
        setReports(
          data.map((r) => ({
            id: String(r.id),
            message_id: String(r.message_id),
            room_id: '',
            body_preview: 'Flagged message (inspect via safe moderation context)',
            is_anonymous: true,
            reason_code: r.reason_code as LocalReportRecord['reason_code'],
            notes: String(r.notes ?? ''),
            status: r.status as LocalReportRecord['status'],
            created_at: String(r.created_at),
          }))
        );
        return;
      }
    }
    setReports(listLocalReports());
  }, []);

  const loadChannels = useCallback(async () => {
    if (!supabase || !isAdmin) return;
    const [chRes, runRes, vidRes] = await Promise.all([
      supabase
        .from('youtube_channels')
        .select('id, youtube_channel_id, name, default_category, is_active, sync_error_count, last_synced_at')
        .order('name', { ascending: true }),
      supabase
        .from('youtube_sync_runs')
        .select('id, channels_checked, videos_upserted, quota_used, quota_limit, error_message, ran_at')
        .order('ran_at', { ascending: false })
        .limit(10),
      supabase
        .from('youtube_videos')
        .select('id, title, category, hidden_by_admin, embed_error_count')
        .order('published_at', { ascending: false })
        .limit(30),
    ]);
    if (!chRes.error && chRes.data) setChannels(chRes.data as ChannelRow[]);
    if (!runRes.error && runRes.data) setSyncRuns(runRes.data as SyncRunRow[]);
    if (!vidRes.error && vidRes.data) setYtVideos(vidRes.data as YouTubeVideoAdminRow[]);
  }, [isAdmin]);

  const loadSanctions = useCallback(async () => {
    if (!supabase) return;
    const { data, error: err } = await supabase
      .from('user_sanctions')
      .select('id, type, reason, expires_at, created_at')
      .is('lifted_at', null)
      .order('created_at', { ascending: false })
      .limit(50);
    if (!err && data) setActiveSanctions(data as ActiveSanctionRow[]);
  }, []);

  const loadAudit = useCallback(async () => {
    if (!supabase || !isAdmin) return;
    const { data, error: err } = await supabase
      .from('admin_audit_logs')
      .select('id, action, target_type, target_id, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (!err && data) setAuditLogs(data as AuditRow[]);
  }, [isAdmin]);

  const loadOrders = useCallback(async () => {
    if (!supabase || !isAdmin) return;
    const { data, error: err } = await supabase
      .from('orders')
      .select('id, total_cents, currency, status, created_at, entitlements(books(title))')
      .order('created_at', { ascending: false })
      .limit(100);
    if (!err && data) {
      setAdminOrders(
        data.map((row) => {
          const ents = (row.entitlements ?? []) as Array<{
            books?: { title?: string } | Array<{ title?: string }> | null;
          }>;
          const bObj = Array.isArray(ents[0]?.books) ? ents[0]?.books[0] : ents[0]?.books;
          return {
            id: String(row.id),
            total_cents: Number(row.total_cents),
            currency: String(row.currency),
            status: String(row.status),
            created_at: String(row.created_at),
            book_title: bObj?.title ? String(bObj.title) : 'Bookstore Order',
          };
        })
      );
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadReports();
    void loadSanctions();
    if (isAdmin) {
      void loadChannels();
      void loadOrders();
      void loadAudit();
    }
  }, [isAdmin, loadReports, loadSanctions, loadChannels, loadOrders, loadAudit]);

  const resolveReport = async (reportId: string, status: 'resolved' | 'dismissed') => {
    setError(null);
    const noteText = (resolutionNotes[reportId] ?? '').trim();
    if (supabase && /^[0-9a-f-]{36}$/i.test(reportId)) {
      const { error: err } = await supabase
        .from('message_reports')
        .update({
          status,
          resolution_note: noteText || null,
          resolved_by: authUser?.id ?? null,
          resolved_at: new Date().toISOString(),
        })
        .eq('id', reportId);
      if (err) {
        setError(err.message);
        return;
      }
    } else {
      const updated = reports.map((r) => (r.id === reportId ? { ...r, status } : r));
      saveLocalReports(updated);
      setReports(updated);
    }
    setNotice(`Report marked ${status}${noteText ? ' with appeal/resolution note' : ''}.`);
    void loadReports();
  };

  const loadReportContext = async (reportId: string) => {
    setError(null);
    if (!supabase || !/^[0-9a-f-]{36}$/i.test(reportId)) {
      const rep = reports.find((r) => r.id === reportId);
      setContextByReport((prev) => ({
        ...prev,
        [reportId]: rep
          ? [
              {
                message_id: rep.message_id,
                author_display: rep.is_anonymous ? 'Anonymous' : 'Member (Preview)',
                is_anonymous: rep.is_anonymous,
                is_flagged: true,
                body: rep.body_preview,
                created_at: rep.created_at,
              },
            ]
          : [],
      }));
      return;
    }
    const { data, error: err } = await supabase.rpc('get_report_context', {
      p_report_id: reportId,
    });
    if (err) setError(err.message);
    else setContextByReport((prev) => ({ ...prev, [reportId]: (data ?? []) as ReportContextMessage[] }));
  };

  const issueOpaqueSanction = async (messageId: string, type: 'mute' | 'ban') => {
    setError(null);
    setNotice(null);
    if (!supabase || !/^[0-9a-f-]{36}$/i.test(messageId)) {
      setNotice(`Preview mode: would invoke opaque sanction_message_author RPC (${type}).`);
      return;
    }
    const expiresAt =
      type === 'mute' ? new Date(Date.now() + muteDurationHours * 3600_000).toISOString() : null;
    const { error: err } = await supabase.rpc('sanction_message_author', {
      p_message_id: messageId,
      p_type: type,
      p_reason: `Issued from report queue (${type})`,
      p_expires_at: expiresAt,
    });
    if (err) setError(err.message);
    else setNotice(`Opaque ${type} issued without revealing author identity.`);
  };

  const handleDeleteFlaggedMessage = async (messageId: string) => {
    setError(null);
    setNotice(null);
    if (!supabase || !/^[0-9a-f-]{36}$/i.test(messageId)) {
      setNotice('Preview mode: would invoke delete_chat_message RPC.');
      return;
    }
    const { error: err } = await supabase.rpc('delete_chat_message', { p_message_id: messageId });
    if (err) setError(err.message);
    else setNotice('Flagged message deleted cleanly via RPC.');
  };

  const handleRefundOrder = async (orderId: string) => {
    setError(null);
    setNotice(null);
    if (!supabase || !isAdmin) return;
    const { error: err } = await supabase.rpc('revoke_paid_order', {
      p_order_id: orderId,
      p_reason: refundReason.trim() || 'Admin refund',
    });
    if (err) setError(err.message);
    else {
      setNotice('Order refunded and entitlement revoked (audit logged).');
      void loadOrders();
      void loadAudit();
    }
  };

  const handleBreakGlassReveal = async (messageId: string) => {
    setError(null);
    setRevealedResult(null);
    if (!isAdmin) return;
    if (revealReason.trim().length < 10) {
      setError('Written justification (min 10 characters) is required for audited break-glass reveal.');
      return;
    }
    if (!supabase || !/^[0-9a-f-]{36}$/i.test(messageId)) {
      setRevealedResult('Preview mode: break-glass reveal RPC requires live Supabase connection.');
      return;
    }
    const { data, error: err } = await supabase.rpc('reveal_anonymous_author', {
      p_message_id: messageId,
      p_reason: revealReason.trim(),
    });
    if (err) setError(err.message);
    else {
      setRevealedResult(`Audited reveal recorded. Author UUID: ${String(data)}`);
      setRevealReason('');
      void loadAudit();
    }
  };

  const handleAddChannel = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!supabase || !isAdmin) {
      setNotice('Connect Supabase as an Admin to add whitelisted YouTube channels.');
      return;
    }
    const { error: err } = await supabase.from('youtube_channels').insert({
      youtube_channel_id: newChannelId.trim(),
      name: newChannelName.trim(),
      default_category: newChannelCat,
      is_active: true,
    });
    if (err) setError(err.message);
    else {
      setNewChannelId('');
      setNewChannelName('');
      setNotice('Channel added to whitelist for the next scheduled sync.');
      void loadChannels();
    }
  };

  const handleLiftSanction = async (sanctionId: string) => {
    setError(null);
    if (!supabase) return;
    const { error: err } = await supabase.rpc('lift_sanction', {
      p_sanction_id: sanctionId,
      p_reason: 'Lifted from moderation console',
    });
    if (err) setError(err.message);
    else {
      setNotice('Sanction lifted and logged to admin_audit_logs.');
      void loadSanctions();
      void loadAudit();
    }
  };

  const handleFileSelect = async (file: File | null) => {
    setMediaFile(file);
    setMediaSha256('');
    if (!file) return;
    setMediaMime(file.type || (mediaKind === 'pdf' ? 'application/pdf' : 'audio/mp4'));
    setMediaSizeMb((file.size / (1024 * 1024)).toFixed(2));
    if (!mediaTitle.trim()) {
      setMediaTitle(file.name.replace(/\.[^.]+$/, ''));
    }
    const buf = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buf);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    setMediaSha256(hex);
  };

  const handleUploadToQuarantine = async () => {
    setError(null);
    setNotice(null);
    if (!mediaFile) {
      setError('Select a PDF or audio file first.');
      return;
    }
    const check = validateMediaUploadMeta({
      kind: mediaKind,
      mimeType: mediaMime,
      sizeBytes: mediaFile.size,
      licenseType,
      attribution,
    });
    setUploadErrors(check.errors);
    if (!check.valid) return;

    const apiBase = (import.meta.env.VITE_COMMERCE_API_BASE_URL as string | undefined)?.replace(/\/$/, '');
    if (!apiBase || !supabase) {
      setNotice(
        `Checksum SHA-256 verified (${mediaSha256.slice(0, 12)}…). Configure VITE_COMMERCE_API_BASE_URL to upload to R2 quarantine/.`
      );
      return;
    }
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) return;

    const urlRes = await fetch(`${apiBase}/api/v1/admin/media/upload-url`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        kind: mediaKind,
        content_type: mediaMime,
        size_bytes: mediaFile.size,
      }),
    });
    if (!urlRes.ok) {
      setError(`Failed to request quarantine upload URL (${urlRes.status}).`);
      return;
    }
    const signed = (await urlRes.json()) as { url: string; object_key: string };
    const putRes = await fetch(signed.url, {
      method: 'PUT',
      headers: { 'Content-Type': mediaMime },
      body: mediaFile,
    });
    if (!putRes.ok) {
      setError(`R2 PUT upload failed (${putRes.status}).`);
      return;
    }
    setNotice(`Uploaded to R2 quarantine key: ${signed.object_key} (SHA-256: ${mediaSha256.slice(0, 16)}…).`);
  };

  const handleSaveCatalogEntry = async () => {
    if (!mediaTitle.trim() || !licenseType || attribution.trim().length < 3) {
      setError('Fill Title, Rights/License, and Attribution above before creating a catalog entry.');
      return;
    }
    setError(null);
    const cleanTitle = mediaTitle.trim();
    const objKey = `quarantine/${catalogKind}/${crypto.randomUUID()}`;

    if (supabase && isAdmin) {
      let insertErr: { message: string } | null = null;
      if (catalogKind === 'audio_track') {
        const res = await supabase.from('audio_tracks').insert({
          title: cleanTitle,
          speaker_or_artist: mediaAuthor.trim() || 'Guest Speaker',
          category: 'sermon',
          duration_sec: 1800,
          r2_object_key: objKey,
          mime_type: mediaMime,
          license_type: licenseType,
          attribution: attribution.trim(),
          is_published: false,
        });
        insertErr = res.error;
      } else if (catalogKind === 'playlist') {
        const res = await supabase.from('playlists').insert({
          is_curated: true,
          title: cleanTitle,
          description: attribution.trim(),
        });
        insertErr = res.error;
      } else if (catalogKind === 'reading_plan') {
        const res = await supabase.from('reading_plans').insert({
          title: cleanTitle,
          description: attribution.trim(),
          duration_days: 7,
          is_published: false,
        });
        insertErr = res.error;
      } else {
        const res = await supabase.from('books').insert({
          title: cleanTitle,
          author: mediaAuthor.trim() || 'Public Domain',
          category: 'Devotional',
          language: 'en',
          description: attribution.trim(),
          r2_object_key: objKey,
          page_count: 1,
          has_text_layer: true,
          is_free: true,
          price_cents: 0,
          currency: 'USD',
          license_type: licenseType,
          attribution: attribution.trim(),
          is_published: false,
        });
        insertErr = res.error;
      }
      if (insertErr) {
        setError(insertErr.message);
        return;
      }
      setNotice(`Saved draft ${catalogKind.replace('_', ' ')} "${cleanTitle}" to Supabase.`);
      return;
    }

    setCatalogRows((prev) => [
      {
        id: crypto.randomUUID(),
        kind: catalogKind,
        title: cleanTitle,
        license_type: licenseType,
        attribution: attribution.trim(),
        is_published: false,
      },
      ...prev,
    ]);
    setNotice(`Staged draft ${catalogKind.replace('_', ' ')} "${cleanTitle}" locally (preview mode).`);
  };

  const handleTriggerYouTubeSync = async () => {
    setError(null);
    setNotice(null);
    const apiBase = (import.meta.env.VITE_COMMERCE_API_BASE_URL as string | undefined)?.replace(/\/$/, '');
    if (!apiBase || !supabase) {
      setNotice('Configure VITE_COMMERCE_API_BASE_URL + GITHUB_SYNC_TOKEN to trigger manual sync.');
      return;
    }
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) return;
    const res = await fetch(`${apiBase}/api/v1/admin/youtube/trigger-sync`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
    if (!res.ok) setError(json.message ?? json.error ?? `Trigger failed (${res.status}).`);
    else setNotice('Manual YouTube sync workflow dispatched.');
  };

  const handleValidateUpload = (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const check = validateMediaUploadMeta({
      kind: mediaKind,
      mimeType: mediaMime,
      sizeBytes: Number(mediaSizeMb) * 1024 * 1024,
      licenseType,
      attribution,
    });
    setUploadErrors(check.errors);
    if (check.valid) {
      setNotice(
        `Ingestion check passed for "${mediaTitle || 'asset'}" — ready to upload to R2 quarantine/ prefix and scan before publish.`
      );
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Admin &amp; Moderation Console</h2>
          <p className="text-xs text-secondary">
            Active role: <strong className="uppercase text-accent">{role}</strong> · Anonymous
            identities hidden from regular Moderators (`OD-05`).
          </p>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Admin sections"
        className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-1"
      >
        {(
          [
            ['reports', 'Report Queue', true],
            ['orders', 'Orders & Refunds', isAdmin],
            ['youtube', 'YouTube Whitelist', isAdmin],
            ['catalog', 'Catalog & Rights', isAdmin],
            ['audit', 'Audit Logs', isAdmin],
          ] as const
        )
          .filter(([, , visible]) => visible)
          .map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                tab === id ? 'bg-accent text-white' : 'text-secondary hover:text-primary'
              }`}
            >
              {label}
            </button>
          ))}
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg bg-answered/10 px-3 py-2 text-xs text-answered">
          {notice}
        </p>
      )}

      {/* REPORT QUEUE (FR-ADM-04) */}
      {tab === 'reports' && (
        <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">
              <ShieldAlert className="h-4 w-4 text-warning" /> Flagged Messages ({reports.length})
            </h3>
            <label className="flex items-center gap-2 text-xs text-secondary">
              Mute duration:
              <select
                value={muteDurationHours}
                onChange={(e) => setMuteDurationHours(Number(e.target.value))}
                className="rounded border border-border bg-canvas px-2 py-1 text-xs"
              >
                <option value={1}>1 hour</option>
                <option value={24}>24 hours</option>
                <option value={168}>7 days</option>
              </select>
            </label>
          </div>

          {isAdmin && (
            <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 space-y-2 text-xs">
              <p className="font-semibold text-warning">Admin Break-Glass Justification (`OD-05`)</p>
              <input
                type="text"
                value={revealReason}
                onChange={(e) => setRevealReason(e.target.value)}
                placeholder="Written justification (min 10 chars, logged permanently to admin_audit_logs)"
                className="w-full rounded border border-border bg-surface px-3 py-1.5 text-xs"
              />
              {revealedResult && <p className="font-medium text-primary">{revealedResult}</p>}
            </div>
          )}

          {reports.length === 0 ? (
            <p className="py-6 text-center text-xs text-secondary">Queue is clear — no flagged messages.</p>
          ) : (
            <div className="space-y-2">
              {reports.map((rep) => (
                <article
                  key={rep.id}
                  className="space-y-2 rounded-lg border border-border bg-canvas p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold uppercase text-warning">{rep.reason_code}</span>
                    <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold">
                      {rep.status}
                    </span>
                  </div>
                  <p className="text-sm text-primary">{rep.body_preview}</p>
                  {rep.notes && <p className="text-secondary">Reporter note: {rep.notes}</p>}
                  <input
                    type="text"
                    value={resolutionNotes[rep.id] ?? ''}
                    onChange={(e) =>
                      setResolutionNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                    }
                    placeholder="Resolution / appeal note (optional)"
                    className="w-full rounded border border-border bg-surface px-2.5 py-1 text-xs"
                  />
                  {contextByReport[rep.id] && (
                    <div className="space-y-1 rounded border border-border bg-surface p-2">
                      <p className="text-[10px] font-semibold uppercase text-secondary">
                        Context (±3 messages, masked per OD-05)
                      </p>
                      {contextByReport[rep.id]!.map((ctx) => (
                        <p
                          key={ctx.message_id}
                          className={`rounded px-2 py-1 text-[11px] ${
                            ctx.is_flagged ? 'bg-danger/10 font-medium text-danger' : 'text-secondary'
                          }`}
                        >
                          <strong>{ctx.author_display}:</strong> {ctx.body}
                        </p>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => void loadReportContext(rep.id)}
                      className="rounded border border-accent/40 px-2.5 py-1 font-medium text-accent"
                    >
                      View ±3 Context
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteFlaggedMessage(rep.message_id)}
                      className="rounded border border-danger/40 px-2.5 py-1 font-medium text-danger"
                    >
                      Delete Message
                    </button>
                    <button
                      type="button"
                      onClick={() => void issueOpaqueSanction(rep.message_id, 'mute')}
                      className="rounded border border-warning/50 px-2.5 py-1 font-medium text-warning"
                    >
                      Mute Author ({muteDurationHours}h)
                    </button>
                    <button
                      type="button"
                      onClick={() => void issueOpaqueSanction(rep.message_id, 'ban')}
                      className="rounded border border-danger/50 px-2.5 py-1 font-medium text-danger"
                    >
                      Ban Author
                    </button>
                    <button
                      type="button"
                      onClick={() => void resolveReport(rep.id, 'resolved')}
                      className="rounded bg-answered/15 px-2.5 py-1 font-medium text-answered"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => void resolveReport(rep.id, 'dismissed')}
                      className="rounded border border-border px-2.5 py-1 font-medium text-secondary"
                    >
                      Dismiss
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => void handleBreakGlassReveal(rep.message_id)}
                        className="rounded bg-danger px-2.5 py-1 font-semibold text-white"
                      >
                        Break-Glass Reveal
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Active Sanctions & Lift (FR-ADM-04) */}
          <div className="space-y-2 border-t border-border pt-4">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-secondary">
              Active Sanctions ({activeSanctions.length})
            </h4>
            {activeSanctions.length === 0 ? (
              <p className="text-xs text-secondary">No active mutes or bans.</p>
            ) : (
              activeSanctions.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-canvas px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold uppercase text-danger">{s.type}</span> · {s.reason}
                    {s.expires_at && (
                      <span className="text-secondary">
                        {' '}
                        (until {new Date(s.expires_at).toLocaleString()})
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleLiftSanction(s.id)}
                    className="rounded border border-answered/50 px-2.5 py-1 font-semibold text-answered hover:bg-answered/10"
                  >
                    Lift Sanction
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* ORDERS & REFUNDS (FR-LIB-05) */}
      {tab === 'orders' && isAdmin && (
        <section className="space-y-3 rounded-xl border border-border bg-surface p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Bookstore Orders &amp; Refund Revocation</h3>
            <input
              type="text"
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Refund / revocation reason"
              className="w-64 rounded border border-border bg-canvas px-2.5 py-1 text-xs"
            />
          </div>
          {adminOrders.length === 0 ? (
            <p className="text-secondary">
              No bookstore orders loaded. Connect Supabase as an Admin to manage refunds and revocations.
            </p>
          ) : (
            <div className="space-y-2">
              {adminOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-canvas px-3 py-2"
                >
                  <div>
                    <p className="font-semibold text-primary">{ord.book_title}</p>
                    <p className="text-secondary">
                      <code>{ord.id.slice(0, 8)}</code> · {formatPrice(ord.total_cents, ord.currency)} ·{' '}
                      {ord.created_at.slice(0, 10)} · status: <strong>{ord.status}</strong>
                    </p>
                  </div>
                  {ord.status === 'paid' && (
                    <button
                      type="button"
                      onClick={() => void handleRefundOrder(ord.id)}
                      className="rounded border border-danger/50 px-2.5 py-1 font-semibold text-danger hover:bg-danger/10"
                    >
                      Refund &amp; Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* YOUTUBE WHITELIST (FR-ADM-01) */}
      {tab === 'youtube' && isAdmin && (
        <section className="space-y-4 rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold">YouTube Channel Whitelist &amp; Quota</h3>
              <p className="text-xs text-secondary">
                Free tier: 10,000 units/day (`search.list` forbidden per `ADR-0003`; 50 channels × 4
                syncs/day ≈ 240–600 units/day).
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleTriggerYouTubeSync()}
              className="rounded-lg border border-accent px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent/10"
            >
              Trigger Sync Now
            </button>
          </div>

          {syncRuns.length > 0 && (() => {
            const latest = syncRuns[0]!;
            const pct = Math.min(100, Math.round((latest.quota_used / 10000) * 100));
            return (
              <div className="space-y-1.5 rounded-lg border border-border bg-canvas p-3 text-xs">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-semibold">
                    Latest Sync: {latest.channels_checked} channels · {latest.videos_upserted} videos upserted
                  </span>
                  <span className="tabular-nums text-secondary">
                    Quota: {latest.quota_used} / 10,000 units ({pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                  <div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
                </div>
                {latest.error_message && <p className="text-danger">{latest.error_message}</p>}
              </div>
            );
          })()}
          <form onSubmit={handleAddChannel} className="grid gap-2 sm:grid-cols-4">
            <input
              type="text"
              required
              value={newChannelId}
              onChange={(e) => setNewChannelId(e.target.value)}
              placeholder="UC… channel ID"
              className="rounded-lg border border-border bg-canvas px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              value={newChannelName}
              onChange={(e) => setNewChannelName(e.target.value)}
              placeholder="Channel name"
              className="rounded-lg border border-border bg-canvas px-3 py-2 text-xs"
            />
            <select
              value={newChannelCat}
              onChange={(e) => setNewChannelCat(e.target.value)}
              className="rounded-lg border border-border bg-canvas px-3 py-2 text-xs"
            >
              <option value="preaching">Preaching</option>
              <option value="worship">Worship</option>
              <option value="daily_fresh">Daily Fresh</option>
            </select>
            <button type="submit" className="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white">
              Add Channel
            </button>
          </form>

          {channels.length === 0 ? (
            <p className="text-xs text-secondary">
              No channels loaded yet. Add channels above once Supabase is connected.
            </p>
          ) : (
            <div className="space-y-2">
              {channels.map((ch) => (
                <div
                  key={ch.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-canvas px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold">{ch.name}</p>
                    <p className="text-secondary">
                      {ch.youtube_channel_id} · {ch.default_category} · errors: {ch.sync_error_count}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${ch.name}`}
                    onClick={async () => {
                      if (!supabase) return;
                      await supabase.from('youtube_channels').delete().eq('id', ch.id);
                      void loadChannels();
                    }}
                    className="rounded p-1 text-danger hover:bg-danger/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {ytVideos.length > 0 && (
            <div className="space-y-2 border-t border-border pt-4">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-secondary">
                Synced Videos Moderation &amp; Category Override
              </h4>
              {ytVideos.map((v) => (
                <div
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-canvas px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className={`truncate font-semibold ${v.hidden_by_admin ? 'line-through text-secondary' : 'text-primary'}`}>
                      {v.title}
                    </p>
                    <p className="text-secondary">Embed errors: {v.embed_error_count}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Category for ${v.title}`}
                      value={v.category}
                      onChange={async (e) => {
                        if (!supabase) return;
                        const nextCat = e.target.value;
                        await supabase.from('youtube_videos').update({ category: nextCat }).eq('id', v.id);
                        setYtVideos((prev) => prev.map((row) => (row.id === v.id ? { ...row, category: nextCat } : row)));
                      }}
                      className="rounded border border-border bg-surface px-2 py-1 text-xs"
                    >
                      <option value="daily_fresh">daily_fresh</option>
                      <option value="preaching">preaching</option>
                      <option value="worship">worship</option>
                      <option value="short_clip">short_clip</option>
                    </select>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!supabase) return;
                        const nextHidden = !v.hidden_by_admin;
                        await supabase.from('youtube_videos').update({ hidden_by_admin: nextHidden }).eq('id', v.id);
                        setYtVideos((prev) => prev.map((row) => (row.id === v.id ? { ...row, hidden_by_admin: nextHidden } : row)));
                      }}
                      className={`rounded border px-2 py-1 font-semibold ${
                        v.hidden_by_admin ? 'border-answered/40 text-answered' : 'border-danger/40 text-danger'
                      }`}
                    >
                      {v.hidden_by_admin ? 'Unhide' : 'Hide'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* CATALOG & RIGHTS VALIDATION + CRUD (FR-ADM-02, 03) */}
      {tab === 'catalog' && isAdmin && (
        <div className="space-y-4">
        <form
          onSubmit={handleValidateUpload}
          className="space-y-3 rounded-xl border border-border bg-surface p-4"
        >
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <UploadCloud className="h-4 w-4 text-accent" /> Media Quarantine &amp; Rights Check
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs">
              <span className="text-secondary">Asset Type</span>
              <select
                value={mediaKind}
                onChange={(e) => {
                  const next = e.target.value as 'audio' | 'pdf';
                  setMediaKind(next);
                  setMediaMime(next === 'pdf' ? 'application/pdf' : 'audio/mp4');
                }}
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2"
              >
                <option value="pdf">PDF Book</option>
                <option value="audio">Hosted Audio</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-secondary">Title</span>
              <input
                type="text"
                value={mediaTitle}
                onChange={(e) => setMediaTitle(e.target.value)}
                placeholder="Book or sermon title"
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2"
              />
            </label>
            <label className="block space-y-1 text-xs sm:col-span-2">
              <span className="text-secondary">Select Asset File (computes SHA-256 client-side)</span>
              <input
                type="file"
                accept={mediaKind === 'pdf' ? 'application/pdf' : 'audio/*'}
                onChange={(e) => void handleFileSelect(e.target.files?.[0] ?? null)}
                className="w-full rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs"
              />
              {mediaSha256 && (
                <span className="block font-mono text-[10px] text-answered">
                  SHA-256: {mediaSha256}
                </span>
              )}
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-secondary">Speaker / Author</span>
              <input
                type="text"
                value={mediaAuthor}
                onChange={(e) => setMediaAuthor(e.target.value)}
                placeholder="Author or speaker name"
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-secondary">MIME Type</span>
              <input
                type="text"
                value={mediaMime}
                onChange={(e) => setMediaMime(e.target.value)}
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-secondary">Size (MiB, max 50)</span>
              <input
                type="number"
                step="0.1"
                value={mediaSizeMb}
                onChange={(e) => setMediaSizeMb(e.target.value)}
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-secondary">Rights / License Status (Required)</span>
              <select
                value={licenseType}
                onChange={(e) => setLicenseType(e.target.value as LicenseType | '')}
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2"
              >
                <option value="">Select license…</option>
                <option value="public_domain">Public Domain</option>
                <option value="creative_commons">Creative Commons</option>
                <option value="publisher_licensed">Publisher Licensed</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-secondary">Attribution / Permission Source (Required)</span>
              <input
                type="text"
                value={attribution}
                onChange={(e) => setAttribution(e.target.value)}
                placeholder="e.g. Public Domain — Project Gutenberg"
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2"
              />
            </label>
          </div>

          {uploadErrors.length > 0 && (
            <ul className="list-disc space-y-1 rounded-lg bg-danger/10 py-2 pl-6 pr-3 text-xs text-danger">
              {uploadErrors.map((msg) => (
                <li key={msg}>{msg}</li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="submit" className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white">
              Validate Ingestion Metadata
            </button>
            <button
              type="button"
              onClick={() => void handleUploadToQuarantine()}
              className="rounded-lg border border-accent px-4 py-2 text-xs font-semibold text-accent hover:bg-accent/10"
            >
              Upload to R2 Quarantine
            </button>
          </div>
        </form>

        <section className="space-y-3 rounded-xl border border-border bg-surface p-4 text-xs">
          <h3 className="text-sm font-semibold">Curated Catalog Entry CRUD (`FR-ADM-02`)</h3>
          <div className="flex flex-wrap gap-2">
            <select
              value={catalogKind}
              onChange={(e) => setCatalogKind(e.target.value as CatalogDraftRow['kind'])}
              className="rounded-lg border border-border bg-canvas px-3 py-1.5"
            >
              <option value="audio_track">Audio Track</option>
              <option value="playlist">Curated Playlist</option>
              <option value="reading_plan">Reading Plan</option>
              <option value="book">Library Book</option>
            </select>
            <button
              type="button"
              onClick={() => void handleSaveCatalogEntry()}
              className="rounded-lg border border-accent px-3 py-1.5 font-semibold text-accent"
            >
              + Create Catalog Draft
            </button>
          </div>
          {catalogRows.length === 0 ? (
            <p className="text-secondary">
              No staged catalog drafts in this session. Connect Supabase as Admin for live table writes.
            </p>
          ) : (
            <div className="space-y-2">
              {catalogRows.map((row) => (
                <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-canvas px-3 py-2">
                  <div>
                    <p className="font-semibold">{row.title}</p>
                    <p className="text-secondary">
                      {row.kind} · {row.license_type} · {row.attribution}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCatalogRows((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, is_published: !r.is_published } : r))
                        )
                      }
                      className={`rounded px-2 py-1 font-semibold ${
                        row.is_published ? 'bg-answered text-white' : 'border border-border'
                      }`}
                    >
                      {row.is_published ? 'Published' : 'Publish'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCatalogRows((prev) => prev.filter((r) => r.id !== row.id))}
                      className="text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
        </div>
      )}

      {/* AUDIT LOGS (FR-ADM-05) */}
      {tab === 'audit' && isAdmin && (
        <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <ShieldCheck className="h-4 w-4 text-answered" /> Append-Only Audit Log
          </h3>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-secondary">
              No audit events loaded yet. Actions written by triggers/RPCs appear immutably here.
            </p>
          ) : (
            <div className="space-y-1.5 text-xs">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-canvas px-3 py-2"
                >
                  <span>
                    <strong>{log.action}</strong> · {log.target_type} ({log.target_id ?? '—'})
                  </span>
                  <span className="text-secondary">{new Date(log.created_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
