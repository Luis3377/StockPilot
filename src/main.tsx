import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { store } from './data/store';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { AppError } from './pages/ErrorScreens';
import { startUpdateChecks } from './lib/updates';
import { recordProblem } from './lib/diagnostics';

void store.init();
startUpdateChecks();
// Uncaught errors are remembered (redacted) for "Copy diagnostics".
window.addEventListener('error', (e) => recordProblem('page', e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => recordProblem('background task', e.reason));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary area="app" fallback={(error) => <AppError error={error} />}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
