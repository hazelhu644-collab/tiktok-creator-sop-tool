/**
 * The team: who works this account, and what each of them is allowed to do.
 *
 * This is the first half of team collaboration, and it is deliberately local.
 * Creator rows still live in this browser's `localStorage`, so a "team" here
 * divides the work rather than sharing the data: the boss assigns creators to
 * people, each person picks who they are, and every follow-up is stamped with
 * the name of whoever did it. Handover is still a spreadsheet export.
 *
 * The shapes below are the ones cloud sync will need, which is the point of
 * writing them now rather than later. `Team` maps to one `teams` row,
 * `TeamMember` to one `team_members` row, and both carry stable ids and
 * timestamps so the migration is a copy rather than a redesign. Permission
 * checks go through `can()` in one place for the same reason: today it decides
 * what the UI offers, and after sync it is what the row-level policies mirror.
 *
 * Until then, be honest about what this is: a division of labour among people
 * who trust each other, not a security boundary. Nothing here can stop someone
 * who opens the browser console.
 */
import { isDemoMode } from "./demoMode";

export const TEAM_STORAGE_KEY = "tiktok-creator-sop-tool.team.v1";

/**
 * `owner` is the boss: the person who bought the tool. There is exactly one,
 * they hold every permission, and they are the only one who can hand
 * permissions to anyone else.
 */
export type TeamRole = "owner" | "member";

export type TeamPermissionId =
  | "follow_up"
  | "edit_creators"
  | "import_export"
  | "archive_creators"
  | "manage_campaigns"
  | "view_all_creators"
  | "manage_members";

export type TeamPermission = {
  id: TeamPermissionId;
  label: string;
  helper: string;
  /** Permissions the boss keeps. They never appear on a member's checklist. */
  ownerOnly?: boolean;
};

/**
 * Every permission the tool actually has a screen for. Kept short on purpose —
 * a checklist nobody reads grants more than a short one nobody skips.
 */
export const TEAM_PERMISSIONS: TeamPermission[] = [
  {
    id: "follow_up",
    label: "跟进达人 / 生成话术",
    helper: "处理今日任务、生成私信和邮件、记录跟进结果。",
  },
  {
    id: "edit_creators",
    label: "新增和编辑达人资料",
    helper: "手动添加达人、改达人信息和备注。",
  },
  {
    id: "import_export",
    label: "导入导出表格",
    helper: "上传达人表格、导出 CSV。数据会离开这台电脑。",
  },
  {
    id: "archive_creators",
    label: "归档和清空达人",
    helper: "结束合作、归档达人、清空本地达人数据。",
  },
  {
    id: "manage_campaigns",
    label: "修改产品项目设置",
    helper: "改拍摄要求、合作条款、佣金和折扣码。",
  },
  {
    id: "view_all_creators",
    label: "查看全部达人",
    helper: "关掉之后，这个人只能看到指派给自己的达人。",
  },
  {
    id: "manage_members",
    label: "管理成员与权限",
    helper: "添加成员、分配权限、移除成员。",
    ownerOnly: true,
  },
];

/** What a newly added employee starts with: they can work, not rearrange. */
export const DEFAULT_MEMBER_PERMISSIONS: TeamPermissionId[] = [
  "follow_up",
  "view_all_creators",
];

export type TeamMember = {
  id: string;
  name: string;
  /** Only used as a label today; it becomes the invite address after sync. */
  email: string;
  role: TeamRole;
  /** Ignored for the owner, who holds everything regardless. */
  permissions: TeamPermissionId[];
  createdAt: string;
  /**
   * Set instead of deleting the record. Creator rows point at member ids, and
   * a deleted member would turn every row they ever touched into an orphan
   * with no name to show.
   */
  removedAt?: string;
};

export type Team = {
  id: string;
  name: string;
  members: TeamMember[];
  /** Who is sitting at this browser. After sync, the signed-in member. */
  currentMemberId: string;
  updatedAt: string;
};

