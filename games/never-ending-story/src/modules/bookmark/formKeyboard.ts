/**
 * Keep the Book Mark form usable when the software keyboard shrinks the visual viewport.
 *
 * This is a local fallback. minigame-core 1.7.3 adds `installDialogKeyboard` (NEG-57,
 * branch cursor/nes-dialog-keyboard, 69d10f17). That helper is not on this 0.7.7-based
 * tree. After rebase, keep `data-keyboard-dialog` on the form and prefer the shared
 * helper (already installed by `share` once 1.7.3 ships).
 *
 * Same test hook as the shared helper: `window.__NES_VISIBLE_FRAME__` and `nes-visible-frame`.
 */

export const VISIBLE_FRAME_EVENT = 'nes-visible-frame';
export const VISIBLE_FRAME_KEY = '__NES_VISIBLE_FRAME__';
const MIN_INSET = 80;
const PAD = 12;

type Frame = { top: number; left: number; width: number; height: number };

function readFrame(win: Window): Frame {
  const override = (win as Window & { [VISIBLE_FRAME_KEY]?: Frame })[VISIBLE_FRAME_KEY];
  if (override && override.width > 0 && override.height > 0) {
    return { top: override.top || 0, left: override.left || 0, width: override.width, height: override.height };
  }
  const vv = win.visualViewport;
  if (!vv) return { top: 0, left: 0, width: win.innerWidth, height: win.innerHeight };
  return { top: vv.offsetTop, left: vv.offsetLeft, width: vv.width, height: vv.height };
}

function keyboardInset(win: Window, frame: Frame): number {
  return Math.max(0, win.innerHeight - frame.top - frame.height);
}

function isTextInput(el: EventTarget | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) {
    const type = (el.type || 'text').toLowerCase();
    return type !== 'hidden' && type !== 'button' && type !== 'submit' && type !== 'checkbox' && type !== 'radio';
  }
  return el.isContentEditable;
}


function reveal(root: HTMLElement, focused: HTMLElement, frame: Frame): void {
  const top = frame.top + PAD;
  const bottom = frame.top + frame.height - PAD;
  const field = focused.getBoundingClientRect();
  const actionsEl = root.querySelector('.actions');
  const actions = actionsEl instanceof HTMLElement ? actionsEl.getBoundingClientRect() : null;
  const needBottom = actions ? Math.max(field.bottom, actions.bottom) : field.bottom;
  if (field.top >= top - 0.5 && needBottom <= bottom + 0.5) return;
  const span = needBottom - field.top;
  if (actions && span + PAD * 2 <= frame.height) {
    root.scrollTop += needBottom - bottom;
    return;
  }
  try {
    focused.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  } catch {
    focused.scrollIntoView(true);
  }
}

/** Listen on `root` (the Book Mark page) and pad/scroll so a focused field stays in the visible frame. */
export function installBookmarkKeyboard(root: HTMLElement, win: Window = window): () => void {
  const sync = (): void => {
    if (!root.isConnected) return;
    const frame = readFrame(win);
    const inset = keyboardInset(win, frame);
    const lift = inset >= MIN_INSET || frame.top >= 24;
    root.style.paddingBottom = lift ? `${Math.round(inset + PAD)}px` : '';
    root.style.boxSizing = 'border-box';
    root.setAttribute('data-keyboard-inset', lift ? String(Math.round(inset)) : '0');
    const focused = win.document.activeElement;
    if (!(focused instanceof HTMLElement) || !root.contains(focused) || !isTextInput(focused)) return;
    reveal(root, focused, frame);
  };

  const onFocusIn = (event: Event): void => {
    if (isTextInput(event.target)) sync();
  };
  const onViewport = (): void => {
    sync();
  };

  root.addEventListener('focusin', onFocusIn);
  win.addEventListener(VISIBLE_FRAME_EVENT, onViewport);
  win.visualViewport?.addEventListener('resize', onViewport);
  win.visualViewport?.addEventListener('scroll', onViewport);
  win.addEventListener('resize', onViewport);
  return () => {
    root.removeEventListener('focusin', onFocusIn);
    win.removeEventListener(VISIBLE_FRAME_EVENT, onViewport);
    win.visualViewport?.removeEventListener('resize', onViewport);
    win.visualViewport?.removeEventListener('scroll', onViewport);
    win.removeEventListener('resize', onViewport);
    root.style.paddingBottom = '';
    root.removeAttribute('data-keyboard-inset');
  };
}
