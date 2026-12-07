import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  adoptCloudAsStart,
  clearSyncBase,
  loadSyncBase,
  runSyncCycle,
  saveSyncBase,
  uploadLocalAsStart,
  SYNC_BASE_STORAGE_KEY,
  type SyncCycleInput,
} from "./cloudSync";
import { createFakeSupabase } from "./fakeSupabase";
import { createDefaultTeam, addMember, type Team } from "../team";
import type { Campaign, CreatorRow } from "../types";

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: { value: null as unknown },
}));

vi.mock("../supabaseClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../supabaseClient")>()),
  getSupabase: () => supabaseMock.value,
  accountsConfigured: () => supabaseMock.value !== null,
}));

const USER = "user-boss";
const NOW = "2026-09-14T12:00:00.000Z";
const TEAM_UUID = "11111111-1111-1111-1111-111111111111";

function creator(patch: Partial<CreatorRow> = {}): CreatorRow {
  return {
    id: "creator-1",
    username: "alpha_creator",
    profileLink: "",
    contactMethod: "TikTok DM",
    product: "Demo",
    currentStatus: "To Contact",
    sampleShippingStatus: "",
    sampleDeliveredDate: "",
    videoProgress: "0/1",
    firstVideoPostedDate: "",
    lastContactDate: "",
    lastFollowUpCount: 0,
    notes: "",
    ...patch,
  };
}

function ownedTeam(): Team {
  return createDefaultTeam("老板");
}

function input(patch: Partial<SyncCycleInput> = {}): SyncCycleInput {
  return {
    userId: USER,
    email: "boss@example.com",
    canOwnTeam: true,
    team: ownedTeam(),
    rows: [],
    campaigns: [],
    now: NOW,
    ...patch,
  };
}

function seededCloud(extra: Parameters<typeof createFakeSupabase>[0] = {}) {
  const fake = createFakeSupabase({
    teams: [{ id: TEAM_UUID, name: "我的团队", owner_id: USER }],
    ...extra,
  });
  supabaseMock.value = fake;
  return fake;
}

function cloudCreator(
  id: string,
  updatedAt = NOW,
  payload?: Partial<CreatorRow>,
) {
  return {
    team_id: TEAM_UUID,
    id,
    assignee_id: "",
    payload: creator({ id, ...payload }),
    updated_at: updatedAt,
    deleted_at: null,
  };
}

beforeEach(() => {
  window.localStorage.clear();
  supabaseMock.value = null;
});

describe("finding the team", () => {
  it("opens one for a boss who has never synced", async () => {
    const fake = createFakeSupabase();
    supabaseMock.value = fake;

    const result = await runSyncCycle(input());

    expect(result.status.state).toBe("synced");
    expect(fake.tables.teams).toHaveLength(1);
    expect(fake.tables.teams[0].owner_id).toBe(USER);
  });

  it("leaves an employee waiting instead of handing them their own team", async () => {
    const fake = createFakeSupabase();
    supabaseMock.value = fake;

    const result = await runSyncCycle(
      input({ canOwnTeam: false, userId: "user-employee" }),
    );

    expect(result.status.state).toBe("off");
    expect(result.status.message).toContain("还没有人把你加进团队");
    expect(fake.tables.teams).toHaveLength(0);
  });

  it("says nothing was lost when the network is down", async () => {
    const fake = seededCloud();
    fake.failNext("Failed to fetch", "network");

    const result = await runSyncCycle(input({ rows: [creator()] }));

    expect(result.status.state).toBe("offline");
    expect(result.status.message).toContain("改动会先存在本机");
    // Nothing came back to adopt, so the caller keeps what it had.
    expect(result.rows).toBeUndefined();
  });

  it("reports a refusal from the server as an error, not as offline", async () => {
    const fake = seededCloud();
    fake.failNext("permission denied for table teams");

    const result = await runSyncCycle(input());

    expect(result.status.state).toBe("error");
    expect(result.status.message).toContain("permission denied");
  });
});

describe("the member list", () => {
  it("is written by the boss and read back", async () => {
    const withEmployee = addMember(ownedTeam(), { name: "小林" }, 5);
    if (!withEmployee.ok) throw new Error(withEmployee.error);
    const fake = seededCloud();

    const result = await runSyncCycle(input({ team: withEmployee.team }));

    expect(fake.tables.team_members).toHaveLength(2);
    expect(result.team?.members.map((m) => m.name).sort()).toEqual([
      "小林",
      "老板",
    ]);
  });

  it("is only read by an employee, never written", async () => {
    const fake = seededCloud({
      team_members: [
        {
          team_id: TEAM_UUID,
          id: "member-1",
          user_id: null,
          name: "小林",
          email: "lin@example.com",
          role: "member",
          permissions: ["follow_up"],
          created_at: NOW,
          removed_at: null,
        },
      ],
    });

    const result = await runSyncCycle(
      input({
        canOwnTeam: false,
        userId: "user-employee",
        email: "lin@example.com",
      }),
    );

    expect(fake.calls).not.toContain("upsert team_members");
    expect(result.team?.members).toHaveLength(1);
    // Claiming the seat is what turns a configured member into a login.
    expect(fake.tables.team_members[0].user_id).toBe("user-employee");
    expect(result.team?.currentMemberId).toBe("member-1");
  });
});

