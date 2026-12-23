import { computed, signal } from '@angular/core';

interface Draft {
  raw: string;
  state: 'editing' | 'ready' | 'failed' | 'restored' | 'invalid';
}

/** One writer per Results view. A service response replaces a whole row, so
 * concurrent patches to different fields could otherwise revert each other. */
export class ActualsQueue {
  private readonly drafts = signal(new Map<string, Draft>());
  readonly pending = computed(() => [...this.drafts().keys()]);
  readonly saving = computed(() => this.has('ready'));
  readonly failed = computed(() => this.has('failed'));
  readonly restored = computed(() => this.has('restored'));
  readonly invalid = computed(() => this.has('invalid'));
  readonly offline = signal(!navigator.onLine);
  readonly storageError = signal(false);
  readonly saved = signal(false);
  private running = false;
  private stopped = false;
  private timer?: ReturnType<typeof setTimeout>;
  private delay = 5000;

  constructor(
    private readonly storageKey: string,
    private readonly save: (key: string, raw: string) => Promise<unknown>,
  ) {
    try {
      const json = sessionStorage.getItem(storageKey);
      if (json) {
        const stored: Record<string, Draft> = JSON.parse(json);
        for (const [key, draft] of Object.entries(stored)) {
          if (typeof draft?.raw !== 'string') continue;
          this.drafts().set(key, {
            raw: draft.raw,
            state: draft.state === 'invalid' ? 'invalid' : 'restored',
          });
        }
      }
    } catch { this.storageError.set(true); }
  }

  value(key: string, fallback: string | number | null) {
    return this.drafts().get(key)?.raw ?? fallback ?? '';
  }

  edit(key: string, raw: string, commit: boolean, valid = true) {
    const previous = this.drafts().get(key);
    // Focusing and leaving a recovered field is not consent to replay it.
    if (commit && previous && previous.state !== 'editing' && previous.raw === raw) return;
    this.set(key, { raw, state: !valid ? 'invalid' : commit ? 'ready' : 'editing' });
    if (commit) void this.drain();
  }

  retry(includeRestored = true) {
    clearTimeout(this.timer);
    this.timer = undefined;
    for (const [key, draft] of this.drafts()) {
      if (draft.state === 'failed' || (includeRestored && draft.state === 'restored')) {
        this.set(key, { ...draft, state: 'ready' });
      }
    }
    void this.drain();
  }

  destroy() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private has(state: Draft['state']) {
    return [...this.drafts().values()].some(d => d.state === state);
  }

  private set(key: string, draft?: Draft) {
    const next = new Map(this.drafts());
    if (draft) next.set(key, draft);
    else next.delete(key);
    this.drafts.set(next);
    this.saved.set(!next.size);
    try {
      if (next.size) {
        sessionStorage.setItem(this.storageKey, JSON.stringify(Object.fromEntries(next)));
      } else sessionStorage.removeItem(this.storageKey);
      this.storageError.set(false);
    } catch { this.storageError.set(true); }
  }

  private async drain() {
    if (this.running || this.stopped) return;
    this.running = true;
    while (!this.stopped && !this.offline()) {
      const entry = [...this.drafts()].find(([, d]) => d.state === 'ready');
      if (!entry) break;
      const [key, draft] = entry;
      let confirmed = false;
      try { confirmed = !!await this.save(key, draft.raw); }
      catch { /* Keep the draft on transport errors too. */ }
      if (this.stopped) return;
      if (this.drafts().get(key) !== draft) continue;
      this.set(key, confirmed ? undefined : { ...draft, state: 'failed' });
    }
    this.running = false;
    if (!this.failed()) {
      clearTimeout(this.timer);
      this.timer = undefined;
      this.delay = 5000;
    } else if (!this.timer && !this.offline()) {
      this.timer = setTimeout(() => this.retry(false), this.delay);
      this.delay = Math.min(60000, this.delay * 2);
    }
  }
}
