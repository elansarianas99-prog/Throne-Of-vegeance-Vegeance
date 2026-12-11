import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let cachedPrompt: BeforeInstallPromptEvent | null = null;
let cachedInstalled = false;
const promptListeners = new Set<() => void>();

function notifyPromptListeners() {
  for (const fn of promptListeners) fn();
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    cachedPrompt = e as BeforeInstallPromptEvent;
    notifyPromptListeners();
  });
  window.addEventListener('appinstalled', () => {
    cachedInstalled = true;
    cachedPrompt = null;
    notifyPromptListeners();
  });
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => cachedPrompt
  );
  const [isInstalled, setIsInstalled] = useState(() => cachedInstalled);
  const [isIOS, setIsIOS] = useState(false);
  const [inIframe, setInIframe] = useState(false);
  const [installIntent, setInstallIntent] = useState(false);

  useEffect(() => {
    const isStandalone =
      cachedInstalled ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    try {
      setInIframe(window.self !== window.top);
    } catch {
      setInIframe(true);
    }

    try {
      setInstallIntent(new URLSearchParams(window.location.search).get('install') === '1');
    } catch {
      setInstallIntent(false);
    }

    const sync = () => {
      setDeferredPrompt(cachedPrompt);
      if (cachedInstalled) setIsInstalled(true);
    };
    sync();
    promptListeners.add(sync);

    return () => {
      promptListeners.delete(sync);
    };
  }, []);

  const install = async () => {
    const promptEvt = deferredPrompt || cachedPrompt;
    if (!promptEvt) return false;
    try {
      await promptEvt.prompt();
      const { outcome } = await promptEvt.userChoice;
      if (outcome === 'accepted') {
        cachedInstalled = true;
        cachedPrompt = null;
        setIsInstalled(true);
        setDeferredPrompt(null);
        notifyPromptListeners();
        return true;
      }
    } catch {
      // ignore cancelled/invalid prompt
    }
    return false;
  };

  return {
    isInstallable: !!(deferredPrompt || cachedPrompt),
    isInstalled,
    isIOS,
    inIframe,
    installIntent,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export function usePWAUpdate() {
  const [updateReady, setUpdateReady] = useState(false);
  const [applyFn, setApplyFn] = useState<(() => Promise<void>) | null>(null);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    let checkUpdateHandler: (() => void) | null = null;
    let timerId: number | null = null;

    try {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          setUpdateReady(true);
        },
        onRegisterError() {
          // Ignore SW registration errors so desktop/web startup is never blocked
        },
        onRegisteredSW(_swUrl, registration) {
          if (!registration) return;
          const checkUpdate = () => {
            registration.update().catch(() => {
              // ignore offline check error
            });
          };
          checkUpdate();
          checkUpdateHandler = checkUpdate;
          window.addEventListener('focus', checkUpdate);
          timerId = window.setInterval(checkUpdate, 20 * 60 * 1000);
        },
      });
      setApplyFn(() => () => updateSW(true));
    } catch {
      // Service worker unsupported on very old WebViews; app still runs normally
    }

    return () => {
      if (checkUpdateHandler) {
        window.removeEventListener('focus', checkUpdateHandler);
      }
      if (timerId !== null) {
        window.clearInterval(timerId);
      }
    };
  }, []);

  const applyUpdate = async () => {
    if (applyFn) {
      await applyFn();
    } else {
      window.location.reload();
    }
  };

  return { updateReady, applyUpdate };
}
