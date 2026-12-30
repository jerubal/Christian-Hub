import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, Flame, NotebookPen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  CURATED_READING_PLANS,
  formatOsisDisplay,
  formatTimestamp,
  parseOsisRange,
  pickDailyVerseOsis,
  type BookSummary,
  type NoteEntity,
  type YouTubeVideoSummary,
} from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';
import { getSavedTrackPosition, useMediaFocus } from '../context/MediaFocusContext';
import { loadBibleBundle } from '../lib/bible-store';
import { getMostRecentReadingProgress, loadBookCatalog } from '../lib/library-store';
import { SAMPLE_AUDIO_TRACKS, loadAudioCatalog, loadYouTubeCatalog } from '../lib/media-store';
import { createNoteLocal, loadLocalNotesSnapshot } from '../lib/notebook-store';
import { loadAllPlanProgress, type LocalPlanProgress } from '../lib/plans-store';

export function HomePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { authUser, preferences } = useAuth();
  const { playHostedTrack, currentTrack, positionSec } = useMediaFocus();

  const [quickPrayerOpen, setQuickPrayerOpen] = useState(false);
  const [dailyOsis] = useState(() => pickDailyVerseOsis());
  const translation = preferences?.default_translation === 'KJV' ? 'KJV' : 'WEB';
  const [dailyVerseText, setDailyVerseText] = useState<string>(
    'In nothing be anxious, but in everything, by prayer and petition with thanksgiving, let your requests be made known to God.'
  );
  const [featuredVideo, setFeaturedVideo] = useState<YouTubeVideoSummary | null>(null);
  const [continueTrack, setContinueTrack] = useState(SAMPLE_AUDIO_TRACKS[0]!);
  const [continueBook, setContinueBook] = useState<{ book: BookSummary; page: number } | null>(null);
  const [activePlan, setActivePlan] = useState<{
    id: string;
    title: string;
    durationDays: number;
    progress: LocalPlanProgress;
  } | null>(null);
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

    void loadBookCatalog().then((res) => {
      if (!active) return;
      const recent = getMostRecentReadingProgress();
      const matched = recent ? res.books.find((b) => b.id === recent.book_id) : null;
      if (matched && recent) {
        setContinueBook({ book: matched, page: recent.last_read_page });
      } else if (res.books[0]) {
        setContinueBook({ book: res.books[0], page: 1 });
      }
    });

    void loadAllPlanProgress(authUser?.id).then((map) => {
      if (!active) return;
      const enrolledPlan = CURATED_READING_PLANS.find((p) => Boolean(map[p.id]));
      if (enrolledPlan && map[enrolledPlan.id]) {
        setActivePlan({
          id: enrolledPlan.id,
          title: enrolledPlan.title,
          durationDays: enrolledPlan.duration_days,
          progress: map[enrolledPlan.id]!,
        });
      }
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
  }, [dailyOsis, translation, authUser?.id]);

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

        {/* Continue Reading (PDF) */}
        <section className="rounded-xl border border-border bg-surface p-5 space-y-2">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <BookOpen className="h-4 w-4 text-accent" /> Continue Reading (PDF)
          </h3>
          {continueBook ? (
            <>
              <p className="text-sm text-secondary">
                {continueBook.book.title} · Page {continueBook.page} of {continueBook.book.page_count}
              </p>
              <Link
                to={`/library/${encodeURIComponent(continueBook.book.id)}?page=${continueBook.page}`}
                className="inline-block rounded-lg border border-accent/40 px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent/10"
              >
                {continueBook.page > 1 ? 'Resume Book' : 'Open Book'}
              </Link>
            </>
          ) : (
            <p className="text-xs text-secondary">Explore Free Classics &amp; Bookstore PDFs.</p>
          )}
        </section>

        {/* Active Reading Plan */}
        <section className="rounded-xl border border-border bg-surface p-5 space-y-2">
          <h3 className="flex items-center justify-between text-sm font-semibold">
            <span>Reading Plan Progress</span>
            {activePlan && (
              <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning">
                <Flame className="h-3 w-3" /> {activePlan.progress.current_streak}d streak
              </span>
            )}
          </h3>
          {activePlan ? (
            <>
              <p className="text-sm text-secondary">
                {activePlan.title} · {activePlan.progress.completed_days.length}/{activePlan.durationDays} days
              </p>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas">
                <div
                  className="h-full bg-answered transition-all"
                  style={{
                    width: `${Math.min(100, Math.round((activePlan.progress.completed_days.length / Math.max(1, activePlan.durationDays)) * 100))}%`,
                  }}
                />
              </div>
              <Link to="/bible" className="inline-block pt-1 text-xs font-semibold text-accent underline">
                Open Plans in Bible Reader
              </Link>
            </>
          ) : (
            <>
              <p className="text-xs text-secondary">
                Start a structured Reading Plan with daily IANA-timezone streaks.
              </p>
              <Link to="/bible" className="inline-block text-xs font-semibold text-accent underline">
                Browse Reading Plans
              </Link>
            </>
          )}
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
