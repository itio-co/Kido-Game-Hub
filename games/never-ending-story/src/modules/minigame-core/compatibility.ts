/**
 * Compatibility profile: a minigame declares what it needs, and minigame-core enforces it.
 * Orientation, device class, viewport, and input are generic — not a landscape special case.
 */
/** Same classes as `src/lib/scoreTags` (`web` = desktop/browser). */
export type DeviceType = 'mobile' | 'tablet' | 'web';

export type OrientationNeed = 'landscape' | 'portrait' | 'any';
export type ScreenOrientationKind = 'landscape' | 'portrait';
export type InputNeed = 'touch' | 'keyboard';

/** What a minigame may declare on `defineMinigame({ compatibility })`. Omitted fields mean "no restriction". */
export type CompatibilityProfile = {
  /** Required visual orientation. Default: `any`. */
  orientation?: OrientationNeed;
  /**
   * Try `screen.orientation.lock` when the orientation is constrained.
   * Defaults to true when `orientation` is `landscape` or `portrait`.
   * Enforced on mobile phones only (not tablet or desktop). The lock only works
   * in a PWA / fullscreen document; iOS does not support it and falls back to the overlay.
   * Portrait lock is never applied in standalone/fullscreen even when this is true
   * (`shouldApplyOrientationLock`), because a successful lock sticks and blocks rotation.
   */
  orientationLock?: boolean;
  /** If set, only these device classes may play. Uses the same classes as score tags (`web` = desktop/browser). */
  devices?: DeviceType[];
  /** Minimum CSS viewport in pixels. */
  minViewport?: { width?: number; height?: number };
  /**
   * Inputs the game needs. `touch` is enforceable. `keyboard` is recorded but not blocked —
   * a phone can use a software keyboard, and presence of a hardware keyboard is not detectable.
   */
  input?: InputNeed[];
};

export type ResolvedProfile = {
  orientation: OrientationNeed;
  orientationLock: boolean;
  devices: DeviceType[] | undefined;
  minViewport: { width?: number; height?: number } | undefined;
  input: InputNeed[] | undefined;
};

export type CompatEnv = {
  orientation: ScreenOrientationKind;
  width: number;
  height: number;
  device: DeviceType;
  touch: boolean;
};

export type CompatibilityIssue =
  | { kind: 'orientation'; need: Exclude<OrientationNeed, 'any'>; actual: ScreenOrientationKind }
  | { kind: 'viewport'; need: { width?: number; height?: number }; actual: { width: number; height: number } }
  | { kind: 'device'; need: DeviceType[]; actual: DeviceType }
  | { kind: 'input'; need: InputNeed[]; missing: InputNeed[] };

/** Portrait-first story scenes (hub, events, practice menu, leaderboard). Enforced on mobile only.
 *  `orientationLock` is off: in an installed PWA `lock('portrait')` succeeds on Android and
 *  then the OS will not rotate, so the player can never reach landscape or the Continue gate.
 *  The overlay still asks the player to rotate, with Continue as an escape.
 */
export const SCENE_PORTRAIT_PROFILE: CompatibilityProfile = {
  orientation: 'portrait',
  orientationLock: false,
};

/** Orientation gates and locks apply to phones, not tablets or desktop. */
export function orientationAppliesTo(device: DeviceType): boolean {
  return device === 'mobile';
}

/** Drop an orientation issue when the player chose to continue in the current orientation this session. */
export function issueAfterBypass(
  issue: CompatibilityIssue | null,
  bypassOrientation: boolean,
): CompatibilityIssue | null {
  if (issue?.kind === 'orientation' && bypassOrientation) return null;
  return issue;
}

/**
 * A remembered "continue in this orientation" applies only on surfaces that allow it.
 * Portrait-only screens (the streak sheet and the streak celebration) pass `allowContinue: false`,
 * so a bypass chosen on the hub does not open those screens in landscape.
 */
export function orientationBypassActive(allowContinue: boolean, bypassed: boolean): boolean {
  return allowContinue && bypassed;
}

export function resolveProfile(profile?: CompatibilityProfile | null): ResolvedProfile {
  const orientation = profile?.orientation ?? 'any';
  return {
    orientation,
    orientationLock: profile?.orientationLock ?? orientation !== 'any',
    devices: profile?.devices,
    minViewport: profile?.minViewport,
    input: profile?.input,
  };
}

export function orientationOf(width: number, height: number): ScreenOrientationKind {
  return width >= height ? 'landscape' : 'portrait';
}

/** Issues in enforcement order: orientation, viewport, device, input. */
export function compatibilityIssues(profile: CompatibilityProfile | null | undefined, env: CompatEnv): CompatibilityIssue[] {
  const p = resolveProfile(profile);
  const issues: CompatibilityIssue[] = [];
  if (p.orientation !== 'any' && env.orientation !== p.orientation && orientationAppliesTo(env.device)) {
    issues.push({ kind: 'orientation', need: p.orientation, actual: env.orientation });
  }
  const minW = p.minViewport?.width;
  const minH = p.minViewport?.height;
  if ((minW != null && env.width < minW) || (minH != null && env.height < minH)) {
    issues.push({ kind: 'viewport', need: { ...p.minViewport }, actual: { width: env.width, height: env.height } });
  }
  if (p.devices?.length && !p.devices.includes(env.device)) {
    issues.push({ kind: 'device', need: p.devices, actual: env.device });
  }
  if (p.input?.includes('touch') && !env.touch) {
    issues.push({ kind: 'input', need: p.input, missing: ['touch'] });
  }
  return issues;
}

