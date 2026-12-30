import { useCallback, useEffect, useState } from 'react';
import type { AudioTrackSummary, PlaylistRecord } from '@christian-hub/shared';
import { useAuth } from '../../../context/AuthContext';
import { deletePersonalPlaylist, loadPersonalPlaylists } from '../../../lib/media-store';
import {
  downloadTrackOffline,
  listOfflineAudioTrackIds,
  removeOfflineAudio,
} from '../../../lib/offline-audio';
import {
  MEDIA_LIBRARY_CHANGED,
  cleanupRevokedDownloadsByServer,
  getFollowedCreatorIds,
  getLikedTrackIds,
  getSavedCollectionIds,
  loadMediaCatalog,
  restoreDeletedPlaylistLocal,
  savePersonalPlaylistTx,
  submitContentReport,
  toggleFollowCreator,
  toggleLikedTrack,
  toggleSavedCollection,
  type MediaCatalog,
} from './media-repository';

export function useMediaWorkspace() {
  const { authUser } = useAuth();
  const [catalog, setCatalog] = useState<MediaCatalog>({
    tracks: [],
    curatedPlaylists: [],
    creators: [],
    series: [],
    topics: [],
    source: 'builtin',
  });
  const [personalPlaylists, setPersonalPlaylists] = useState<PlaylistRecord[]>([]);
  const [likedIds, setLikedIds] = useState<string[]>(() => getLikedTrackIds());
  const [savedPlaylistIds, setSavedPlaylistIds] = useState<string[]>(() =>
    getSavedCollectionIds('playlist')
  );
  const [savedSeriesIds, setSavedSeriesIds] = useState<string[]>(() =>
    getSavedCollectionIds('series')
  );
  const [followedCreatorIds, setFollowedCreatorIds] = useState<string[]>(() =>
    getFollowedCreatorIds()
  );
  const [downloadedIds, setDownloadedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);

  // Shared modals
  const [playlistTarget, setPlaylistTarget] = useState<AudioTrackSummary | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    type: 'audio_track' | 'series' | 'playlist' | 'video';
    id: string;
    title: string;
  } | null>(null);

  const showToast = useCallback((message: string, undo?: () => void) => {
    setToast({ message, undo });
    window.setTimeout(() => {
      setToast((cur) => (cur?.message === message ? null : cur));
    }, 5000);
  }, []);

  const refreshLocalMeta = useCallback(async () => {
    setLikedIds(getLikedTrackIds());
    setSavedPlaylistIds(getSavedCollectionIds('playlist'));
    setSavedSeriesIds(getSavedCollectionIds('series'));
    setFollowedCreatorIds(getFollowedCreatorIds());
    setDownloadedIds(await listOfflineAudioTrackIds());
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cat, mine] = await Promise.all([
        loadMediaCatalog(),
        loadPersonalPlaylists(authUser?.id),
      ]);
      setCatalog(cat);
      setPersonalPlaylists(mine);
      await refreshLocalMeta();
      // BUG-03 safe server-confirmed revocation cleanup only
      void cleanupRevokedDownloadsByServer();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load audio catalog.');
    } finally {
      setLoading(false);
    }
  }, [authUser?.id, refreshLocalMeta]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const onChange = () => void refreshLocalMeta();
    window.addEventListener(MEDIA_LIBRARY_CHANGED, onChange);
    return () => window.removeEventListener(MEDIA_LIBRARY_CHANGED, onChange);
  }, [refreshLocalMeta]);

  const handleToggleLike = async (track: AudioTrackSummary) => {
    const liked = await toggleLikedTrack(track.id, authUser?.id);
    setLikedIds(getLikedTrackIds());
    showToast(liked ? `Saved "${track.title}" to Liked` : `Removed "${track.title}" from Liked`);
  };

  const handleToggleDownload = async (track: AudioTrackSummary) => {
    if (downloadedIds.includes(track.id)) {
      await removeOfflineAudio(track.id);
      setDownloadedIds(await listOfflineAudioTrackIds());
      showToast(`Removed offline copy of "${track.title}"`);
      return;
    }
    showToast(`Downloading "${track.title}"…`);
    const res = await downloadTrackOffline(track);
    if (!res.ok) showToast(res.error ?? 'Download failed.');
    else {
      setDownloadedIds(await listOfflineAudioTrackIds());
      showToast(`"${track.title}" is now available offline.`);
    }
  };

  const handleToggleSaveCollection = async (kind: 'playlist' | 'series', id: string) => {
    const saved = await toggleSavedCollection(kind, id, authUser?.id);
    if (kind === 'playlist') setSavedPlaylistIds(getSavedCollectionIds('playlist'));
    else setSavedSeriesIds(getSavedCollectionIds('series'));
    showToast(saved ? 'Saved to Your Library' : 'Removed from Your Library');
  };

  const handleToggleFollow = async (creatorId: string, name: string) => {
    const following = await toggleFollowCreator(creatorId, authUser?.id);
    setFollowedCreatorIds(getFollowedCreatorIds());
    showToast(following ? `Following ${name}` : `Unfollowed ${name}`);
  };

  const handleAddTrackToPlaylist = async (playlist: PlaylistRecord, track: AudioTrackSummary) => {
    if (playlist.track_ids.includes(track.id)) {
      showToast(`"${track.title}" is already in ${playlist.title}`);
      setPlaylistTarget(null);
      return;
    }
    const res = await savePersonalPlaylistTx(
      { ...playlist, track_ids: [...playlist.track_ids, track.id] },
      authUser?.id
    );
    setPersonalPlaylists((prev) => prev.map((p) => (p.id === res.playlist.id ? res.playlist : p)));
    setPlaylistTarget(null);
    showToast(res.error ? `Save failed: ${res.error}` : `Added to ${playlist.title}`);
  };

  const handleCreatePlaylist = async (title: string, description = '', firstTrack?: AudioTrackSummary) => {
    const fresh: PlaylistRecord = {
      id: crypto.randomUUID(),
      title: title.trim(),
      description: description.trim(),
      is_curated: false,
      track_ids: firstTrack ? [firstTrack.id] : [],
      updated_at: new Date().toISOString(),
    };
    const res = await savePersonalPlaylistTx(fresh, authUser?.id);
    setPersonalPlaylists((prev) => [res.playlist, ...prev]);
    setPlaylistTarget(null);
    showToast(res.error ? `Create failed: ${res.error}` : `Created playlist "${fresh.title}"`);
    return res.playlist;
  };

  const handleSavePlaylist = async (pl: PlaylistRecord) => {
    const res = await savePersonalPlaylistTx(pl, authUser?.id);
    setPersonalPlaylists((prev) => prev.map((p) => (p.id === res.playlist.id ? res.playlist : p)));
    if (res.error) showToast(`Save failed: ${res.error}`);
    return res;
  };

  const handleDeletePlaylistWithUndo = async (pl: PlaylistRecord) => {
    await deletePersonalPlaylist(pl.id, authUser?.id);
    setPersonalPlaylists((prev) => prev.filter((p) => p.id !== pl.id));
    showToast(`Deleted "${pl.title}"`, () => {
      const restored = restoreDeletedPlaylistLocal(pl);
      setPersonalPlaylists(restored);
      void savePersonalPlaylistTx(pl, authUser?.id);
    });
  };

  const handleSubmitReport = async (
    reason: 'rights' | 'audio_issue' | 'doctrine' | 'inappropriate' | 'other',
    notes: string
  ) => {
    if (!reportTarget) return;
    const res = await submitContentReport({
      targetType: reportTarget.type,
      targetId: reportTarget.id,
      reasonCode: reason,
      notes,
      userId: authUser?.id,
    });
    setReportTarget(null);
    showToast(res.error ? res.error : 'Report received — thank you for helping keep content accurate.');
  };

  const handleShareTrack = async (track: AudioTrackSummary, posSec = 0) => {
    const url = `${window.location.origin}/media/track/${encodeURIComponent(track.id)}${posSec >= 1 ? `?t=${Math.floor(posSec)}` : ''}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Track link copied to clipboard');
    } catch {
      showToast(`Link: /media/track/${track.id}`);
    }
  };

  return {
    catalog,
    personalPlaylists,
    likedIds,
    savedPlaylistIds,
    savedSeriesIds,
    followedCreatorIds,
    downloadedIds,
    loading,
    error,
    toast,
    dismissToast: () => setToast(null),
    playlistTarget,
    setPlaylistTarget,
    reportTarget,
    setReportTarget,
    reload,
    refreshLocalMeta,
    handleToggleLike,
    handleToggleDownload,
    handleToggleSaveCollection,
    handleToggleFollow,
    handleAddTrackToPlaylist,
    handleCreatePlaylist,
    handleSavePlaylist,
    handleDeletePlaylistWithUndo,
    handleSubmitReport,
    handleShareTrack,
    showToast,
  };
}
