import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Download,
  HardDrive,
  Headphones,
  ListMusic,
  Play,
  Plus,
  Search,
  Trash2,
  Tv,
} from 'lucide-react';
import {
  YOUTUBE_FEEDS,
  formatBytes,
  formatTimestamp,
  formatViewCount,
  type AudioTrackSummary,
  type PlaylistRecord,
  type YouTubeFeedKey,
  type YouTubeVideoSummary,
} from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';
import { useMediaFocus } from '../context/MediaFocusContext';
import {
  deletePersonalPlaylist,
  loadAudioCatalog,
  loadPersonalPlaylists,
  loadYouTubeCatalog,
  savePersonalPlaylist,
} from '../lib/media-store';
import {
  cleanupRevokedOfflineAudio,
  clearAllOfflineAudio,
  downloadTrackOffline,
  getOfflineAudioUsageBytes,
  listOfflineAudioTrackIds,
  removeOfflineAudio,
} from '../lib/offline-audio';

type MediaTab = 'youtube' | 'audio';

const FEED_LABELS: Readonly<Record<YouTubeFeedKey, string>> = {
  daily_fresh: 'Daily Fresh',
  most_watched: 'Most Watched',
  worship: 'Worship Songs',
  short_clip: 'Short Clips',
};

export function MediaPage() {
  const { authUser } = useAuth();
  const params = useParams<{ id?: string }>();
  const { playHostedTrack, playQueue, enqueueTrack, focusState } = useMediaFocus();

  const [tab, setTab] = useState<MediaTab>(params.id ? 'audio' : 'youtube');
  const [feed, setFeed] = useState<YouTubeFeedKey>('daily_fresh');
  const [ytQuery, setYtQuery] = useState('');
  const [videos, setVideos] = useState<YouTubeVideoSummary[]>([]);
  const [ytIsSample, setYtIsSample] = useState(false);

  const [tracks, setTracks] = useState<AudioTrackSummary[]>([]);
  const [curatedPlaylists, setCuratedPlaylists] = useState<PlaylistRecord[]>([]);
  const [personalPlaylists, setPersonalPlaylists] = useState<PlaylistRecord[]>([]);
  const [audioIsSample, setAudioIsSample] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [offlineIds, setOfflineIds] = useState<string[]>([]);
  const [storageUsage, setStorageUsage] = useState<{ usedBytes: number; quotaBytes: number | null; trackCount: number }>({
    usedBytes: 0,
    quotaBytes: null,
    trackCount: 0,
  });
  const [audioNotice, setAudioNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshOfflineMeta = useCallback(async () => {
    const [ids, usage] = await Promise.all([
      listOfflineAudioTrackIds(),
      getOfflineAudioUsageBytes(),
    ]);
    setOfflineIds(ids);
    setStorageUsage(usage);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [ytRes, audRes, myPls] = await Promise.all([
      loadYouTubeCatalog(),
      loadAudioCatalog(),
      loadPersonalPlaylists(authUser?.id),
    ]);
    setVideos(ytRes.videos);
    setYtIsSample(ytRes.isSampleData);
    setTracks(audRes.tracks);
    setCuratedPlaylists(audRes.curated);
    setAudioIsSample(audRes.isSampleData);
    setPersonalPlaylists(myPls);
    if (!audRes.isSampleData && navigator.onLine) {
      await cleanupRevokedOfflineAudio(audRes.tracks.map((t) => t.id));
    }
    setLoading(false);
  }, [authUser?.id]);

  useEffect(() => {
    void loadAll();
    void refreshOfflineMeta();
  }, [loadAll, refreshOfflineMeta]);

  // Honor /audio/:id deep links
  useEffect(() => {
    if (!params.id || tracks.length === 0) return;
    const match = tracks.find((t) => t.id === params.id);
    if (match) {
      setTab('audio');
      playHostedTrack(match);
    }
  }, [params.id, tracks, playHostedTrack]);

  const filteredVideos = useMemo(() => {
    const q = ytQuery.trim().toLowerCase();
    let list = videos.filter((v) => {
      if (q && !`${v.title} ${v.channel_name}`.toLowerCase().includes(q)) return false;
      if (feed === 'worship') return v.category === 'worship';
      if (feed === 'short_clip') return v.category === 'short_clip' || (v.duration_sec > 0 && v.duration_sec <= 90);
      return true;
    });
    if (feed === 'most_watched') {
      list = [...list].sort((a, b) => b.view_count - a.view_count);
    } else {
      list = [...list].sort(
        (a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime()
      );
    }
    return list;
  }, [videos, feed, ytQuery]);

  const trackById = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const activePlaylist = personalPlaylists.find((p) => p.id === selectedPlaylistId) ?? null;

  const handleCreatePlaylist = async () => {
    const title = newPlaylistName.trim();
    if (!title) return;
    const created = await savePersonalPlaylist(
      {
        id: crypto.randomUUID(),
        title,
        description: '',
        is_curated: false,
        track_ids: [],
        updated_at: new Date().toISOString(),
      },
      authUser?.id
    );
    setNewPlaylistName('');
    setPersonalPlaylists((prev) => [created, ...prev]);
    setSelectedPlaylistId(created.id);
  };

  const handleUpdatePlaylist = async (pl: PlaylistRecord) => {
    const saved = await savePersonalPlaylist(pl, authUser?.id);
    setPersonalPlaylists((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
  };

  const handleDeletePlaylist = async (id: string) => {
    await deletePersonalPlaylist(id, authUser?.id);
    setPersonalPlaylists((prev) => prev.filter((item) => item.id !== id));
    if (selectedPlaylistId === id) setSelectedPlaylistId(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Media Hub</h2>
          <p className="text-xs text-secondary">
            Audio-focus state: <span className="font-semibold text-accent">{focusState}</span>
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Media sections"
          className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'youtube'}
            onClick={() => setTab('youtube')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${
              tab === 'youtube' ? 'bg-accent text-white' : 'text-secondary hover:text-primary'
            }`}
          >
            <Tv className="h-3.5 w-3.5" /> Preaching &amp; Worship
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'audio'}
            onClick={() => setTab('audio')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${
              tab === 'audio' ? 'bg-accent text-white' : 'text-secondary hover:text-primary'
            }`}
          >
            <Headphones className="h-3.5 w-3.5" /> Audio &amp; Playlists
          </button>
        </div>
      </div>

      {loading && (
        <div className="space-y-3 rounded-xl border border-border bg-surface p-5">
          <div className="h-4 w-48 animate-pulse rounded bg-canvas" />
          <div className="h-24 w-full animate-pulse rounded bg-canvas" />
        </div>
      )}

      {/* YOUTUBE FEEDS TAB */}
      {!loading && tab === 'youtube' && (
        <div className="space-y-4">
          {ytIsSample && (
            <div role="status" className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
              Showing sample embed metadata until the scheduled YouTube sync worker populates
              Supabase (`youtube_videos`).
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {YOUTUBE_FEEDS.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={feed === key}
                onClick={() => setFeed(key)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                  feed === key
                    ? 'border-accent bg-accent text-white'
                    : 'border-border bg-surface text-secondary hover:text-primary'
                }`}
              >
                {FEED_LABELS[key]}
              </button>
            ))}
          </div>

          <label className="relative block max-w-md">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-secondary" />
            <input
              type="search"
              value={ytQuery}
              onChange={(e) => setYtQuery(e.target.value)}
              placeholder="Filter cached videos by title or channel…"
              className="w-full rounded-lg border border-border bg-surface py-2 pl-9 pr-3 text-sm text-primary"
            />
          </label>

          {filteredVideos.length === 0 ? (
            <p className="rounded-xl border border-border bg-surface p-5 text-sm text-secondary">
              No videos match this feed filter.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredVideos.map((video) => (
                <Link
                  key={video.id}
                  to={`/video/${encodeURIComponent(video.id)}`}
                  className="group flex flex-col overflow-hidden rounded-xl border border-border bg-surface transition-colors hover:border-accent"
                >
                  <div className="relative flex aspect-video items-center justify-center bg-canvas text-accent">
                    {video.thumbnail_url ? (
                      <img
                        src={video.thumbnail_url}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Play className="h-10 w-10 opacity-70 group-hover:scale-110 transition-transform" />
                    )}
                    <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                      {formatTimestamp(video.duration_sec)}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col gap-1 p-3">
                    <h3 className="line-clamp-2 text-sm font-semibold">{video.title}</h3>
                    <p className="text-xs text-secondary">{video.channel_name}</p>
                    <p className="mt-auto pt-1 text-[11px] text-secondary">
                      {formatViewCount(video.view_count)} views ·{' '}
                      {FEED_LABELS[video.category === 'preaching' ? 'daily_fresh' : video.category]}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {/* HOSTED AUDIO & PLAYLISTS TAB */}
      {!loading && tab === 'audio' && (
        <div className="space-y-6">
          {audioIsSample && (
            <div role="status" className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
              Showing demo audio tracks (simulated playback clock) until hosted Cloudflare R2
              tracks are published in Supabase (`audio_tracks`).
            </div>
          )}

          {/* Offline Audio Storage Meter (FR-AUD-06) */}
          <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-xs">
            <span className="flex items-center gap-1.5 text-secondary">
              <HardDrive className="h-4 w-4 text-accent" />
              Offline Audio: <strong className="text-primary">{storageUsage.trackCount} track(s)</strong>{' '}
              · {formatBytes(storageUsage.usedBytes)}
              {storageUsage.quotaBytes ? ` / ${formatBytes(storageUsage.quotaBytes)} device quota` : ''}
            </span>
            {storageUsage.trackCount > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await clearAllOfflineAudio();
                  await refreshOfflineMeta();
                  setAudioNotice('Cleared all offline audio downloads.');
                }}
                className="text-danger underline"
              >
                Clear All
              </button>
            )}
          </section>

          {audioNotice && (
            <p role="status" className="rounded-lg bg-accent/10 px-3 py-2 text-xs text-accent">
              {audioNotice}
            </p>
          )}

          {/* Hosted Tracks */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Hosted Sermons &amp; Worship</h3>
              <button
                type="button"
                onClick={() => playQueue(tracks, 0)}
                className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white"
              >
                Play All
              </button>
            </div>
            <div className="space-y-2">
              {tracks.map((track, idx) => (
                <div
                  key={track.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-accent/10 text-accent">
                      {track.artwork_url ? (
                        <img
                          src={track.artwork_url}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Headphones className="h-5 w-5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{track.title}</p>
                      <p className="truncate text-xs text-secondary">
                        {track.speaker_or_artist} · {formatTimestamp(track.duration_sec)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => playQueue(tracks, idx)}
                      className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Play className="h-3.5 w-3.5" /> Play
                    </button>
                    <button
                      type="button"
                      onClick={() => enqueueTrack(track)}
                      aria-label={`Queue ${track.title}`}
                      className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-canvas"
                    >
                      + Queue
                    </button>
                    {offlineIds.includes(track.id) ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await removeOfflineAudio(track.id);
                          await refreshOfflineMeta();
                          setAudioNotice(`Removed offline copy of "${track.title}".`);
                        }}
                        className="rounded-lg border border-answered/40 px-2.5 py-1.5 text-xs font-medium text-answered"
                      >
                        Saved Offline
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Download ${track.title} offline`}
                        onClick={async () => {
                          const res = await downloadTrackOffline(track);
                          if (!res.ok) setAudioNotice(res.error ?? 'Download unavailable.');
                          else {
                            await refreshOfflineMeta();
                            setAudioNotice(`Downloaded "${track.title}" for offline playback.`);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-canvas"
                      >
                        <Download className="h-3.5 w-3.5" /> Offline
                      </button>
                    )}
                    {activePlaylist && (
                      <button
                        type="button"
                        onClick={() => {
                          if (activePlaylist.track_ids.includes(track.id)) return;
                          void handleUpdatePlaylist({
                            ...activePlaylist,
                            track_ids: [...activePlaylist.track_ids, track.id],
                          });
                        }}
                        className="rounded-lg border border-accent/40 px-2.5 py-1.5 text-xs font-medium text-accent hover:bg-accent/10"
                      >
                        + {activePlaylist.title}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Curated Playlists */}
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-base font-semibold">
              <ListMusic className="h-4 w-4 text-accent" /> Curated Playlists
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {curatedPlaylists.map((pl) => {
                const resolved = pl.track_ids
                  .map((id) => trackById.get(id))
                  .filter((t): t is AudioTrackSummary => Boolean(t));
                return (
                  <div key={pl.id} className="rounded-xl border border-border bg-surface p-4 space-y-2">
                    <h4 className="text-sm font-semibold">{pl.title}</h4>
                    <p className="text-xs text-secondary">{pl.description}</p>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-secondary">{resolved.length} tracks</span>
                      <button
                        type="button"
                        disabled={resolved.length === 0}
                        onClick={() => playQueue(resolved, 0)}
                        className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        Play Playlist
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Personal Playlists CRUD (FR-AUD-05) */}
          <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <h3 className="text-base font-semibold">My Playlists</h3>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="New playlist title (e.g. Evening Prayer)"
                maxLength={120}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleCreatePlaylist();
                  }
                }}
                className="min-w-[220px] flex-1 rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-primary"
              />
              <button
                type="button"
                onClick={() => void handleCreatePlaylist()}
                className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white"
              >
                <Plus className="h-4 w-4" /> Create
              </button>
            </div>

            {personalPlaylists.length === 0 ? (
              <p className="text-xs text-secondary">
                Create a playlist above, then select it to add and reorder tracks.
              </p>
            ) : (
              <div className="space-y-3">
                {personalPlaylists.map((pl) => {
                  const selected = selectedPlaylistId === pl.id;
                  const resolved = pl.track_ids
                    .map((id) => trackById.get(id))
                    .filter((t): t is AudioTrackSummary => Boolean(t));
                  return (
                    <div
                      key={pl.id}
                      className={`rounded-lg border p-3 space-y-2 ${
                        selected ? 'border-accent bg-accent/5' : 'border-border bg-canvas'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedPlaylistId(selected ? null : pl.id)}
                          className="text-left text-sm font-semibold"
                        >
                          {pl.title}{' '}
                          <span className="text-xs font-normal text-secondary">
                            ({resolved.length} tracks)
                          </span>
                        </button>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={resolved.length === 0}
                            onClick={() => playQueue(resolved, 0)}
                            className="rounded bg-accent px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-40"
                          >
                            Play
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete playlist ${pl.title}`}
                            onClick={() => void handleDeletePlaylist(pl.id)}
                            className="rounded p-1 text-danger hover:bg-danger/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {selected && (
                        <div className="space-y-1.5 pt-2 border-t border-border">
                          {resolved.length === 0 ? (
                            <p className="text-xs text-secondary">
                              Use &ldquo;+ {pl.title}&rdquo; on any hosted track above to add songs or sermons.
                            </p>
                          ) : (
                            resolved.map((track, i) => (
                              <div
                                key={track.id}
                                className="flex items-center justify-between gap-2 rounded bg-surface px-2.5 py-1.5 text-xs"
                              >
                                <span className="truncate font-medium">{track.title}</span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    aria-label="Move up"
                                    disabled={i === 0}
                                    onClick={() => {
                                      const nextIds = [...pl.track_ids];
                                      const [moved] = nextIds.splice(i, 1);
                                      if (!moved) return;
                                      nextIds.splice(i - 1, 0, moved);
                                      void handleUpdatePlaylist({ ...pl, track_ids: nextIds });
                                    }}
                                    className="rounded p-0.5 disabled:opacity-30"
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label="Move down"
                                    disabled={i === resolved.length - 1}
                                    onClick={() => {
                                      const nextIds = [...pl.track_ids];
                                      const [moved] = nextIds.splice(i, 1);
                                      if (!moved) return;
                                      nextIds.splice(i + 1, 0, moved);
                                      void handleUpdatePlaylist({ ...pl, track_ids: nextIds });
                                    }}
                                    className="rounded p-0.5 disabled:opacity-30"
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Remove ${track.title}`}
                                    onClick={() =>
                                      void handleUpdatePlaylist({
                                        ...pl,
                                        track_ids: pl.track_ids.filter((tid) => tid !== track.id),
                                      })
                                    }
                                    className="rounded p-0.5 text-danger"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
