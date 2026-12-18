import { palette } from '../theme/palette.ts';
/**
 * Server (Worker / D1) API for Star Spin (GAME-0013):
 * - Player / Lab API (/api/wheel/*): presets, server-authoritative prize spin (atomic D1 batch + star wallet ledger),
 *   party wheel save/delete, share link create/revoke/view/copy, unshown spin recovery.
 * - God Wheel Editor API (/api/god/wheels/*): CRUD presets & slices, validation, test spin (no reward/quota),
 *   filterable spin log with total stars granted, and audit log.
 */
import { creditCurrencyStatements, ensureGamDefinitions, gamReady, type GamDb, type Stmt } from '../gamification/server.ts';
import {
  bangkokDayKey,
  nextBangkokMidnightMs,
  pickWeightedIndex,
  validatePreset,
  type OutcomeType,
  type QuotaMode,
  type SpinRecord,
  type WheelKind,
  type WheelPreset,
  type WheelSlice,
} from './engine.ts';
import { BUILTIN_PRESETS, builtinPresetById, clonePreset } from './presets.ts';

export type WheelDb = GamDb;

const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });

const err = (status: number, message: string, extra?: Record<string, unknown>) =>
  json({ ok: false, error: message, ...(extra ?? {}) }, status);

async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const v = await req.json();
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function wheelTablesReady(db: WheelDb): Promise<boolean> {
  try {
    const r = await db.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name='wheel_presets'").first<{ ok: number }>();
    return !!r?.ok;
  } catch {
    return false;
  }
}

function newId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}-${hex}`;
}

const SHARE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
function newWheelShareCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += SHARE_ALPHABET[b % SHARE_ALPHABET.length]!;
  return out;
}

type PresetRow = {
  id: string;
  owner_player_id: string | null;
  title_th: string;
  title_en: string;
  kind: WheelKind;
  theme: string;
  profile_id: string | null;
  event_tag: string | null;
  active: number;
  starts_at: number | null;
  ends_at: number | null;
  quota_mode: QuotaMode;
  quota_limit: number;
  cooldown_sec: number;
  updated_by: string | null;
  created_at: number;
  updated_at: number;
};

type SliceRow = {
  id: string;
  preset_id: string;
  ordinal: number;
  label: string;
  color: string;
  icon: string;
  outcome_type: OutcomeType;
  outcome_value: string;
  weight: number;
  stock: number | null;
  stock_remaining: number | null;
};

function mapSlice(r: SliceRow): WheelSlice {
  return {
    id: r.id,
    ordinal: Number(r.ordinal),
    label: r.label,
    color: r.color,
    icon: r.icon,
    outcomeType: r.outcome_type,
    outcomeValue: r.outcome_value,
    weight: Number(r.weight),
    stock: r.stock === null || r.stock === undefined ? null : Number(r.stock),
    stockRemaining: r.stock_remaining === null || r.stock_remaining === undefined ? null : Number(r.stock_remaining),
  };
}

function mapPreset(r: PresetRow, slices: WheelSlice[]): WheelPreset {
  return {
    id: r.id,
    ownerPlayerId: r.owner_player_id ?? null,
    titleTh: r.title_th,
    titleEn: r.title_en ?? '',
    kind: r.kind,
    theme: r.theme || 'storybook',
    profileId: r.profile_id ?? null,
    eventTag: r.event_tag ?? null,
    active: Number(r.active) === 1,
    startsAt: r.starts_at === null || r.starts_at === undefined ? null : Number(r.starts_at),
    endsAt: r.ends_at === null || r.ends_at === undefined ? null : Number(r.ends_at),
    quotaMode: r.quota_mode,
    quotaLimit: Number(r.quota_limit ?? 0),
    cooldownSec: Number(r.cooldown_sec ?? 0),
    updatedBy: r.updated_by ?? null,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
    slices: slices.sort((a, b) => a.ordinal - b.ordinal),
  };
}

async function loadPresetsWithSlices(db: WheelDb, whereSql: string, args: unknown[] = []): Promise<WheelPreset[]> {
  const { results: rows } = await db.prepare(`SELECT * FROM wheel_presets ${whereSql} ORDER BY created_at ASC, id ASC`).bind(...args).all<PresetRow>();
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');
  const { results: sliceRows } = await db.prepare(`SELECT * FROM wheel_slices WHERE preset_id IN (${placeholders}) ORDER BY ordinal ASC`).bind(...ids).all<SliceRow>();
  const byPreset = new Map<string, WheelSlice[]>();
  for (const s of sliceRows) {
    const arr = byPreset.get(s.preset_id) ?? [];
    arr.push(mapSlice(s));
    byPreset.set(s.preset_id, arr);
  }
  return rows.map((r) => mapPreset(r, byPreset.get(r.id) ?? []));
}

async function loadPresetById(db: WheelDb, id: string): Promise<WheelPreset | null> {
  const list = await loadPresetsWithSlices(db, 'WHERE id = ?', [id]);
  return list[0] ?? null;
}

/** Seed built-in presets into D1 if no God presets exist yet (idempotent). */
export async function seedBuiltinPresets(db: WheelDb, now = Date.now()): Promise<void> {
  const existing = await db.prepare('SELECT count(*) AS n FROM wheel_presets WHERE owner_player_id IS NULL').first<{ n: number }>();
  if (Number(existing?.n ?? 0) > 0) return;
  const stmts: Stmt[] = [];
  for (const p of BUILTIN_PRESETS) {
    stmts.push(
      db.prepare(
        `INSERT OR IGNORE INTO wheel_presets
         (id, owner_player_id, title_th, title_en, kind, theme, profile_id, event_tag, active, starts_at, ends_at, quota_mode, quota_limit, cooldown_sec, updated_by, created_at, updated_at)
         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'seed', ?, ?)`,
      ).bind(
        p.id, p.titleTh, p.titleEn, p.kind, p.theme, p.profileId, p.eventTag,
        p.active ? 1 : 0, p.startsAt, p.endsAt, p.quotaMode, p.quotaLimit, p.cooldownSec, now, now,
      ),
    );
    for (const s of p.slices) {
      stmts.push(
        db.prepare(
          `INSERT OR IGNORE INTO wheel_slices
           (id, preset_id, ordinal, label, color, icon, outcome_type, outcome_value, weight, stock, stock_remaining)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(s.id, p.id, s.ordinal, s.label, s.color, s.icon, s.outcomeType, s.outcomeValue, s.weight, s.stock, s.stockRemaining),
      );
    }
  }
  if (stmts.length) await db.batch(stmts);
}

