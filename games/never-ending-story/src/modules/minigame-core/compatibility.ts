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

/** Portrait-first story scenes (hub, events, practice menu, leaderboard). Enforced on mobile only. */
export const SCENE_PORTRAIT_PROFILE: CompatibilityProfile = {
  orientation: 'portrait',
  orientationLock: true,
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

export type OrientationLockApi = {
  lock?: (type: string) => Promise<void>;
  unlock?: () => void;
};

export function screenOrientation(): OrientationLockApi | null {
  const orient = (window.screen as Screen & { orientation?: OrientationLockApi }).orientation;
  return orient ?? null;
}

/** Best-effort lock. Returns true only when the API accepted the call. iOS and insecure contexts reject. */
export async function tryLockOrientation(
  orientation: Exclude<OrientationNeed, 'any'>,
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
