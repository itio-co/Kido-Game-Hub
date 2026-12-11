/**
 * In-app browsers (LINE, Facebook, Messenger, Instagram...) are not a place to play: LINE for iOS shows the page as
 * a sheet that closes on a downward drag, their storage is separate from Safari/Chrome, and the Web APIs differ.
 * LINE (`nes-block-line-inapp-browser`, #119): the game never starts there, for every player, whatever the flag.
 * Other in-app browsers: behind the policy flag `feature:block-inapp-browser` (God only today) the game does not start:
 *  - LINE: reload the same URL with `openExternalBrowser=1`, which LINE opens in the default browser
 *    (https://developers.line.biz/en/docs/messaging-api/using-line-url-scheme/ , not for LIFF URLs);
 *  - everything else, or LINE when that did not leave (param already present): a "open in your browser" screen.
 * Pure helpers; main.ts wires them. Never touches the LINE login callback (its state lives in this browser).
 */
export const EXTERNAL_PARAM = 'openExternalBrowser';
export const FORCE_PARAM = 'blockinapp';
export const BLOCK_FLAG = 'feature:block-inapp-browser';

export type InAppKind = 'line' | 'facebook' | 'messenger' | 'instagram' | 'wechat' | 'kakaotalk' | 'tiktok' | 'snapchat';
export type Gate =
  | { action: 'pass' }
  | { action: 'redirect'; kind: InAppKind; to: string; url: string }
  | { action: 'block'; kind: InAppKind; url: string };

/** Which in-app browser the user agent says this is, or null for a normal browser. Cheap UA checks only. */
export function detectInAppBrowser(ua: string): InAppKind | null {
  if (/\bLine\//i.test(ua)) return 'line';
  if (/Messenger|FB_IAB\/MESSENGER/i.test(ua)) return 'messenger';
  if (/\b(FBAN|FBAV|FB_IAB|FBIOS|FBSS)\b/.test(ua)) return 'facebook';
  if (/\bInstagram\b/i.test(ua)) return 'instagram';
  if (/MicroMessenger/i.test(ua)) return 'wechat';
  if (/KAKAOTALK/i.test(ua)) return 'kakaotalk';
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return 'tiktok';
  if (/Snapchat/i.test(ua)) return 'snapchat';
  return null;
}

export const isIos = (ua: string): boolean => /\b(iPhone|iPad|iPod)\b/i.test(ua);
export const isAndroid = (ua: string): boolean => /\bAndroid\b/i.test(ua);

/** Same URL (path, other query such as `invite=`, hash) plus `openExternalBrowser=1`. */
export function externalUrl(href: string): string {
  const u = new URL(href);
  u.searchParams.set(EXTERNAL_PARAM, '1');
  return u.toString();
}

/** The link to hand to another browser: same URL without the helper params. */
export function cleanUrl(href: string): string {
  const u = new URL(href);
  u.searchParams.delete(EXTERNAL_PARAM);
  u.searchParams.delete(FORCE_PARAM);
  return u.toString();
}

export const hasExternalParam = (href: string): boolean => new URL(href).searchParams.has(EXTERNAL_PARAM);

/**
 * Is the flag on for this device? `?blockinapp=on` forces it (so God can try it in LINE without a God session; it is
 * not remembered). Otherwise the flag follows the role policy: the cached God access (`actions`) if this device has
 * one, else what a plain player has (nothing today; the flag moves to BUILTIN_ACTIONS.player to open it to everyone).
 */
export function blockEnabled(search: string, can: (flag: string) => boolean): boolean {
  if (new URLSearchParams(search).get(FORCE_PARAM) === 'on') return true;
  return can(BLOCK_FLAG);
}

export function inAppGate(input: { ua: string; href: string; enabled: boolean; isCallback: boolean }): Gate {
  if (input.isCallback) return { action: 'pass' };
  const kind = detectInAppBrowser(input.ua);
  if (!kind) return { action: 'pass' };
  // LINE is blocked for everyone; the flag only governs the other in-app browsers.
  if (kind !== 'line' && !input.enabled) return { action: 'pass' };
  const url = cleanUrl(input.href);
  if (kind === 'line' && !hasExternalParam(input.href)) return { action: 'redirect', kind, to: externalUrl(input.href), url };
  return { action: 'block', kind, url };
}
