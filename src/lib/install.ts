import { useEffect, useState } from 'react';

/**
 * Permanent "Install App" support.
 *
 * Browsers fire `beforeinstallprompt` only once (and never again after the
 * user dismisses it), so we capture it as soon as this module loads —
 * main.tsx imports it before rendering — stash the event, and let our own
 * Install button trigger it whenever the user taps. If no prompt is
 * available (already dismissed, iOS Safari, desktop), the button falls back
 * to step-by-step instructions instead of being dead.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let appInstalled = false;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => fn());
}

export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    appInstalled = true;
    deferredPrompt = null;
    notify();
  });
  // Re-render subscribers if the display mode flips (e.g. launched installed).
  window.matchMedia('(display-mode: standalone)')
    .addEventListener?.('change', notify);
}

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

export function useInstall(): {
  /** True when a native install prompt is ready to show. */
  canPrompt: boolean;
  /** True when already running as the installed app (hide the button). */
  installed: boolean;
  /** Show the native prompt; 'unavailable' means show instructions instead. */
  promptInstall: () => Promise<InstallOutcome>;
} {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((v) => v + 1);
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, []);

  const promptInstall = async (): Promise<InstallOutcome> => {
    if (!deferredPrompt) return 'unavailable';
    const evt = deferredPrompt;
    // A deferred prompt can only be used once, whatever the user chooses.
    deferredPrompt = null;
    notify();
    try {
      await evt.prompt();
      const choice = await evt.userChoice;
      if (choice.outcome === 'accepted') appInstalled = true;
      notify();
      return choice.outcome;
    } catch {
      return 'unavailable';
    }
  };

  return {
    canPrompt: deferredPrompt !== null,
    installed: appInstalled || isStandalone(),
    promptInstall,
  };
}
