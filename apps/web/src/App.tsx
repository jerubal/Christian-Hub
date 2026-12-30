import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { RequireAuth, RequireRole } from './components/RouteGuards';
import { AuthProvider } from './context/AuthContext';
import { MediaFocusProvider } from './context/MediaFocusContext';
import { ThemeProvider } from './context/ThemeContext';
import { AdminConsolePage } from './pages/AdminConsolePage';
import { AuthPage } from './pages/AuthPage';
import { PrivacyPage, TermsPage } from './pages/LegalPages';
import { OnboardingPage } from './pages/OnboardingPage';
import {
  BiblePage,
  CommunityPage,
  HomePage,
  LibraryPage,
  MediaPage,
  NotFoundPage,
  NotebookPage,
} from './pages/Pages';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <MediaFocusProvider>
          <BrowserRouter>
            <AppShell>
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
                <Route path="/bible/*" element={<BiblePage />} />
                <Route path="/media" element={<MediaPage />} />
                <Route path="/audio/:id" element={<MediaPage />} />
                <Route path="/video/:id" element={<MediaPage />} />
                <Route path="/library/*" element={<LibraryPage />} />
                <Route path="/community/*" element={<CommunityPage />} />
                <Route path="/notebook/*" element={<NotebookPage />} />
                <Route path="/settings" element={<SettingsPage />} />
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
            </AppShell>
          </BrowserRouter>
        </MediaFocusProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
