import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { MediaFocusProvider } from './context/MediaFocusContext';
import { ThemeProvider } from './context/ThemeContext';
import {
  BiblePage,
  CommunityPage,
  HomePage,
  LibraryPage,
  MediaPage,
  NotFoundPage,
  NotebookPage,
  SettingsPage,
} from './pages/Pages';

export function App() {
  return (
    <ThemeProvider>
      <MediaFocusProvider>
        <BrowserRouter>
          <AppShell>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/bible/*" element={<BiblePage />} />
              <Route path="/media" element={<MediaPage />} />
              <Route path="/audio/:id" element={<MediaPage />} />
              <Route path="/video/:id" element={<MediaPage />} />
              <Route path="/library/*" element={<LibraryPage />} />
              <Route path="/community/*" element={<CommunityPage />} />
              <Route path="/notebook/*" element={<NotebookPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </AppShell>
        </BrowserRouter>
      </MediaFocusProvider>
    </ThemeProvider>
  );
}
