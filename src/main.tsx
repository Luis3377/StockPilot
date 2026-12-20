import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { store } from './data/store';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { AppError } from './pages/ErrorScreens';

void store.init();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallback={(error) => <AppError error={error} />}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
