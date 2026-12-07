/**
 * One sync cycle, start to finish: work out which team this account belongs
 * to, reconcile the member list, then merge creators and campaigns.
 *
 * The app stays local-first. Every screen still reads `localStorage`
 * synchronously and works with no network at all; this runs beside them and
 * hands back new state when it has some. A failed cycle is not an error the
 * user has to clear — it leaves local data exactly as it was and says so in
 * the status line.
 *
 * The one thing it refuses to do quietly is the first merge on a browser that
 * has data of its own while the team already has data in the cloud. Those are
 * two histories with no common ancestor, and every automatic answer to that is
 * wrong for somebody: merging invents a creator list nobody has, taking the
 * cloud silently discards local work, taking local silently overwrites the
 * team's. So it stops and asks — see `SyncStatus` "needs-choice".
 */
import type { Campaign, CreatorRow } from "../types";
import type { Team } from "../team";
import { activeMembers } from "../team";
import { baseFrom, mergeCollections, type SyncRecord } from "./merge";
import {
  claimMembership,
  createTeam,
  fetchMembers,
  fetchTeam,
  pullRecords,
  pushMembers,
  pushRecords,
  teamFromCloud,
  type CloudResult,
  type CloudTeamRef,
} from "./teamCloud";

export const SYNC_BASE_STORAGE_KEY = "tiktok-creator-sop-tool.syncBase.v1";

/** What the two sides last agreed on, per team. */
export type SyncBase = {
  teamId: string;
  creators: SyncRecord<CreatorRow>[];
  campaigns: SyncRecord<Campaign>[];
  syncedAt: string;
};

export type SyncState =
  /** Not signed in, personal plan, demo — syncing does not apply. */
  | "off"
  | "syncing"
  | "synced"
  /** This browser and the team both have data, and nobody has chosen yet. */
  | "needs-choice"
  | "offline"
  | "error";

export type SyncStatus = {
  state: SyncState;
  message: string;
  syncedAt?: string;
  pulled?: number;
  pushed?: number;
  /** Records where one side's version was dropped in favour of the newer. */
  conflicts?: number;
};

export type SyncCycleInput = {
  userId: string;
  email: string;
  /** Whether this account's plan can open a team of its own. */
  canOwnTeam: boolean;
  team: Team;
  rows: CreatorRow[];
  campaigns: Campaign[];
  now: string;
};

export type SyncCycleResult = {
  status: SyncStatus;
  /** Present only when the cycle produced new state to adopt. */
  team?: Team;
  rows?: CreatorRow[];
  campaigns?: Campaign[];
  base?: SyncBase;
  /** The cloud team, so a caller can offer the first-run choice against it. */
  teamRef?: CloudTeamRef;
};

function readStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadSyncBase(teamId: string): SyncBase | null {
  const saved = readStorage()?.getItem(SYNC_BASE_STORAGE_KEY);
  if (!saved) return null;

  try {
    const parsed = JSON.parse(saved) as SyncBase;
    // A snapshot from a different team is not an agreement about this one.
    if (!parsed || parsed.teamId !== teamId) return null;
    return {
      teamId,
      creators: Array.isArray(parsed.creators) ? parsed.creators : [],
      campaigns: Array.isArray(parsed.campaigns) ? parsed.campaigns : [],
      syncedAt: String(parsed.syncedAt ?? ""),
    };
  } catch {
    return null;
  }
}

export function saveSyncBase(base: SyncBase): void {
  try {
    readStorage()?.setItem(SYNC_BASE_STORAGE_KEY, JSON.stringify(base));
  } catch {
    // Losing the snapshot costs a first-run choice next time, not data.
  }
}

export function clearSyncBase(): void {
  try {
    readStorage()?.removeItem(SYNC_BASE_STORAGE_KEY);
  } catch {
    // Nothing to do; the next cycle will simply ask again.
  }
}