function periodKeyFor(preset: WheelPreset, now: number): string {
  if (preset.quotaMode === 'daily') return bangkokDayKey(now);
  if (preset.quotaMode === 'perEvent') return preset.eventTag || 'default';
  if (preset.quotaMode === 'ticket') return 'ticket';
  return 'unlimited';
}

type QuotaRow = { used_count: number; bonus_spins: number; tickets: number; last_spin_at: number };

async function readQuotaStatus(db: WheelDb, pid: string, preset: WheelPreset, now: number): Promise<{ remaining: number | null; nextAvailableAt: number | null; used: number }> {
  const periodKey = periodKeyFor(preset, now);
  const row = await db.prepare(
    'SELECT used_count, bonus_spins, tickets, last_spin_at FROM wheel_quota WHERE player_id=? AND preset_id=? AND period_key=?',
  ).bind(pid, preset.id, periodKey).first<QuotaRow>();
  const used = Number(row?.used_count ?? 0);
  const bonus = Number(row?.bonus_spins ?? 0);
  const tickets = Number(row?.tickets ?? 0);
  const lastSpinAt = Number(row?.last_spin_at ?? 0);
  const cooldownUntil = preset.cooldownSec > 0 && lastSpinAt > 0 ? lastSpinAt + preset.cooldownSec * 1000 : 0;

  if (preset.quotaMode === 'unlimited') {
    return { remaining: null, nextAvailableAt: cooldownUntil > now ? cooldownUntil : null, used };
  }
  if (preset.quotaMode === 'ticket') {
    return { remaining: Math.max(0, tickets + bonus), nextAvailableAt: cooldownUntil > now ? cooldownUntil : null, used };
  }
  const cap = Math.max(0, preset.quotaLimit) + bonus;
  const remaining = Math.max(0, cap - used);
  let nextAvailableAt: number | null = cooldownUntil > now ? cooldownUntil : null;
  if (remaining <= 0 && preset.quotaMode === 'daily') {
    nextAvailableAt = nextBangkokMidnightMs(now);
  }
  return { remaining, nextAvailableAt, used };
}

function normalizeIncomingPreset(raw: Record<string, unknown>, idOverride?: string, ownerPlayerId: string | null = null): WheelPreset {
  const id = idOverride || String(raw.id ?? '').trim() || newId(ownerPlayerId ? 'party' : 'wheel');
  const rawSlices = Array.isArray(raw.slices) ? raw.slices : [];
  const slices: WheelSlice[] = rawSlices.map((s, idx) => {
    const obj = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
    const stockVal = obj.stock === null || obj.stock === undefined || obj.stock === '' ? null : Number(obj.stock);
    const stockRemVal = obj.stockRemaining === null || obj.stockRemaining === undefined || obj.stockRemaining === ''
      ? stockVal
      : Number(obj.stockRemaining);
    return {
      id: String(obj.id ?? '').trim() || newId(`sl${idx}`),
      ordinal: idx,
      label: String(obj.label ?? '').trim().slice(0, 80),
      color: String(obj.color ?? palette.starSpin.slices[0]).trim().slice(0, 24) || palette.starSpin.slices[0],
      icon: String(obj.icon ?? '').trim().slice(0, 12),
      outcomeType: (ownerPlayerId ? 'text' : String(obj.outcomeType ?? 'text')) as OutcomeType,
      outcomeValue: ownerPlayerId ? String(obj.label ?? '').trim().slice(0, 120) : String(obj.outcomeValue ?? '').trim().slice(0, 120),
      weight: Math.floor(Number(obj.weight ?? 1)),
      stock: stockVal === null ? null : Math.floor(stockVal),
      stockRemaining: stockRemVal === null ? null : Math.floor(stockRemVal),
    };
  });
  return {
    id,
    ownerPlayerId,
    titleTh: String(raw.titleTh ?? '').trim().slice(0, 80),
    titleEn: String(raw.titleEn ?? '').trim().slice(0, 80),
    kind: (ownerPlayerId ? 'party' : String(raw.kind ?? 'prize')) as WheelKind,
    theme: String(raw.theme ?? 'storybook').trim().slice(0, 40) || 'storybook',
    profileId: raw.profileId ? String(raw.profileId).trim().slice(0, 64) : null,
    eventTag: raw.eventTag ? String(raw.eventTag).trim().slice(0, 64) : null,
    active: raw.active !== false,
    startsAt: raw.startsAt ? Number(raw.startsAt) : null,
    endsAt: raw.endsAt ? Number(raw.endsAt) : null,
    quotaMode: (ownerPlayerId ? 'unlimited' : String(raw.quotaMode ?? 'unlimited')) as QuotaMode,
    quotaLimit: ownerPlayerId ? 0 : Math.floor(Number(raw.quotaLimit ?? 0)),
    cooldownSec: ownerPlayerId ? 0 : Math.floor(Number(raw.cooldownSec ?? 0)),
    slices,
  };
}

