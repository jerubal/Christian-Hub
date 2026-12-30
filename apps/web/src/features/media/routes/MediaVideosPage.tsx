import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Play, Search } from 'lucide-react';
import {
  YOUTUBE_FEEDS,
  formatTimestamp,
  formatViewCount,
  type YouTubeFeedKey,
  type YouTubeVideoSummary,
} from '@christian-hub/shared';
import { loadYouTubeCatalog } from '../../../lib/media-store';
import { MediaShell } from '../components/MediaShell';
import { MediaEmpty, MediaSkeleton } from '../components/MediaStates';
import {
  getVideoRecents,
  getVideoWatchLater,
  recordVideoRecent,
  toggleVideoWatchLater,
} from '../data/media-repository';

const FEED_LABELS: Readonly<Record<YouTubeFeedKey, string>> = {
  daily_fresh: 'Daily Fresh',
  most_watched: 'Most Watched',
  worship: 'Worship Songs',
  short_clip: 'Short Clips',
};

export function MediaVideosPage() {
  const [videos, setVideos] = useState<YouTubeVideoSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [feed, setFeed] = useState<YouTubeFeedKey | 'watch_later' | 'recent'>('daily_fresh');
  const [channelFilter, setChannelFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [watchLater, setWatchLater] = useState<string[]>(() => getVideoWatchLater());
  const [recents] = useState<string[]>(() => getVideoRecents());
  const [visibleCount, setVisibleCount] = useState(12);

  useEffect(() => {
    void loadYouTubeCatalog().then((res) => {
      setVideos(res.videos);
      setLoading(false);
    });
  }, []);

  const channels = useMemo(
    () => Array.from(new Set(videos.map((v) => v.channel_name))).sort(),
    [videos]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = videos.filter((v) => {
      if (channelFilter !== 'all' && v.channel_name !== channelFilter) return false;
      if (q && !`${v.title} ${v.channel_name}`.toLowerCase().includes(q)) return false;
      if (feed === 'watch_later') return watchLater.includes(v.id);
      if (feed === 'recent') return recents.includes(v.id);
      if (feed === 'worship') return v.category === 'worship';
      if (feed === 'short_clip') return v.category === 'short_clip' || (v.duration_sec > 0 && v.duration_sec <= 90);
      return true;
    });
    if (feed === 'most_watched') list = [...list].sort((a, b) => b.view_count - a.view_count);
    else list = [...list].sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
    return list;
  }, [videos, channelFilter, query, feed, watchLater, recents]);

  return (
    <MediaShell>
      {loading && <MediaSkeleton />}
      {!loading && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {YOUTUBE_FEEDS.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={feed === key}
                onClick={() => setFeed(key)}
                className={`min-h-[38px] rounded-full border px-4 text-xs font-semibold ${
                  feed === key ? 'border-accent bg-accent text-accent-ink' : 'border-border bg-surface text-secondary'
                }`}
              >
                {FEED_LABELS[key]}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={feed === 'watch_later'}
              onClick={() => setFeed('watch_later')}
              className={`min-h-[38px] rounded-full border px-4 text-xs font-semibold ${
                feed === 'watch_later' ? 'border-accent bg-accent text-accent-ink' : 'border-border bg-surface text-secondary'
              }`}
            >
              Watch Later ({watchLater.length})
            </button>
            <button
              type="button"
              aria-pressed={feed === 'recent'}
              onClick={() => setFeed('recent')}
              className={`min-h-[38px] rounded-full border px-4 text-xs font-semibold ${
                feed === 'recent' ? 'border-accent bg-accent text-accent-ink' : 'border-border bg-surface text-secondary'
              }`}
            >
              Recently Watched
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <label className="relative min-w-[220px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-secondary" />
              <input
                type="text"
                inputMode="search"
                enterKeyHint="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search videos or channels…"
                className="min-h-[42px] w-full rounded-full border border-border bg-surface pl-10 pr-4 text-sm"
              />
            </label>
            <select
              aria-label="Filter by channel"
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="h-[42px] rounded-full border border-border bg-surface px-4 py-0 text-xs font-medium leading-normal"
            >
              <option value="all">All channels</option>
              {channels.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </div>

          <p className="text-[11px] text-secondary">
            Videos play inside the official YouTube player and require an internet connection (offline downloads and screen-off listening apply only to hosted audio).
          </p>

          {filtered.length === 0 ? (
            <MediaEmpty
              title="No videos in this view"
              description="Try another feed tab or clear your search/channel filter."
            />
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filtered.slice(0, visibleCount).map((video) => {
                  const saved = watchLater.includes(video.id);
                  return (
                    <article
                      key={video.id}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface transition-colors hover:border-accent"
                    >
                      <Link
                        to={`/video/${encodeURIComponent(video.id)}`}
                        onClick={() => recordVideoRecent(video.id)}
                        className="relative block aspect-video bg-elevated"
                      >
                        {video.thumbnail_url ? (
                          <img src={video.thumbnail_url} alt="" loading="lazy" className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-accent">
                            <Play className="h-10 w-10" />
                          </div>
                        )}
                        <span className="absolute bottom-2 right-2 rounded-full bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                          {formatTimestamp(video.duration_sec)}
                        </span>
                      </Link>
                      <div className="flex flex-1 flex-col gap-1.5 p-4">
                        <Link
                          to={`/video/${encodeURIComponent(video.id)}`}
                          onClick={() => recordVideoRecent(video.id)}
                          className="line-clamp-2 text-sm font-semibold text-primary hover:underline"
                        >
                          {video.title}
                        </Link>
                        <p className="text-xs text-secondary">{video.channel_name}</p>
                        <div className="mt-auto flex items-center justify-between pt-2 text-[11px] text-secondary">
                          <span className="tabular-nums">{formatViewCount(video.view_count)} views</span>
                          <button
                            type="button"
                            aria-pressed={saved}
                            onClick={() => {
                              toggleVideoWatchLater(video.id);
                              setWatchLater(getVideoWatchLater());
                            }}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold ${
                              saved ? 'bg-accent/15 text-accent' : 'hover:bg-elevated'
                            }`}
                          >
                            <Bookmark className={`h-3 w-3 ${saved ? 'fill-current' : ''}`} />
                            {saved ? 'Saved' : 'Watch later'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
              {filtered.length > visibleCount && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((n) => n + 12)}
                    className="min-h-[42px] rounded-full border border-border bg-surface px-6 text-xs font-semibold hover:border-accent"
                  >
                    Load more videos
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </MediaShell>
  );
}
