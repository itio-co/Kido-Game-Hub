/**
 * Keep a dialog that has a focused text input inside the visual viewport
 * when the software keyboard (or a shrunken visual viewport) would cover it.
 *
 * Call `installDialogKeyboard()` once in the browser. It listens for focus
 * on text inputs inside `[role="dialog"]`, `dialog`, or `[data-keyboard-dialog]`,
 * and for `visualViewport` resize/scroll. Tests may set
 * `window.__NES_VISIBLE_FRAME__` and dispatch `nes-visible-frame`.
 *
 * Does not lock orientation and does not change the layout viewport, so
 * installed PWAs and landscape layouts keep their existing behaviour.
 */

import { sharedSlot } from './shared.ts';

export const VISIBLE_FRAME_EVENT = 'nes-visible-frame';
export const VISIBLE_FRAME_KEY = '__NES_VISIBLE_FRAME__';

export type VisibleFrame = {
  top: number;
  left: number;
  width: number;
  height: number;
};

export type FrameHost = {
  innerWidth: number;
  innerHeight: number;
  visualViewport?: { offsetTop: number; offsetLeft: number; width: number; height: number } | null;
} & { [VISIBLE_FRAME_KEY]?: VisibleFrame };

export type Box = { top: number; bottom: number; height: number };

export type LiftMetrics = {
  dy: number;
  maxHeight: number;
  needsScroll: boolean;
};

const SKIP_INPUT_TYPES = new Set([
  'hidden', 'button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'file', 'color', 'image',
]);

const STYLE_KEYS = ['transform', 'maxHeight', 'overflow', 'boxSizing', 'width', 'margin'] as const;

const PAD = 8;
/** Ignore URL-bar shrink (~50–70px); a software keyboard is much taller. */
export const LIFT_INSET_MIN = 80;

const slot = sharedSlot('dialog-keyboard', () => ({ installed: null as Window | null }));
let focused: HTMLElement | null = null;
let dialog: HTMLElement | null = null;
let saved: Partial<Record<(typeof STYLE_KEYS)[number], string>> | null = null;
let blurTimer = 0;

export function readVisibleFrame(win: FrameHost): VisibleFrame {
  const override = win[VISIBLE_FRAME_KEY];
  if (
    override &&
    Number.isFinite(override.width) &&
    Number.isFinite(override.height) &&
    override.width > 0 &&
    override.height > 0
  ) {
    return {
      top: Number.isFinite(override.top) ? override.top : 0,
      left: Number.isFinite(override.left) ? override.left : 0,
      width: override.width,
      height: override.height,
    };
  }
  const vv = win.visualViewport;
  if (!vv) {
    return { top: 0, left: 0, width: win.innerWidth, height: win.innerHeight };
  }
  return {
    top: vv.offsetTop,
    left: vv.offsetLeft,
    width: vv.width,
    height: vv.height,
  };
}

export function keyboardInset(win: FrameHost, frame: VisibleFrame = readVisibleFrame(win)): number {
  return Math.max(0, win.innerHeight - frame.top - frame.height);
}

export function shouldLift(win: FrameHost, frame: VisibleFrame = readVisibleFrame(win), minInset = LIFT_INSET_MIN): boolean {
  if (keyboardInset(win, frame) >= minInset) return true;
  if (frame.top >= 24) return true;
  if (win.innerWidth - frame.width - frame.left >= 24) return true;
  return false;
}

export function liftMetrics(rect: Box, frame: VisibleFrame, pad = PAD): LiftMetrics {
  const top = frame.top + pad;
  const bottom = frame.top + frame.height - pad;
  const avail = Math.max(0, bottom - top);
  if (rect.height >= avail) {
    return { dy: top - rect.top, maxHeight: avail, needsScroll: true };
  }
  let dy = 0;
  if (rect.bottom > bottom) dy = bottom - rect.bottom;
  if (rect.top + dy < top) dy = top - rect.top;
  return { dy, maxHeight: avail, needsScroll: false };
}

export function isTextInput(el: EventTarget | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) {
    return !SKIP_INPUT_TYPES.has((el.type || 'text').toLowerCase());
  }
  return el.isContentEditable;
}

export function findKeyboardDialog(el: Element | null): HTMLElement | null {
  if (!el) return null;
  return el.closest('[role="dialog"], dialog, [data-keyboard-dialog]');
}

function currentTransformY(el: HTMLElement): number {
  const raw = el.style.transform;
  const m = /translateY\((-?\d+(?:\.\d+)?)px\)/.exec(raw);
  return m ? Number(m[1]) : 0;
}

function remember(el: HTMLElement): void {
  if (saved) return;
  saved = {};
  for (const key of STYLE_KEYS) saved[key] = el.style[key];
}

function restore(el: HTMLElement): void {
  if (!saved) {
    el.removeAttribute('data-keyboard-lifted');
    return;
  }
  for (const key of STYLE_KEYS) el.style[key] = saved[key] ?? '';
  saved = null;
  el.removeAttribute('data-keyboard-lifted');
}