/**
 * Core server-authoritative prize spin (atomic D1 batch: quota + stock + spin log + star wallet credit).
 * Exported so unit tests can exercise idempotency, quota exhaustion, stock depletion, and star wallet credit directly.
 */
export async function executePrizeSpin(
  db: WheelDb,
  pid: string,
  presetId: string,
  requestId: string,
  opts: { now?: number; randomUnit?: () => number } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const now = opts.now ?? Date.now();
  const cleanReqId = String(requestId || '').trim().slice(0, 120);
  if (!cleanReqId) return { status: 400, body: { ok: false, error: 'requestId-required' } };

  if (!(await wheelTablesReady(db))) {
    return { status: 503, body: { ok: false, error: 'migration-required' } };
  }
  await seedBuiltinPresets(db, now);

  // 1. Idempotency: return existing spin for the same requestId without spinning again or double-crediting.
  const existing = await db.prepare(
    'SELECT * FROM wheel_spins WHERE request_id = ? AND player_id = ?',
  ).bind(cleanReqId, pid).first<{
    id: number; preset_id: string; slice_id: string; slice_ordinal: number; slice_label: string;
    outcome_type: OutcomeType; outcome_value: string; stars_granted: number; star_balance: number | null;
    item_entitlement: string | null; request_id: string; created_at: number;
  }>();
  if (existing) {
    const preset = await loadPresetById(db, existing.preset_id);
    const quota = preset ? await readQuotaStatus(db, pid, preset, now) : { remaining: null, nextAvailableAt: null, used: 0 };
    return {
      status: 200,
      body: {
        ok: true,
        idempotent: true,
        spin: {
          id: existing.id,
          presetId: existing.preset_id,
          sliceId: existing.slice_id,
          sliceOrdinal: existing.slice_ordinal,
          sliceLabel: existing.slice_label,
          outcomeType: existing.outcome_type,
          outcomeValue: existing.outcome_value,
          starsGranted: existing.stars_granted,
          starBalance: existing.star_balance,
          itemEntitlement: existing.item_entitlement,
          requestId: existing.request_id,
          createdAt: existing.created_at,
        } satisfies SpinRecord,
        starBalance: existing.star_balance,
        quotaRemaining: quota.remaining,
        nextAvailableAt: quota.nextAvailableAt,
      },
    };
  }

  // 2. Load preset & validate eligibility
  const preset = await loadPresetById(db, presetId);
  if (!preset || preset.ownerPlayerId !== null || preset.kind !== 'prize') {
    return { status: 404, body: { ok: false, error: 'preset-not-found' } };
  }
  if (!preset.active) {
    return { status: 403, body: { ok: false, error: 'preset-inactive' } };
  }
  if (preset.startsAt !== null && now < preset.startsAt) {
    return { status: 403, body: { ok: false, error: 'preset-not-started' } };
  }
  if (preset.endsAt !== null && now > preset.endsAt) {
    return { status: 403, body: { ok: false, error: 'preset-ended' } };
  }

  // 3. Check cooldown & quota before picking
  const quotaBefore = await readQuotaStatus(db, pid, preset, now);
  if (quotaBefore.nextAvailableAt && quotaBefore.nextAvailableAt > now && (quotaBefore.remaining === null || quotaBefore.remaining > 0)) {
    return { status: 429, body: { ok: false, error: 'cooldown', nextAvailableAt: quotaBefore.nextAvailableAt } };
  }
  if (quotaBefore.remaining !== null && quotaBefore.remaining <= 0) {
    return { status: 429, body: { ok: false, error: 'quota-exhausted', quotaRemaining: 0, nextAvailableAt: quotaBefore.nextAvailableAt } };
  }

  // 4. Weighted RNG pick (excludes depleted slices)
  const pickedIdx = pickWeightedIndex(preset.slices, opts.randomUnit);
  if (pickedIdx < 0) {
    return { status: 409, body: { ok: false, error: 'no-eligible-slices' } };
  }
  const chosen = preset.slices[pickedIdx]!;
  const starsGranted = chosen.outcomeType === 'star' ? Math.max(0, Math.floor(Number(chosen.outcomeValue) || 0)) : 0;
  const itemEntitlement = chosen.outcomeType === 'item' ? chosen.outcomeValue : null;
  const freeSpinBonus = chosen.outcomeType === 'free_spin' ? Math.max(1, Math.floor(Number(chosen.outcomeValue) || 1)) : 0;

  // 5. Prepare atomic D1 batch: quota + stock + spin row + gamification star wallet credit
  const periodKey = periodKeyFor(preset, now);
  const stmts: Stmt[] = [];
  let quotaUpdateIdx = -1;
  let stockUpdateIdx = -1;

  // Ensure quota row exists first (no-op if already present)
  stmts.push(
    db.prepare(
      `INSERT OR IGNORE INTO wheel_quota (player_id, preset_id, period_key, used_count, bonus_spins, tickets, last_spin_at)
       VALUES (?, ?, ?, 0, 0, 0, 0)`,
    ).bind(pid, preset.id, periodKey),
  );

  // Conditional quota update (prevents concurrent double-spin over limit!)
  if (preset.quotaMode === 'daily' || preset.quotaMode === 'perEvent') {
    quotaUpdateIdx = stmts.length;
    stmts.push(
      db.prepare(
        `UPDATE wheel_quota
         SET used_count = used_count + 1, bonus_spins = bonus_spins + ?, last_spin_at = ?
         WHERE player_id = ? AND preset_id = ? AND period_key = ?
           AND used_count < (? + bonus_spins)
           AND (? = 0 OR last_spin_at = 0 OR ? - last_spin_at >= ?)`,
      ).bind(
        freeSpinBonus, now, pid, preset.id, periodKey,
        preset.quotaLimit, preset.cooldownSec, now, preset.cooldownSec * 1000,
      ),
    );
  } else if (preset.quotaMode === 'ticket') {
    quotaUpdateIdx = stmts.length;
    stmts.push(
      db.prepare(
        `UPDATE wheel_quota
         SET tickets = CASE WHEN bonus_spins > 0 THEN tickets ELSE tickets - 1 END,
             bonus_spins = CASE WHEN bonus_spins > 0 THEN bonus_spins - 1 + ? ELSE bonus_spins + ? END,
             used_count = used_count + 1, last_spin_at = ?
         WHERE player_id = ? AND preset_id = ? AND period_key = ?
           AND (tickets + bonus_spins) > 0
           AND (? = 0 OR last_spin_at = 0 OR ? - last_spin_at >= ?)`,
      ).bind(
        freeSpinBonus, freeSpinBonus, now, pid, preset.id, periodKey,
        preset.cooldownSec, now, preset.cooldownSec * 1000,
      ),
    );
  } else {
    // unlimited: still guard cooldown if configured
    quotaUpdateIdx = stmts.length;
    stmts.push(
      db.prepare(
        `UPDATE wheel_quota
         SET used_count = used_count + 1, last_spin_at = ?
         WHERE player_id = ? AND preset_id = ? AND period_key = ?
           AND (? = 0 OR last_spin_at = 0 OR ? - last_spin_at >= ?)`,
      ).bind(now, pid, preset.id, periodKey, preset.cooldownSec, now, preset.cooldownSec * 1000),
    );
  }

  // Conditional stock decrement
  if (chosen.stock !== null) {
    stockUpdateIdx = stmts.length;
    stmts.push(
      db.prepare(
        'UPDATE wheel_slices SET stock_remaining = stock_remaining - 1 WHERE id = ? AND preset_id = ? AND stock_remaining > 0',
      ).bind(chosen.id, preset.id),
    );
  }

  // Star wallet credit in the SAME db.batch!
  const hasGam = starsGranted > 0 && (await gamReady(db));
  if (hasGam) {
    await ensureGamDefinitions(db, now);
    const creditStmts = await creditCurrencyStatements(
      db,
      pid,
      'star',
      starsGranted,
      `star-spin:${preset.id}:${chosen.id}`,
      `wheel:${cleanReqId}`,
      now,
    );
    stmts.push(...creditStmts);
  }

  // Insert wheel_spins row (reading new star_balance directly from player_wallet)
  stmts.push(
    db.prepare(
      `INSERT INTO wheel_spins
       (player_id, preset_id, slice_id, slice_ordinal, slice_label, outcome_type, outcome_value, stars_granted, star_balance, item_entitlement, request_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?,
         CASE WHEN ? > 0 THEN COALESCE((SELECT balance FROM player_wallet WHERE player_id=? AND currency='star'), ?) ELSE (SELECT balance FROM player_wallet WHERE player_id=? AND currency='star') END,
         ?, ?, ?)`,
    ).bind(
      pid, preset.id, chosen.id, chosen.ordinal, chosen.label, chosen.outcomeType, chosen.outcomeValue, starsGranted,
      starsGranted, pid, starsGranted, pid,
      itemEntitlement, cleanReqId, now,
    ),
  );

  let results: unknown[];
  try {
    results = await db.batch(stmts);
  } catch (e) {
    // Handle race on UNIQUE(request_id): return the stored spin idempotently
    const raced = await db.prepare('SELECT id FROM wheel_spins WHERE request_id = ? AND player_id = ?').bind(cleanReqId, pid).first<{ id: number }>();
    if (raced) return executePrizeSpin(db, pid, presetId, cleanReqId, opts);
    throw e;
  }

  if (quotaUpdateIdx >= 0) {
    const ch = Number((results[quotaUpdateIdx] as { meta?: { changes?: number } } | undefined)?.meta?.changes ?? 0);
    if (ch === 0) {
      return { status: 409, body: { ok: false, error: 'quota-exhausted' } };
    }
  }
  if (stockUpdateIdx >= 0) {
    const ch = Number((results[stockUpdateIdx] as { meta?: { changes?: number } } | undefined)?.meta?.changes ?? 0);
    if (ch === 0) {
      return { status: 409, body: { ok: false, error: 'out-of-stock' } };
    }
  }

  const saved = await db.prepare('SELECT * FROM wheel_spins WHERE request_id = ?').bind(cleanReqId).first<{
    id: number; star_balance: number | null;
  }>();
  const quotaAfter = await readQuotaStatus(db, pid, preset, now);
  const starBalance = saved?.star_balance ?? null;

  return {
    status: 200,
    body: {
      ok: true,
      idempotent: false,
      spin: {
        id: saved?.id,
        presetId: preset.id,
        sliceId: chosen.id,
        sliceOrdinal: chosen.ordinal,
        sliceLabel: chosen.label,
        outcomeType: chosen.outcomeType,
        outcomeValue: chosen.outcomeValue,
        starsGranted,
        starBalance,
        itemEntitlement,
        requestId: cleanReqId,
        createdAt: now,
      } satisfies SpinRecord,
      starBalance,
      quotaRemaining: quotaAfter.remaining,
      nextAvailableAt: quotaAfter.nextAvailableAt,
    },
  };
}

