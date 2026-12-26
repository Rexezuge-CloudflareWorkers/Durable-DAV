import { EnvParser } from '@rexezuge/runtime';
import {
  DEFAULT_MAX_REPLICATION_FAILURES,
  DEFAULT_MAX_REPLICATIONS_PER_VOLUME,
  DEFAULT_REPLICATION_ALLOWED_HOSTS,
  DEFAULT_REPLICATION_HASH_ON_AMBIGUOUS,
  DEFAULT_REPLICATION_PASS_MAX_MS,
  DEFAULT_REPLICATION_SLICE_BYTES,
  DEFAULT_REPLICATION_SLICE_MS,
  DEFAULT_REPLICATION_SLICE_PATHS,
  DEFAULT_REPLICATION_SWEEP_LIMIT,
  DEFAULT_REPLICATION_TIMEOUT_MS,
} from '../ConfigurationDefaults';

// Scheduled-replication limits (Strategy: one section per config concern, so
// `AppConfiguration` stays a thin Facade and every knob has one owner).
//
// The slice budgets are the interesting ones. `CronTasksWorker` runs every task
// inside one Durable Object invocation, which is bounded in both CPU and wall
// time, and a two-way sync of a large bucket does not fit in either. So a tick
// does a bounded amount of work, records where it stopped, and the next tick
// continues. Raising `REPLICATION_SLICE_PATHS` without raising the wall-clock
// budget is the change that turns a slow sync into a timed-out one.
class ReplicationConfig {
  constructor(private readonly env: unknown) {}

  /**
  Replications attempted per cron tick, across the whole deployment.
  */
  public getReplicationSweepLimit(): number {
    return EnvParser.positiveInt(this.env, 'REPLICATION_SWEEP_LIMIT', DEFAULT_REPLICATION_SWEEP_LIMIT);
  }

  /**
  Paths visited in one slice before parking the cursor.
  */
  public getReplicationSlicePaths(): number {
    return EnvParser.positiveInt(this.env, 'REPLICATION_SLICE_PATHS', DEFAULT_REPLICATION_SLICE_PATHS);
  }

  /**
  Bytes moved in one slice before parking the cursor.
  */
  public getReplicationSliceBytes(): number {
    return EnvParser.positiveInt(this.env, 'REPLICATION_SLICE_BYTES', DEFAULT_REPLICATION_SLICE_BYTES);
  }

  /**
  Wall-clock budget for one phase of a slice.

  Granted twice per slice: once to listing the collections in the window and
  once, measured from when the plan is built, to executing it. Sharing one
  window across both meant a slow listing left the executor an already-expired
  deadline, so it skipped every transfer it had been handed.
  */
  public getReplicationSliceMs(): number {
    return EnvParser.positiveInt(this.env, 'REPLICATION_SLICE_MS', DEFAULT_REPLICATION_SLICE_MS);
  }

  /**
   * How long a pass may go without a recorded slice before it is abandoned.
   *
   * Not a performance knob — it is the deletion gate's staleness bound, measured
   * from the last slice the pass recorded (`last_run_at`), not from when the
   * pass opened: a large tree legitimately needs many slices over a long
   * period, and abandoning it for its age alone restarts the sweep at the
   * root every time. A pass that errors or wedges records nothing, so this
   * still bounds how long "a pass is in flight" can silence deletions with
   * nothing to tell the owner why. The default spans several cron ticks so one
   * delayed tick does not abandon a pass that is making progress.
   */
  public getReplicationPassMaxMs(): number {
    return EnvParser.positiveInt(this.env, 'REPLICATION_PASS_MAX_MS', DEFAULT_REPLICATION_PASS_MAX_MS);
  }

  /**
  Consecutive failed passes before a replication disables itself.
  */
  public getMaxReplicationFailures(): number {
    return EnvParser.positiveInt(this.env, 'MAX_REPLICATION_FAILURES', DEFAULT_MAX_REPLICATION_FAILURES);
  }

  public getMaxReplicationsPerVolume(): number {
    return EnvParser.positiveInt(this.env, 'MAX_REPLICATIONS_PER_VOLUME', DEFAULT_MAX_REPLICATIONS_PER_VOLUME);
  }

  /**
  Per-request timeout against a remote WebDAV server.
  */
  public getReplicationTimeoutMs(): number {
    return EnvParser.positiveInt(this.env, 'REPLICATION_TIMEOUT_MS', DEFAULT_REPLICATION_TIMEOUT_MS);
  }

  /**
   * Hosts exempt from the egress policy.
   *
   * Empty by default, which refuses loopback, link-local, and RFC 1918 targets.
   * This exists because the most common replication target in practice is a
   * self-hosted server on a private network, and a policy with no way to permit
   * it would make the feature unusable exactly where it is wanted. It is a
   * widening of the SSRF boundary and is reported by `validate()`.
   */
  public getReplicationAllowedHosts(): string {
    return EnvParser.string(this.env, 'REPLICATION_ALLOWED_HOSTS', DEFAULT_REPLICATION_ALLOWED_HOSTS);
  }

  /**
   * `getReplicationAllowedHosts` parsed into the list the egress policy compares against.
   *
   * This parse lived in two places — the service that validates a target and the
   * builder that connects to one — and they are byte-identical. Both matter: the
   * validation copy decides whether a target is accepted at all, the connect copy
   * decides whether it is actually reachable, and a pair that can drift is an
   * allowlist with two definitions.
   *
   * Empty entries are dropped so a trailing comma cannot produce an entry that
   * matches the empty hostname.
   */
  public getReplicationAllowedHostList(): readonly string[] {
    return this.getReplicationAllowedHosts()
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry !== '');
  }

  /**
   * Hash both sides when their validators disagree but their sizes match.
   *
   * Off by default: it costs two full reads per ambiguous file on every pass,
   * and the alternative it guards against — assuming equal size means equal
   * content — is exactly the silent data loss this feature must not have.
   */
  public isReplicationHashOnAmbiguous(): boolean {
    return EnvParser.boolean(this.env, 'REPLICATION_HASH_ON_AMBIGUOUS', DEFAULT_REPLICATION_HASH_ON_AMBIGUOUS);
  }
}

export { ReplicationConfig };
