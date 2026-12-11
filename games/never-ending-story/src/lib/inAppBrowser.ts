/**
 * In-app browsers are not a place to play: LINE for iOS shows the page as a sheet that closes on a downward drag,
 * jigsaw drag barely works there, their storage is separate from Safari/Chrome, and the Web APIs differ.
 *
 * LINE (`Line/` in the UA) never starts the game, for every player, with no flag (nes-block-line-inapp-browser, #119):
 *  - reload the same URL with `openExternalBrowser=1`, which LINE opens in the default browser
 *    (https://developers.line.biz/en/docs/messaging-api/using-line-url-scheme/ , not for LIFF URLs);
 *  - if that param is already present and the page is still inside LINE, show the "open in your browser" screen.
 *    Do not replace the URL again (that would loop).
 *
 * Other in-app browsers (Facebook, Messenger, Instagram, WeChat, KakaoTalk, TikTok, Snapchat) stay behind the policy
 * flag `feature:block-inapp-browser` (God only today) or `?blockinapp=on`. `?blockinapp=off` does not turn the LINE
 * block off and does not override a flag that is already on: a query param must not let a player skip LINE.
 *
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
 * Is the non-LINE in-app block on for this device? `?blockinapp=on` forces it (so God can try Facebook and the
 * others without a God session; it is not remembered). `?blockinapp=off` does nothing: it cannot disable LINE
 * (that block ignores this flag) and it cannot turn off a policy that is already on. Otherwise the flag follows
 * the role policy: the cached God access (`actions`) if this device has one, else what a plain player has
 * (nothing today; the flag stays off `BUILTIN_ACTIONS.player` until the owner decides to block the other apps too).
 */
export function blockEnabled(search: string, can: (flag: string) => boolean): boolean {
  if (new URLSearchParams(search).get(FORCE_PARAM) === 'on') return true;
  return can(BLOCK_FLAG);
}

export function inAppGate(input: { ua: string; href: string; enabled: boolean; isCallback: boolean }): Gate {
  // LINE login return must finish in the browser that started it. Never redirect or block `/never/callback`.
  if (input.isCallback) return { action: 'pass' };
  const kind = detectInAppBrowser(input.ua);
  if (!kind) return { action: 'pass' };
  // LINE is unconditional. Other in-app browsers still need the flag or `?blockinapp=on`.
  if (kind !== 'line' && !input.enabled) return { action: 'pass' };
  const url = cleanUrl(input.href);
  // Param already present and still inside LINE: the screen, not another replace (no redirect loop).
  if (kind === 'line' && !hasExternalParam(input.href)) return { action: 'redirect', kind, to: externalUrl(input.href), url };
  return { action: 'block', kind, url };
}