/**
 * Player & Lab endpoints mounted at /api/wheel/*.
 * `canLab` must be true (server-verified 'lab:view') for prize spins in v1.
 */
export async function starSpinApi(
  req: Request,
  db: WheelDb,
  subPath: string,
  auth: { playerId: string | null; canLab: boolean },
  knownItemSlugs?: ReadonlySet<string>,
): Promise<Response> {
  const now = Date.now();

  // Public read-only shared party wheel: GET /api/wheel/share/:code
  const shareGet = /^\/share\/([A-Z0-9]{4,16})$/i.exec(subPath);
  if (shareGet && req.method === 'GET') {
    if (!(await wheelTablesReady(db))) return err(404, 'not-found');
    const code = shareGet[1]!.toUpperCase();
    const link = await db.prepare(
      'SELECT preset_id, active FROM wheel_share_links WHERE code = ?',
    ).bind(code).first<{ preset_id: string; active: number }>();
    if (!link || Number(link.active) !== 1) return err(404, 'share-not-found');
    const preset = await loadPresetById(db, link.preset_id);
    if (!preset) return err(404, 'preset-not-found');
    return json({ ok: true, code, preset });
  }

  // Copy a shared party wheel: POST /api/wheel/share/:code/copy
  const shareCopy = /^\/share\/([A-Z0-9]{4,16})\/copy$/i.exec(subPath);
  if (shareCopy && req.method === 'POST') {
    if (!auth.playerId) return err(401, 'unauthorized');
    if (!(await wheelTablesReady(db))) return err(503, 'migration-required');
    const code = shareCopy[1]!.toUpperCase();
    const link = await db.prepare('SELECT preset_id, active FROM wheel_share_links WHERE code = ?').bind(code).first<{ preset_id: string; active: number }>();
    if (!link || Number(link.active) !== 1) return err(404, 'share-not-found');
    const src = await loadPresetById(db, link.preset_id);
    if (!src) return err(404, 'preset-not-found');
    const copyId = newId('party');
    const stmts: Stmt[] = [
      db.prepare(
        `INSERT INTO wheel_presets (id, owner_player_id, title_th, title_en, kind, theme, profile_id, active, quota_mode, quota_limit, cooldown_sec, updated_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'party', ?, ?, 1, 'unlimited', 0, 0, ?, ?, ?)`,
      ).bind(copyId, auth.playerId, src.titleTh, src.titleEn, src.theme, src.profileId, auth.playerId, now, now),
    ];
    for (const s of src.slices) {
      stmts.push(
        db.prepare(
          `INSERT INTO wheel_slices (id, preset_id, ordinal, label, color, icon, outcome_type, outcome_value, weight, stock, stock_remaining)
           VALUES (?, ?, ?, ?, ?, ?, 'text', ?, ?, NULL, NULL)`,
        ).bind(newId('sl'), copyId, s.ordinal, s.label, s.color, s.icon, s.label, s.weight),
      );
    }
    await db.batch(stmts);
    const created = await loadPresetById(db, copyId);
    return json({ ok: true, preset: created }, 201);
  }

  // GET /api/wheel/presets: active God presets + caller's own party wheels + quota status + latest unshown spin
  if (subPath === '/presets' && req.method === 'GET') {
    const ready = await wheelTablesReady(db);
    if (!ready) {
      return json({
        ok: true,
        ready: false,
        presets: BUILTIN_PRESETS.map(clonePreset),
        myPartyWheels: [],
        quotas: {},
        unshownSpin: null,
      });
    }
    await seedBuiltinPresets(db, now);
    const systemPresets = await loadPresetsWithSlices(db, 'WHERE owner_player_id IS NULL AND active = 1');
    const myPartyWheels = auth.playerId
      ? await loadPresetsWithSlices(db, 'WHERE owner_player_id = ? AND kind = ?', [auth.playerId, 'party'])
      : [];
    const quotas: Record<string, { remaining: number | null; nextAvailableAt: number | null; used: number }> = {};
    let unshownSpin: SpinRecord | null = null;
    if (auth.playerId) {
      for (const p of systemPresets) {
        if (p.kind === 'prize') quotas[p.id] = await readQuotaStatus(db, auth.playerId, p, now);
      }
      const unshown = await db.prepare(
        'SELECT * FROM wheel_spins WHERE player_id = ? AND shown_at IS NULL ORDER BY id DESC LIMIT 1',
      ).bind(auth.playerId).first<{
        id: number; preset_id: string; slice_id: string; slice_ordinal: number; slice_label: string;
        outcome_type: OutcomeType; outcome_value: string; stars_granted: number; star_balance: number | null;
        item_entitlement: string | null; request_id: string; created_at: number;
      }>();
      if (unshown) {
        unshownSpin = {
          id: unshown.id, presetId: unshown.preset_id, sliceId: unshown.slice_id,
          sliceOrdinal: unshown.slice_ordinal, sliceLabel: unshown.slice_label,
          outcomeType: unshown.outcome_type, outcomeValue: unshown.outcome_value,
          starsGranted: unshown.stars_granted, starBalance: unshown.star_balance,
          itemEntitlement: unshown.item_entitlement, requestId: unshown.request_id,
          createdAt: unshown.created_at,
        };
      }
    }
    return json({ ok: true, ready: true, presets: systemPresets, myPartyWheels, quotas, unshownSpin });
  }

  // POST /api/wheel/spin: server-authoritative prize spin (God-only in v1 via canLab)
  if (subPath === '/spin' && req.method === 'POST') {
    if (!auth.playerId) return err(401, 'unauthorized');
    if (!auth.canLab) return err(403, 'forbidden');
    const b = await readBody(req);
    const presetId = String(b.presetId ?? '').trim();
    const requestId = String(b.requestId ?? '').trim();
    const out = await executePrizeSpin(db, auth.playerId, presetId, requestId, { now });
    return json(out.body, out.status);
  }

  // POST /api/wheel/spins/:id/shown: acknowledge an unshown spin so it is not replayed
  const shownMatch = /^\/spins\/(\d+)\/shown$/.exec(subPath);
  if (shownMatch && req.method === 'POST') {
    if (!auth.playerId) return err(401, 'unauthorized');
    if (!(await wheelTablesReady(db))) return json({ ok: true });
    await db.prepare('UPDATE wheel_spins SET shown_at = ? WHERE id = ? AND player_id = ? AND shown_at IS NULL')
      .bind(now, Number(shownMatch[1]), auth.playerId).run();
    return json({ ok: true });
  }

  // POST /api/wheel/party: create or update caller's own party wheel
  if (subPath === '/party' && req.method === 'POST') {
    if (!auth.playerId) return err(401, 'unauthorized');
    if (!(await wheelTablesReady(db))) return err(503, 'migration-required');
    const b = await readBody(req);
    const incoming = normalizeIncomingPreset(b, typeof b.id === 'string' && b.id.trim() ? b.id.trim() : undefined, auth.playerId);
    const problems = validatePreset(incoming, knownItemSlugs).filter((p) => p.severity === 'error');
    if (problems.length) return err(400, 'invalid', { problems });

    const existing = await loadPresetById(db, incoming.id);
    if (existing && existing.ownerPlayerId !== auth.playerId) return err(403, 'forbidden');

    const stmts: Stmt[] = [
      db.prepare(
        `INSERT INTO wheel_presets
         (id, owner_player_id, title_th, title_en, kind, theme, profile_id, active, quota_mode, quota_limit, cooldown_sec, updated_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'party', ?, ?, 1, 'unlimited', 0, 0, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET title_th=excluded.title_th, title_en=excluded.title_en, theme=excluded.theme, profile_id=excluded.profile_id, updated_at=excluded.updated_at`,
      ).bind(incoming.id, auth.playerId, incoming.titleTh, incoming.titleEn, incoming.theme, incoming.profileId, auth.playerId, now, now),
      db.prepare('DELETE FROM wheel_slices WHERE preset_id = ?').bind(incoming.id),
    ];
    for (const s of incoming.slices) {
      stmts.push(
        db.prepare(
          `INSERT INTO wheel_slices (id, preset_id, ordinal, label, color, icon, outcome_type, outcome_value, weight, stock, stock_remaining)
           VALUES (?, ?, ?, ?, ?, ?, 'text', ?, ?, NULL, NULL)`,
        ).bind(s.id, incoming.id, s.ordinal, s.label, s.color, s.icon, s.label, s.weight),
      );
    }
    await db.batch(stmts);
    const saved = await loadPresetById(db, incoming.id);
    return json({ ok: true, preset: saved }, existing ? 200 : 201);
  }

  // DELETE /api/wheel/party/:id
  const partyDel = /^\/party\/([^/]+)$/.exec(subPath);
  if (partyDel && req.method === 'DELETE') {
    if (!auth.playerId) return err(401, 'unauthorized');
    if (!(await wheelTablesReady(db))) return err(503, 'migration-required');
    const id = decodeURIComponent(partyDel[1]!);
    const existing = await loadPresetById(db, id);
    if (!existing || existing.ownerPlayerId !== auth.playerId) return err(404, 'not-found');
    await db.prepare('DELETE FROM wheel_presets WHERE id = ? AND owner_player_id = ?').bind(id, auth.playerId).run();
    return json({ ok: true });
  }

  // POST / DELETE /api/wheel/party/:id/share
  const partyShare = /^\/party\/([^/]+)\/share$/.exec(subPath);
  if (partyShare) {
    if (!auth.playerId) return err(401, 'unauthorized');
    if (!(await wheelTablesReady(db))) return err(503, 'migration-required');
    const id = decodeURIComponent(partyShare[1]!);
    const existing = await loadPresetById(db, id);
    if (!existing || existing.ownerPlayerId !== auth.playerId) return err(404, 'not-found');
    if (req.method === 'POST') {
      const activeLink = await db.prepare(
        'SELECT code FROM wheel_share_links WHERE preset_id = ? AND owner_player_id = ? AND active = 1 ORDER BY created_at DESC LIMIT 1',
      ).bind(id, auth.playerId).first<{ code: string }>();
      if (activeLink) return json({ ok: true, code: activeLink.code });
      const code = newWheelShareCode();
      await db.prepare(
        'INSERT INTO wheel_share_links (code, preset_id, owner_player_id, active, created_at) VALUES (?, ?, ?, 1, ?)',
      ).bind(code, id, auth.playerId, now).run();
      return json({ ok: true, code }, 201);
    }
    if (req.method === 'DELETE') {
      await db.prepare(
        'UPDATE wheel_share_links SET active = 0, revoked_at = ? WHERE preset_id = ? AND owner_player_id = ? AND active = 1',
      ).bind(now, id, auth.playerId).run();
      return json({ ok: true });
    }
  }

  return err(404, 'no-such-endpoint');
}

