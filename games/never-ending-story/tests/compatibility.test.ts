// Generic compatibility profile: orientation, viewport, device, input. Pure functions, no DOM.
import {
  SCENE_PORTRAIT_PROFILE,
  compatibilityIssues,
  isCompatible,
  issueAfterBypass,
  orientationBypassActive,
  orientationAppliesTo,
  orientationOf,
  primaryIssue,
  resolveProfile,
  tryLockOrientation,
  tryUnlockOrientation,
  displayModeOf,
  shouldApplyOrientationLock,
  createOrientationLockSession,
  restoreFreeOrientation,
  type CompatEnv,
  type CompatibilityProfile,
} from '../src/modules/minigame-core/compatibility.ts';
import { defineMinigame, profileFor } from '../src/modules/minigame-core/define.ts';

declare const process: { exitCode?: number };
let failed = 0;
let passed = 0;
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`ok ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}: ${(e as Error).message}`);
  }
}
function ok(c: boolean, msg: string): void {
  if (!c) throw new Error(msg);
}

const phonePortrait: CompatEnv = { orientation: 'portrait', width: 390, height: 844, device: 'mobile', touch: true };
const phoneLandscape: CompatEnv = { orientation: 'landscape', width: 844, height: 390, device: 'mobile', touch: true };
const desktop: CompatEnv = { orientation: 'landscape', width: 1440, height: 900, device: 'web', touch: false };

await test('square and wide viewports are landscape; tall is portrait', () => {
  ok(orientationOf(844, 390) === 'landscape', 'wide');
  ok(orientationOf(800, 800) === 'landscape', 'square');
  ok(orientationOf(390, 844) === 'portrait', 'tall');
});

await test('omitted profile is compatible everywhere', () => {
  ok(isCompatible({}, phonePortrait), 'empty portrait');
  ok(isCompatible(undefined, desktop), 'undefined desktop');
  ok(compatibilityIssues({}, phonePortrait).length === 0, 'no issues');
});

await test('default orientationLock is true only when orientation is constrained', () => {
  ok(resolveProfile({}).orientation === 'any' && resolveProfile({}).orientationLock === false, 'any');
  ok(resolveProfile({ orientation: 'landscape' }).orientationLock === true, 'landscape defaults to lock');
  ok(resolveProfile({ orientation: 'portrait', orientationLock: false }).orientationLock === false, 'can opt out');
});

await test('landscape profile blocks portrait and allows landscape', () => {
  const p: CompatibilityProfile = { orientation: 'landscape' };
  ok(!isCompatible(p, phonePortrait), 'blocks portrait');
  const issue = primaryIssue(p, phonePortrait);
  ok(issue?.kind === 'orientation' && issue.need === 'landscape' && issue.actual === 'portrait', 'issue shape');
  ok(isCompatible(p, phoneLandscape), 'allows landscape phone');
  ok(isCompatible(p, desktop), 'allows desktop landscape');
});

await test('portrait profile is the inverse', () => {
  const p: CompatibilityProfile = { orientation: 'portrait' };
  ok(isCompatible(p, phonePortrait), 'portrait ok');
  ok(!isCompatible(p, phoneLandscape), 'landscape blocked');
});

await test('minViewport is checked after orientation', () => {
  const p: CompatibilityProfile = { orientation: 'landscape', minViewport: { width: 1000 } };
  const first = primaryIssue(p, phonePortrait);
  ok(first?.kind === 'orientation', `orientation first, got ${first?.kind}`);
  const second = compatibilityIssues(p, phonePortrait);
  ok(second.length === 2 && second[1].kind === 'viewport', 'viewport also reported');
  ok(!isCompatible(p, phoneLandscape), '844 < 1000');
  ok(isCompatible({ minViewport: { width: 800, height: 350 } }, phoneLandscape), 'meets both');
});

await test('devices uses score-tag classes (web, not desktop)', () => {
  const p: CompatibilityProfile = { devices: ['mobile', 'tablet'] };
  ok(isCompatible(p, phonePortrait), 'mobile allowed');
  ok(!isCompatible(p, desktop), 'web blocked');
  const issue = primaryIssue(p, desktop);
  ok(issue?.kind === 'device' && issue.actual === 'web' && issue.need.includes('mobile'), 'device issue');
});

await test('touch input is enforceable; keyboard is not blocked', () => {
  ok(!isCompatible({ input: ['touch'] }, desktop), 'no touch on desktop');
  ok(isCompatible({ input: ['touch'] }, phonePortrait), 'phone has touch');
  ok(isCompatible({ input: ['keyboard'] }, phonePortrait), 'keyboard requirement does not block');
  ok(isCompatible({ input: ['keyboard'] }, desktop), 'desktop keyboard ok even without touch');
});

