import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './hooks/usePwaInstall';

createRoot(document.getElementById('root')!).render(<App />);

// Register PWA Service Worker so Google Chrome (Android & Desktop) enables "Install app"
if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        // Check for updated SW quietly in the background
        reg.update().catch(() => {});
      })
      .catch(() => {
        // Non-fatal in private windows or restricted environments
      });
  });
}
