/**
 * AstrologyStudio ·
 * web/src/pwa.ts
 *
 * AstrologyStudio as an installed app (a Progressive Web App):
 *
 * registers the service worker (sw.js), which keeps a copy of the app's own files so it opens
 * quickly and full screen from a phone's home screen; holds on to the browser's offer to install
 * it, for More → Install app; and keeps the phone's status bar the colour of the title bar in light
 * and dark.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import { useEffect, useState } from 'preact/hooks';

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
