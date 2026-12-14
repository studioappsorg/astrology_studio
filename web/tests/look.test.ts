/**
 * AstrologyStudio ·
 * web/tests/look.test.ts
 *
 * The Colours palettes: every background with every accent (and AstrologyStudio's own) keeps
 * text readable, as in StudioHub: WCAG AA, 4.5:1.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACCENTS, BACKGROUNDS, contrast, tokens, type Mode } from '../src/palette';

test('every palette meets AA for its text', () => {
  for (const mode of ['light', 'dark'] as Mode[]) {
    for (const bg of Object.keys(BACKGROUNDS[mode])) {
      for (const accent of ['app', ...ACCENTS.map(([hex]) => hex)]) {
        const t = tokens({ light: 'linen', dark: 'navy', [mode]: bg, accent }, mode);
        const where = `${mode} ${bg} ${accent}`;
        for (const on of [t.bg!, t.surface!]) {
          assert.ok(contrast(t.text!, on) >= 4.5, `text on ${where}`);
          assert.ok(contrast(t.link!, on) >= 4.5, `links on ${where}`);
        }
        assert.ok(contrast(t['accent-text']!, t['accent-soft']!) >= 4.5, `highlight text on ${where}`);
        assert.ok(contrast(t['on-accent']!, t.accent!) >= 4.5, `button text on ${where}`);
      }
    }
  }
});
