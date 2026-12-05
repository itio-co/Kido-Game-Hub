/**
 * Circuit breaker for the server connection (pure; timers and the probe are injected so it is unit-testable).
 *
 *   online  --(FAIL_THRESHOLD consecutive failures)-->  offline
 *   offline --(half-open probe with exponential backoff)--> online when the health probe passes
 *
 * Failures come from the health probe (the game client also opens on the browser `offline` event).
 * `report()` still exists for tests; product code does not feed other API outcomes into the breaker.
 * Any probe success resets the count.
 * While online with failures pending, the probe runs fast (RETRY_FAST_MS) so the breaker decides in seconds;
 * while healthy it only pings every ONLINE_EVERY_MS.
 */
export const BREAKER = {
  failThreshold: 3,
  probeTimeoutMs: 4000,
  retryFastMs: 2000,
  onlineEveryMs: 60_000,
  backoffMs: [5000, 10_000, 20_000, 40_000, 60_000],
} as const;

export type ConnState = 'online' | 'offline';

export type BreakerDeps = {
  /** Resolves true when the server answered the health check in time. Must not reject. */
  probe: () => Promise<boolean>;
  onChange: (state: ConnState) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** Skip the idle ping while the tab is hidden. */
  visible?: () => boolean;
};

export class Breaker {
  private state: ConnState = 'online';
  private failures = 0;
  private attempt = 0;
  private timer: unknown = null;
  private probing = false;
  private started = false;
  private readonly d: BreakerDeps;
  constructor(deps: BreakerDeps) { this.d = deps; }

  get current(): ConnState { return this.state; }
  get consecutiveFailures(): number { return this.failures; }
  /** True while a probe is in flight after the breaker opened (the half-open state). */
  get halfOpen(): boolean { return this.state === 'offline' && this.probing; }

  start(): void {
    if (this.started) return;
    this.started = true;
    void this.probeNow();
  }

  /** Outcome of a real API call. */
  report(ok: boolean): void {
    if (ok) {
      this.failures = 0;
      if (this.state === 'offline') this.close();
      else this.reschedule();
      return;
    }
    this.failures++;
    if (this.state === 'online' && this.failures >= BREAKER.failThreshold) this.open();
    else this.reschedule();
  }

  /** Browser `offline` event: the OS says there is no network, which is reliable, so open at once. */
  hintOffline(): void {
    this.failures = Math.max(this.failures, BREAKER.failThreshold);
    if (this.state === 'online') this.open();
  }

  /** Browser `online` event or tab focus: probe now instead of waiting for the backoff. */
  hintOnline(): void {
    this.attempt = 0;
    void this.probeNow();
  }

  async probeNow(): Promise<void> {
    if (this.probing) return;
    this.clear();
    this.probing = true;
    let ok = false;
    try { ok = await this.d.probe(); } catch { ok = false; }
    this.probing = false;
    this.report(ok);
  }

  private open(): void {
    this.state = 'offline';
    this.attempt = 0;
    this.d.onChange('offline');
    this.reschedule();
  }

  private close(): void {
    this.state = 'online';
    this.failures = 0;
    this.attempt = 0;
    this.d.onChange('online');
    this.reschedule();
  }

  private clear(): void {
    if (this.timer != null) (this.d.clearTimer ?? ((h) => clearTimeout(h as number)))(this.timer);
    this.timer = null;
  }

  private reschedule(): void {
    if (!this.started) return;
    this.clear();
    let ms: number;
    if (this.state === 'offline') ms = BREAKER.backoffMs[Math.min(this.attempt++, BREAKER.backoffMs.length - 1)]!;
    else ms = this.failures > 0 ? BREAKER.retryFastMs : BREAKER.onlineEveryMs;
    const idle = this.state === 'online' && this.failures === 0;
    this.timer = (this.d.setTimer ?? ((fn, t) => setTimeout(fn, t)))(() => {
      this.timer = null;
      if (idle && this.d.visible && !this.d.visible()) { this.reschedule(); return; }
      void this.probeNow();
    }, ms);
  }
}
