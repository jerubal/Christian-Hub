import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Grid2X2,
  HardDrive,
  Heart,
  History,
  List,
  Pin,
  Plus,
  Trash2,
} from 'lucide-react';
import { formatBytes, type PlaylistRecord } from '@christian-hub/shared';
import { useAuth } from '../../../context/AuthContext';
import { useMediaFocus } from '../../../context/MediaFocusContext';
import { clearAllOfflineAudio, getOfflineAudioUsageBytes } from '../../../lib/offline-audio';
import { AddToPlaylistModal, ReportContentModal } from '../components/MediaModals';
import { MediaShell } from '../components/MediaShell';
import { MediaEmpty, MediaError, MediaSkeleton } from '../components/MediaStates';
import { TrackRow } from '../components/TrackRow';
import {
  clearListeningHistory,
  getListeningHistory,
  getMediaPrefs,
  restoreDeletedPlaylistLocal,
  saveMediaPrefs,
  savePersonalPlaylistTx,
} from '../data/media-repository';
import { useMediaWorkspace } from '../data/useMediaWorkspace';

type LibSection = 'playlists' | 'liked' | 'followed' | 'downloads' | 'history';

export function MediaLibraryPage() {
  const { authUser } = useAuth();
  const { playQueue } = useMediaFocus();
  const location = useLocation();
  const navigate = useNavigate();
  const ws = useMediaWorkspace();

  const [section, setSection] = useState<LibSection>('playlists');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [sortBy, setSortBy] = useState<'recent' | 'alpha'>('recent');
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [prefs, setPrefs] = useState(() => getMediaPrefs());
  const [history, setHistory] = useState(() => getListeningHistory());
  const [storage, setStorage] = useState<{ usedBytes: number; quotaBytes: number | null; trackCount: number }>({
    usedBytes: 0,
    quotaBytes: null,
    trackCount: 0,
  });

  useEffect(() => {
    void getOfflineAudioUsageBytes().then(setStorage);
  }, [ws.downloadedIds.length]);

  useEffect(() => {
    const state = location.state as { deletedPlaylist?: PlaylistRecord } | null;
    const deleted = state?.deletedPlaylist;
    if (!deleted) return;
    navigate(location.pathname, { replace: true, state: null });
    ws.showToast(`Deleted "${deleted.title}"`, () => {
      restoreDeletedPlaylistLocal(deleted);
      void savePersonalPlaylistTx(deleted, authUser?.id);
      void ws.reload();
    });
  }, [location.state, location.pathname, navigate, authUser?.id, ws.showToast, ws.reload]);

  const likedTracks = useMemo(
    () => ws.catalog.tracks.filter((t) => ws.likedIds.includes(t.id)),
    [ws.catalog.tracks, ws.likedIds]
  );

  const downloadedTracks = useMemo(
    () => ws.catalog.tracks.filter((t) => ws.downloadedIds.includes(t.id)),
    [ws.catalog.tracks, ws.downloadedIds]
  );

  const historyTracks = useMemo(() => {
    const map = new Map(ws.catalog.tracks.map((t) => [t.id, t]));
    return history
      .map((h) => ({ entry: h, track: map.get(h.track_id) }))
      .filter((x): x is { entry: typeof history[number]; track: NonNullable<typeof x.track> } => Boolean(x.track));
  }, [history, ws.catalog.tracks]);

  const allPlaylists = useMemo(() => {
    const savedCurated = ws.catalog.curatedPlaylists.filter((p) =>
      ws.savedPlaylistIds.includes(p.id)
    );
    const list = [...ws.personalPlaylists, ...savedCurated];
    return [...list].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      if (sortBy === 'alpha') return a.title.localeCompare(b.title);
      return Date.parse(b.updated_at) - Date.parse(a.updated_at);
    });
  }, [ws.personalPlaylists, ws.catalog.curatedPlaylists, ws.savedPlaylistIds, sortBy]);

  const updatePrefs = (patch: Partial<typeof prefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveMediaPrefs(next);
  };

  return (
    <MediaShell>
      {ws.loading && <MediaSkeleton />}
      {!ws.loading && ws.error && <MediaError message={ws.error} onRetry={() => void ws.reload()} />}

      {!ws.loading && !ws.error && (
        <div className="space-y-5">
          {/* Sub-section pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['playlists', `Playlists (${allPlaylists.length})`],
                  ['liked', `Liked (${likedTracks.length})`],
                  ['followed', `Following (${ws.followedCreatorIds.length + ws.savedSeriesIds.length})`],
                  ['downloads', `Downloads (${downloadedTracks.length})`],
                  ['history', 'History'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={section === id}
                  onClick={() => setSection(id)}
                  className={`min-h-[38px] rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                    section === id
                      ? 'border-accent bg-accent text-accent-ink'
                      : 'border-border bg-surface text-secondary hover:text-primary'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {section === 'playlists' && (
              <div className="flex items-center gap-1.5 text-xs">
                <select
                  aria-label="Sort playlists"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="rounded-full border border-border bg-surface px-3 py-1.5"
                >
                  <option value="recent">Recent</option>
                  <option value="alpha">A–Z</option>
                </select>
                <button
                  type="button"
                  aria-label={viewMode === 'list' ? 'Switch to grid view' : 'Switch to list view'}
                  onClick={() => setViewMode((v) => (v === 'list' ? 'grid' : 'list'))}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface"
                >
                  {viewMode === 'list' ? <Grid2X2 className="h-4 w-4" /> : <List className="h-4 w-4" />}
                </button>
              </div>
            )}
          </div>

          {/* Playlists Section (BUG-08 create/rename/describe + Undo delete + Pin) */}
          {section === 'playlists' && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newTitle.trim()) return;
                  void ws.handleCreatePlaylist(newTitle, newDesc);
                  setNewTitle('');
                  setNewDesc('');
                }}
                className="grid gap-2 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-[1fr,1fr,auto]"
              >
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="New playlist title…"
                  maxLength={120}
                  className="min-h-[42px] rounded-xl border border-border bg-canvas px-3 text-sm"
                />
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Short description (optional)"
                  className="min-h-[42px] rounded-xl border border-border bg-canvas px-3 text-sm"
                />
                <button
                  type="submit"
                  className="inline-flex min-h-[42px] items-center justify-center gap-1 rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink"
                >
                  <Plus className="h-4 w-4" /> Create
                </button>
              </form>

              {allPlaylists.length === 0 ? (
                <MediaEmpty
                  title="Your library is waiting"
                  description="Create your first personal playlist above or save a curated playlist from Listen Home."
                />
              ) : (
                <div className={viewMode === 'grid' ? 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3' : 'space-y-2.5'}>
                  {allPlaylists.map((pl) => (
                    <div
                      key={pl.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 hover:border-accent"
                    >
                      <Link
                        to={`/media/playlist/${encodeURIComponent(pl.id)}`}
                        className="min-w-0 flex-1 space-y-0.5"
                      >
                        <p className="flex items-center gap-1.5 truncate text-sm font-bold text-primary">
                          {pl.pinned && <Pin className="h-3 w-3 shrink-0 text-accent" />}
                          {pl.title}
                        </p>
                        <p className="truncate text-xs text-secondary">
                          {pl.track_ids.length} track(s) · {pl.is_curated ? 'Curated' : 'Personal'}
                        </p>
                      </Link>
                      {!pl.is_curated && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={pl.pinned ? `Unpin ${pl.title}` : `Pin ${pl.title}`}
                            onClick={() => void ws.handleSavePlaylist({ ...pl, pinned: !pl.pinned })}
                            className={`flex h-9 w-9 items-center justify-center rounded-full hover:bg-elevated ${
                              pl.pinned ? 'text-accent' : 'text-secondary'
                            }`}
                          >
                            <Pin className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${pl.title}`}
                            onClick={() => void ws.handleDeletePlaylistWithUndo(pl)}
                            className="flex h-9 w-9 items-center justify-center rounded-full text-danger hover:bg-danger/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Liked Tracks */}
          {section === 'liked' && (
            likedTracks.length === 0 ? (
              <MediaEmpty
                icon={<Heart className="h-8 w-8" />}
                title="No liked tracks yet"
                description="Tap the heart icon on any sermon or worship track to keep it here."
                action={
                  <Link to="/media" className="inline-flex min-h-[40px] items-center rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink">
                    Explore Audio
                  </Link>
                }
              />
            ) : (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => playQueue(likedTracks, 0, null, { contextLabel: 'Liked Tracks' })}
                  className="min-h-[42px] rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink"
                >
                  Play Liked ({likedTracks.length})
                </button>
                {likedTracks.map((tr, i) => (
                  <TrackRow
                    key={tr.id}
                    track={tr}
                    isLiked
                    isDownloaded={ws.downloadedIds.includes(tr.id)}
                    onPlay={() => playQueue(likedTracks, i, null, { contextLabel: 'Liked Tracks' })}
                    onToggleLike={() => void ws.handleToggleLike(tr)}
                    onAddToPlaylist={() => ws.setPlaylistTarget(tr)}
                    onToggleDownload={() => void ws.handleToggleDownload(tr)}
                    onShare={() => void ws.handleShareTrack(tr)}
                    onReport={() => ws.setReportTarget({ type: 'audio_track', id: tr.id, title: tr.title })}
                  />
                ))}
              </div>
            )
          )}

          {/* Followed Creators & Saved Series */}
          {section === 'followed' && (
            <div className="space-y-4">
              {ws.followedCreatorIds.length === 0 && ws.savedSeriesIds.length === 0 ? (
                <MediaEmpty
                  title="Nothing followed yet"
                  description="Follow speakers or save a sermon series to see them here."
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {ws.catalog.creators
                    .filter((c) => ws.followedCreatorIds.includes(c.id))
                    .map((c) => (
                      <Link
                        key={c.id}
                        to={`/media/creator/${encodeURIComponent(c.id)}`}
                        className="rounded-2xl border border-border bg-surface p-4 hover:border-accent"
                      >
                        <p className="text-xs font-semibold uppercase text-accent">Creator</p>
                        <p className="font-bold text-primary">{c.name}</p>
                        <p className="text-xs text-secondary">{c.ministry}</p>
                      </Link>
                    ))}
                  {ws.catalog.series
                    .filter((s) => ws.savedSeriesIds.includes(s.id))
                    .map((s) => (
                      <Link
                        key={s.id}
                        to={`/media/series/${encodeURIComponent(s.id)}`}
                        className="rounded-2xl border border-border bg-surface p-4 hover:border-accent"
                      >
                        <p className="text-xs font-semibold uppercase text-accent">Series</p>
                        <p className="font-bold text-primary">{s.title}</p>
                        <p className="text-xs text-secondary">{s.track_ids.length} parts</p>
                      </Link>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* Offline Downloads & Data Saver (MED-OFF-01..06) */}
          {section === 'downloads' && (
            <div className="space-y-4">
              <div className="space-y-3 rounded-2xl border border-border bg-surface p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-secondary">
                    <HardDrive className="h-4 w-4 text-accent" />
                    Storage used:{' '}
                    <strong className="text-primary">{formatBytes(storage.usedBytes)}</strong> (
                    {storage.trackCount} track{storage.trackCount === 1 ? '' : 's'})
                    {storage.quotaBytes ? ` of ${formatBytes(storage.quotaBytes)}` : ''}
                  </span>
                  {storage.trackCount > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        await clearAllOfflineAudio();
                        await ws.refreshLocalMeta();
                        ws.showToast('Cleared all offline audio downloads');
                      }}
                      className="font-semibold text-danger hover:underline"
                    >
                      Clear all downloads
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-4 pt-1">
                  <label className="flex items-center gap-2 text-primary">
                    <input
                      type="checkbox"
                      checked={prefs.dataSaver}
                      onChange={(e) => updatePrefs({ dataSaver: e.target.checked })}
                      className="accent-accent"
                    />
                    Data Saver mode
                  </label>
                  <label className="flex items-center gap-2 text-primary">
                    <input
                      type="checkbox"
                      checked={prefs.wifiOnly}
                      onChange={(e) => updatePrefs({ wifiOnly: e.target.checked })}
                      className="accent-accent"
                    />
                    Download on Wi-Fi only
                  </label>
                </div>
              </div>

              {downloadedTracks.length === 0 ? (
                <MediaEmpty
                  title="No offline downloads yet"
                  description="Download tracks or a whole series to listen without internet."
                />
              ) : (
                <div className="space-y-2">
                  {downloadedTracks.map((tr, i) => (
                    <TrackRow
                      key={tr.id}
                      track={tr}
                      isLiked={ws.likedIds.includes(tr.id)}
                      isDownloaded
                      onPlay={() => playQueue(downloadedTracks, i, null, { contextLabel: 'Downloads' })}
                      onToggleLike={() => void ws.handleToggleLike(tr)}
                      onAddToPlaylist={() => ws.setPlaylistTarget(tr)}
                      onToggleDownload={() => void ws.handleToggleDownload(tr)}
                      onShare={() => void ws.handleShareTrack(tr)}
                      onReport={() => ws.setReportTarget({ type: 'audio_track', id: tr.id, title: tr.title })}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Listening History & Private Session (MED-LIB-06) */}
          {section === 'history' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface p-4 text-xs">
                <label className="flex items-center gap-2 font-medium text-primary">
                  <input
                    type="checkbox"
                    checked={prefs.privateSession}
                    onChange={(e) => updatePrefs({ privateSession: e.target.checked })}
                    className="accent-accent"
                  />
                  Private session (pause listening history recording)
                </label>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await clearListeningHistory(authUser?.id);
                      setHistory([]);
                      ws.showToast('Listening history cleared');
                    }}
                    className="font-semibold text-danger hover:underline"
                  >
                    Clear history
                  </button>
                )}
              </div>

              {historyTracks.length === 0 ? (
                <MediaEmpty
                  icon={<History className="h-8 w-8" />}
                  title="No listening history yet"
                  description="Tracks you play appear privately here so you can find them again."
                />
              ) : (
                <div className="space-y-2">
                  {historyTracks.map(({ track, entry }) => (
                    <TrackRow
                      key={`${track.id}-${entry.played_at}`}
                      track={track}
                      isLiked={ws.likedIds.includes(track.id)}
                      isDownloaded={ws.downloadedIds.includes(track.id)}
                      onPlay={() => playQueue([track], 0)}
                      onToggleLike={() => void ws.handleToggleLike(track)}
                      onAddToPlaylist={() => ws.setPlaylistTarget(track)}
                      onToggleDownload={() => void ws.handleToggleDownload(track)}
                      onShare={() => void ws.handleShareTrack(track)}
                      onReport={() => ws.setReportTarget({ type: 'audio_track', id: track.id, title: track.title })}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {ws.toast && (
        <div
          role="status"
          className="fixed bottom-44 right-4 z-[60] flex items-center gap-3 rounded-full border border-border bg-elevated px-4 py-2.5 text-xs font-medium text-primary shadow-xl lg:bottom-28"
        >
          <span>{ws.toast.message}</span>
          {ws.toast.undo && (
            <button type="button" onClick={ws.toast.undo} className="font-bold text-accent underline">
              Undo
            </button>
          )}
        </div>
      )}

      {ws.playlistTarget && (
        <AddToPlaylistModal
          track={ws.playlistTarget}
          playlists={ws.personalPlaylists}
          onClose={() => ws.setPlaylistTarget(null)}
          onAdd={(pl) => void ws.handleAddTrackToPlaylist(pl, ws.playlistTarget!)}
          onCreateAndAdd={(title) => void ws.handleCreatePlaylist(title, '', ws.playlistTarget!)}
        />
      )}

      {ws.reportTarget && (
        <ReportContentModal
          title={ws.reportTarget.title}
          onClose={() => ws.setReportTarget(null)}
          onSubmit={(r, n) => void ws.handleSubmitReport(r, n)}
        />
      )}
    </MediaShell>
  );
}
