import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActualsQueue } from './actuals-queue';

describe('ActualsQueue', () => {
  afterEach(() => { sessionStorage.clear(); vi.useRealTimers(); });

  it('retries only unconfirmed edits, including a clear', async () => {
    vi.useFakeTimers();
    const save = vi.fn().mockResolvedValueOnce(null).mockResolvedValue({});
    const queue = new ActualsQueue('u:c', save);
    queue.edit('cc:actualSpend', '', true);
    queue.edit('d:actualClicks', '12', true);
    await vi.advanceTimersByTimeAsync(0);
    expect(queue.pending()).toEqual(['cc:actualSpend']);
    expect(queue.failed()).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(save.mock.calls).toEqual([['cc:actualSpend', ''], ['d:actualClicks', '12'], ['cc:actualSpend', '']]);
    expect(queue.pending()).toEqual([]);
    expect(sessionStorage.length).toBe(0);
    queue.destroy();
  });

  it('keeps the latest edit while an earlier request is in flight', async () => {
    let finish!: (row: object) => void;
    const save = vi.fn().mockReturnValueOnce(new Promise(resolve => finish = resolve)).mockResolvedValue({});
    const queue = new ActualsQueue('u:c', save);
    queue.edit('cc:actualSpend', '19', true);
    queue.edit('cc:actualSpend', '21', true);
    queue.edit('cc:actualSpend', '0', true);
    expect(save).toHaveBeenCalledTimes(1);
    finish({});
    await vi.waitFor(() => expect(queue.pending()).toEqual([]));
    expect(save.mock.calls.map(call => call[1])).toEqual(['19', '0']);
    queue.destroy();
  });

  it('restores drafts within the same tab and account, awaiting review before replay', async () => {
    const save = vi.fn().mockResolvedValue({});
    const first = new ActualsQueue('u:c', save);
    first.edit('cc:debriefNotes', 'draft', false);
    first.destroy();
    const other = new ActualsQueue('other:c', save);
    expect(other.pending()).toEqual([]);
    other.destroy();
    const restored = new ActualsQueue('u:c', save);
    expect(restored.value('cc:debriefNotes', '')).toBe('draft');
    expect(save).not.toHaveBeenCalled();
    restored.retry();
    await vi.waitFor(() => expect(restored.pending()).toEqual([]));
    restored.destroy();
  });
});