function measure(el: HTMLElement): Box {
  const rect = el.getBoundingClientRect();
  return { top: rect.top, bottom: rect.bottom, height: rect.height };
}

function applyLift(el: HTMLElement, frame: VisibleFrame): void {
  remember(el);
  // Measure without the previous translate so successive syncs stay idempotent.
  const prevY = currentTransformY(el);
  if (prevY) el.style.transform = saved?.transform ?? '';
  let m = liftMetrics(measure(el), frame);
  el.style.boxSizing = 'border-box';
  el.style.maxHeight = `${Math.max(0, m.maxHeight)}px`;
  el.style.overflow = 'auto';
  el.style.margin = '0';
  el.setAttribute('data-keyboard-lifted', m.needsScroll ? 'scroll' : '1');
  // Compact CSS (e.g. JoinRoom) may shrink the card once the attribute is set.
  void el.offsetHeight;
  m = liftMetrics(measure(el), frame);
  const transform = saved?.transform ? `${saved.transform} translateY(${m.dy}px)` : `translateY(${m.dy}px)`;
  el.style.transform = m.dy ? transform : (saved?.transform ?? '');
  el.setAttribute('data-keyboard-lifted', m.needsScroll ? 'scroll' : '1');
}

function scrollPartsIntoView(el: HTMLElement, focusedEl: HTMLElement, frame: VisibleFrame): void {
  const buttons = [...el.querySelectorAll('button')].filter((b) => b instanceof HTMLElement && b.offsetParent !== null) as HTMLElement[];
  const parts = [focusedEl, ...buttons];
  const top = Math.min(...parts.map((p) => p.getBoundingClientRect().top));
  const bottom = Math.max(...parts.map((p) => p.getBoundingClientRect().bottom));
  const availTop = frame.top + PAD;
  const availBottom = frame.top + frame.height - PAD;
  if (top >= availTop - 0.5 && bottom <= availBottom + 0.5) return;
  if (bottom - top <= availBottom - availTop) {
    el.scrollTop += top < availTop ? top - availTop : bottom - availBottom;
    return;
  }
  try {
    focusedEl.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  } catch {
    focusedEl.scrollIntoView(true);
  }
}

function clearLift(): void {
  if (dialog) restore(dialog);
  dialog = null;
}

function sync(): void {
  const win = slot.installed;
  if (!win || !focused || !focused.isConnected) {
    if (dialog) clearLift();
    return;
  }
  const next = findKeyboardDialog(focused);
  if (!next) {
    if (dialog) clearLift();
    return;
  }
  if (dialog && dialog !== next) restore(dialog);
  dialog = next;
  const frame = readVisibleFrame(win);
  if (!shouldLift(win, frame)) {
    restore(dialog);
    dialog = next;
    return;
  }
  applyLift(dialog, frame);
  const inset = keyboardInset(win, frame);
  win.document.documentElement.style.setProperty('--keyboard-inset', `${Math.round(inset)}px`);
  const target = focused;
  const host = dialog;
  requestAnimationFrame(() => {
    if (focused !== target || dialog !== host) return;
    scrollPartsIntoView(host, target, frame);
  });
}

function onFocusIn(e: Event): void {
  if (!isTextInput(e.target)) return;
  if (blurTimer) {
    window.clearTimeout(blurTimer);
    blurTimer = 0;
  }
  focused = e.target;
  sync();
}

function onFocusOut(e: Event): void {
  if (e.target !== focused) return;
  focused = null;
  if (blurTimer) window.clearTimeout(blurTimer);
  // iOS blurs between inputs; wait before dropping the lift.
  blurTimer = window.setTimeout(() => {
    blurTimer = 0;
    if (!focused) clearLift();
  }, 300);
}

function onViewport(): void {
  sync();
}

/** Idempotent. Returns a disposer that only runs if this call still owns the listeners. */
export function installDialogKeyboard(win: Window = window): () => void {
  if (typeof win === 'undefined' || typeof win.addEventListener !== 'function') {
    return () => {};
  }
  if (slot.installed === win) {
    return () => {};
  }
  if (slot.installed && slot.installed !== win) {
    // Tests may install against a different window; drop the previous one.
  }
  slot.installed = win;
  win.addEventListener('focusin', onFocusIn);
  win.addEventListener('focusout', onFocusOut);
  win.addEventListener(VISIBLE_FRAME_EVENT, onViewport);
  win.visualViewport?.addEventListener('resize', onViewport);
  win.visualViewport?.addEventListener('scroll', onViewport);
  win.addEventListener('resize', onViewport);
  return () => {
    if (slot.installed !== win) return;
    win.removeEventListener('focusin', onFocusIn);
    win.removeEventListener('focusout', onFocusOut);
    win.removeEventListener(VISIBLE_FRAME_EVENT, onViewport);
    win.visualViewport?.removeEventListener('resize', onViewport);
    win.visualViewport?.removeEventListener('scroll', onViewport);
    win.removeEventListener('resize', onViewport);
    if (blurTimer) win.clearTimeout(blurTimer);
    blurTimer = 0;
    focused = null;
    clearLift();
    slot.installed = null;
  };
}
