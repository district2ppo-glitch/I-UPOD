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

function detectDevicePlatform(): 'android_chrome' | 'desktop_chromium' | 'other' {
  if (typeof window === 'undefined') return 'other';
  const ua = window.navigator.userAgent || '';
  const isAndroid = /Android/i.test(ua);
  const isIos = /iPad|iPhone|iPod/i.test(ua);
  const isChrome = /Chrome\/\d+/i.test(ua);
  const isEdge = /Edg\/\d+/i.test(ua);

  if (isAndroid) {
    const isOtherMobile = /EdgA|OPR|SamsungBrowser|Firefox|Brave|DuckDuckGo|wv\)/i.test(ua);
    return isChrome && !isOtherMobile ? 'android_chrome' : 'other';
  }
  if (!isIos && (isChrome || isEdge)) {
    return 'desktop_chromium';
  }
  return 'other';
}

export function usePwaInstall() {
  const [hasPrompt, setHasPrompt] = useState<boolean>(() => Boolean(deferredInstallPrompt));
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandalone());
  const [platform] = useState<'android_chrome' | 'desktop_chromium' | 'other'>(() =>
    detectDevicePlatform()
  );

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

  const isSupportedPlatform = platform === 'android_chrome' || platform === 'desktop_chromium';

  return {
    canInstall: hasPrompt && !isInstalled && isSupportedPlatform,
    isInstalled,
    platform,
    isDesktop: platform === 'desktop_chromium',
    isAndroidChrome: platform === 'android_chrome' && !isInstalled,
    triggerInstall,
  };
}
