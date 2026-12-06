/**
 * Device-side state for Open Beta invites (module `invite`). Lives in core so cloudSync can attach it to registration
 * without importing UI. The code comes from `?invite=CODE`; the ticket is the secret the Worker issued when this
 * device joined the waiting list (it proves which request is ours; it is not a login token).
 */
import { appStorage } from './deployment';

const CODE_KEY = 'nesg.invite.code';
const TICKET_KEY = 'nesg.invite.ticket';
/** Fired on window when the Worker refuses registration because the beta gate is on and this device is not approved. */
export const INVITE_GATE_EVENT = 'nes-invite-gate';

const get = (k: string): string | null => { try { return appStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string): void => { try { appStorage.setItem(k, v); } catch { /* private mode */ } };
const del = (k: string): void => { try { appStorage.removeItem(k); } catch { /* private mode */ } };

export const readInviteCode = (): string | null => get(CODE_KEY);
export const writeInviteCode = (code: string): void => set(CODE_KEY, code);
export const readInviteTicket = (): string | null => get(TICKET_KEY);
export const writeInviteTicket = (ticket: string): void => set(TICKET_KEY, ticket);
/** After a successful registration neither value is needed again. */
export function clearInvite(): void { del(CODE_KEY); del(TICKET_KEY); }

/** Extra fields for POST /players/register. */
export function inviteRegisterFields(): { invite?: string; ticket?: string } {
  const invite = readInviteCode();
  const ticket = readInviteTicket();
  return { ...(invite ? { invite } : {}), ...(ticket ? { ticket } : {}) };
}

export function notifyInviteGate(): void {
  try { window.dispatchEvent(new CustomEvent(INVITE_GATE_EVENT)); } catch { /* no window */ }
}
