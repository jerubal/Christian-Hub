import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Clock, MessageSquare, NotebookPen, Save } from 'lucide-react';
import {
  formatTimestamp,
  formatViewCount,
  type YouTubeVideoSummary,
} from '@christian-hub/shared';
import {
  YouTubeEmbedPlayer,
  type YouTubeEmbedHandle,
} from '../components/YouTubeEmbedPlayer';
import {
  loadVideoById,
  loadVideoSermonNote,
  reportEmbedFailure,
  saveVideoSermonNote,
  type VideoSermonNote,
} from '../lib/media-store';

type PanelTab = 'notes' | 'discussion';

export function VideoDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const startSec = Number(searchParams.get('t') ?? 0) || 0;

  const playerRef = useRef<YouTubeEmbedHandle | null>(null);
  const [video, setVideo] = useState<YouTubeVideoSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [panelTab, setPanelTab] = useState<PanelTab>('notes');

  const [note, setNote] = useState<VideoSermonNote | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void loadVideoById(id ?? '').then(async (found) => {
      if (!active) return;
      setVideo(found);
      if (found) {
        const draft = await loadVideoSermonNote(found);
        if (active) setNote(draft);
      }
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [id]);

  // Debounced local autosave
  useEffect(() => {
    if (!video || !note) return;
    const timer = window.setTimeout(() => {
      void saveVideoSermonNote(video.id, note);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [video, note]);

  const handleUnavailable = useCallback(() => {
    if (video) void reportEmbedFailure(video.id);
  }, [video]);

  const captureTimestamp = () => {
    if (!note) return;
    const current = Math.floor(playerRef.current?.getCurrentTime() ?? startSec);
    const label = `[${formatTimestamp(current)}]`;
    setNote({
      ...note,
      body: note.body ? `${note.body}\n${label} ` : `${label} `,
      timestamps: [
        ...note.timestamps,
        { id: crypto.randomUUID(), seconds: current, label },
      ],
    });
  };

  const handleManualSave = async () => {
    if (!video || !note) return;
    await saveVideoSermonNote(video.id, note);
    setSavedNotice('Saved offline to Sermon Notes');
    window.setTimeout(() => setSavedNotice(null), 2000);
  };

  if (loading) {
    return (
      <div role="status" className="py-12 text-center text-sm text-secondary">
        Loading video…
      </div>
    );
  }

  if (!video) {
    return (
      <section className="space-y-3 rounded-xl border border-border bg-surface p-6">
        <h2 className="text-xl font-bold">Video not found</h2>
        <Link to="/media" className="text-sm font-medium text-accent underline">
          Back to Media Hub
        </Link>
      </section>
    );
  }

  // Responsive split-view: 60/40 side-by-side on >= 1024px; sticky player + sheet on mobile
  return (
    <div className="space-y-4">
      <Link
        to="/media"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Media Hub
      </Link>

      <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
        {/* Player column */}
        <div className="space-y-3 lg:sticky lg:top-20 lg:col-span-7">
          <YouTubeEmbedPlayer
            ref={playerRef}
            youtubeVideoId={video.youtube_video_id}
            startSec={startSec}
            onUnavailable={handleUnavailable}
          />
          <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
            <h2 className="text-lg font-bold leading-snug">{video.title}</h2>
            <p className="text-xs text-secondary">
              {video.channel_name} · {formatViewCount(video.view_count)} views ·{' '}
              {formatTimestamp(video.duration_sec)}
            </p>
          </div>
        </div>

        {/* Notes & Community Discussion column */}
        <div className="space-y-3 lg:col-span-5">
          <div
            role="tablist"
            aria-label="Video side panel"
            className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === 'notes'}
              onClick={() => setPanelTab('notes')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold ${
                panelTab === 'notes' ? 'bg-accent text-white' : 'text-secondary hover:text-primary'
              }`}
            >
              <NotebookPen className="h-3.5 w-3.5" /> Sermon Notes
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === 'discussion'}
              onClick={() => setPanelTab('discussion')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold ${
                panelTab === 'discussion'
                  ? 'bg-accent text-white'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" /> Discussion
            </button>
          </div>

          {panelTab === 'notes' && note && (
            <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
              <input
                type="text"
                aria-label="Sermon note title"
                value={note.title}
                onChange={(e) => setNote({ ...note, title: e.target.value })}
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm font-semibold text-primary"
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={captureTimestamp}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Clock className="h-3.5 w-3.5" /> + Timestamp
                </button>
                <button
                  type="button"
                  onClick={() => void handleManualSave()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-canvas"
                >
                  <Save className="h-3.5 w-3.5" /> Save
                </button>
                {savedNotice && <span className="text-xs text-answered">{savedNotice}</span>}
              </div>

              {note.timestamps.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {note.timestamps.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => playerRef.current?.seekTo(chip.seconds)}
                      className="rounded-full bg-accent/10 px-2.5 py-0.5 text-[11px] font-semibold text-accent hover:bg-accent/20"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}

              <textarea
                aria-label="Sermon notes body"
                value={note.body}
                onChange={(e) => setNote({ ...note, body: e.target.value })}
                rows={10}
                placeholder="Write key takeaways, Scripture references, and applications while watching…"
                className="w-full rounded-lg border border-border bg-canvas p-3 text-sm leading-relaxed text-primary"
              />
              <p className="text-[11px] text-secondary">
                Auto-saves offline to your Sermon Notes (`notes_cache`). Full template editing and
                cloud sync unlock in Sprint 4.
              </p>
            </section>
          )}

          {panelTab === 'discussion' && (
            <section className="space-y-3 rounded-xl border border-border bg-surface p-4 text-sm text-secondary">
              <h3 className="font-semibold text-primary">App-Native Discussion</h3>
              <p className="text-xs leading-relaxed">
                External YouTube comments are intentionally hidden to keep discussion
                distraction-free and moderated (`FR-YT-03`). Real-time discussion threads for each
                sermon connect in Sprint 5 alongside public chat rooms.
              </p>
              <Link to="/community" className="inline-block text-xs font-semibold text-accent underline">
                Visit Community Rooms
              </Link>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
