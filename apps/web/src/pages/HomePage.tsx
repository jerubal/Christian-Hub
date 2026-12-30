import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { NotebookPen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  formatOsisDisplay,
  formatTimestamp,
  parseOsisRange,
  pickDailyVerseOsis,
  type NoteEntity,
  type YouTubeVideoSummary,
} from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';
import { getSavedTrackPosition, useMediaFocus } from '../context/MediaFocusContext';
import { loadBibleBundle } from '../lib/bible-store';
import { SAMPLE_AUDIO_TRACKS, loadAudioCatalog, loadYouTubeCatalog } from '../lib/media-store';
import { createNoteLocal, loadLocalNotesSnapshot } from '../lib/notebook-store';

export function HomePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { preferences } = useAuth();
  const { playHostedTrack, currentTrack, positionSec } = useMediaFocus();

  const [quickPrayerOpen, setQuickPrayerOpen] = useState(false);
  const [dailyOsis] = useState(() => pickDailyVerseOsis());
  const translation = preferences?.default_translation === 'KJV' ? 'KJV' : 'WEB';
  const [dailyVerseText, setDailyVerseText] = useState<string>(
    'In nothing be anxious, but in everything, by prayer and petition with thanksgiving, let your requests be made known to God.'
  );
  const [featuredVideo, setFeaturedVideo] = useState<YouTubeVideoSummary | null>(null);
  const [continueTrack, setContinueTrack] = useState(SAMPLE_AUDIO_TRACKS[0]!);
  const [recentNotes, setRecentNotes] = useState<NoteEntity[]>([]);
  const [activePrayerCount, setActivePrayerCount] = useState(0);

  useEffect(() => {
    let active = true;
    const parsed = parseOsisRange(dailyOsis);
    if (parsed) {
      void loadBibleBundle(translation)
        .then((bundle) => {
          const text = bundle.books[parsed.start.book]?.[String(parsed.start.chapter)]?.[parsed.start.verse - 1];
          if (active && text) setDailyVerseText(text);
        })
        .catch(() => {
          // Keep verified fallback quote if bundle unavailable
        });
    }

    void loadYouTubeCatalog().then((res) => {
      if (active && res.videos[0]) setFeaturedVideo(res.videos[0]);
    });

    void loadAudioCatalog().then((res) => {
      if (active && res.tracks[0]) setContinueTrack(res.tracks[0]);
    });

    void loadLocalNotesSnapshot().then((snap) => {
      if (!active) return;
      setRecentNotes(snap.notes.slice(0, 2));
      setActivePrayerCount(
        snap.notes.filter((n) => n.template === 'prayer' && n.prayer_status === 'active').length
      );
    });

    return () => {
      active = false;
    };
  }, [dailyOsis, translation]);

  const activeContinueTrack = currentTrack ?? continueTrack;
  const savedPos = currentTrack ? positionSec : getSavedTrackPosition(activeContinueTrack.id);

  const handleQuickPrivatePrayer = async () => {
    const created = await createNoteLocal({
      template: 'prayer',
      title: `Prayer — ${new Date().toISOString().slice(0, 10)}`,
      content_text: 'Lord, ',
      prayer_status: 'active',
    });
    setQuickPrayerOpen(false);
    navigate(`/notebook?note=${encodeURIComponent(created.id)}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold tracking-tight">{t('home.title')}</h2>
        <button
          type="button"
          onClick={() => setQuickPrayerOpen((v) => !v)}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white"
        >
          {t('home.quickPrayer')}
        </button>
      </div>

      {quickPrayerOpen && (
        <section className="space-y-2 rounded-xl border border-accent/40 bg-surface p-4 shadow-sm">
          <h3 className="text-sm font-semibold">{t('home.quickPrayer')}</h3>
          <p className="text-xs text-secondary">{t('home.anonymousHint')}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleQuickPrivatePrayer()}
              className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white"
            >
              {t('home.privateJournal')}
            </button>
            <Link
              to="/community"
              className="rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-canvas"
            >
              {t('home.publicPrayerRoom')}
            </Link>
          </div>
        </section>
      )}

      {/* Verse of the Day */}
      <section className="space-y-3 rounded-xl border border-border bg-surface p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-accent">
          {t('home.verseOfDay')}
        </p>
        <blockquote className="font-serif text-lg leading-relaxed">
          &ldquo;{dailyVerseText}&rdquo;
        </blockquote>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to={`/bible/${translation}/${dailyOsis}`}
            className="text-sm font-medium text-accent underline"
          >
            {formatOsisDisplay(dailyOsis)} ({translation})
          </Link>
          <Link
            to={`/notebook?ref=bible&translation=${translation}&osis=${dailyOsis}`}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-canvas"
          >
            <NotebookPen className="h-3.5 w-3.5" /> Save to Notebook
          </Link>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Continue Listening */}
        <section className="rounded-xl border border-border bg-surface p-5 space-y-2">
          <h3 className="text-sm font-semibold">{t('home.continueListening')}</h3>
          <p className="text-sm text-secondary">{activeContinueTrack.title}</p>
          <button
            type="button"
            onClick={() => playHostedTrack(activeContinueTrack, savedPos)}
            className="mt-1 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white"
          >
            Resume ({formatTimestamp(savedPos)})
          </button>
        </section>

        {/* Featured Preaching */}
        <section className="rounded-xl border border-border bg-surface p-5 space-y-2">
          <h3 className="text-sm font-semibold">{t('home.featuredPreaching')}</h3>
          <p className="text-sm text-secondary">
            {featuredVideo?.title ?? 'Explore curated preaching and worship videos.'}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            {featuredVideo && (
              <Link
                to={`/video/${encodeURIComponent(featuredVideo.id)}`}
                className="text-sm font-medium text-accent underline"
              >
                Watch &amp; Take Notes
              </Link>
            )}
            <Link to="/media" className="text-sm font-medium text-secondary underline">
              Browse All Media
            </Link>
          </div>
        </section>

        {/* Recent Notes & Active Prayers */}
        <section className="rounded-xl border border-border bg-surface p-5 space-y-2 md:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">
              Your Notebook{' '}
              {activePrayerCount > 0 && (
                <span className="ml-1 rounded-full bg-warning/15 px-2 py-0.5 text-[11px] text-warning">
                  {activePrayerCount} active prayer{activePrayerCount === 1 ? '' : 's'}
                </span>
              )}
            </h3>
            <Link to="/notebook" className="text-xs font-semibold text-accent underline">
              Open Notebook
            </Link>
          </div>

          {recentNotes.length === 0 ? (
            <p className="text-xs text-secondary">
              No notes yet — tap &ldquo;Save to Notebook&rdquo; on any verse, video, or track.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {recentNotes.map((n) => (
                <Link
                  key={n.id}
                  to={`/notebook?note=${encodeURIComponent(n.id)}`}
                  className="rounded-lg border border-border bg-canvas px-3 py-2 hover:border-accent"
                >
                  <p className="truncate text-sm font-medium">{n.title || 'Untitled Note'}</p>
                  <p className="text-[11px] text-secondary">{n.updated_at.slice(0, 10)}</p>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
