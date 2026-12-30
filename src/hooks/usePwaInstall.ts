import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

// Capture beforeinstallprompt early at module evaluation so it is never missed before React mounts
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    deferredInstallPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    notifyListeners();
  });
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    Boolean(nav.standalone)
  );
}

function detectAndroidChrome(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  const isAndroid = /Android/i.test(ua);
  const isChrome = /Chrome\/\d+/i.test(ua);
  const isOtherBrowser = /EdgA|OPR|SamsungBrowser|Firefox|Brave|DuckDuckGo|wv\)/i.test(ua);
  return isAndroid && isChrome && !isOtherBrowser;
}

export function usePwaInstall() {
  const [hasPrompt, setHasPrompt] = useState<boolean>(() => Boolean(deferredInstallPrompt));
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandalone());
  const [isAndroidChrome] = useState<boolean>(() => detectAndroidChrome());

  useEffect(() => {
    const sync = () => {
      setHasPrompt(Boolean(deferredInstallPrompt));
      setIsInstalled(detectStandalone());
    };
    listeners.add(sync);
    const mq = window.matchMedia('(display-mode: standalone)');
    const onMq = () => sync();
    mq.addEventListener?.('change', onMq);
    sync();
    return () => {
      listeners.delete(sync);
      mq.removeEventListener?.('change', onMq);
    };
  }, []);

  const triggerInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = deferredInstallPrompt;
    if (!promptEvent) return 'unavailable';
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        deferredInstallPrompt = null;
        setHasPrompt(false);
        setIsInstalled(true);
        notifyListeners();
      }
      return choice.outcome;
    } catch {
      return 'unavailable';
    }
  }, []);

  return {
    canInstall: hasPrompt && !isInstalled && isAndroidChrome,
    isInstalled,
    isAndroidChrome: isAndroidChrome && !isInstalled,
    triggerInstall,
  };
}
