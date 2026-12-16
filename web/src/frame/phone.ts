/**
 * AstrologyStudio ·
 * web/src/frame/phone.ts
 *
 * Whether the app is on a phone-sized screen (760px wide or narrower, the same line the styles
 * use), so the frame can swap its desktop menus and tabs for a phone's top bar and bottom bar.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import { useEffect, useState } from 'preact/hooks';

export const PHONE_QUERY = '(max-width: 760px)';
const query = () => (typeof matchMedia === 'function' ? matchMedia(PHONE_QUERY) : null);

export function usePhone(): boolean {
  const [phone, setPhone] = useState(() => query()?.matches ?? false);
  useEffect(() => {
    const q = query();
    if (!q) return;
    const on = () => setPhone(q.matches);
    on();
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return phone;
}
