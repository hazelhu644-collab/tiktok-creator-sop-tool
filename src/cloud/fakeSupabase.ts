/**
 * A tiny in-memory stand-in for the Supabase client, for tests.
 *
 * It implements only the query shapes `teamCloud.ts` actually uses, and it is
 * deliberately strict about them: an unsupported call throws rather than
 * returning an empty result, so a query the fake does not understand fails the
 * test instead of quietly passing it.
 *
 * Not exported from the app bundle's entry points — it lives here rather than
 * in a test file because three test files need it.
 */

export type FakeRow = Record<string, unknown>;

export type FakeTables = {
  teams: FakeRow[];
  team_members: FakeRow[];
  creators: FakeRow[];
  campaigns: FakeRow[];
};

type Filter = { column: string; value: unknown; kind: "eq" | "is" };

export type FakeSupabase = {
  tables: FakeTables;
  /** Every table the code touched, in order. Useful for asserting no writes. */
  calls: string[];
  /** Make the next request fail. `network` simulates being offline. */
  failNext: (error: string, kind?: "network" | "server") => void;
  from: (table: keyof FakeTables) => FakeQuery;
};

type FakeQuery = {
  select: (columns?: string) => FakeResult;
  insert: (row: FakeRow) => FakeResult;
  upsert: (rows: FakeRow[], options?: { onConflict?: string }) => FakeResult;
  update: (patch: FakeRow) => FakeResult;
};

type FakeResult = PromiseLike<{
  data: unknown;
  error: { message: string } | null;
}> & {
  eq: (column: string, value: unknown) => FakeResult;
  is: (column: string, value: unknown) => FakeResult;
  limit: (count: number) => FakeResult;
  select: (columns?: string) => FakeResult;
  single: () => FakeResult;
  maybeSingle: () => FakeResult;
};

function matches(row: FakeRow, filters: Filter[]): boolean {
  return filters.every((filter) =>
    filter.kind === "is"
      ? (row[filter.column] ?? null) === filter.value
      : String(row[filter.column]) === String(filter.value),
  );
}

function keyOf(row: FakeRow, onConflict: string): string {
  return onConflict
    .split(",")
    .map((column) => String(row[column.trim()]))
    .join("|");
}

export function createFakeSupabase(
  seed: Partial<FakeTables> = {},
): FakeSupabase {
  const tables: FakeTables = {
    teams: seed.teams ? [...seed.teams] : [],
    team_members: seed.team_members ? [...seed.team_members] : [],
    creators: seed.creators ? [...seed.creators] : [],
    campaigns: seed.campaigns ? [...seed.campaigns] : [],
  };

  const calls: string[] = [];
  let pending: { error: string; kind: "network" | "server" } | null = null;

  function consumeFailure():
    { error: { message: string } | null } | "throw" | null {
    if (!pending) return null;
    const failure = pending;
    pending = null;
    if (failure.kind === "network") return "throw";
    return { error: { message: failure.error } };
  }

  function result(table: keyof FakeTables, run: () => unknown): FakeResult {
    const filters: Filter[] = [];
    let mode: "many" | "single" | "maybeSingle" = "many";
    let limit: number | null = null;

    const query: FakeResult = {
      eq(column, value) {
        filters.push({ column, value, kind: "eq" });
        return query;
      },
      is(column, value) {
        filters.push({ column, value, kind: "is" });
        return query;
      },
      limit(count) {
        limit = count;
        return query;
      },
      select() {
        return query;
      },
      single() {
        mode = "single";
        return query;
      },
      maybeSingle() {
        mode = "maybeSingle";
        return query;
      },
      then(resolve, reject) {
        const failure = consumeFailure();
        if (failure === "throw") {
          const thrown = new TypeError("Failed to fetch");
          return Promise.resolve()
            .then(() => {
              throw thrown;
            })
            .then(resolve, reject);
        }
        if (failure) {
          return Promise.resolve({ data: null, ...failure }).then(
            resolve,
            reject,
          );
        }

        const produced = run();
        let data =
          produced === undefined
            ? tables[table].filter((row) => matches(row, filters))
            : produced;

        if (Array.isArray(data)) {
          if (limit !== null) data = data.slice(0, limit);
          if (mode !== "many") data = (data as FakeRow[])[0] ?? null;
        }

        return Promise.resolve({ data, error: null }).then(resolve, reject);
      },
    };

    return query;
  }

  return {
    tables,
    calls,
    failNext(error, kind = "server") {
      pending = { error, kind };
    },
    from(table) {
      return {
        select() {
          calls.push(`select ${table}`);
          return result(table, () => undefined);
        },
        insert(row) {
          calls.push(`insert ${table}`);
          return result(table, () => {
            const inserted = {
              id: `generated-${tables[table].length + 1}`,
              ...row,
            };
            tables[table].push(inserted);
            return [inserted];
          });
        },
        upsert(rows, options) {
          calls.push(`upsert ${table}`);
          return result(table, () => {
            const onConflict = options?.onConflict ?? "id";
            for (const row of rows) {
              const key = keyOf(row, onConflict);
              const index = tables[table].findIndex(
                (existing) => keyOf(existing, onConflict) === key,
              );
              if (index >= 0)
                tables[table][index] = { ...tables[table][index], ...row };
              else tables[table].push({ ...row });
            }
            return rows;
          });
        },
        update(patch) {
          calls.push(`update ${table}`);
          const query = result(table, () => undefined);
          const originalThen = query.then.bind(query);
          // The filters are only known once the chain is awaited, so the write
          // happens there rather than here.
          query.then = ((resolve, reject) =>
            originalThen((outcome) => {
              const rows = Array.isArray(outcome.data)
                ? (outcome.data as FakeRow[])
                : outcome.data
                  ? [outcome.data as FakeRow]
                  : [];
              for (const row of rows) Object.assign(row, patch);
              return outcome;
            }, undefined).then(resolve, reject)) as FakeResult["then"];
          return query;
        },
      };
    },
  };
}
