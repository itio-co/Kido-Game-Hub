// Stale LINE signup ticket (nes-line-relogin-name-screen). Pure helpers: no network, no storage, no tokens.
import assert from 'node:assert/strict';
import { SIGNUP_TTL_MS, lineNameFailure, signupFresh } from '../src/lib/lineSignupTicket.ts';

const now = 1_800_000_000_000;

// A ticket the browser remembered is only worth showing while the Worker would still accept it (10 min).
assert.equal(signupFresh(now - 1000, now), true, 'just stored');
assert.equal(signupFresh(now - SIGNUP_TTL_MS + 1, now), true, 'about to expire');
assert.equal(signupFresh(now - SIGNUP_TTL_MS - 1, now), false, 'expired');
assert.equal(signupFresh(now - 3 * 3600_000, now), false, 'hours old (the stuck name screen)');
assert.equal(signupFresh(undefined, now), false, 'no timestamp = unknown age = drop');
assert.equal(signupFresh(now + 60_000, now), true, 'small clock skew is fine');

// The Worker's ticket errors must not be shown as the "Thai letters only" rule message.
assert.equal(lineNameFailure('offline'), 'offline');
assert.equal(lineNameFailure('bad nickname'), 'chars', 'only a real name-rule failure is a chars error');
assert.equal(lineNameFailure('unknown'), 'expired', '404: ticket already used or deleted');
assert.equal(lineNameFailure('ticket-expired'), 'expired', '410');
assert.equal(lineNameFailure('already-linked'), 'expired', '409 race: sign in again');
assert.equal(lineNameFailure('error'), 'other');
assert.equal(lineNameFailure('auth-unavailable'), 'other');
console.log('lineSignupTicket ok');
