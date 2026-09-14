/**
 * The network half of syncing: reading and writing the four team tables.
 *
 * Everything here is one round trip and no decisions — what to keep and what
 * to overwrite is `merge.ts`'s job, and the order of operations is
 * `cloudSync.ts`'s. Splitting it this way is what lets the hard part be tested
 * without a database.
 *
 * Every function answers with a `CloudResult` rather than throwing. A sync
 * that cannot reach the server is an ordinary condition — a train tunnel, a
 * hotel wifi — and it must leave the app working on local data, not break the
 * screen the user is on.
 *
 * The schema these talk to is `docs/supabase/team-sync.sql`, including the
 * row-level policies that make 查看全部达人 a rule the database keeps rather
 * than one the interface merely respects.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { getSupabase } from "../supabaseClient";
import type { Team, TeamMember, TeamPermissionId } from "../team";
import type { SyncRecord } from "./merge";

export type CloudResult<T> =
  { ok: true; value: T } | { ok: false; error: string; offline?: boolean };

/** The cloud's idea of the team: a uuid, unlike the local `team-…` id. */
export type CloudTeamRef = {
  id: string;
  name: string;
  ownerId: string;
  /** True when the signed-in user is the boss rather than an employee. */
  isOwner: boolean;
};

export type SyncedTable = "creators" | "campaigns";

const OFFLINE = "连不上服务器，改动会先存在本机，恢复后自动上传。";

function client(): SupabaseClient | null {
  return getSupabase();
}

function failure(error: unknown): CloudResult<never> {
  const message =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message)
      : String(error ?? "");
  // A fetch that never reached the server reads differently from one the
  // server refused, and only the first should be described as "offline".
  const offline = /fetch|network|timeout|failed to fetch/i.test(message);
  return { ok: false, error: offline ? OFFLINE : message, offline };
}

/**
 * The team this account belongs to, as owner or as member. `null` means there
 * is none yet, which is the normal state for an account that has never synced.
 */
export async function fetchTeam(
  userId: string,
): Promise<CloudResult<CloudTeamRef | null>> {
  const supabase = client();
  if (!supabase) return { ok: false, error: "本部署未启用账号功能。" };

  try {
    const { data, error } = await supabase
      .from("teams")
      .select("id, name, owner_id")
      .limit(1);

    if (error) return failure(error);

    const row = data?.[0];
    if (!row) return { ok: true, value: null };

    return {
      ok: true,
      value: {
        id: String(row.id),
        name: String(row.name ?? "我的团队"),
        ownerId: String(row.owner_id),
        isOwner: String(row.owner_id) === userId,
      },
    };
  } catch (error) {
    return failure(error);
  }
}

/** Open a team for this account. Only ever called for the boss. */
export async function createTeam(
  userId: string,
  name: string,
): Promise<CloudResult<CloudTeamRef>> {
  const supabase = client();
  if (!supabase) return { ok: false, error: "本部署未启用账号功能。" };

  try {
    const { data, error } = await supabase
      .from("teams")
      .insert({ owner_id: userId, name })
      .select("id, name, owner_id")
      .single();

    if (error) return failure(error);

    return {
      ok: true,
      value: {
        id: String(data.id),
        name: String(data.name ?? name),
        ownerId: userId,
        isOwner: true,
      },
    };
  } catch (error) {
    return failure(error);
  }
}

function memberFromRow(row: Record<string, unknown>): TeamMember {
  const permissions = Array.isArray(row.permissions)
    ? (row.permissions as TeamPermissionId[])
    : [];

  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    email: String(row.email ?? ""),
    role: row.role === "owner" ? "owner" : "member",
    permissions,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    removedAt: row.removed_at ? String(row.removed_at) : undefined,
  };
}

