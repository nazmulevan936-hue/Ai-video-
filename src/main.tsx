import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Clean up any stale dev service worker that could cause blank screens / reload loops on iOS Safari
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (!import.meta.env.PROD) {
    try {
      navigator.serviceWorker
        .getRegistrations?.()
        .then((regs) => {
          regs.forEach((reg) => {
            try {
              void reg.unregister();
            } catch {
              // ignore
            }
          });
        })
        .catch(() => {
          // ignore sandboxed iframe SecurityError
        });
    } catch {
      // ignore
    }
  } else {
    window.addEventListener('load', () => {
      try {
        navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => {
          console.warn('PWA service worker registration skipped:', err);
        });
      } catch {
        // ignore sandboxed iframe SecurityError
      }
    });
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>
  );
}
