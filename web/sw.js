/*
 * AstrologyStudio ·
 * web/sw.js
 *
 * The service worker that makes AstrologyStudio an installable app (see src/pwa.ts).
 *
 * It keeps a copy of the app's own files (the page, script, styles, fonts and icons) and always
 * asks the server first, so you get the newest version whenever you're online and the copy only
 * when you aren't. It never touches /api/: charts, accounts and everything else you see come
 * straight from the server every time, and nothing of yours is stored here.
 *
 * The build (scripts/build.mjs) writes the app's version into CACHE, so each release starts a
 * fresh copy and clears the old one.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

const CACHE = 'astrologystudio-__VERSION__';
const SHELL = [
  '/',
  '/index.html',
  '/app.js',
  '/styles.css',
  '/theme-boot.js',
  '/manifest.webmanifest',
  '/fonts/StudioAstroGlyphs.woff2',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/favicon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('astrologystudio-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Network first; the kept copy when offline. Every page of the app is index.html.
  const navigation = request.mode === 'navigate';
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          const key = navigation ? '/index.html' : request;
          caches.open(CACHE).then((cache) => cache.put(key, copy)).catch(() => undefined);
        }
        return response;
      })
      .catch(() => caches.match(navigation ? '/index.html' : request)
        .then((kept) => kept || (navigation ? caches.match('/') : undefined))
        .then((kept) => kept || Response.error())),
  );
});
