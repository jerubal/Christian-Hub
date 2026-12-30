import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './components/ErrorBoundary';
import { reportClientError } from './lib/observability';
import './i18n';
import './index.css';
import { App } from './App';

window.addEventListener('error', (event) => {
  reportClientError('window.error', event.error ?? event.message);
});

window.addEventListener('unhandledrejection', (event) => {
  reportClientError('unhandledrejection', event.reason);
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
