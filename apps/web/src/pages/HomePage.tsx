import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, Flame, Headphones, Lock, NotebookPen, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  CURATED_READING_PLANS,
  formatOsisDisplay,
  formatTimestamp,
  parseOsisRange,
  pickDailyVerseOsis,
  type AudioTrackSummary,
  type BookSummary,
  type NoteEntity,
  type YouTubeVideoSummary,
} from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';
import { getSavedTrackPosition, useMediaFocus } from '../context/MediaFocusContext';
import { loadBibleBundle } from '../lib/bible-store';
import { getMostRecentReadingProgress, loadBookCatalog } from '../lib/library-store';
import { loadAudioCatalog, loadYouTubeCatalog } from '../lib/media-store';
import { createNoteLocal, loadLocalNotesSnapshot } from '../lib/notebook-store';
import { loadAllPlanProgress, type LocalPlanProgress } from '../lib/plans-store';
import { hasLocalPinLock } from '../lib/privacy-crypto';

export function HomePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { authUser, preferences } = useAuth();
  const { playHostedTrack, currentTrack, positionSec } = useMediaFocus();

  const [quickPrayerOpen, setQuickPrayerOpen] = useState(false);
  const [dailyOsis] = useState(() => pickDailyVerseOsis());
  const translation = preferences?.default_translation === 'KJV' ? 'KJV' : 'WEB';
  const [dailyVerseText, setDailyVerseText] = useState<string | null>(null);
  const [featuredVideo, setFeaturedVideo] = useState<YouTubeVideoSummary | null>(null);
  const [firstTrack, setFirstTrack] = useState<AudioTrackSummary | null>(null);
  const [resumeBook, setResumeBook] = useState<{ book: BookSummary; page: number } | null>(null);
  const [activePlan, setActivePlan] = useState<{
    id: string;
    title: string;
    durationDays: number;
    progress: LocalPlanProgress;
  } | null>(null);
  const [recentNotes, setRecentNotes] = useState<NoteEntity[]>([]);
  const [activePrayerCount, setActivePrayerCount] = useState(0);
  const isNotebookLocked = hasLocalPinLock();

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
          if (active) setDailyVerseText(null);
        });
    }

    void loadYouTubeCatalog().then((res) => {
      if (active && res.videos[0]) setFeaturedVideo(res.videos[0]);
    });

    void loadAudioCatalog().then((res) => {
      if (active && res.tracks[0]) setFirstTrack(res.tracks[0]);
    });

    // Only surface Continue Reading when the user actually has saved progress (§6.2)
    const recent = getMostRecentReadingProgress();
    if (recent && recent.last_read_page >= 1) {
      void loadBookCatalog().then((res) => {
        if (!active) return;
        const matched = res.books.find((b) => b.id === recent.book_id);
        if (matched) setResumeBook({ book: matched, page: recent.last_read_page });
      });
    }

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

    if (!isNotebookLocked) {
      void loadLocalNotesSnapshot().then((snap) => {
        if (!active) return;
        setRecentNotes(snap.notes.slice(0, 2));
        setActivePrayerCount(
          snap.notes.filter((n) => n.template === 'prayer' && n.prayer_status === 'active').length
        );
      });
    }

    return () => {
      active = false;
    };
  }, [dailyOsis, translation, authUser?.id, isNotebookLocked]);

  // Honest listening history check: never label sample #1 as "Continue" with zero history
  const savedFirstPos = firstTrack ? getSavedTrackPosition(firstTrack.id) : 0;
  const hasRealAudioProgress = Boolean(currentTrack) || savedFirstPos > 0;
  const activeContinueTrack = currentTrack ?? (hasRealAudioProgress ? firstTrack : null);
  const displayPos = currentTrack ? positionSec : savedFirstPos;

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
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-primary">{t('home.title')}</h2>
          <p className="mt-0.5 text-sm text-secondary">
            Scripture, reflection, listening, and fellowship in one calm space.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setQuickPrayerOpen((v) => !v)}
          className="inline-flex min-h-[44px] items-center rounded-full bg-accent px-5 text-sm font-semibold text-accent-ink shadow-sm transition-opacity hover:opacity-95"
        >
          {t('home.quickPrayer')}
        </button>
      </div>

      {quickPrayerOpen && (
        <section className="space-y-3 rounded-2xl border border-accent/40 bg-surface p-5 shadow-sm">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-primary">Where would you like to pray?</h3>
            <p className="text-xs text-secondary">
              Choose whether to keep this prayer completely private or share with the community room.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleQuickPrivatePrayer()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-ink"
            >
              <Lock className="h-4 w-4" /> Write privately
            </button>
            <Link
              to="/community"
              className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-elevated px-5 text-sm font-medium text-primary hover:border-accent"
            >
              Share with prayer room
            </Link>
          </div>
        </section>
      )}

      {/* Verse of the Day — quiet editorial warmth */}
      <section className="space-y-4 rounded-3xl border border-border bg-surface p-6 sm:p-7">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
          {t('home.verseOfDay')}
        </p>
        <blockquote className="font-serif text-xl leading-[1.7] text-primary sm:text-[22px]">
          {dailyVerseText
            ? `“${dailyVerseText}”`
            : 'Verse text is temporarily unavailable offline. Open the Bible reader to browse bundled chapters.'}
        </blockquote>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <Link
            to={`/bible/${translation}/${dailyOsis}`}
            className="text-sm font-semibold text-accent hover:underline"
          >
            {formatOsisDisplay(dailyOsis)} ({translation})
          </Link>
          <Link
            to={`/notebook?ref=bible&translation=${translation}&osis=${dailyOsis}`}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-elevated px-4 text-xs font-semibold text-primary hover:border-accent"
          >
            <NotebookPen className="h-3.5 w-3.5 text-accent" /> Save to Notebook
          </Link>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Listening — honest resume vs fresh start (§6.2) */}
        <section className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-surface p-5">
          <div className="space-y-1.5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-primary">
              <Headphones className="h-4 w-4 text-accent" />
              {activeContinueTrack ? t('home.continueListening') : 'Hosted audio'}
            </h3>
            {activeContinueTrack ? (
              <p className="text-sm text-secondary">{activeContinueTrack.title}</p>
            ) : (
              <p className="text-sm text-secondary">
                No listening history yet. Start an evening sermon or worship reflection.
              </p>
            )}
          </div>
          <div>
            {activeContinueTrack ? (
              <button
                type="button"
                onClick={() => playHostedTrack(activeContinueTrack, displayPos)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-accent px-5 text-xs font-semibold text-accent-ink"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Resume ({formatTimestamp(displayPos)})
              </button>
            ) : (
              <Link
                to="/media"
                className="inline-flex min-h-[42px] items-center rounded-full border border-border bg-elevated px-4 text-xs font-semibold text-primary hover:border-accent"
              >
                Explore Audio
              </Link>
            )}
          </div>
        </section>

        {/* Featured Preaching */}
        <section className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-surface p-5">
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-primary">{t('home.featuredPreaching')}</h3>
            <p className="text-sm text-secondary">
              {featuredVideo?.title ?? 'Explore curated preaching and worship videos.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-xs font-semibold">
            {featuredVideo && (
              <Link
                to={`/video/${encodeURIComponent(featuredVideo.id)}`}
                className="text-accent hover:underline"
              >
                Watch &amp; Take Notes
              </Link>
            )}
            <Link to="/media" className="text-secondary hover:text-primary hover:underline">
              Browse All Media
            </Link>
          </div>
        </section>

        {/* Reading — honest resume vs fresh start (§6.2) */}
        <section className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-surface p-5">
          <div className="space-y-1.5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-primary">
              <BookOpen className="h-4 w-4 text-accent" />
              {resumeBook ? 'Continue Reading' : 'Library Classics'}
            </h3>
            {resumeBook ? (
              <p className="text-sm text-secondary">
                {resumeBook.book.title} · Page {resumeBook.page} of {resumeBook.book.page_count}
              </p>
            ) : (
              <p className="text-sm text-secondary">
                Read public-domain Christian classics offline and save quotes to your Notebook.
              </p>
            )}
          </div>
          <div>
            <Link
              to={
                resumeBook
                  ? `/library/${encodeURIComponent(resumeBook.book.id)}?page=${resumeBook.page}`
                  : '/library'
              }
              className="inline-flex min-h-[42px] items-center rounded-full border border-border bg-elevated px-4 text-xs font-semibold text-primary hover:border-accent"
            >
              {resumeBook ? 'Resume Book' : 'Browse Library'}
            </Link>
          </div>
        </section>

        {/* Reading Plan Progress */}
        <section className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-surface p-5">
          <div className="space-y-2">
            <h3 className="flex items-center justify-between text-sm font-semibold text-primary">
              <span>Reading Plan</span>
              {activePlan && (
                <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2.5 py-0.5 text-[11px] font-semibold text-warning tabular-nums">
                  <Flame className="h-3 w-3" /> {activePlan.progress.current_streak}d
                </span>
              )}
            </h3>
            {activePlan ? (
              <>
                <p className="text-sm text-secondary tabular-nums">
                  {activePlan.title} · {activePlan.progress.completed_days.length}/{activePlan.durationDays} days
                </p>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-elevated">
                  <div
                    className="h-full rounded-full bg-answered transition-all"
                    style={{
                      width: `${Math.min(100, Math.round((activePlan.progress.completed_days.length / Math.max(1, activePlan.durationDays)) * 100))}%`,
                    }}
                  />
                </div>
              </>
            ) : (
              <p className="text-sm text-secondary">
                Follow a calm daily reading rhythm at your own pace.
              </p>
            )}
          </div>
          <div>
            <Link to="/bible" className="text-xs font-semibold text-accent hover:underline">
              {activePlan ? 'Open Reading Plan' : 'Browse Reading Plans'}
            </Link>
          </div>
        </section>

        {/* Private Notebook preview — hidden when device lock is enabled (§6.2) */}
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-5 md:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-primary">
              <span>Your Notebook</span>
              {!isNotebookLocked && activePrayerCount > 0 && (
                <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] text-warning tabular-nums">
                  {activePrayerCount} active prayer{activePrayerCount === 1 ? '' : 's'}
                </span>
              )}
            </h3>
            <Link to="/notebook" className="text-xs font-semibold text-accent hover:underline">
              Open Notebook
            </Link>
          </div>

          {isNotebookLocked ? (
            <p className="flex items-center gap-2 text-xs text-secondary">
              <Lock className="h-4 w-4 text-accent" />
              Notebook previews are hidden while your device lock is active.
            </p>
          ) : recentNotes.length === 0 ? (
            <p className="text-xs text-secondary">
              Your private reflections will appear here. Tap “Save to Notebook” from any verse, sermon, or book.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {recentNotes.map((n) => (
                <Link
                  key={n.id}
                  to={`/notebook?note=${encodeURIComponent(n.id)}`}
                  className="rounded-xl border border-border bg-canvas px-4 py-3 hover:border-accent"
                >
                  <p className="truncate text-sm font-medium text-primary">{n.title || 'Untitled Note'}</p>
                  <p className="mt-0.5 text-[11px] text-secondary tabular-nums">{n.updated_at.slice(0, 10)}</p>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
