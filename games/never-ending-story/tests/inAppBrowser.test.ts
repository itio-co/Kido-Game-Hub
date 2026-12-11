// In-app browser gate: UA detection, the openExternalBrowser redirect that keeps path, query (invite=) and hash,
// the loop guard, the LINE login callback exemption, LINE blocked for every player (nes-block-line-inapp-browser),
// and the policy flag that still gates the other in-app browsers. No network.
import { BLOCK_FLAG, blockEnabled, cleanUrl, detectInAppBrowser, externalUrl, inAppGate } from '../src/lib/inAppBrowser.ts';
import { BUILTIN_ACTIONS, defaultActionsFor } from '../src/lib/policies.ts';

declare const process: { exitCode?: number };
let failed = 0;
function test(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}: ${(e as Error).message}`);
  }
}
function eq(a: unknown, b: unknown, msg: string): void {
  if (a !== b) throw new Error(`${msg}: ${String(a)} !== ${String(b)}`);
}

const LINE_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.10.0';
const LINE_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36 Line/14.10.0';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const FB = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/460.0.0.0.0]';
const MSGR = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/450.0]';
const IG = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.0';

test('detects in-app browsers, not Safari/Chrome', () => {
  eq(detectInAppBrowser(LINE_IOS), 'line', 'line ios');
  eq(detectInAppBrowser(LINE_ANDROID), 'line', 'line android');
  eq(detectInAppBrowser(FB), 'facebook', 'facebook');
  eq(detectInAppBrowser(MSGR), 'messenger', 'messenger');
  eq(detectInAppBrowser(IG), 'instagram', 'instagram');
  eq(detectInAppBrowser(SAFARI), null, 'safari');
  eq(detectInAppBrowser(CHROME), null, 'chrome');
  eq(detectInAppBrowser('Mozilla/5.0 (Macintosh) Headline/1.0'), null, 'Headline is not Line');
});

test('external URL keeps path, other query and hash', () => {
  eq(externalUrl('https://games.itio.space/never/?invite=ABCD-EFGH#/challenge/jig/easy/7'), 'https://games.itio.space/never/?invite=ABCD-EFGH&openExternalBrowser=1#/challenge/jig/easy/7', 'with query + hash');
  eq(externalUrl('https://games.itio.space/never/'), 'https://games.itio.space/never/?openExternalBrowser=1', 'plain');
  eq(externalUrl('https://games.itio.space/never/?openExternalBrowser=0#/x'), 'https://games.itio.space/never/?openExternalBrowser=1#/x', 'param set once');
});

test('clean URL drops the helper params only', () => {
  eq(cleanUrl('https://games.itio.space/never/?invite=ABCD-EFGH&openExternalBrowser=1&blockinapp=on#/a'), 'https://games.itio.space/never/?invite=ABCD-EFGH#/a', 'clean');
});

const href = 'https://games.itio.space/never/?invite=ABCD-EFGH#/room';
test('LINE redirects once, then shows the block screen (no loop)', () => {
  const first = inAppGate({ ua: LINE_IOS, href, enabled: true, isCallback: false });
  eq(first.action, 'redirect', 'first load redirects');
  if (first.action === 'redirect') {
    eq(first.to, 'https://games.itio.space/never/?invite=ABCD-EFGH&openExternalBrowser=1#/room', 'redirect target keeps the invite');
    eq(first.url, href, 'copy link is the original URL');
    const again = inAppGate({ ua: LINE_IOS, href: first.to, enabled: true, isCallback: false });
    eq(again.action, 'block', 'param present but still in-app: block screen');
    if (again.action === 'block') eq(again.url, href, 'copy link has no helper param, keeps invite');
  }
});

test('other in-app browsers get the block screen', () => {
  eq(inAppGate({ ua: FB, href, enabled: true, isCallback: false }).action, 'block', 'facebook');
  eq(inAppGate({ ua: IG, href, enabled: true, isCallback: false }).action, 'block', 'instagram');
});

test('normal browsers pass; the LINE login callback passes even inside LINE', () => {
  eq(inAppGate({ ua: SAFARI, href, enabled: true, isCallback: false }).action, 'pass', 'safari');
  eq(inAppGate({ ua: CHROME, href, enabled: true, isCallback: false }).action, 'pass', 'chrome');
  eq(inAppGate({ ua: LINE_IOS, href: 'https://games.itio.space/never/callback?code=x&state=y', enabled: true, isCallback: true }).action, 'pass', 'callback with flag');
  eq(inAppGate({ ua: LINE_IOS, href: 'https://games.itio.space/never/callback?code=x&state=y', enabled: false, isCallback: true }).action, 'pass', 'callback without flag');
  eq(inAppGate({ ua: LINE_ANDROID, href: 'https://games.itio.space/never/callback?code=x&state=y&openExternalBrowser=1', enabled: false, isCallback: true }).action, 'pass', 'callback already carrying the external param');
});

test('LINE is blocked for every player, with no second redirect', () => {
  const off = inAppGate({ ua: LINE_IOS, href, enabled: false, isCallback: false });
  eq(off.action, 'redirect', 'LINE iOS, flag off');
  if (off.action === 'redirect') {
    eq(off.to.includes('openExternalBrowser=1'), true, 'asks LINE to leave');
    const again = inAppGate({ ua: LINE_IOS, href: off.to, enabled: false, isCallback: false });
    eq(again.action, 'block', 'param present and still in LINE: screen, not another redirect');
  }
  eq(inAppGate({ ua: LINE_ANDROID, href, enabled: false, isCallback: false }).action, 'redirect', 'LINE android, flag off');
  const bypass = 'https://games.itio.space/never/?invite=ABCD-EFGH&blockinapp=off#/room';
  eq(inAppGate({ ua: LINE_IOS, href: bypass, enabled: false, isCallback: false }).action, 'redirect', 'blockinapp=off does not skip LINE');
  const stayed = inAppGate({ ua: LINE_IOS, href: 'https://games.itio.space/never/?invite=ABCD-EFGH&openExternalBrowser=1&blockinapp=off#/room', enabled: false, isCallback: false });
  eq(stayed.action, 'block', 'off plus the external param still shows the screen');
  if (stayed.action === 'block') eq(stayed.url, href, 'copy link drops both helper params and keeps the invite');
});

test('other in-app browsers stay behind the flag', () => {
  eq(inAppGate({ ua: FB, href, enabled: false, isCallback: false }).action, 'pass', 'facebook flag off');
  eq(inAppGate({ ua: MSGR, href, enabled: false, isCallback: false }).action, 'pass', 'messenger flag off');
  eq(inAppGate({ ua: IG, href, enabled: false, isCallback: false }).action, 'pass', 'instagram flag off');
  eq(inAppGate({ ua: FB, href, enabled: true, isCallback: false }).action, 'block', 'facebook flag on');
});

test('flag: God yes, player no, ?blockinapp=on forces the other browsers only', () => {
  eq(BLOCK_FLAG, 'feature:block-inapp-browser', 'flag name');
  eq(defaultActionsFor('god').includes(BLOCK_FLAG as never), true, 'god has it');
  eq(BUILTIN_ACTIONS.player.includes(BLOCK_FLAG as never), false, 'player does not');
  eq(blockEnabled('', () => false), false, 'off by default');
  eq(blockEnabled('?blockinapp=on', () => false), true, 'forced on');
  eq(blockEnabled('?blockinapp=off', () => false), false, 'off cannot force the flag on');
  eq(blockEnabled('?blockinapp=off', () => true), true, 'off cannot turn an on policy off');
  eq(blockEnabled('', (f) => f === BLOCK_FLAG), true, 'policy on');
});

if (failed) process.exitCode = 1;
