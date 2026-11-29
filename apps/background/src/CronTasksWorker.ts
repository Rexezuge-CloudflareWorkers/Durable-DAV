import { CronTasksDurableObject } from '@rexezuge/runtime';
import type { TaskRegistry as KitTaskRegistry } from '@rexezuge/runtime';
import { registry } from './scheduled/TaskRegistry';

/**
 * The cron Durable Object (`CRON_TASKS`, instance `global`).
 *
 * Single-flight, the `already_running` answer, the run-age expiry and the
 * phases-in-order, tasks-settled-together loop are the kit's
 * `CronTasksDurableObject`. This class only names the registry: phase 1 is the
 * credential prune, phase 2 the replication sweep.
 */
class CronTasksWorker extends CronTasksDurableObject<Env> {
  protected createRegistry(): KitTaskRegistry {
    return registry;
  }
}

export { CronTasksWorker };
export type { Env };