describe("merging creators", () => {
  it("uploads a lone browser's rows when the cloud is empty", async () => {
    const fake = seededCloud();

    const result = await runSyncCycle(input({ rows: [creator()] }));

    expect(result.status.state).toBe("synced");
    expect(fake.tables.creators).toHaveLength(1);
    expect(result.status.pushed).toBe(1);
    expect(result.base?.creators).toHaveLength(1);
  });

  it("downloads the team's rows onto an empty browser", async () => {
    seededCloud({ creators: [cloudCreator("creator-9")] });

    const result = await runSyncCycle(input());

    expect(result.rows?.map((row) => row.id)).toEqual(["creator-9"]);
    expect(result.status.pulled).toBe(1);
  });

  it("stops and asks when both sides have data and nobody has chosen", async () => {
    seededCloud({ creators: [cloudCreator("creator-9")] });

    const result = await runSyncCycle(input({ rows: [creator()] }));

    expect(result.status.state).toBe("needs-choice");
    expect(result.status.message).toContain("这台电脑有 1 条达人");
    // Refusing to guess means neither side is touched.
    expect(result.rows).toBeUndefined();
    expect(result.base).toBeUndefined();
  });

  it("carries a local edit up once the two sides have a common ancestor", async () => {
    const fake = seededCloud({ creators: [cloudCreator("creator-1")] });
    saveSyncBase({
      teamId: TEAM_UUID,
      creators: [{ id: "creator-1", updatedAt: NOW, payload: creator() }],
      campaigns: [],
      syncedAt: NOW,
    });

    const later = "2026-09-14T13:00:00.000Z";
    const result = await runSyncCycle(
      input({ rows: [creator({ notes: "called today" })], now: later }),
    );

    expect(result.status.pushed).toBe(1);
    expect((fake.tables.creators[0].payload as CreatorRow).notes).toBe(
      "called today",
    );
    expect(result.rows?.[0].notes).toBe("called today");
  });

  it("keeps the base snapshot per team, so another team's is ignored", () => {
    saveSyncBase({
      teamId: "other-team",
      creators: [],
      campaigns: [],
      syncedAt: NOW,
    });

    expect(loadSyncBase(TEAM_UUID)).toBeNull();
    expect(loadSyncBase("other-team")).not.toBeNull();
  });

  it("survives a corrupted snapshot by asking again", () => {
    window.localStorage.setItem(SYNC_BASE_STORAGE_KEY, "{not json");
    expect(loadSyncBase(TEAM_UUID)).toBeNull();
  });

  it("forgets the agreement when asked", () => {
    saveSyncBase({
      teamId: TEAM_UUID,
      creators: [],
      campaigns: [],
      syncedAt: NOW,
    });
    clearSyncBase();
    expect(loadSyncBase(TEAM_UUID)).toBeNull();
  });
});

describe("resolving the first-run choice", () => {
  const teamRef = {
    id: TEAM_UUID,
    name: "我的团队",
    ownerId: USER,
    isOwner: true,
  };

  it("uploading makes this browser the starting point", async () => {
    const fake = seededCloud({ creators: [cloudCreator("creator-9")] });

    const result = await uploadLocalAsStart(
      input({ rows: [creator()], campaigns: [{ id: "c1" } as Campaign] }),
      teamRef,
    );

    expect(result.status.state).toBe("synced");
    expect(result.rows?.map((row) => row.id)).toEqual(["creator-1"]);
    // The cloud keeps rows this browser never had; ids that collide are
    // overwritten. Nothing is deleted behind the user's back.
    expect(fake.tables.creators.map((row) => row.id).sort()).toEqual([
      "creator-1",
      "creator-9",
    ]);
    // The snapshot means the next cycle is quiet rather than a second upload.
    expect(result.base?.creators).toHaveLength(1);
  });

  it("adopting replaces local data with the team's", async () => {
    seededCloud({
      creators: [
        cloudCreator("creator-9"),
        {
          ...cloudCreator("creator-8"),
          deleted_at: NOW,
        },
      ],
    });

    const result = await adoptCloudAsStart(
      input({ rows: [creator()] }),
      teamRef,
    );

    expect(result.rows?.map((row) => row.id)).toEqual(["creator-9"]);
    // A tombstone is not a creator; adopting must not resurrect it.
    expect(result.base?.creators).toHaveLength(2);
    expect(result.status.pulled).toBe(1);
  });

  it("reports a failed upload without recording a false agreement", async () => {
    const fake = seededCloud();
    fake.failNext("permission denied for table creators");

    const result = await uploadLocalAsStart(
      input({ rows: [creator()] }),
      teamRef,
    );

    expect(result.status.state).toBe("error");
    expect(result.base).toBeUndefined();
  });
});