export function primaryIssue(
  profile: CompatibilityProfile | null | undefined,
  env: CompatEnv,
): CompatibilityIssue | null {
  return compatibilityIssues(profile, env)[0] ?? null;
}

export function isCompatible(profile: CompatibilityProfile | null | undefined, env: CompatEnv): boolean {
  return primaryIssue(profile, env) === null;
}

export type DisplayMode = 'standalone' | 'fullscreen' | 'browser';

export type DisplayModeEnv = {
  /** iOS Safari `navigator.standalone`. */
  standalone?: boolean;
  matchMedia?: ((query: string) => { matches: boolean } | null | undefined) | null;
};

export function displayModeOf(env: DisplayModeEnv): DisplayMode {
  if (env.standalone === true) return 'standalone';
  const mq = (query: string): boolean => {
    try {
      return env.matchMedia?.(query)?.matches === true;
    } catch {
      return false;
    }
  };
  if (mq('(display-mode: fullscreen)')) return 'fullscreen';
  if (mq('(display-mode: standalone)') || mq('(display-mode: minimal-ui)')) return 'standalone';
  return 'browser';
}

export function currentDisplayMode(): DisplayMode {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'browser';
  const nav = navigator as Navigator & { standalone?: boolean };
  return displayModeOf({
    standalone: nav.standalone === true,
    matchMedia: (query) => window.matchMedia?.(query),
  });
}

/**
 * Whether to call `screen.orientation.lock`.
 * Portrait lock is skipped in standalone/fullscreen/minimal-ui: on Android it succeeds
 * and then sticks, so the installed PWA can no longer rotate (browser tabs reject the lock).
 * Landscape lock (piano) is still allowed and must be released on leave.
 */
export function shouldApplyOrientationLock(orientation: OrientationNeed, displayMode: DisplayMode): boolean {
  if (orientation === 'any') return false;
  if (orientation === 'portrait' && displayMode !== 'browser') return false;
  return true;
}

export type OrientationLockApi = {
  lock?: (type: string) => Promise<void>;
  unlock?: () => void;
};

export type OrientationLockSession = {
  tryLock: (orientation: Exclude<OrientationNeed, 'any'>, displayMode: DisplayMode) => Promise<boolean>;
  /** In an installed PWA, lock `any` so a stale WebAPK `portrait` default does not pin the window. */
  ensureFree: (displayMode: DisplayMode) => Promise<boolean>;
  release: () => void;
  readonly held: boolean;
};

/**
 * Return the window to free rotation.
 * `unlock()` restores the manifest default, so a stale Android WebAPK that still has
 * `orientation: "portrait"` would pin the PWA again. In standalone/fullscreen we lock
 * `any` instead; in a browser tab we unlock (lock usually already failed there).
 */
export async function restoreFreeOrientation(
  displayMode: DisplayMode,
  api?: OrientationLockApi | null,
): Promise<boolean> {
  if (displayMode !== 'browser') return tryLockOrientation('any', api);
  tryUnlockOrientation(api);
  return false;
}

/** Track a best-effort orientation lock and always release it, including a lock that resolves after leave. */
export function createOrientationLockSession(api?: OrientationLockApi | null): OrientationLockSession {
  let held = false;
  let closed = false;
  let mode: DisplayMode = 'browser';
  return {
    async tryLock(orientation, displayMode) {
      if (closed) return false;
      mode = displayMode;
      if (!shouldApplyOrientationLock(orientation, displayMode)) return false;
      const ok = await tryLockOrientation(orientation, api);
      if (closed) {
        if (ok) void restoreFreeOrientation(mode, api);
        return false;
      }
      if (ok) held = true;
      return ok;
    },
    async ensureFree(displayMode) {
      if (closed) return false;
      mode = displayMode;
      if (displayMode === 'browser') return false;
      const ok = await tryLockOrientation('any', api);
      if (closed) {
        if (ok) void restoreFreeOrientation(mode, api);
        return false;
      }
      return ok;
    },
    release() {
      closed = true;
      // Only restore when we held a constrained lock. A scene gate that only called
      // ensureFree must not race a following landscape lock by issuing another lock('any').
      if (held) {
        void restoreFreeOrientation(mode, api);
        held = false;
      }
    },
    get held() {
      return held;
    },
  };
}

export function screenOrientation(): OrientationLockApi | null {
  const orient = (window.screen as Screen & { orientation?: OrientationLockApi }).orientation;
  return orient ?? null;
}

/** Best-effort lock. Returns true only when the API accepted the call. iOS and insecure contexts reject. */
export async function tryLockOrientation(
  orientation: OrientationNeed,
  api?: OrientationLockApi | null,
): Promise<boolean> {
  const lock = api ?? (typeof window === 'undefined' ? null : screenOrientation());
  if (!lock?.lock) return false;
  try {
    await lock.lock(orientation);
    return true;
  } catch {
    return false;
  }
}

export function tryUnlockOrientation(api?: OrientationLockApi | null): void {
  const lock = api ?? (typeof window === 'undefined' ? null : screenOrientation());
  try {
    lock?.unlock?.();
  } catch {
    /* unlock is best-effort */
  }
}
