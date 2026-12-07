import { describe, expect, it } from "vitest";

import {
  baseFrom,
  fingerprint,
  mergeCollections,
  type SyncRecord,
} from "./merge";

type Row = { id: string; name: string; note?: string };

const T1 = "2026-09-14T10:00:00.000Z";
const T2 = "2026-09-14T11:00:00.000Z";
const NOW = "2026-09-14T12:00:00.000Z";

function rec(row: Row, updatedAt = T1): SyncRecord<Row> {
  return { id: row.id, updatedAt, payload: row };
}

function merge(input: {
  local?: Row[];
  base?: SyncRecord<Row>[];
  remote?: SyncRecord<Row>[];
}) {
  return mergeCollections<Row>({
    local: input.local ?? [],
    base: input.base ?? [],
    remote: input.remote ?? [],
    now: NOW,
  });
}

describe("fingerprint", () => {
  it("ignores key order, so a reshuffled object is not an edit", () => {
    expect(fingerprint({ a: 1, b: 2 })).toBe(fingerprint({ b: 2, a: 1 }));
    expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: 2 }));
  });

  it("ignores undefined fields, which spreading leaves behind", () => {
    expect(fingerprint({ a: 1, b: undefined })).toBe(fingerprint({ a: 1 }));
  });

  it("keeps array order, which is meaningful in follow-up history", () => {
    expect(fingerprint([1, 2])).not.toBe(fingerprint([2, 1]));
  });
});

describe("first sync", () => {
  it("pushes everything local when the cloud is empty", () => {
    const outcome = merge({ local: [{ id: "a", name: "Amy" }] });

    expect(outcome.merged).toEqual([{ id: "a", name: "Amy" }]);
    expect(outcome.push).toEqual([
      { id: "a", updatedAt: NOW, payload: { id: "a", name: "Amy" } },
    ]);
    expect(outcome.nextBase).toHaveLength(1);
  });

  it("takes everything remote when this browser is empty", () => {
    const outcome = merge({ remote: [rec({ id: "a", name: "Amy" })] });

    expect(outcome.merged).toEqual([{ id: "a", name: "Amy" }]);
    expect(outcome.push).toEqual([]);
    expect(outcome.pulled).toBe(1);
  });
});

describe("a quiet sync", () => {
  it("pushes and pulls nothing when neither side moved", () => {
    const row = { id: "a", name: "Amy" };
    const outcome = merge({
      local: [row],
      base: [rec(row)],
      remote: [rec(row)],
    });

    expect(outcome.push).toEqual([]);
    expect(outcome.pulled).toBe(0);
    expect(outcome.conflicts).toBe(0);
    expect(outcome.merged).toEqual([row]);
  });

  it("does not notice a harmless key reordering", () => {
    const base = rec({ id: "a", name: "Amy", note: "hi" });
    const outcome = merge({
      local: [{ note: "hi", name: "Amy", id: "a" } as Row],
      base: [base],
      remote: [base],
    });

    expect(outcome.push).toEqual([]);
  });
});

describe("one side changed", () => {
  it("pushes a local edit", () => {
    const before = { id: "a", name: "Amy" };
    const outcome = merge({
      local: [{ id: "a", name: "Amy", note: "called" }],
      base: [rec(before)],
      remote: [rec(before)],
    });

    expect(outcome.push).toEqual([
      {
        id: "a",
        updatedAt: NOW,
        payload: { id: "a", name: "Amy", note: "called" },
      },
    ]);
    expect(outcome.merged[0].note).toBe("called");
  });

  it("takes a remote edit without pushing anything back", () => {
    const before = { id: "a", name: "Amy" };
    const outcome = merge({
      local: [before],
      base: [rec(before)],
      remote: [rec({ id: "a", name: "Amy", note: "theirs" }, T2)],
    });

    expect(outcome.merged[0].note).toBe("theirs");
    expect(outcome.push).toEqual([]);
    expect(outcome.pulled).toBe(1);
  });

  it("carries a local deletion up as a tombstone", () => {
    const row = { id: "a", name: "Amy" };
    const outcome = merge({ local: [], base: [rec(row)], remote: [rec(row)] });

    expect(outcome.merged).toEqual([]);
    expect(outcome.push).toEqual([
      { id: "a", updatedAt: NOW, deletedAt: NOW, payload: row },
    ]);
  });

  it("applies a remote deletion locally", () => {
    const row = { id: "a", name: "Amy" };
    const outcome = merge({
      local: [row],
      base: [rec(row)],
      remote: [{ id: "a", updatedAt: T2, deletedAt: T2, payload: row }],
    });

    expect(outcome.merged).toEqual([]);
    expect(outcome.push).toEqual([]);
  });

  it("never resurrects a row the cloud says is deleted", () => {
    const row = { id: "a", name: "Amy" };
    const tombstone = { id: "a", updatedAt: T2, deletedAt: T2, payload: row };
    // A second sync on a browser that already applied the deletion.
    const outcome = merge({
      local: [],
      base: [tombstone],
      remote: [tombstone],
    });

    expect(outcome.merged).toEqual([]);
    expect(outcome.push).toEqual([]);
  });
});