export async function fetchMembers(
  teamId: string,
): Promise<CloudResult<TeamMember[]>> {
  const supabase = client();
  if (!supabase) return { ok: false, error: "本部署未启用账号功能。" };

  try {
    const { data, error } = await supabase
      .from("team_members")
      .select("id, name, email, role, permissions, created_at, removed_at")
      .eq("team_id", teamId);

    if (error) return failure(error);
    return { ok: true, value: (data ?? []).map(memberFromRow) };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Write the whole member list.
 *
 * Only the boss can — the `members_write` policy says so, and it is the floor
 * the whole permission model stands on: an employee who can edit their own
 * `permissions` row has every permission. So this is a plain upsert of what
 * the boss's browser holds rather than a merge; the member list has exactly
 * one author.
 *
 * The seat trigger can refuse an insert. That refusal is the server's answer
 * and is passed back as-is, because it is the one place seats are actually
 * enforced — the client's own count is only there to explain the limit before
 * someone types a name.
 */
export async function pushMembers(
  teamId: string,
  members: TeamMember[],
): Promise<CloudResult<number>> {
  const supabase = client();
  if (!supabase) return { ok: false, error: "本部署未启用账号功能。" };
  if (members.length === 0) return { ok: true, value: 0 };

  try {
    const { error } = await supabase.from("team_members").upsert(
      members.map((member) => ({
        team_id: teamId,
        id: member.id,
        name: member.name,
        email: member.email,
        role: member.role,
        permissions: member.permissions,
        removed_at: member.removedAt ?? null,
      })),
      { onConflict: "team_id,id" },
    );

    if (error) return failure(error);
    return { ok: true, value: members.length };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Claim a member seat for the signed-in account.
 *
 * The boss configures a person and their permissions before that person has
 * ever signed in, so `user_id` starts null and is filled the first time they
 * arrive. Matching is by email, which is the only thing the two sides share.
 */
export async function claimMembership(
  teamId: string,
  email: string,
  userId: string,
): Promise<CloudResult<string | null>> {
  const supabase = client();
  if (!supabase) return { ok: false, error: "本部署未启用账号功能。" };

  try {
    const { data, error } = await supabase
      .from("team_members")
      .update({ user_id: userId })
      .eq("team_id", teamId)
      .eq("email", email)
      .is("user_id", null)
      .select("id")
      .maybeSingle();

    if (error) return failure(error);
    return { ok: true, value: data ? String(data.id) : null };
  } catch (error) {
    return failure(error);
  }
}

function recordFromRow<T>(row: Record<string, unknown>): SyncRecord<T> {
  return {
    id: String(row.id),
    updatedAt: String(row.updated_at),
    deletedAt: row.deleted_at ? String(row.deleted_at) : undefined,
    payload: row.payload as T,
  };
}

/**
 * Everything the cloud holds for one table.
 *
 * Deliberately not incremental. A full read is one request and a few hundred
 * rows for the teams this is built for, and "everything" is the only answer
 * that cannot silently miss a row — an incremental cursor drops any write
 * whose timestamp landed on the wrong side of the last cursor, which is a bug
 * that shows up as a creator quietly missing weeks later.
 */
export async function pullRecords<T>(
  table: SyncedTable,
  teamId: string,
): Promise<CloudResult<SyncRecord<T>[]>> {
  const supabase = client();
  if (!supabase) return { ok: false, error: "本部署未启用账号功能。" };

  try {
    const { data, error } = await supabase
      .from(table)
      .select("id, payload, updated_at, deleted_at")
      .eq("team_id", teamId);

    if (error) return failure(error);
    return {
      ok: true,
      value: (data ?? []).map((row) => recordFromRow<T>(row)),
    };
  } catch (error) {
    return failure(error);
  }
}

/** What the cloud needs about a creator beyond the payload blob. */
function extraColumns<T>(
  table: SyncedTable,
  payload: T,
): Record<string, unknown> {
  if (table !== "creators") return {};
  const assignee = (payload as { assigneeId?: string } | null)?.assigneeId;
  return { assignee_id: assignee ?? "" };
}

export async function pushRecords<T>(
  table: SyncedTable,
  teamId: string,
  userId: string,
  records: SyncRecord<T>[],
): Promise<CloudResult<number>> {
  const supabase = client();
  if (!supabase) return { ok: false, error: "本部署未启用账号功能。" };
  if (records.length === 0) return { ok: true, value: 0 };

  try {
    const { error } = await supabase.from(table).upsert(
      records.map((item) => ({
        team_id: teamId,
        id: item.id,
        payload: item.payload,
        updated_at: item.updatedAt,
        updated_by: userId,
        deleted_at: item.deletedAt ?? null,
        ...extraColumns(table, item.payload),
      })),
      { onConflict: "team_id,id" },
    );

    if (error) return failure(error);
    return { ok: true, value: records.length };
  } catch (error) {
    return failure(error);
  }
}

/** The local team, rebuilt from what the cloud says. */
export function teamFromCloud(
  local: Team,
  ref: CloudTeamRef,
  members: TeamMember[],
  currentMemberId: string,
): Team {
  return {
    ...local,
    name: ref.name,
    members,
    currentMemberId:
      members.find(
        (member) => member.id === currentMemberId && !member.removedAt,
      )?.id ??
      members.find((member) => member.role === "owner")?.id ??
      members[0]?.id ??
      local.currentMemberId,
    updatedAt: new Date().toISOString(),
  };
}