/**
 * God Wheel Editor API mounted under /api/god/wheels*.
 * Caller (god/server.ts) has already verified admin:access.
 */
export async function wheelGodApi(
  req: Request,
  db: WheelDb,
  path: string,
  actor: string,
  knownItemSlugs?: ReadonlySet<string>,
): Promise<Response | null> {
  if (path !== '/wheels' && !path.startsWith('/wheels/')) return null;
  const sub = path.slice('/wheels'.length);
  const now = Date.now();
  const ready = await wheelTablesReady(db);

  // GET /api/god/wheels
  if ((sub === '' || sub === '/') && req.method === 'GET') {
    if (!ready) {
      return json({ ok: true, ready: false, presets: BUILTIN_PRESETS.map(clonePreset), audit: [] });
    }
    await seedBuiltinPresets(db, now);
    const presets = await loadPresetsWithSlices(db, 'WHERE owner_player_id IS NULL');
    const { results: audit } = await db.prepare(
      'SELECT id, actor, action, preset_id, before_json, after_json, created_at FROM wheel_audit ORDER BY id DESC LIMIT 50',
    ).all<{ id: number; actor: string; action: string; preset_id: string; before_json: string | null; after_json: string | null; created_at: number }>();
    return json({ ok: true, ready: true, presets, audit });
  }

  // GET /api/god/wheels/spins?playerId=&presetId=&from=&to=
  if (sub === '/spins' && req.method === 'GET') {
    if (!ready) return json({ ok: true, ready: false, spins: [], totalStars: 0 });
    const url = new URL(req.url);
    const conds: string[] = [];
    const args: unknown[] = [];
    const pid = url.searchParams.get('playerId')?.trim();
    const presetId = url.searchParams.get('presetId')?.trim();
    const from = Number(url.searchParams.get('from') || 0);
    const to = Number(url.searchParams.get('to') || 0);
    if (pid) { conds.push('player_id = ?'); args.push(pid); }
    if (presetId) { conds.push('preset_id = ?'); args.push(presetId); }
    if (from > 0) { conds.push('created_at >= ?'); args.push(from); }
    if (to > 0) { conds.push('created_at <= ?'); args.push(to); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const { results: spins } = await db.prepare(
      `SELECT * FROM wheel_spins ${where} ORDER BY id DESC LIMIT 200`,
    ).bind(...args).all();
    const sum = await db.prepare(
      `SELECT COALESCE(SUM(stars_granted), 0) AS total FROM wheel_spins ${where}`,
    ).bind(...args).first<{ total: number }>();
    return json({ ok: true, ready: true, spins, totalStars: Number(sum?.total ?? 0) });
  }

  if (!ready) return err(503, 'migration-required');

  // POST /api/god/wheels (create) or PUT /api/god/wheels/:id (update)
  const putMatch = /^\/([^/]+)$/.exec(sub);
  if (((sub === '' || sub === '/') && req.method === 'POST') || (putMatch && req.method === 'PUT')) {
    const b = await readBody(req);
    const idOverride = putMatch ? decodeURIComponent(putMatch[1]!) : undefined;
    const incoming = normalizeIncomingPreset(b, idOverride, null);
    const allProblems = validatePreset(incoming, knownItemSlugs);
    const errors = allProblems.filter((p) => p.severity === 'error');
    const warnings = allProblems.filter((p) => p.severity === 'warning');
    if (errors.length) return err(400, 'invalid', { problems: errors, warnings });

    const before = await loadPresetById(db, incoming.id);
    if (putMatch && before && before.ownerPlayerId !== null) return err(403, 'cannot-edit-player-wheel');

    const stmts: Stmt[] = [
      db.prepare(
        `INSERT INTO wheel_presets
         (id, owner_player_id, title_th, title_en, kind, theme, profile_id, event_tag, active, starts_at, ends_at, quota_mode, quota_limit, cooldown_sec, updated_by, created_at, updated_at)
         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           title_th=excluded.title_th, title_en=excluded.title_en, kind=excluded.kind, theme=excluded.theme,
           profile_id=excluded.profile_id, event_tag=excluded.event_tag, active=excluded.active,
           starts_at=excluded.starts_at, ends_at=excluded.ends_at, quota_mode=excluded.quota_mode,
           quota_limit=excluded.quota_limit, cooldown_sec=excluded.cooldown_sec, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
      ).bind(
        incoming.id, incoming.titleTh, incoming.titleEn, incoming.kind, incoming.theme,
        incoming.profileId, incoming.eventTag, incoming.active ? 1 : 0, incoming.startsAt, incoming.endsAt,
        incoming.quotaMode, incoming.quotaLimit, incoming.cooldownSec, actor, before?.createdAt ?? now, now,
      ),
      db.prepare('DELETE FROM wheel_slices WHERE preset_id = ?').bind(incoming.id),
    ];
    for (const s of incoming.slices) {
      stmts.push(
        db.prepare(
          `INSERT INTO wheel_slices (id, preset_id, ordinal, label, color, icon, outcome_type, outcome_value, weight, stock, stock_remaining)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(s.id, incoming.id, s.ordinal, s.label, s.color, s.icon, s.outcomeType, s.outcomeValue, s.weight, s.stock, s.stockRemaining),
      );
    }
    stmts.push(
      db.prepare(
        'INSERT INTO wheel_audit (actor, action, preset_id, before_json, after_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(actor, before ? 'update' : 'create', incoming.id, before ? JSON.stringify(before) : null, JSON.stringify(incoming), now),
    );
    await db.batch(stmts);
    const saved = await loadPresetById(db, incoming.id);
    return json({ ok: true, preset: saved, warnings }, before ? 200 : 201);
  }

  // DELETE /api/god/wheels/:id
  if (putMatch && req.method === 'DELETE') {
    const id = decodeURIComponent(putMatch[1]!);
    const before = await loadPresetById(db, id);
    if (!before || before.ownerPlayerId !== null) return err(404, 'not-found');
    await db.batch([
      db.prepare('DELETE FROM wheel_presets WHERE id = ? AND owner_player_id IS NULL').bind(id),
      db.prepare('INSERT INTO wheel_audit (actor, action, preset_id, before_json, after_json, created_at) VALUES (?, ?, ?, ?, NULL, ?)')
        .bind(actor, 'delete', id, JSON.stringify(before), now),
    ]);
    return json({ ok: true });
  }

  // POST /api/god/wheels/:id/test-spin (no reward, no quota, no stock change)
  const testMatch = /^\/([^/]+)\/test-spin$/.exec(sub);
  if (testMatch && req.method === 'POST') {
    const id = decodeURIComponent(testMatch[1]!);
    const preset = (await loadPresetById(db, id)) ?? builtinPresetById(id);
    if (!preset) return err(404, 'not-found');
    const idx = pickWeightedIndex(preset.slices);
    if (idx < 0) return err(409, 'no-eligible-slices');
    const slice = preset.slices[idx]!;
    return json({
      ok: true,
      test: true,
      sliceIndex: idx,
      slice,
    });
  }

  return err(404, 'no-such-endpoint');
}
