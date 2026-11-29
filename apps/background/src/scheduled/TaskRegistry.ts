import { TaskRegistry } from '@rexezuge/runtime';
import type { AbstractScheduledTask } from '@rexezuge/runtime';

import { ExpiredCredentialPruningTask } from './ExpiredCredentialPruningTask';
import { ReplicationSyncTask } from './ReplicationSyncTask';

/**
 * The tick's phase table.
 *
 * The kit's `TaskRegistry` owns ordering, so this file declares only *which*
 * tasks exist and in which phase. It replaces a local `{ name, phase, make }`
 * array plus a `tasksForPhase` that re-derived the same grouping: phase lives
 * in the registration, not on each task, so there is no field to drift from it.
 *
 * Phase 1 is the cheap hygiene pass; replication is phase 2 because a
 * replication that deletes on both sides should not be the first thing a tick
 * spends its budget on. Both tasks are stateless, so one instance each is
 * registered once and reused by every tick.
 */
const registry = new TaskRegistry().register(1, new ExpiredCredentialPruningTask()).register(2, new ReplicationSyncTask());

/**
 * The tasks of one phase, with the label a failure would name.
 *
 * The intersection is asserted here rather than at the call site: `TaskRegistry`
 * is typed on the kit's template, which carries no `name`, and
 * `constructor.name` cannot stand in for one — the deployed build minifies
 * (`"minify": true` in the wrangler template), which renames the class.
 */
type CronTask = AbstractScheduledTask & { readonly name: string };

function tasksForPhase(phase: number): readonly CronTask[] {
  return registry.tasksForPhase(phase) as readonly CronTask[];
}

export { registry, tasksForPhase };
export { ExpiredCredentialPruningTask } from './ExpiredCredentialPruningTask';
export { ReplicationSyncTask } from './ReplicationSyncTask';