function statusFromFailure(result: {
  error: string;
  offline?: boolean;
}): SyncStatus {
  return {
    state: result.offline ? "offline" : "error",
    message: result.error,
  };
}

function failed<T>(
  result: CloudResult<T>,
): result is Extract<CloudResult<T>, { ok: false }> {
  return !result.ok;
}

/**
 * Find the team, opening one if this account is a boss who has never synced.
 *
 * An employee never creates a team: their own account is on 个人套餐 and their
 * way in is the boss adding their email, so "no team and cannot own one" is a
 * waiting room, not a reason to hand them an empty team of their own.
 */
async function resolveTeam(
  input: SyncCycleInput,
): Promise<CloudResult<CloudTeamRef | null>> {
  const found = await fetchTeam(input.userId);
  if (failed(found) || found.value) return found;
  if (!input.canOwnTeam) return { ok: true, value: null };

  return createTeam(input.userId, input.team.name);
}

export async function runSyncCycle(
  input: SyncCycleInput,
): Promise<SyncCycleResult> {
  const found = await resolveTeam(input);
  if (failed(found)) return { status: statusFromFailure(found) };

  const teamRef = found.value;
  if (!teamRef) {
    return {
      status: {
        state: "off",
        message: "还没有人把你加进团队。让老板用你的注册邮箱添加成员。",
      },
    };
  }

  // The member list has exactly one author, so it is written rather than
  // merged — see `pushMembers`. An employee only reads it.
  let members = input.team.members;
  if (teamRef.isOwner) {
    const pushed = await pushMembers(teamRef.id, input.team.members);
    if (failed(pushed)) return { status: statusFromFailure(pushed), teamRef };
  }

  const fetched = await fetchMembers(teamRef.id);
  if (failed(fetched)) return { status: statusFromFailure(fetched), teamRef };
  if (fetched.value.length > 0) members = fetched.value;

  // An employee arriving for the first time claims the seat the boss set up
  // for their email, which is what turns a configured member into a login.
  let currentMemberId = input.team.currentMemberId;
  if (!teamRef.isOwner) {
    const claimed = await claimMembership(
      teamRef.id,
      input.email,
      input.userId,
    );
    if (!failed(claimed) && claimed.value) currentMemberId = claimed.value;
  }

  const team = teamFromCloud(input.team, teamRef, members, currentMemberId);

  const remoteCreators = await pullRecords<CreatorRow>("creators", teamRef.id);
  if (failed(remoteCreators)) {
    return { status: statusFromFailure(remoteCreators), team, teamRef };
  }

  const remoteCampaigns = await pullRecords<Campaign>("campaigns", teamRef.id);
  if (failed(remoteCampaigns)) {
    return { status: statusFromFailure(remoteCampaigns), team, teamRef };
  }

  const base = loadSyncBase(teamRef.id);

  // Two histories, no common ancestor. Ask rather than guess.
  if (!base && remoteCreators.value.length > 0 && input.rows.length > 0) {
    return {
      status: {
        state: "needs-choice",
        message: `这台电脑有 ${input.rows.length} 条达人，团队云端有 ${remoteCreators.value.length} 条。第一次同步要你决定用哪一份。`,
      },
      team,
      teamRef,
    };
  }

  const creators = mergeCollections<CreatorRow>({
    local: input.rows,
    base: base?.creators ?? [],
    remote: remoteCreators.value,
    now: input.now,
  });
  const campaigns = mergeCollections<Campaign>({
    local: input.campaigns,
    base: base?.campaigns ?? [],
    remote: remoteCampaigns.value,
    now: input.now,
  });

  const pushedCreators = await pushRecords(
    "creators",
    teamRef.id,
    input.userId,
    creators.push,
  );
  if (failed(pushedCreators)) {
    return { status: statusFromFailure(pushedCreators), team, teamRef };
  }

  const pushedCampaigns = await pushRecords(
    "campaigns",
    teamRef.id,
    input.userId,
    campaigns.push,
  );
  if (failed(pushedCampaigns)) {
    return { status: statusFromFailure(pushedCampaigns), team, teamRef };
  }

  const nextBase: SyncBase = {
    teamId: teamRef.id,
    creators: creators.nextBase,
    campaigns: campaigns.nextBase,
    syncedAt: input.now,
  };

  return {
    status: {
      state: "synced",
      message: "已同步",
      syncedAt: input.now,
      pulled: creators.pulled + campaigns.pulled,
      pushed: creators.pushed + campaigns.pushed,
      conflicts: creators.conflicts + campaigns.conflicts,
    },
    team,
    rows: creators.merged,
    campaigns: campaigns.merged,
    base: nextBase,
    teamRef,
  };
}

