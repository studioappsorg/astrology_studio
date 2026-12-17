/**
 * AstrologyStudio ·
 * web/src/pwa.ts
 *
 * AstrologyStudio as an installed app (a Progressive Web App):
 *
 * registers the service worker (sw.js), which keeps a copy of the app's own files so it opens
 * quickly and full screen from a phone's home screen; holds on to the browser's offer to install
 * it, for More → Install app; and keeps the phone's status bar the colour of the title bar in light
 * and dark; and reloads it when the server has been updated.
 *
 * An installed app on a phone can stay open for days in the background, so coming back to it
 * wouldn't load a new version. Whenever it comes back to the screen (and every half hour while
 * it's showing), it asks the server which version it's running; if that's not this one, it
 * reloads, once, and opens the new version.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import { useEffect, useState } from 'preact/hooks';

declare const __APP_VERSION__: string;
/** The version of this copy of the app (written in by the build). */
export const BUILD_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';
const RELOADED = 'as-reloaded-for';
const EVERY = 30 * 60 * 1000;

/** Chrome's and Edge's install offer (not in TypeScript's DOM types). */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offer: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** Running as the installed app (from the home screen), not in a browser tab. */
export function isInstalled(): boolean {
  return matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** iPhone and iPad Safari: no install offer; it's Share → Add to Home Screen. */
export function isIos(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function startPwa(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // offered in More → Install app instead of the browser's own banner
    offer = e as InstallPrompt;
    changed();
  });
  window.addEventListener('appinstalled', () => { offer = null; changed(); });

  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
    });
  }

  // The phone's status bar matches the title bar, light or dark.
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) {
    const paint = () => {
      const colour = getComputedStyle(document.documentElement).getPropertyValue('--ui-surface').trim();
      if (colour) meta.content = colour;
    };
    paint();
    new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style', 'class'] });
  }
  document.documentElement.classList.toggle('is-installed', isInstalled());

  // A new version on the server: reload into it.
  let last = 0;
  const check = () => {
    if (document.visibilityState !== 'visible' || Date.now() - last < 15000) return;
    last = Date.now();
    void checkForUpdate();
  };
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  window.addEventListener('online', check);
  setInterval(check, EVERY);
}

/** Ask the server its version; if it's not this build's, reload into it (only once per version,
 * so a server that's half-way through updating can't set off a loop). */
export async function checkForUpdate(): Promise<boolean> {
  if (!BUILD_VERSION) return false;
  try {
    const response = await fetch('/api/v1/health', { cache: 'no-store', credentials: 'same-origin' });
    if (!response.ok) return false;
    const { version } = (await response.json()) as { version?: string };
    if (!version || version === BUILD_VERSION) return false;
    if (sessionStorage.getItem(RELOADED) === version) return false;
    sessionStorage.setItem(RELOADED, version);
    // Fetch the new service worker first, so nothing kept from the old version is used.
    const registration = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    await registration?.update().catch(() => undefined);
    location.reload();
    return true;
  } catch {
    return false; // offline, or the server is restarting: try again next time
  }
}

/** What More → Install app can do here: the browser's install offer, iOS's instructions, or
 * nothing (already installed, or a browser that can't). */
export function useInstall(): { kind: 'prompt' | 'ios' | null; install: () => Promise<void> } {
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  const kind = isInstalled() ? null : offer ? 'prompt' : isIos() ? 'ios' : null;
  const install = async () => {
    if (!offer) return;
    const asked = offer;
    await asked.prompt();
    await asked.userChoice.catch(() => undefined);
    offer = null;
    changed();
  };
  return { kind, install };
}
