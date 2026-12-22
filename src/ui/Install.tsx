import { c6, c9 } from './classes';
/**
 * "Add slip to this device" — only offered when the browser actually offers it.
 *
 * A PWA install prompt arrives as a `beforeinstallprompt` event, and browsers that do not
 * support it (or that already installed the app) never fire one. Showing a dead button in those
 * cases teaches the merchant that the app lies, so this component renders nothing at all until
 * the event has been captured, and says when the app is already installed.
 */

import { useEffect, useState } from 'react';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function Install() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [offlineNote, setOfflineNote] = useState<string | null>(null);
  const [iosHint, setIosHint] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
      setNote('installed — slip now opens from your home screen');
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    // A display-mode match means it is already running as an app, so there is nothing to offer.
    if (window.matchMedia?.('(display-mode: standalone)').matches) setInstalled(true);
    // iPhone and iPad Safari never fire `beforeinstallprompt`; the only way in is the Share menu.
    // Say so instead of leaving a blank space where the button would have been.
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios && !window.matchMedia?.('(display-mode: standalone)').matches) setIosHint(true);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  async function checkOfflineCopy() {
    setOfflineNote('checking…');
    try {
      if (!('serviceWorker' in navigator) || !('caches' in window)) {
        setOfflineNote('This browser keeps no offline copy — the page still works offline once loaded, but reloading needs the network.');
        return;
      }
      const ready = navigator.serviceWorker.ready;
      const reg = await Promise.race([
        ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
      ]);
      const keys = await caches.keys();
      let entries = 0;
      for (const key of keys) {
        const cache = await caches.open(key);
        entries += (await cache.keys()).length;
      }
      if (reg && entries > 0) {
        setOfflineNote(`Offline copy is cached (${entries} file${entries === 1 ? '' : 's'}). Turn on airplane mode and reopen slip once to be sure.`);
      } else {
        setOfflineNote('Nothing cached yet. Open slip once while online, then try again.');
      }
    } catch {
      setOfflineNote('Could not check the offline copy in this browser.');
    }
  }

  if (installed) {
    return (
      <div data-install="installed">
        <p className={c6}>slip is running as an installed app.</p>
        <button
          type="button"
          onClick={() => void checkOfflineCopy()}
          className="mt-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
        >
          check offline copy
        </button>
        {offlineNote && (
          <p className={c9} data-offline-note role="status">
            {offlineNote}
          </p>
        )}
      </div>
    );
  }
  if (!prompt && iosHint) {
    return (
      <p className={c9} data-install="ios-hint">
        iPhone: open in Safari, tap Share, then Add to Home Screen.
      </p>
    );
  }
  if (!prompt) return null;

  return (
    <div className="mt-2" data-install="available">
      <button
        type="button"
        onClick={async () => {
          await prompt.prompt();
          const choice = await prompt.userChoice;
          setNote(choice.outcome === 'accepted' ? 'installing…' : 'kept in the browser');
          setPrompt(null);
        }}
        className="rounded-lg border border-accent px-3 py-1.5 text-xs text-accent"
      >
        install slip on this device
      </button>
      <p className={c9}>
        Installs the same single file. It keeps working with the network off.
      </p>
      {note && <p className={c9}>{note}</p>}
    </div>
  );
}
