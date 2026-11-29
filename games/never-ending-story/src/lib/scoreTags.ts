/**
 * Device and input tags sent with a score (0.7.0). Shared by the app (detect) and the Worker (clamp).
 * The Worker reads the User-Agent from the request header; the client copy is never stored.
 */
export const DEVICE_TYPES = ['mobile', 'tablet', 'web'] as const;
export const PLATFORMS = ['android', 'ios', 'ipados', 'windows', 'macos', 'linux', 'chromeos', 'other'] as const;
export const DISPLAY_MODES = ['standalone', 'browser'] as const;
export type DeviceType = (typeof DEVICE_TYPES)[number];
export type Platform = (typeof PLATFORMS)[number];
export type DisplayMode = (typeof DISPLAY_MODES)[number];

/** What the app sends. `input` only for typing games. */
export type ClientTags = {
  device_type: DeviceType;
  platform: Platform;
  display_mode: DisplayMode;
  autocomplete_used?: boolean;
  assisted_inputs?: number;
};

export type DetectEnv = {
  userAgent: string;
  maxTouchPoints: number;
  standalone: boolean;
  /** navigator.userAgentData, when the browser has it (Chromium). */
  uaData?: { mobile?: boolean; platform?: string } | null;
};

function platformOf(env: DetectEnv): Platform {
  const ua = env.userAgent;
  const hinted = (env.uaData?.platform ?? '').toLowerCase();
  if (/android/i.test(ua) || hinted === 'android') return 'android';
  if (/iPad/.test(ua)) return 'ipados';
  if (/iPhone|iPod/.test(ua) || hinted === 'ios') return 'ios';
  // iPadOS 13+ asks for the desktop site and reports a Mac; a Mac has no multi-touch screen.
  if (/Macintosh|Mac OS X/.test(ua) || hinted === 'macos') return env.maxTouchPoints > 1 ? 'ipados' : 'macos';
  if (/CrOS/.test(ua) || hinted === 'chrome os') return 'chromeos';
  if (/Windows/.test(ua) || hinted === 'windows') return 'windows';
  if (/Linux|X11/.test(ua) || hinted === 'linux') return 'linux';
  return 'other';
}

export function detectTags(env: DetectEnv): ClientTags {
  const platform = platformOf(env);
  const ua = env.userAgent;
  let device_type: DeviceType;
  if (platform === 'ipados' || /Tablet|Kindle|Silk|PlayBook/i.test(ua) || (platform === 'android' && !/Mobile/i.test(ua) && env.uaData?.mobile !== true)) device_type = 'tablet';
  else if (env.uaData?.mobile === true || platform === 'ios' || /Mobi|iPhone|Android/i.test(ua)) device_type = 'mobile';
  else device_type = 'web';
  return { device_type, platform, display_mode: env.standalone ? 'standalone' : 'browser' };
}

/** Tags for this browser right now. */
export function currentTags(): ClientTags {
  const nav = navigator as Navigator & { standalone?: boolean; userAgentData?: { mobile?: boolean; platform?: string } };
  const standalone = nav.standalone === true || !!window.matchMedia?.('(display-mode: standalone)').matches || !!window.matchMedia?.('(display-mode: fullscreen)').matches;
  return detectTags({ userAgent: nav.userAgent, maxTouchPoints: nav.maxTouchPoints ?? 0, standalone, uaData: nav.userAgentData ?? null });
}

/** Stored row values. Unknown or missing values become null (old clients). */
export type StoredTags = {
  device_type: DeviceType | null;
  platform: Platform | null;
  display_mode: DisplayMode | null;
  user_agent: string | null;
  autocomplete_used: 0 | 1 | null;
  assisted_inputs: number | null;
};

const pick = <T extends string>(allowed: readonly T[], v: unknown): T | null => (typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : null);

/** Worker side: clamp what the client sent to the allowed values; the UA comes from the request header. */
export function clampTags(raw: unknown, headerUserAgent: string | null): StoredTags {
  const t = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const n = Number(t.assisted_inputs);
  return {
    device_type: pick(DEVICE_TYPES, t.device_type),
    platform: pick(PLATFORMS, t.platform),
    display_mode: pick(DISPLAY_MODES, t.display_mode),
    user_agent: headerUserAgent ? headerUserAgent.slice(0, 512) : null,
    autocomplete_used: typeof t.autocomplete_used === 'boolean' ? (t.autocomplete_used ? 1 : 0) : null,
    assisted_inputs: t.assisted_inputs == null || !Number.isFinite(n) ? null : Math.max(0, Math.min(100000, Math.floor(n))),
  };
}

/** Input events that did not come from one key press: keyboard suggestion/autocorrect, paste, drop, or a burst. */
const ASSISTED_TYPES = new Set(['insertReplacementText', 'insertFromPaste', 'insertFromDrop']);
export function isAssistedInput(inputType: string | undefined, addedChars: number): boolean {
  return (!!inputType && ASSISTED_TYPES.has(inputType)) || addedChars > 2;
}
