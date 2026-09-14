/**
 * Three-way merge, which is the whole difficulty of syncing.
 *
 * The app stays local-first: creator rows live in `localStorage` and every
 * screen reads them synchronously, exactly as before. Sync is a layer above
 * that — it pulls what the team changed, merges, and pushes what this browser
 * changed. Nothing here talks to the network; `teamCloud.ts` does that, and
 * keeps this file testable without one.
 *
 * Three inputs rather than two, on purpose. With only `local` and `remote` you
 * cannot tell an edit from a deletion, or a row someone else added from a row
 * you just deleted — both look like "present on one side only", and guessing
 * wrong either resurrects deleted records or throws away new ones. `base` is
 * the snapshot of what the two sides last agreed on, which turns both cases
 * into a question with an answer.
 *
 * When both sides changed the same record the newer `updatedAt` wins. That is
 * a real choice and it can lose an edit: two people editing the same creator
 * within one sync interval means one of them is overwritten. It is the right
 * trade for a team of a handful of people who each own their own creators —
 * field-level merging would cost far more than it saves here — and the
 * conflict count is reported so the UI can say it happened rather than hiding
 * it.
 */

/** Everything synced is addressed by the id the app already gives it. */
export type Identified = { id: string };

/**
 * One record as the cloud holds it: the app's own object, wrapped in the
 * metadata syncing needs. The wrapper is why `CreatorRow` and `Campaign` need
 * no sync fields of their own — the domain types stay about the business.
 */
export type SyncRecord<T> = {
  id: string;
  /** ISO 8601. Comparable as a string because ISO sorts lexicographically. */
  updatedAt: string;
  /** Set instead of removing the row, so the deletion can travel. */
  deletedAt?: string;
  payload: T;
};

export type MergeInput<T extends Identified> = {
  /** What this browser has right now. */
  local: T[];
  /** What the two sides last agreed on. Empty on a first sync. */
  base: SyncRecord<T>[];
  /** What the cloud has now, tombstones included. */
  remote: SyncRecord<T>[];
  /** Stamped on anything this browser is about to push. */
  now: string;
};

export type MergeOutcome<T extends Identified> = {
  /** What local state should become. Tombstones are already dropped. */
  merged: T[];
  /** Upserts for the cloud, including tombstones for local deletions. */
  push: SyncRecord<T>[];
  /** The snapshot to remember as the new agreement. */
  nextBase: SyncRecord<T>[];
  pulled: number;
  pushed: number;
  /** Records both sides changed, where one side's version was dropped. */
  conflicts: number;
};

/**
 * A stable fingerprint of a record's content.
 *
 * Keys are sorted so that two objects built by different code paths — a spread
 * here, a fresh literal there — fingerprint the same. Without that, harmless
 * key reordering reads as an edit and the browser pushes rows nobody touched.
 */
export function fingerprint(value: unknown): string {
  return JSON.stringify(sortDeep(value));
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(
      entries.map(([key, item]) => [key, sortDeep(item)]),
    );
  }
  return value;
}

function byId<T extends { id: string }>(items: T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}

function record<T extends Identified>(
  payload: T,
  updatedAt: string,
): SyncRecord<T> {
  return { id: payload.id, updatedAt, payload };
}

/** ISO timestamps compare as strings; a missing one is older than any real one. */
function isNewer(candidate: string, than: string): boolean {
  return candidate > than;
}

export function mergeCollections<T extends Identified>({
  local,
  base,
  remote,
  now,
}: MergeInput<T>): MergeOutcome<T> {
  const localById = byId(local);
  const baseById = byId(base);
  const remoteById = byId(remote);

  const merged: T[] = [];
  const push: SyncRecord<T>[] = [];
  const nextBase: SyncRecord<T>[] = [];
  let pulled = 0;
  let conflicts = 0;

  const ids = new Set([
    ...localById.keys(),
    ...baseById.keys(),
    ...remoteById.keys(),
  ]);

  for (const id of ids) {
    const mine = localById.get(id);
    const agreed = baseById.get(id);
    const theirs = remoteById.get(id);

    // When the agreement is a tombstone, the row being absent locally *is*
    // the agreement. Reading that absence as a change is what would push a
    // deletion back up for ever, on every sync, from every browser.
    const iChanged = agreed
      ? agreed.deletedAt
        ? Boolean(mine)
        : !mine || fingerprint(mine) !== fingerprint(agreed.payload)
      : Boolean(mine);
    const theyChanged = agreed
      ? !theirs || theirs.updatedAt !== agreed.updatedAt
      : Boolean(theirs);

    // Nobody touched it, or the cloud has never heard of it and neither has
    // this browser any more.
    if (!iChanged && !theyChanged) {
      if (theirs && !theirs.deletedAt) {
        merged.push(theirs.payload);
        nextBase.push(theirs);
      } else if (theirs) {
        nextBase.push(theirs);
      } else if (mine) {
        // Local-only and unchanged since the base: it was never pushed.
        const pushed = record(mine, now);
        merged.push(mine);
        push.push(pushed);
        nextBase.push(pushed);
      }
      continue;
    }

    if (iChanged && theyChanged) {
      conflicts += 1;
      // The cloud's version is newer than what we agreed on, and so is ours;
      // the clock decides. A tombstone wins the same way, so a deletion is not
      // quietly undone by someone else's stale edit.
      const mineStamped: SyncRecord<T> | null = mine
        ? record(mine, now)
        : { id, updatedAt: now, deletedAt: now, payload: agreed!.payload };

      if (theirs && isNewer(theirs.updatedAt, mineStamped.updatedAt)) {
        if (!theirs.deletedAt) merged.push(theirs.payload);
        nextBase.push(theirs);
        pulled += 1;
      } else {
        if (!mineStamped.deletedAt) merged.push(mineStamped.payload);
        push.push(mineStamped);
        nextBase.push(mineStamped);
      }
      continue;
    }

    if (iChanged) {
      const mineStamped: SyncRecord<T> = mine
        ? record(mine, now)
        : {
            id,
            updatedAt: now,
            deletedAt: now,
            payload: (agreed ?? theirs!).payload,
          };
      if (!mineStamped.deletedAt) merged.push(mineStamped.payload);
      push.push(mineStamped);
      nextBase.push(mineStamped);
      continue;
    }

    // Only the cloud changed.
    if (theirs) {
      if (!theirs.deletedAt) merged.push(theirs.payload);
      nextBase.push(theirs);
      pulled += 1;
      continue;
    }

    // The cloud dropped the row entirely — not a tombstone, gone. Treat it the
    // way a tombstone is treated rather than pushing it back up.
    pulled += 1;
  }

  return {
    merged,
    push,
    nextBase,
    pulled,
    pushed: push.length,
    conflicts,
  };
}

/**
 * The snapshot to store after a successful first upload, when the local data
 * is taken as the starting point and nothing is pulled.
 */
export function baseFrom<T extends Identified>(
  items: T[],
  now: string,
): SyncRecord<T>[] {
  return items.map((item) => record(item, now));
}
