import { AiQueue } from './ai.queue.js';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => { resolve = r; });
  return { promise, resolve };
}

describe('AiQueue', () => {
  let queue: AiQueue;
  beforeEach(() => { queue = new AiQueue(); queue.pauseMs = 0; });
  afterEach(() => queue.onModuleDestroy());

  it("keeps each user's progress, errors and duplicates separate", async () => {
    const gate = deferred();
    const a = queue.enqueue('job-1', async () => { await gate.promise; return 'a'; }, 'Job for A', 'user-a');
    const b = queue.enqueue('job-1', async () => { throw new Error('B failed'); }, 'Job for B', 'user-b');
    // The same job may be queued once per user.
    expect(queue.has('job-1', 'user-a')).toBe(true);
    expect(queue.has('job-1', 'user-b')).toBe(true);
    expect(queue.has('job-1', 'user-c')).toBe(false);
    await vi.waitFor(() => expect(queue.progress('user-a')).toMatchObject({ running: true, current: 'Job for A' }));
    // B waits behind A but never sees A's job title.
    expect(queue.progress('user-b')).toMatchObject({ running: true, queued: 1, current: null });
    expect(queue.progress('user-c')).toMatchObject({ running: false, queued: 0, completed: 0, failed: 0, current: null, lastError: null });
    gate.resolve();
    await expect(a).resolves.toBe('a');
    await expect(b).rejects.toThrow('B failed');
    expect(queue.progress('user-a')).toMatchObject({ running: false, completed: 1, failed: 0, lastError: null });
    expect(queue.progress('user-b')).toMatchObject({ running: false, completed: 0, failed: 1, lastError: expect.stringContaining('B failed') });
  });

  it('runs one task at a time, in order', async () => {
    let running = 0;
    let maxRunning = 0;
    const order: string[] = [];
    const task = (name: string) => async () => {
      running += 1; maxRunning = Math.max(maxRunning, running);
      await new Promise((r) => setTimeout(r, 5));
      order.push(name); running -= 1;
      return name;
    };
    const results = await Promise.all(['a', 'b', 'c'].map((name) => queue.enqueue(name, task(name))));
    expect(results).toEqual(['a', 'b', 'c']);
    expect(order).toEqual(['a', 'b', 'c']);
    expect(maxRunning).toBe(1);
    expect(queue.progress()).toMatchObject({ running: false, queued: 0, completed: 3, failed: 0, current: null });
  });

  it('reports the job in progress (not the next one) and how many wait', async () => {
    const gate = deferred();
    const first = queue.enqueue('job-1', () => gate.promise, 'Senior Node.js Engineer');
    const second = queue.enqueue('job-2', async () => undefined, 'Backend Developer');
    await new Promise((r) => setTimeout(r, 1));
    expect(queue.progress()).toMatchObject({ running: true, current: 'Senior Node.js Engineer', queued: 1 });
    expect(queue.has('job-1')).toBe(true);
    expect(queue.has('job-2')).toBe(true);
    expect(queue.has('job-3')).toBe(false);
    gate.resolve();
    await Promise.all([first, second]);
    expect(queue.has('job-1')).toBe(false);
  });

  it('counts a failed task, keeps the error message, and keeps going', async () => {
    const failing = queue.enqueue('bad', async () => { throw new Error('Ollama is not running'); });
    const ok = queue.enqueue('good', async () => 'done');
    await expect(failing).rejects.toThrow('Ollama is not running');
    await expect(ok).resolves.toBe('done');
    expect(queue.progress()).toMatchObject({ completed: 1, failed: 1, lastError: 'Ollama is not running' });
  });
});
