/**
 * AstrologyStudio ·
 * web/src/components/LookPicker.tsx
 *
 * Colours: the palette button's popup in the title bar.
 *
 * A light background, a dark background and an accent colour, as in the Studio Apps (StudioHub's
 * Appearance). Each choice shows, and is kept, straight away; small previews show light and dark
 * side by side. "Standard colours" goes back to AstrologyStudio's own.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { ACCENTS, BACKGROUNDS, chooseLook, currentLook, STANDARD, tokens, type Look, type Mode } from '../look';
import { Button } from '../ui';
import { Modal, ModalBody, ModalFooter } from './Modal';

/** The palette: a drawing in the colour of the text around it. */
export function PaletteIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"
         stroke-linejoin="round" aria-hidden="true">
      <path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z" />
      <circle cx="7.5" cy="11" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="10" cy="7.3" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="7.3" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="17.2" cy="11" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function LookPicker({ onClose }: { onClose: () => void }) {
  const [mine, setMine] = useState<Look | null>(currentLook);
  const now: Look = mine ?? STANDARD;
  const custom = now.accent !== 'app' && !ACCENTS.some(([hex]) => hex === now.accent);
  const choose = (patch: Partial<Look>) => {
    const next = { ...now, ...patch };
    setMine(next);
    chooseLook(next);
  };
  const reset = () => { setMine(null); chooseLook(null); };
  const accentName = now.accent === 'app' ? "AstrologyStudio's own" : custom ? `#${now.accent}` : ACCENTS.find(([hex]) => hex === now.accent)?.[1];

  return (
    <Modal title="Colours" onClose={onClose} wide>
      <ModalBody>
        <p class="muted small">The same palettes as the Studio Apps. Each choice shows straight away and is kept for your account.
          The chart's own colours come from its theme (My View → Appearance).</p>
        <div class="look__rows">
          {(['light', 'dark'] as Mode[]).map((mode) => (
            <Row key={mode} label={mode === 'light' ? 'Light background' : 'Dark background'}>
              {Object.entries(BACKGROUNDS[mode]).map(([id, b]) => (
                <label key={id} class={`look__bg${mine && now[mode] === id ? ' is-chosen' : ''}`} style={{ background: b.bg, color: b.text }}>
                  <input type="radio" class="visually-hidden" name={`look-${mode}`} checked={!!mine && now[mode] === id}
                         onChange={() => choose({ [mode]: id })} />
                  {b.name}
                </label>
              ))}
            </Row>
          ))}
          <Row label="Accent colour" hint={mine ? accentName : undefined}>
            <div class="look__dots">
              <label class={`look__dot look__dot--app${mine && now.accent === 'app' ? ' is-chosen' : ''}`} title="AstrologyStudio's own">
                <input type="radio" class="visually-hidden" name="look-accent" aria-label="AstrologyStudio's own"
                       checked={!!mine && now.accent === 'app'} onChange={() => choose({ accent: 'app' })} />
              </label>
              {ACCENTS.map(([hex, name]) => (
                <label key={hex} class={`look__dot${mine && now.accent === hex ? ' is-chosen' : ''}`} title={name} style={{ background: `#${hex}` }}>
                  <input type="radio" class="visually-hidden" name="look-accent" aria-label={name}
                         checked={!!mine && now.accent === hex} onChange={() => choose({ accent: hex })} />
                </label>
              ))}
              <label class={`btn look__custom${mine && custom ? ' is-chosen' : ''}`}>
                <input type="color" value={`#${now.accent === 'app' ? 'b4532f' : now.accent}`}
                       onChange={(e) => choose({ accent: e.currentTarget.value.slice(1).toLowerCase() })} />
                Your own
              </label>
            </div>
          </Row>
        </div>
        <div class="look__previews">
          <Preview look={now} mode="light" />
          <Preview look={now} mode="dark" />
        </div>
      </ModalBody>
      <ModalFooter>
        <span class="muted small modal__note">{mine ? 'Your colours' : 'Standard colours'}</span>
        <Button onClick={reset} disabled={!mine}>Standard colours</Button>
        <Button variant="primary" onClick={onClose}>Done</Button>
      </ModalFooter>
    </Modal>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string | undefined; children: ComponentChildren }) {
  return (
    <fieldset class="look__row">
      <legend class="visually-hidden">{label}</legend>
      <div aria-hidden="true">
        <strong>{label}</strong>
        {hint && <div class="muted small">{hint}</div>}
      </div>
      <div class="look__control">{children}</div>
    </fieldset>
  );
}

/** A small page in light or dark, so both can be seen at once. */
function Preview({ look, mode }: { look: Look; mode: Mode }) {
  const t = tokens(look, mode);
  return (
    <div class="look__preview" aria-hidden="true" style={{ background: t.bg, borderColor: t.border, color: t.text }}>
      <div class="look__page" style={{ background: t.surface, borderColor: t.border }}>
        <strong>{mode === 'light' ? 'Light' : 'Dark'}</strong>
        <div>Some text and <span style={{ color: t.link, textDecoration: 'underline' }}>a link</span></div>
        <div class="look__note" style={{ background: t['accent-soft'], color: t['accent-text'], borderColor: t.accent }}>A highlight</div>
        <span class="look__button" style={{ background: t.accent, color: t['on-accent'] }}>Save</span>
      </div>
    </div>
  );
}