await test('piano-shaped profile: landscape + lock', () => {
  const piano: CompatibilityProfile = { orientation: 'landscape', orientationLock: true };
  ok(resolveProfile(piano).orientationLock === true, 'lock on');
  ok(!isCompatible(piano, phonePortrait) && isCompatible(piano, phoneLandscape), 'piano phones');
});

await test('orientation is enforced on mobile only, not tablet or desktop', () => {
  const p: CompatibilityProfile = { orientation: 'landscape' };
  const deskPortrait: CompatEnv = { orientation: 'portrait', width: 500, height: 900, device: 'web', touch: false };
  const tabletPortrait: CompatEnv = { orientation: 'portrait', width: 768, height: 1024, device: 'tablet', touch: true };
  ok(orientationAppliesTo('mobile') && !orientationAppliesTo('tablet') && !orientationAppliesTo('web'), 'device filter');
  ok(isCompatible(p, deskPortrait), 'desktop portrait not blocked');
  ok(isCompatible(p, tabletPortrait), 'tablet portrait not blocked');
  ok(!isCompatible(p, phonePortrait), 'mobile still blocked');
  ok(isCompatible(SCENE_PORTRAIT_PROFILE, phonePortrait), 'scene portrait ok on phone');
  ok(!isCompatible(SCENE_PORTRAIT_PROFILE, phoneLandscape), 'scene blocks landscape phone');
  ok(isCompatible(SCENE_PORTRAIT_PROFILE, desktop), 'scene does not block desktop');
});

await test('issueAfterBypass drops orientation only, until the required orientation is met', () => {
  const issue = primaryIssue({ orientation: 'landscape' }, phonePortrait);
  ok(issue?.kind === 'orientation', 'raw issue');
  ok(issueAfterBypass(issue, false)?.kind === 'orientation', 'still shown');
  ok(issueAfterBypass(issue, true) === null, 'bypassed');
  const viewport = primaryIssue({ minViewport: { width: 2000 } }, phonePortrait);
  ok(issueAfterBypass(viewport, true)?.kind === 'viewport', 'other issues remain');
});

await test('streak portrait gate ignores a remembered landscape bypass', () => {
  const issue = primaryIssue(SCENE_PORTRAIT_PROFILE, phoneLandscape);
  ok(issue?.kind === 'orientation' && issue.need === 'portrait', 'landscape phone needs portrait');
  ok(orientationBypassActive(true, true) === true, 'hub may continue');
  ok(orientationBypassActive(false, true) === false, 'streak does not continue');
  ok(orientationBypassActive(false, false) === false, 'no bypass stored');
  ok(issueAfterBypass(issue, orientationBypassActive(true, true)) === null, 'hub dismisses the gate');
  ok(issueAfterBypass(issue, orientationBypassActive(false, true))?.kind === 'orientation', 'streak keeps the gate');
});

await test('defineMinigame registers the profile for the host to look up', () => {
  defineMinigame({
    id: 'compat-test-piano',
    kind: 'minigame',
    modes: ['practice'],
    compatibility: { orientation: 'landscape', orientationLock: true },
  });
  ok(profileFor('compat-test-piano').orientation === 'landscape', 'registered');
  ok(Object.keys(profileFor('no-such-game')).length === 0, 'missing is empty');
});

await test('scene portrait profile keeps the overlay but does not request a lock', () => {
  ok(resolveProfile(SCENE_PORTRAIT_PROFILE).orientation === 'portrait', 'portrait need');
  ok(resolveProfile(SCENE_PORTRAIT_PROFILE).orientationLock === false, 'no portrait lock');
});

await test('tryLockOrientation swallows missing API and rejections', async () => {
  ok((await tryLockOrientation('landscape', null)) === false, 'no api');
  ok((await tryLockOrientation('landscape', {})) === false, 'no lock fn');
  ok((await tryLockOrientation('landscape', { lock: async () => { throw new Error('iOS'); } })) === false, 'rejects');
  let called = '';
  ok((await tryLockOrientation('landscape', { lock: async (o) => { called = o; } })) === true, 'accepts');
  ok(called === 'landscape', 'passes type');
  tryUnlockOrientation({ unlock: () => { called = 'unlocked'; } });
  ok(called === 'unlocked', 'unlock');
  tryUnlockOrientation({ unlock: () => { throw new Error('no'); } }); // must not throw
});

await test('displayModeOf reads standalone, fullscreen, and browser', () => {
  ok(displayModeOf({ standalone: true }) === 'standalone', 'ios standalone');
  ok(displayModeOf({ matchMedia: (q) => ({ matches: q === '(display-mode: fullscreen)' }) }) === 'fullscreen', 'fullscreen');
  ok(displayModeOf({ matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }) }) === 'standalone', 'standalone mq');
  ok(displayModeOf({ matchMedia: (q) => ({ matches: q === '(display-mode: minimal-ui)' }) }) === 'standalone', 'minimal-ui');
  ok(displayModeOf({ matchMedia: () => ({ matches: false }) }) === 'browser', 'browser');
});

