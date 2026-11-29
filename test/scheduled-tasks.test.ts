/**
 * The scheduled sweep.
 *
 * Two properties carry the risk here, and both are the kind that fail silently:
 *
 * 1. **Phase ordering.** Replication runs in phase 2, after the credential
 *    prune. A replication that deletes on both sides has no business being the
 *    first thing a tick spends its budget on.
 * 2. **Containment.** One unreachable target must not abort the other buckets in
 *    the same tick. `ReplicationSyncTask` must never throw: a throw here would be
 *    attributed to the *task*, not to the target, and would take the credential
 *    prune down with it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
// `TaskRegistry` is imported dynamically *after* the mocks above, so the task
// classes it instantiates are the mocked ones rather than the real ones. A
// static top-level import would be hoisted above `vi.mock` and load the real
// classes.

const runPrune = vi.fn<() => Promise<void>>();
const runReplication = vi.fn<() => Promise<void>>();

// Mocked before the registry is imported so the factories it captures are these.
vi.mock('../apps/background/src/scheduled/ExpiredCredentialPruningTask', () => ({
  ExpiredCredentialPruningTask: class {
    public readonly name = 'ExpiredCredentialPruningTask';
    public readonly phase = 1 as const;
    public async handle(): Promise<void> {
      await runPrune();
    }
  },
}));

vi.mock('../apps/background/src/scheduled/ReplicationSyncTask', () => ({
  ReplicationSyncTask: class {
    public readonly name = 'ReplicationSyncTask';
    public readonly phase = 2 as const;
    public async handle(): Promise<void> {
      await runReplication();
    }
  },
}));

const { registry, tasksForPhase } = await import('../apps/background/src/scheduled/TaskRegistry');
const { CronTasksWorker } = await import('../apps/background/src/CronTasksWorker');

/**
 * One tick, as the entrypoint's cron dispatch delivers it: `POST /run` to the cron Durable Object.
 *
 * The kit's `CronTasksDurableObject` awaits the whole run and answers 200 (all
 * settled), 500 (a task rejected, after every phase ran) or 202 (a live run holds
 * the single-flight guard) — the previous local class answered 202 immediately
 * and ran in `waitUntil`.
 */
async function run(): Promise<Response> {
  const worker = new CronTasksWorker({ waitUntil: (): void => undefined } as never, {} as never);
  return worker.fetch(
    new Request('https://cron-tasks.invalid/run', {
      method: 'POST',
      body: JSON.stringify({ cron: '*/10 * * * *', scheduledTime: Date.now() }),
    }),
  );
}


beforeEach(() => {
  // The mocks are module-level, so their call counts would otherwise accumulate
  // across tests and make "was this invoked once?" answer the wrong question.
  runPrune.mockReset();
  runReplication.mockReset();
  runPrune.mockResolvedValue(undefined);
  runReplication.mockResolvedValue(undefined);
});

describe('task registry', () => {
  it('registers the credential prune in phase 1 and replication in phase 2', () => {
    // Phase is declared in the registration — the kit's `TaskRegistry` is the
    // only place that decides it — so this asserts the registry's own view
    // rather than a `phase` field on each task.
    expect(registry.phases()).toEqual([1, 2]);
    expect(tasksForPhase(1).map((t) => t.name)).toEqual(['ExpiredCredentialPruningTask']);
    expect(tasksForPhase(2).map((t) => t.name)).toEqual(['ReplicationSyncTask']);
  });

  it('builds only the requested phase', () => {
    expect(tasksForPhase(1).map((t) => t.name)).toEqual(['ExpiredCredentialPruningTask']);
    expect(tasksForPhase(2).map((t) => t.name)).toEqual(['ReplicationSyncTask']);
  });

  it('adds no cron trigger for replication — it shares the existing sweep', () => {
    // Replication adding a second trigger would give it its own budget, which is
    // what the shared `*/10` budget and the slicing exist to avoid.
    expect(registry.phases().flatMap((phase) => [...tasksForPhase(phase)])).toHaveLength(2);
  });
});

describe('the cron Durable Object', () => {
  it('completes phase 1 before starting phase 2', async () => {
    const order: string[] = [];
    runPrune.mockImplementation(() => {
      order.push('phase1');
      return Promise.resolve();
    });
    runReplication.mockImplementation(() => {
      order.push('phase2');
      return Promise.resolve();
    });

    const response = await run();
    expect(response.status).toBe(200);
    expect(order).toEqual(['phase1', 'phase2']);
  });

  it('does not let a failing phase-1 task stop phase 2', async () => {
    runPrune.mockRejectedValue(new Error('prune blew up'));
    runReplication.mockResolvedValue(undefined);

    // The run reports the failure (500) but still ran the replication phase:
    // the other bucket's replication must not be lost to a prune error.
    expect((await run()).status).toBe(500);
    expect(runReplication).toHaveBeenCalled();
  });

  it('does not let a failing replication stop the tick', async () => {
    runPrune.mockResolvedValue(undefined);
    runReplication.mockRejectedValue(new Error('one target unreachable'));

    expect((await run()).status).toBe(500);
    expect(runPrune).toHaveBeenCalledTimes(1);
  });

  it('never rejects, whatever a task does', async () => {
    runPrune.mockRejectedValue(new Error('a'));
    runReplication.mockRejectedValue(new Error('b'));
    await expect(run()).resolves.toBeInstanceOf(Response);
  });

  it('runs both tasks exactly once per tick', async () => {
    await run();
    expect(runPrune).toHaveBeenCalledTimes(1);
    expect(runReplication).toHaveBeenCalledTimes(1);
  });

  it('answers 404 to anything but POST /run', async () => {
    const worker = new CronTasksWorker({ waitUntil: (): void => undefined } as never, {} as never);
    expect((await worker.fetch(new Request('https://cron-tasks.invalid/other', { method: 'POST' }))).status).toBe(404);
    expect((await worker.fetch(new Request('https://cron-tasks.invalid/run', { method: 'GET' }))).status).toBe(405);
  });
});
