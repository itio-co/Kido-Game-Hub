// Invite code rules (src/modules/invite/rules.ts): format, normalisation, availability, links. Run by `npm test`.
import { CODE_ALPHABET, CODE_LENGTH, WAITING_LIST_FLAG, codeFromSearch, codeProblem, formatCode, inviteUrl, newInviteCode, normalizeCode, parseMode, parseWaitingList } from '../src/modules/invite/rules.ts';

declare const process: { exitCode?: number };
let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
function eq(a: unknown, b: unknown, msg = ''): void {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`);
}

test('alphabet has no look-alikes', () => {
  for (const c of '01OIL') if (CODE_ALPHABET.includes(c)) throw new Error(`alphabet contains ${c}`);
  eq(CODE_LENGTH, 8);
});
test('generated codes are well-formed, unbiased in range, and differ', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const c = newInviteCode();
    eq(normalizeCode(c), c);
    seen.add(c);
  }
  eq(seen.size, 200);
  // Bytes at or above the rejection limit are skipped, never mapped.
  eq(newInviteCode((n) => new Uint8Array(n).fill(255).map((_, i) => (i < 8 ? 255 : i - 8))).length, 8);
});
test('normalizeCode is case-, space- and dash-insensitive and rejects junk', () => {
  eq(normalizeCode('abcd-2345'), 'ABCD2345');
  eq(normalizeCode(' abcd 2345 '), 'ABCD2345');
  eq(normalizeCode('ABCD2345'), 'ABCD2345');
  eq(normalizeCode('ABCD234'), null, 'too short');
  eq(normalizeCode('ABCD23456'), null, 'too long');
  eq(normalizeCode('ABCD234O'), null, 'O is not in the alphabet');
  eq(normalizeCode('ABCD2341'), null, '1 is not in the alphabet');
  eq(normalizeCode(null), null);
  eq(normalizeCode('x'.repeat(100)), null);
});
test('formatCode shows two groups', () => eq(formatCode('ABCD2345'), 'ABCD-2345'));
test('codeProblem order: missing, revoked, expired, exhausted, ok', () => {
  const now = 1000;
  const ok = { revoked_at: null, expires_at: null, max_uses: null, uses: 5 };
  eq(codeProblem(null, now), 'invalid-code');
  eq(codeProblem(ok, now), null);
  eq(codeProblem({ ...ok, revoked_at: 1 }, now), 'code-revoked');
  eq(codeProblem({ ...ok, expires_at: 1000 }, now), 'code-expired');
  eq(codeProblem({ ...ok, expires_at: 1001 }, now), null);
  eq(codeProblem({ ...ok, max_uses: 5 }, now), 'code-exhausted');
  eq(codeProblem({ ...ok, max_uses: 6 }, now), null);
});
test('invite url and ?invite= parsing round-trip', () => {
  const url = inviteUrl('https://games.itio.space', '/never', 'ABCD2345');
  eq(url, 'https://games.itio.space/never/?invite=ABCD2345');
  eq(codeFromSearch(new URL(url).search), 'ABCD2345');
  eq(codeFromSearch('?invite=abcd-2345&x=1'), 'ABCD2345');
  eq(codeFromSearch('?invite=bad'), null);
  eq(codeFromSearch(''), null);
});
test('parseMode accepts only beta and public', () => {
  eq(parseMode('beta'), 'beta');
  eq(parseMode('public'), 'public');
  eq(parseMode('Beta'), null);
  eq(parseMode(undefined), null);
});

test('parseWaitingList accepts booleans, on/off, 1/0, and legacy beta/public', () => {
  eq(parseWaitingList(true), true);
  eq(parseWaitingList('on'), true);
  eq(parseWaitingList('true'), true);
  eq(parseWaitingList('1'), true);
  eq(parseWaitingList('beta'), true);
  eq(parseWaitingList(false), false);
  eq(parseWaitingList('off'), false);
  eq(parseWaitingList('public'), false);
  eq(parseWaitingList('maybe'), null);
  eq(WAITING_LIST_FLAG, 'feature:referral-waiting-list');
});

if (failed) process.exitCode = 1;