await test('shouldApplyOrientationLock skips portrait in standalone and fullscreen only', () => {
  ok(shouldApplyOrientationLock('any', 'standalone') === false, 'any');
  ok(shouldApplyOrientationLock('portrait', 'standalone') === false, 'no portrait lock in standalone');
  ok(shouldApplyOrientationLock('portrait', 'fullscreen') === false, 'no portrait lock in fullscreen');
  ok(shouldApplyOrientationLock('portrait', 'browser') === true, 'portrait lock allowed in a tab (API usually rejects)');
  ok(shouldApplyOrientationLock('landscape', 'standalone') === true, 'piano may lock landscape in the PWA');
  ok(shouldApplyOrientationLock('landscape', 'browser') === true, 'landscape in tab');
});

await test('restoreFreeOrientation locks any in a PWA and unlocks in a tab', async () => {
  const calls: string[] = [];
  const api = {
    lock: async (type: string) => { calls.push(`lock:${type}`); },
    unlock: () => { calls.push('unlock'); },
  };
  ok((await restoreFreeOrientation('standalone', api)) === true, 'standalone');
  ok((await restoreFreeOrientation('fullscreen', api)) === true, 'fullscreen');
  ok((await restoreFreeOrientation('browser', api)) === false, 'tab does not lock any');
  ok(calls.join(',') === 'lock:any,lock:any,unlock', `got ${calls.join(',')}`);
});

await test('orientation lock session skips portrait in standalone and unlocks on release in a tab', async () => {
  const calls: string[] = [];
  const api = {
    lock: async (type: string) => { calls.push(`lock:${type}`); },
    unlock: () => { calls.push('unlock'); },
  };
  const portrait = createOrientationLockSession(api);
  ok((await portrait.tryLock('portrait', 'standalone')) === false, 'standalone portrait skipped');
  ok((await portrait.tryLock('portrait', 'fullscreen')) === false, 'fullscreen portrait skipped');
  ok(calls.length === 0, `no lock() for portrait in PWA, got ${calls.join(',')}`);
  ok((await portrait.ensureFree('standalone')) === true, 'hub locks any to override a stale WebAPK');
  ok(calls.join(',') === 'lock:any', 'ensureFree');
  portrait.release();
  ok(calls.join(',') === 'lock:any', 'release after ensureFree only does not relock (avoids racing piano)');

  const browserPortrait = createOrientationLockSession(api);
  ok((await browserPortrait.tryLock('portrait', 'browser')) === true, 'tab portrait may lock');
  browserPortrait.release();
  ok(calls.join(',') === 'lock:any,lock:portrait,unlock', 'unlock on leave in a tab');
});

await test('landscape lock is released when leaving, including a late lock after unmount', async () => {
  const calls: string[] = [];
  const immediate = {
    lock: async (type: string) => { calls.push(`lock:${type}`); },
    unlock: () => { calls.push('unlock'); },
  };
  const session = createOrientationLockSession(immediate);
  ok((await session.tryLock('landscape', 'standalone')) === true, 'piano landscape lock');
  ok(session.held, 'held after lock');
  session.release();
  await Promise.resolve();
  ok(calls.join(',') === 'lock:landscape,lock:any', 'leaving piano in a PWA locks any, not unlock (unlock restores a stale portrait manifest)');
  ok(!session.held, 'not held after release');

  const tab = createOrientationLockSession(immediate);
  ok((await tab.tryLock('landscape', 'browser')) === true, 'tab landscape');
  tab.release();
  ok(calls.at(-1) === 'unlock', 'tab release unlocks');

  let releaseLock: (() => void) | undefined;
  const deferred = {
    lock: (type: string) => new Promise<void>((resolve) => {
      calls.push(`lock:${type}`);
      releaseLock = resolve;
    }),
    unlock: () => { calls.push('unlock'); },
  };
  const late = createOrientationLockSession(deferred);
  const pending = late.tryLock('landscape', 'standalone');
  late.release();
  ok(typeof releaseLock === 'function', 'lock started');
  releaseLock?.();
  ok((await pending) === false, 'late lock after leave is not kept');
  await Promise.resolve();
  ok(calls.at(-1) === 'lock:any', `late lock is released back to any, got ${calls.join(',')}`);
  ok(!late.held, 'late session not held');
});

if (failed) {
  console.error(`${failed} failed, ${passed} passed`);
  process.exitCode = 1;
} else {
  console.log(`${passed} passed`);
}
