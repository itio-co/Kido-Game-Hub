/** Generic, versioned share descriptor. The share module does not switch on game ids. */
export type ShareSettingV1 = {
  schema: 1;
  module: string;
  moduleVersion: string;
  ruleset?: string;
  variant: string;
  level: string;
  contentId?: string;
  seed?: number;
  params?: Record<string, string | number | boolean | null>;
};

export type ShareStats = {
  score: number;
  timeMs: number;
  wpm?: number;
  accuracy?: number;
  combo?: number;
  mistakes?: number;
};

export type ReplayResult =
  | { ok: true; closest?: boolean; bannerKey?: string }
  | { ok: false; reason: string };

export type ShareAdapter = {
  module: string;
  getShareSetting(): ShareSettingV1 | null;
  replaySetting(setting: ShareSettingV1): ReplayResult | Promise<ReplayResult>;
  playHash?(setting: ShareSettingV1): string;
  label?(setting: ShareSettingV1): { game: string; variant?: string; level?: string };
};

const adapters = new Map<string, ShareAdapter>();

export function registerShareAdapter(adapter: ShareAdapter): void {
  adapters.set(adapter.module, adapter);
}

export function getShareAdapter(module: string): ShareAdapter | undefined {
  return adapters.get(module);
}

export function playHashFor(setting: ShareSettingV1): string {
  return getShareAdapter(setting.module)?.playHash?.(setting) ?? `#/play/${setting.module}`;
}

const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;

export function parseShareSetting(raw: unknown): ShareSettingV1 | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.schema !== 1) return null;
  const module = String(o.module ?? '');
  const moduleVersion = String(o.moduleVersion ?? '');
  const variant = String(o.variant ?? '');
  const level = String(o.level ?? '');
  if (!ID.test(module) || !moduleVersion || !variant || !level) return null;
  const setting: ShareSettingV1 = { schema: 1, module, moduleVersion, variant, level };
  if (typeof o.ruleset === 'string' && o.ruleset) setting.ruleset = o.ruleset.slice(0, 200);
  if (typeof o.contentId === 'string' && o.contentId) setting.contentId = o.contentId.slice(0, 200);
  if (typeof o.seed === 'number' && Number.isInteger(o.seed) && o.seed >= 0 && o.seed < 2 ** 31) setting.seed = o.seed;
  if (o.params && typeof o.params === 'object' && !Array.isArray(o.params)) {
    const params: Record<string, string | number | boolean | null> = {};
    for (const [k, v] of Object.entries(o.params as Record<string, unknown>)) {
      if (!ID.test(k)) continue;
      if (v == null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') params[k] = v as string | number | boolean | null;
    }
    if (Object.keys(params).length) setting.params = params;
  }
  return setting;
}

export const ANON_NAME = 'ผู้เล่น NES';
const ANON_NAME_EN = 'NES player';

export function localeOfSetting(setting: { params?: Record<string, string | number | boolean | null> } | null | undefined): 'th' | 'en' {
  return setting?.params?.locale === 'en' ? 'en' : 'th';
}

export function anonName(locale: 'th' | 'en' = 'th'): string {
  return locale === 'en' ? ANON_NAME_EN : ANON_NAME;
}

export function displayShareName(nickname: string | null | undefined, hide: boolean | number | null | undefined, locale: 'th' | 'en' = 'th'): string {
  if (hide) return anonName(locale);
  const n = String(nickname ?? '').trim();
  return n || anonName(locale);
}

/** Stable 31-bit seed from a content id, for verified runs that still need a seed field. */
export function seedFromContent(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) % 0x7fffffff || 1;
}