describe("both sides changed", () => {
  it("lets the newer timestamp win, and counts the conflict", () => {
    const before = { id: "a", name: "Amy" };
    // The cloud's edit is stamped after `now`, so it is the newer one.
    const later = "2026-09-14T13:00:00.000Z";
    const outcome = merge({
      local: [{ id: "a", name: "Amy", note: "mine" }],
      base: [rec(before)],
      remote: [rec({ id: "a", name: "Amy", note: "theirs" }, later)],
    });

    expect(outcome.merged[0].note).toBe("theirs");
    expect(outcome.push).toEqual([]);
    expect(outcome.conflicts).toBe(1);
  });

  it("keeps this browser's version when it is the newer one", () => {
    const before = { id: "a", name: "Amy" };
    const outcome = merge({
      local: [{ id: "a", name: "Amy", note: "mine" }],
      base: [rec(before)],
      remote: [rec({ id: "a", name: "Amy", note: "theirs" }, T2)],
    });

    expect(outcome.merged[0].note).toBe("mine");
    expect(outcome.push[0].payload.note).toBe("mine");
    expect(outcome.conflicts).toBe(1);
  });

  it("lets a remote deletion beat a local edit made earlier", () => {
    const before = { id: "a", name: "Amy" };
    const later = "2026-09-14T13:00:00.000Z";
    const outcome = merge({
      local: [{ id: "a", name: "Amy", note: "mine" }],
      base: [rec(before)],
      remote: [
        { id: "a", updatedAt: later, deletedAt: later, payload: before },
      ],
    });

    expect(outcome.merged).toEqual([]);
    expect(outcome.conflicts).toBe(1);
  });

  it("pushes a local deletion over a remote edit made earlier", () => {
    const before = { id: "a", name: "Amy" };
    const outcome = merge({
      local: [],
      base: [rec(before)],
      remote: [rec({ id: "a", name: "Amy", note: "theirs" }, T2)],
    });

    expect(outcome.merged).toEqual([]);
    expect(outcome.push[0].deletedAt).toBe(NOW);
    expect(outcome.conflicts).toBe(1);
  });
});

describe("rows added on both sides at once", () => {
  it("keeps both, because different ids are not a conflict", () => {
    const outcome = merge({
      local: [{ id: "a", name: "Amy" }],
      remote: [rec({ id: "b", name: "Bea" })],
    });

    expect(outcome.merged.map((row) => row.id).sort()).toEqual(["a", "b"]);
    expect(outcome.push.map((item) => item.id)).toEqual(["a"]);
    expect(outcome.conflicts).toBe(0);
  });
});

describe("baseFrom", () => {
  it("stamps a whole collection as the agreed starting point", () => {
    const base = baseFrom([{ id: "a", name: "Amy" }], NOW);

    expect(base).toEqual([
      { id: "a", updatedAt: NOW, payload: { id: "a", name: "Amy" } },
    ]);
    // Feeding it straight back in is a no-op, which is what makes an upload
    // followed by a sync quiet rather than a second round of pushes.
    const outcome = merge({
      local: [{ id: "a", name: "Amy" }],
      base,
      remote: base,
    });
    expect(outcome.push).toEqual([]);
  });
});