export type TeamResult =
  { ok: true; team: Team } | { ok: false; error: string };

const OWNER_DEFAULT_NAME = "我";

export function newTeamId(prefix = "team"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

export function normalizeMemberName(raw: string): string {
  return (raw ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
}

/** A brand-new account: one boss, nobody else, nothing assigned. */
export function createDefaultTeam(ownerName = OWNER_DEFAULT_NAME): Team {
  const ownerId = newTeamId("member");
  const createdAt = nowIso();

  return {
    id: newTeamId(),
    name: "我的团队",
    members: [
      {
        id: ownerId,
        name: normalizeMemberName(ownerName) || OWNER_DEFAULT_NAME,
        email: "",
        role: "owner",
        permissions: [],
        createdAt,
      },
    ],
    currentMemberId: ownerId,
    updatedAt: createdAt,
  };
}

function normalizePermissions(raw: unknown): TeamPermissionId[] {
  if (!Array.isArray(raw)) return [];
  const known = new Set(TEAM_PERMISSIONS.map((permission) => permission.id));
  return raw.filter(
    (value): value is TeamPermissionId =>
      typeof value === "string" && known.has(value as TeamPermissionId),
  );
}

function normalizeMember(raw: unknown): TeamMember | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<TeamMember>;
  const id = typeof value.id === "string" ? value.id.trim() : "";
  const name = normalizeMemberName(
    typeof value.name === "string" ? value.name : "",
  );
  if (!id || !name) return null;

  return {
    id,
    name,
    email: typeof value.email === "string" ? value.email.trim() : "",
    role: value.role === "owner" ? "owner" : "member",
    permissions: normalizePermissions(value.permissions),
    createdAt: typeof value.createdAt === "string" ? value.createdAt : nowIso(),
    removedAt:
      typeof value.removedAt === "string" && value.removedAt
        ? value.removedAt
        : undefined,
  };
}

/**
 * Repair whatever came back from storage into a team that can be rendered.
 *
 * Two shapes have to be survivable rather than fatal: no owner at all, and a
 * `currentMemberId` pointing at somebody who was removed. Both would otherwise
 * leave the app with no identity to act as, which reads to the user as the
 * tool having lost their data.
 */
export function normalizeTeam(raw: unknown): Team {
  if (!raw || typeof raw !== "object") return createDefaultTeam();
  const value = raw as Partial<Team>;

  const members = Array.isArray(value.members)
    ? value.members
        .map(normalizeMember)
        .filter((member): member is TeamMember => Boolean(member))
    : [];

  // One owner, always. A team whose owner row was lost gets the oldest member
  // promoted rather than being left with nobody who can manage anything.
  const owners = members.filter((member) => member.role === "owner");
  if (owners.length === 0) {
    const first = members[0];
    if (first) first.role = "owner";
    else members.push(createDefaultTeam().members[0]);
  } else if (owners.length > 1) {
    for (const extra of owners.slice(1)) extra.role = "member";
  }

  const active = members.filter((member) => !member.removedAt);
  const currentMemberId =
    active.find((member) => member.id === value.currentMemberId)?.id ??
    active.find((member) => member.role === "owner")?.id ??
    active[0]?.id ??
    members[0].id;

  return {
    id: typeof value.id === "string" && value.id ? value.id : newTeamId(),
    name:
      typeof value.name === "string" && value.name.trim()
        ? value.name.trim()
        : "我的团队",
    members,
    currentMemberId,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : nowIso(),
  };
}

function getBrowserStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  // Safe Demo Mode never writes over a real team.
  if (isDemoMode()) return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadTeam(): Team {
  const storage = getBrowserStorage();
  if (!storage) return createDefaultTeam();

  const saved = storage.getItem(TEAM_STORAGE_KEY);
  if (!saved) return createDefaultTeam();

  try {
    return normalizeTeam(JSON.parse(saved));
  } catch {
    storage.removeItem(TEAM_STORAGE_KEY);
    return createDefaultTeam();
  }
}

export function saveTeam(team: Team): void {
  try {
    getBrowserStorage()?.setItem(TEAM_STORAGE_KEY, JSON.stringify(team));
  } catch {
    // A full or unavailable store costs the assignment, not the session.
  }
}

export function activeMembers(team: Team): TeamMember[] {
  return team.members.filter((member) => !member.removedAt);
}

export function memberById(
  team: Team,
  memberId: string | undefined,
): TeamMember | null {
  if (!memberId) return null;
  return team.members.find((member) => member.id === memberId) ?? null;
}

export function ownerMember(team: Team): TeamMember {
  return (
    team.members.find((member) => member.role === "owner") ?? team.members[0]
  );
}

export function currentMember(team: Team): TeamMember {
  return memberById(team, team.currentMemberId) ?? ownerMember(team);
}

/** The boss holds every permission; everyone else holds what they were given. */
export function hasPermission(
  member: TeamMember | null,
  permission: TeamPermissionId,
): boolean {
  if (!member) return false;
  if (member.removedAt) return false;
  if (member.role === "owner") return true;
  if (TEAM_PERMISSIONS.find((item) => item.id === permission)?.ownerOnly) {
    return false;
  }
  return member.permissions.includes(permission);
}

/** What the person at this browser may do. The UI asks this, not the roles. */
export function can(team: Team, permission: TeamPermissionId): boolean {
  return hasPermission(currentMember(team), permission);
}

function touch(
  team: Team,
  members: TeamMember[],
  currentMemberId?: string,
): Team {
  return {
    ...team,
    members,
    currentMemberId: currentMemberId ?? team.currentMemberId,
    updatedAt: nowIso(),
  };
}

export type AddMemberInput = {
  name: string;
  email?: string;
  permissions?: TeamPermissionId[];
};

/**
 * Add an employee, if there is a seat for them.
 *
 * `seatLimit` comes from the plan — one on 个人套餐, more on 团队套餐 — and is
 * passed in rather than read here so the seat rule has exactly one home
 * (`entitlement.ts`) and this module stays about people.
 */
export function addMember(
  team: Team,
  input: AddMemberInput,
  seatLimit: number,
): TeamResult {
  const name = normalizeMemberName(input.name);
  if (!name) return { ok: false, error: "请填写成员名字。" };

  const taken = activeMembers(team).some(
    (member) => member.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) return { ok: false, error: "已经有同名成员了，换个名字吧。" };

  if (activeMembers(team).length >= seatLimit) {
    return {
      ok: false,
      error:
        seatLimit <= 1
          ? "当前是个人套餐，只有你自己一个席位。升级到团队套餐后可以添加成员。"
          : `席位已用完（${seatLimit} 个）。移除一位成员后才能再添加。`,
    };
  }

  const member: TeamMember = {
    id: newTeamId("member"),
    name,
    email: (input.email ?? "").trim(),
    role: "member",
    permissions: normalizePermissions(
      input.permissions ?? DEFAULT_MEMBER_PERMISSIONS,
    ),
    createdAt: nowIso(),
  };

  return { ok: true, team: touch(team, [...team.members, member]) };
}

export function setMemberPermissions(
  team: Team,
  memberId: string,
  permissions: TeamPermissionId[],
): Team {
  return touch(
    team,
    team.members.map((member) =>
      member.id === memberId && member.role !== "owner"
        ? { ...member, permissions: normalizePermissions(permissions) }
        : member,
    ),
  );
}

export function toggleMemberPermission(
  team: Team,
  memberId: string,
  permission: TeamPermissionId,
): Team {
  const member = memberById(team, memberId);
  if (!member || member.role === "owner") return team;

  const next = member.permissions.includes(permission)
    ? member.permissions.filter((item) => item !== permission)
    : [...member.permissions, permission];

  return setMemberPermissions(team, memberId, next);
}

export function renameMember(team: Team, memberId: string, name: string): Team {
  const normalized = normalizeMemberName(name);
  if (!normalized) return team;

  return touch(
    team,
    team.members.map((member) =>
      member.id === memberId ? { ...member, name: normalized } : member,
    ),
  );
}

/**
 * Remove an employee. The boss cannot be removed — there would be nobody left
 * who can add anyone — and removing whoever is currently selected hands the
 * browser back to the boss rather than to nobody.
 */
export function removeMember(team: Team, memberId: string): TeamResult {
  const member = memberById(team, memberId);
  if (!member) return { ok: false, error: "找不到这位成员。" };
  if (member.role === "owner") {
    return { ok: false, error: "老板的席位不能移除。" };
  }

  const members = team.members.map((item) =>
    item.id === memberId ? { ...item, removedAt: nowIso() } : item,
  );
  const currentMemberId =
    team.currentMemberId === memberId
      ? ownerMember(team).id
      : team.currentMemberId;

  return { ok: true, team: touch(team, members, currentMemberId) };
}

export function setCurrentMember(team: Team, memberId: string): Team {
  const member = memberById(team, memberId);
  if (!member || member.removedAt) return team;
  return touch(team, team.members, memberId);
}

/**
 * How a member's name should be shown next to work they did. Removed people
 * keep their name — the history is about who did it, not who still works here.
 */
export function memberLabel(
  team: Team,
  memberId: string | undefined,
  fallbackName = "",
): string {
  const member = memberById(team, memberId);
  if (!member) return fallbackName.trim();
  return member.removedAt ? `${member.name}（已移除）` : member.name;
}

/**
 * Find the member a spreadsheet meant by name.
 *
 * Imported rows carry a 负责人 name and no id — the id only exists in this
 * browser. Matching is case-insensitive and ignores spaces so "Amy " and "amy"
 * land on the same person; anything that matches nobody keeps the typed name
 * and stays unassigned, rather than being silently dropped.
 */
export function matchMemberByName(
  team: Team,
  name: string | undefined,
): TeamMember | null {
  const normalized = normalizeMemberName(name ?? "").toLowerCase();
  if (!normalized) return null;

  return (
    activeMembers(team).find(
      (member) => member.name.toLowerCase() === normalized,
    ) ?? null
  );
}

/** The three standing choices on the 负责人 filter, beside a member's own id. */
export const ASSIGNEE_FILTER_ALL = "ALL";
export const ASSIGNEE_FILTER_MINE = "MINE";
export const ASSIGNEE_FILTER_UNASSIGNED = "UNASSIGNED";

export function matchesAssigneeFilter(
  assigneeId: string | undefined,
  filter: string,
  currentMemberId: string,
): boolean {
  if (filter === ASSIGNEE_FILTER_ALL) return true;
  if (filter === ASSIGNEE_FILTER_UNASSIGNED) return !assigneeId;
  if (filter === ASSIGNEE_FILTER_MINE) return assigneeId === currentMemberId;
  return assigneeId === filter;
}

export type SeatUsage = {
  used: number;
  limit: number;
  remaining: number;
  full: boolean;
};

export function seatUsage(team: Team, seatLimit: number): SeatUsage {
  const used = activeMembers(team).length;
  return {
    used,
    limit: seatLimit,
    remaining: Math.max(0, seatLimit - used),
    full: used >= seatLimit,
  };
}

/**
 * Whether this creator row is visible to this member.
 *
 * `view_all_creators` is the normal case. Without it, a member sees the rows
 * assigned to them and nothing else — including, deliberately, not the
 * unassigned ones, so "unassigned" stays the boss's inbox rather than becoming
 * a pile everybody picks over.
 */
export function canSeeAssignment(
  member: TeamMember | null,
  assigneeId: string | undefined,
): boolean {
  if (!member) return false;
  if (hasPermission(member, "view_all_creators")) return true;
  return Boolean(assigneeId) && assigneeId === member.id;
}