/**
 * Resolve the first-run choice by declaring this browser the starting point.
 *
 * Everything local is pushed and the cloud's own rows are overwritten where
 * the ids collide. Offered to the boss, whose browser holds the real list
 * during the move from local-only to shared.
 */
export async function uploadLocalAsStart(
  input: SyncCycleInput,
  teamRef: CloudTeamRef,
): Promise<SyncCycleResult> {
  const creators = baseFrom(input.rows, input.now);
  const campaigns = baseFrom(input.campaigns, input.now);

  const pushedCreators = await pushRecords(
    "creators",
    teamRef.id,
    input.userId,
    creators,
  );
  if (failed(pushedCreators))
    return { status: statusFromFailure(pushedCreators) };

  const pushedCampaigns = await pushRecords(
    "campaigns",
    teamRef.id,
    input.userId,
    campaigns,
  );
  if (failed(pushedCampaigns)) {
    return { status: statusFromFailure(pushedCampaigns) };
  }

  const base: SyncBase = {
    teamId: teamRef.id,
    creators,
    campaigns,
    syncedAt: input.now,
  };

  return {
    status: {
      state: "synced",
      message: "已把本机数据上传为团队起点",
      syncedAt: input.now,
      pushed: creators.length + campaigns.length,
      pulled: 0,
      conflicts: 0,
    },
    rows: input.rows,
    campaigns: input.campaigns,
    base,
    teamRef,
  };
}

/**
 * Resolve it the other way: the team's data wins and this browser's local rows
 * are replaced.
 *
 * The caller is expected to have offered a CSV export first — this is the one
 * button in the app that can drop local creator records, and the same rule
 * applies to it as to 清空当前数据: say how many, and never do it silently.
 */
export async function adoptCloudAsStart(
  input: SyncCycleInput,
  teamRef: CloudTeamRef,
): Promise<SyncCycleResult> {
  const remoteCreators = await pullRecords<CreatorRow>("creators", teamRef.id);
  if (failed(remoteCreators))
    return { status: statusFromFailure(remoteCreators) };

  const remoteCampaigns = await pullRecords<Campaign>("campaigns", teamRef.id);
  if (failed(remoteCampaigns)) {
    return { status: statusFromFailure(remoteCampaigns) };
  }

  const living = <T>(records: SyncRecord<T>[]) =>
    records.filter((item) => !item.deletedAt);

  const base: SyncBase = {
    teamId: teamRef.id,
    creators: remoteCreators.value,
    campaigns: remoteCampaigns.value,
    syncedAt: input.now,
  };

  return {
    status: {
      state: "synced",
      message: "已用团队云端数据替换本机数据",
      syncedAt: input.now,
      pulled: living(remoteCreators.value).length,
      pushed: 0,
      conflicts: 0,
    },
    rows: living(remoteCreators.value).map((item) => item.payload),
    campaigns: living(remoteCampaigns.value).map((item) => item.payload),
    base,
    teamRef,
  };
}

/** How many people the cloud thinks are on the team, for the seat line. */
export function activeMemberCount(team: Team): number {
  return activeMembers(team).length;
}
