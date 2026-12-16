/**
 * AstrologyStudio ·
 * web/src/components/Workspace.tsx
 *
 * The chart workspace:
 *
 * one panel on the left holding everything you read and set, and the chart or dial (or a report
 * about it) filling the rest of the screen, with an optional bar of tabs across the top of the
 * chart side and things docked on the stage under it. Drag the edge between them (or focus it and
 * use the arrow keys) to resize the panel; double-click puts it back. The width is remembered.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { getPref, setPref } from '../prefs';
import { toCss, zoom } from '../zoom';

const KEY = 'panel-width';
const DEFAULT = 400;
const MIN = 300;
const MAX = 760;
const isWidth = (v: unknown): v is number => typeof v === 'number' && v >= MIN && v <= MAX;

export function Workspace({ panel, children, stageFooter, bar, above, dock, report }: {
  panel: ComponentChildren;
  children: ComponentChildren;
  stageFooter?: ComponentChildren;
  /** A bar across the top of the stage only (the chart screen's report tabs); the panel runs up past it. */
  bar?: ComponentChildren;
  /** A row over the bar (the chart's views, when it has more than one). */
  above?: ComponentChildren;
  /** Things that sit on the stage under the bar: left and right of the chart, or above a report. */
  dock?: ComponentChildren;
  /** The stage holds a report rather than a chart: the app's own colours, and no background slider. */
  report?: boolean;
}) {
  const [width, setWidth] = useState(() => getPref(KEY, DEFAULT, isWidth));
  const resize = (value: number) => {
    const room = toCss(window.innerWidth) - 420; // the chart keeps at least this much
    const next = Math.round(Math.max(MIN, Math.min(MAX, room, value)));
    setWidth(next);
    setPref(KEY, next);
  };
  return (
    <div class="workspace" style={{ '--panel-width': `${width}px` }}>
      <aside class="workspace__panel">{panel}</aside>
      <Handle width={width} onResize={resize} />
      <div class="workspace__main">
        {above}
        {bar && <div class="workspace__bar">{bar}</div>}
        <Body dock={dock} report={!!report} footer={stageFooter}>{children}</Body>
      </div>
    </div>
  );
}

/** Under the bar: the chart cards (chart 1 and chart 2), then the chart or the report.
 *
 * The cards are drawn once, here, for every tab, so they sit in exactly the same place whichever
 * tab is open: in the top corners, the same width, the same distance from each edge. What's under
 * them makes room for them: a report starts below them; the chart sits between them when the
 * stage is wide enough, or below them when it isn't. */
function Body({ dock, report, footer, children }: {
  dock?: ComponentChildren; report: boolean; footer?: ComponentChildren; children: ComponentChildren;
}) {
  const body = useRef<HTMLDivElement>(null);
  const cards = useRef<HTMLDivElement>(null);
  const [dockHeight, setDockHeight] = useState(0);
  const [row, setRow] = useState(false);
  useEffect(() => {
    const el = body.current;
    const docked = cards.current;
    if (!el || !docked) { setDockHeight(0); return; }
    // Measured rather than a size container query: size containment on the stage made the dial
    // flicker while its pointer was dragged.
    const observer = new ResizeObserver(() => {
      setDockHeight(Math.round(docked.getBoundingClientRect().height / zoom()));
      const { width, height } = el.getBoundingClientRect();
      setRow(width / zoom() < 760 || width / Math.max(height, 1) < 1.45);
    });
    observer.observe(el);
    observer.observe(docked);
    return () => observer.disconnect();
  }, [!!dock]);
  const style = dock ? { '--dock-height': `${dockHeight}px` } : undefined;
  return (
    <div ref={body} class={`workspace__body${dock ? ' has-dock' : ''}${dock && (row || report) ? ' dock-above' : ''}`} style={style}>
      {dock && <div ref={cards} class="workspace__dock">{dock}</div>}
      {report
        ? <section class="workspace__report">{children}</section>
        : (
          <section class="workspace__stage">
            <div class="workspace__chart">{children}</div>
            {footer && <div class="workspace__footer">{footer}</div>}
          </section>
        )}
    </div>
  );
}

function Handle({ width, onResize }: { width: number; onResize: (w: number) => void }) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  const [active, setActive] = useState(false);
  const end = () => { drag.current = null; setActive(false); };
  return (
    <div class={`splitter${active ? ' is-active' : ''}`} role="separator" aria-orientation="vertical"
         aria-label="Resize the panel" aria-valuenow={width} aria-valuemin={MIN} aria-valuemax={MAX} tabIndex={0}
         title="Drag to resize. Double-click to reset."
         onPointerDown={(e) => {
           if (e.button !== 0) return;
           e.preventDefault();
           e.currentTarget.setPointerCapture(e.pointerId);
           drag.current = { x: e.clientX, width };
           setActive(true);
         }}
         onPointerMove={(e) => drag.current && onResize(drag.current.width + toCss(e.clientX - drag.current.x))}
         onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
         onDblClick={() => onResize(DEFAULT)}
         onKeyDown={(e) => {
           const step = e.shiftKey ? 64 : 16;
           const next = ({ ArrowLeft: width - step, ArrowRight: width + step, Home: MIN, End: MAX } as Record<string, number>)[e.key];
           if (next === undefined) return;
           e.preventDefault();
           onResize(next);
         }} />
  );
}

/** A handle between two side-by-side panels (as in a report): drag it left or right, or use the
 * arrow keys; double-click puts it back to `reset`. */
export function SplitHandle({ value, min, max, reset, label, onResize }: {
  value: number; min: number; max: number; reset: number; label: string; onResize: (value: number) => void;
}) {
  const drag = useRef<{ x: number; value: number } | null>(null);
  const [active, setActive] = useState(false);
  const end = () => { drag.current = null; setActive(false); };
  return (
    <div class={`split-handle${active ? ' is-active' : ''}`} role="separator" aria-orientation="vertical"
         aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={Math.round(min)} aria-valuemax={Math.round(max)} tabIndex={0}
         title="Drag to resize. Double-click to reset."
         onPointerDown={(e) => {
           if (e.button !== 0) return;
           e.preventDefault();
           e.currentTarget.setPointerCapture(e.pointerId);
           drag.current = { x: e.clientX, value };
           setActive(true);
         }}
         onPointerMove={(e) => drag.current && onResize(drag.current.value + toCss(e.clientX - drag.current.x))}
         onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
         onDblClick={() => onResize(reset)}
         onKeyDown={(e) => {
           const step = e.shiftKey ? 64 : 16;
           const next = ({ ArrowLeft: value - step, ArrowRight: value + step, Home: min, End: max } as Record<string, number>)[e.key];
           if (next === undefined) return;
           e.preventDefault();
           onResize(next);
         }}>
      <span class="split-handle__grip" aria-hidden="true" />
    </div>
  );
}

/** A titled, collapsible block in the panel. */
export function PanelSection({ title, children, open = true }: { title: string; children: ComponentChildren; open?: boolean }) {
  return (
    <details class="panel-section" open={open}>
      <summary>{title}</summary>
      <div class="panel-section__body">{children}</div>
    </details>
  );
}
