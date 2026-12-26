import { createLogger } from '@rexezuge/runtime';
import type { DavReplicationDAO, DavReplicationRow } from '@durable-dav/backend-data/dao';

const logger = createLogger('Replication');

/**
 * Open a pass, abandoning a stale one, and answer where the sweep resumes.
 *
 * Split out of `ReplicationRunner` because pass bookkeeping is its own rule —
 * when a cursor may be trusted and when it must be thrown away — stated in one
 * place rather than as a private method the orchestration happens to carry.
 *
 * `beginPass` clears any cursor left behind, which is the load-bearing part: a
 * stale cursor would make the new pass skip every collection before its position
 * and then report the sweep complete.
 *
 * The returned cursor is the one the slice continues from — `null` for a fresh
 * pass, and the parked position for a pass that is still open. It is what makes
 * a sweep larger than one slice finish at all: without it every tick restarted
 * at the root and the deep end of the tree was never reached.
 *
 * ## Staleness is inactivity, not pass age
 *
 * `recordRun` stamps `last_run_at` on every slice, so the latest of
 * `pass_started_at` and `last_run_at` is when this pass last made recorded
 * progress. A pass opened long ago but still advancing slice by slice is
 * resumed however old it is; a pass whose last recorded slice is older than
 * the bound — wedged, or crashed between `beginPass` and `recordRun` (where
 * `last_run_at` still names the previous slice) — is abandoned and restarted
 * from the root. Measuring from `pass_started_at` alone abandoned every pass
 * older than the bound even while it was progressing, which for a tree larger
 * than one slice meant the sweep restarted at the root on every tick.
 */
async function reconcilePassState(options: {
  row: DavReplicationRow;
  replicationDAO: DavReplicationDAO;
  staleSeconds: number;
  now: number;
}): Promise<string | null> {
  const { row, replicationDAO, staleSeconds, now } = options;
  const openedAt = row.pass_started_at;
  const lastActivitySeconds = Math.max(openedAt ?? 0, row.last_run_at ?? 0);
  const stale = openedAt !== null && now - lastActivitySeconds > staleSeconds;
  if (stale) logger.warn(`abandoning stale replication pass for ${row.replication_id}`);
  // An already-open, fresh pass is left alone: re-opening it would clear the
  // cursor the previous tick parked and make the sweep restart from the root
  // every tick, never reaching the end of a large tree.
  if (openedAt !== null && !stale) return row.cursor_path;
  await replicationDAO.beginPass(row.replication_id, now);
  row.pass_started_at = now;
  // `beginPass` cleared the stored cursor; the in-memory copy has to go with it,
  // or this tick would resume from a position the new pass does not have.
  row.cursor_path = null;
  return null;
}

export { reconcilePassState };
