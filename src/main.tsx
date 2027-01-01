import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Recover cleanly when a newly deployed build replaces old hashed Vite chunks
// while a user still has an open tab from the previous deployment.
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    try {
      const last = Number(window.sessionStorage.getItem('iupod_chunk_reload_at') || '0');
      const now = Date.now();
      if (!Number.isFinite(last) || now - last >= 15000) {
        window.sessionStorage.setItem('iupod_chunk_reload_at', String(now));
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  });
}

// Register PWA Service Worker immediately on boot (never wait for window 'load',
// which can be delayed by external fonts or large wallpapers on mobile data).
if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1')
) {
  navigator.serviceWorker
    .register('/sw.js', { scope: '/', updateViaCache: 'none' })
    .then((reg) => {
      reg.update().catch(() => {});
    })
    .catch(() => {
      // Non-fatal in private windows or restricted environments
    });
}

createRoot(document.getElementById('root')!).render(<App />);
