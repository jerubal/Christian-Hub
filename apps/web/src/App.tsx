import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}
import { AppShell } from './components/AppShell';
import { RequireAuth, RequireRole } from './components/RouteGuards';
import { AuthProvider } from './context/AuthContext';
import { MediaFocusProvider } from './context/MediaFocusContext';
import { ThemeProvider } from './context/ThemeContext';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/Pages';

const BiblePage = lazy(() => import('./pages/BiblePage').then((m) => ({ default: m.BiblePage })));
const MediaHomePage = lazy(() =>
  import('./features/media/routes/MediaHomePage').then((m) => ({ default: m.MediaHomePage }))
);
const MediaSearchPage = lazy(() =>
  import('./features/media/routes/MediaSearchPage').then((m) => ({ default: m.MediaSearchPage }))
);
const MediaLibraryPage = lazy(() =>
  import('./features/media/routes/MediaLibraryPage').then((m) => ({ default: m.MediaLibraryPage }))
);
const MediaTrackDetailPage = lazy(() =>
  import('./features/media/routes/MediaTrackDetailPage').then((m) => ({ default: m.MediaTrackDetailPage }))
);
const MediaCollectionPage = lazy(() =>
  import('./features/media/routes/MediaCollectionPage').then((m) => ({ default: m.MediaCollectionPage }))
);
const MediaCreatorPage = lazy(() =>
  import('./features/media/routes/MediaCreatorPage').then((m) => ({ default: m.MediaCreatorPage }))
);
const MediaVideosPage = lazy(() =>
  import('./features/media/routes/MediaVideosPage').then((m) => ({ default: m.MediaVideosPage }))
);
const VideoDetailPage = lazy(() =>
  import('./pages/VideoDetailPage').then((m) => ({ default: m.VideoDetailPage }))
);
const LibraryHomePage = lazy(() =>
  import('./features/library/routes/LibraryHomePage').then((m) => ({
    default: m.LibraryHomePage,
  }))
);
const LibrarySearchPage = lazy(() =>
  import('./features/library/routes/LibrarySearchPage').then((m) => ({
    default: m.LibrarySearchPage,
  }))
);
const LibraryShelvesPage = lazy(() =>
  import('./features/library/routes/LibraryShelvesPage').then((m) => ({
    default: m.LibraryShelvesPage,
  }))
);
const LibraryOrdersPage = lazy(() =>
  import('./features/library/routes/LibraryOrdersPage').then((m) => ({
    default: m.LibraryOrdersPage,
  }))
);
const LibraryAdminPage = lazy(() =>
  import('./features/library/routes/LibraryAdminPage').then((m) => ({
    default: m.LibraryAdminPage,
  }))
);
const LibraryBookDetailPage = lazy(() =>
  import('./features/library/routes/LibraryBookDetailPage').then((m) => ({
    default: m.LibraryBookDetailPage,
  }))
);
const CommunityPage = lazy(() =>
  import('./pages/CommunityPage').then((m) => ({ default: m.CommunityPage }))
);
const NotebookPage = lazy(() =>
  import('./pages/NotebookPage').then((m) => ({ default: m.NotebookPage }))
);
const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const ResetPasswordPage = lazy(() =>
  import('./pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage }))
);
const OnboardingPage = lazy(() =>
  import('./pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const AdminConsolePage = lazy(() =>
  import('./pages/AdminConsolePage').then((m) => ({ default: m.AdminConsolePage }))
);
const TermsPage = lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.TermsPage })));
const PrivacyPage = lazy(() =>
  import('./pages/LegalPages').then((m) => ({ default: m.PrivacyPage }))
);

function RouteFallback() {
  return (
    <div role="status" aria-label="Loading page" className="space-y-4">
      <div className="h-8 w-44 animate-pulse rounded-xl bg-surface" />
      <div className="h-36 w-full animate-pulse rounded-3xl border border-border bg-surface" />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="h-28 animate-pulse rounded-2xl border border-border bg-surface" />
        <div className="h-28 animate-pulse rounded-2xl border border-border bg-surface" />
      </div>
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <MediaFocusProvider>
          <BrowserRouter>
            <ScrollToTop />
            <AppShell>
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/auth" element={<AuthPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />
                  <Route path="/terms" element={<TermsPage />} />
                  <Route path="/privacy" element={<PrivacyPage />} />
                  <Route
                    path="/onboarding"
                    element={
                      <RequireAuth>
                        <OnboardingPage />
                      </RequireAuth>
                    }
                  />
                  <Route path="/bible" element={<BiblePage />} />
                  <Route path="/bible/:translation" element={<BiblePage />} />
                  <Route path="/bible/:translation/:osis" element={<BiblePage />} />
                  <Route path="/media" element={<MediaHomePage />} />
                  <Route path="/media/search" element={<MediaSearchPage />} />
                  <Route path="/media/library" element={<MediaLibraryPage />} />
                  <Route path="/media/track/:id" element={<MediaTrackDetailPage />} />
                  <Route path="/media/playlist/:id" element={<MediaCollectionPage kind="playlist" />} />
                  <Route path="/media/series/:id" element={<MediaCollectionPage kind="series" />} />
                  <Route path="/media/creator/:id" element={<MediaCreatorPage />} />
                  <Route path="/media/videos" element={<MediaVideosPage />} />
                  <Route path="/audio/:id" element={<MediaTrackDetailPage />} />
                  <Route path="/video/:id" element={<VideoDetailPage />} />
                  <Route path="/library" element={<LibraryHomePage />} />
                  <Route path="/library/search" element={<LibrarySearchPage />} />
                  <Route path="/library/shelves" element={<LibraryShelvesPage />} />
                  <Route path="/library/orders" element={<LibraryOrdersPage />} />
                  <Route path="/library/:bookId" element={<LibraryBookDetailPage />} />
                  <Route path="/library/:bookId/read" element={<LibraryBookDetailPage forceRead />} />
                  <Route
                    path="/admin/library"
                    element={
                      <RequireRole allowed={['admin', 'moderator']}>
                        <LibraryAdminPage />
                      </RequireRole>
                    }
                  />
                  <Route path="/community/*" element={<CommunityPage />} />
                  <Route path="/notebook/*" element={<NotebookPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/notifications" element={<NotificationsPage />} />
                  <Route
                    path="/admin/*"
                    element={
                      <RequireRole allowed={['moderator', 'admin']}>
                        <AdminConsolePage />
                      </RequireRole>
                    }
                  />
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </Suspense>
            </AppShell>
          </BrowserRouter>
        </MediaFocusProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
