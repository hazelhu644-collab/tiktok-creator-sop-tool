import { beforeEach, describe, expect, it } from "vitest";

import {
  ASSIGNEE_FILTER_ALL,
  ASSIGNEE_FILTER_MINE,
  ASSIGNEE_FILTER_UNASSIGNED,
  TEAM_PERMISSIONS,
  TEAM_STORAGE_KEY,
  activeMembers,
  addMember,
  can,
  canSeeAssignment,
  createDefaultTeam,
  currentMember,
  hasPermission,
  loadTeam,
  matchMemberByName,
  matchesAssigneeFilter,
  memberLabel,
  normalizeTeam,
  ownerMember,
  removeMember,
  renameMember,
  saveTeam,
  seatUsage,
  setCurrentMember,
  toggleMemberPermission,
  type Team,
} from "./team";

const TEAM_SEATS = 5;

/** A boss plus one employee, which is the smallest interesting team. */
function teamWithEmployee(): { team: Team; employeeId: string } {
  const outcome = addMember(
    createDefaultTeam("老板"),
    { name: "小林" },
    TEAM_SEATS,
  );
  if (!outcome.ok) throw new Error(outcome.error);
  const employeeId = activeMembers(outcome.team).find(
    (member) => member.role === "member",
  )!.id;
  return { team: outcome.team, employeeId };
}

beforeEach(() => {
  window.localStorage.clear();
});

describe("team membership", () => {
  it("starts as one boss holding every permission", () => {
    const team = createDefaultTeam();
    const owner = ownerMember(team);

    expect(activeMembers(team)).toHaveLength(1);
    expect(owner.role).toBe("owner");
    expect(currentMember(team).id).toBe(owner.id);
    for (const permission of TEAM_PERMISSIONS) {
      expect(hasPermission(owner, permission.id)).toBe(true);
    }
  });

  it("gives a new employee only the permissions they were handed", () => {
    const { team, employeeId } = teamWithEmployee();
    const employee = activeMembers(team).find((m) => m.id === employeeId)!;

    expect(hasPermission(employee, "follow_up")).toBe(true);
    expect(hasPermission(employee, "manage_campaigns")).toBe(false);

    const granted = toggleMemberPermission(
      team,
      employeeId,
      "manage_campaigns",
    );
    expect(
      hasPermission(
        activeMembers(granted).find((m) => m.id === employeeId)!,
        "manage_campaigns",
      ),
    ).toBe(true);

    const revoked = toggleMemberPermission(
      granted,
      employeeId,
      "manage_campaigns",
    );
    expect(
      hasPermission(
        activeMembers(revoked).find((m) => m.id === employeeId)!,
        "manage_campaigns",
      ),
    ).toBe(false);
  });

  it("never lets an employee hold the owner-only permission", () => {
    const { team, employeeId } = teamWithEmployee();
    const granted = toggleMemberPermission(team, employeeId, "manage_members");

    expect(
      hasPermission(
        activeMembers(granted).find((m) => m.id === employeeId)!,
        "manage_members",
      ),
    ).toBe(false);
  });

  it("refuses a second seat on the personal plan, and explains why", () => {
    const outcome = addMember(createDefaultTeam(), { name: "小林" }, 1);

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.error).toContain("个人套餐");
  });

  it("refuses a member once the team plan's seats are taken", () => {
    let team = createDefaultTeam();
    for (const name of ["A", "B"]) {
      const outcome = addMember(team, { name }, 3);
      expect(outcome.ok).toBe(true);
      if (outcome.ok) team = outcome.team;
    }

    const full = addMember(team, { name: "C" }, 3);
    expect(full.ok).toBe(false);
    expect(seatUsage(team, 3)).toMatchObject({
      used: 3,
      remaining: 0,
      full: true,
    });
  });

  it("refuses a duplicate name, since names are how work is handed over", () => {
    const { team } = teamWithEmployee();
    const outcome = addMember(team, { name: " 小林 " }, TEAM_SEATS);

    expect(outcome.ok).toBe(false);
  });

  it("frees the seat on removal but keeps the name readable", () => {
    const { team, employeeId } = teamWithEmployee();
    const outcome = removeMember(team, employeeId);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    expect(activeMembers(outcome.team)).toHaveLength(1);
    expect(seatUsage(outcome.team, TEAM_SEATS).remaining).toBe(TEAM_SEATS - 1);
    expect(memberLabel(outcome.team, employeeId)).toBe("小林（已移除）");
  });

  it("hands the browser back to the boss when the current member is removed", () => {
    const { team, employeeId } = teamWithEmployee();
    const asEmployee = setCurrentMember(team, employeeId);
    expect(currentMember(asEmployee).id).toBe(employeeId);

    const outcome = removeMember(asEmployee, employeeId);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(currentMember(outcome.team).role).toBe("owner");
  });

  it("keeps the boss's seat, because nobody else could grant anything", () => {
    const team = createDefaultTeam();
    const outcome = removeMember(team, ownerMember(team).id);

    expect(outcome.ok).toBe(false);
  });

  it("ignores a rename to nothing rather than leaving a nameless member", () => {
    const { team, employeeId } = teamWithEmployee();
    const renamed = renameMember(team, employeeId, "   ");

    expect(memberLabel(renamed, employeeId)).toBe("小林");
  });
});

describe("what a member may see", () => {
  it("shows everyone's creators to a member who may view them all", () => {
    const { team, employeeId } = teamWithEmployee();
    const employee = activeMembers(team).find((m) => m.id === employeeId)!;

    expect(canSeeAssignment(employee, "someone-else")).toBe(true);
    expect(canSeeAssignment(employee, undefined)).toBe(true);
  });

  it("narrows a member without that permission to their own rows only", () => {
    const { team, employeeId } = teamWithEmployee();
    const narrowed = toggleMemberPermission(
      team,
      employeeId,
      "view_all_creators",
    );
    const employee = activeMembers(narrowed).find((m) => m.id === employeeId)!;

    expect(canSeeAssignment(employee, employeeId)).toBe(true);
    expect(canSeeAssignment(employee, "someone-else")).toBe(false);
    // Unassigned stays the boss's inbox rather than a pile anyone may claim.
    expect(canSeeAssignment(employee, undefined)).toBe(false);
  });

  it("shows the boss everything regardless", () => {
    const team = createDefaultTeam();
    expect(can(team, "view_all_creators")).toBe(true);
    expect(canSeeAssignment(ownerMember(team), "anyone")).toBe(true);
  });
});

describe("the 负责人 filter", () => {
  it("separates everyone, me, and nobody", () => {
    expect(matchesAssigneeFilter("m1", ASSIGNEE_FILTER_ALL, "m1")).toBe(true);
    expect(matchesAssigneeFilter("m2", ASSIGNEE_FILTER_ALL, "m1")).toBe(true);
    expect(matchesAssigneeFilter("m1", ASSIGNEE_FILTER_MINE, "m1")).toBe(true);
    expect(matchesAssigneeFilter("m2", ASSIGNEE_FILTER_MINE, "m1")).toBe(false);
    expect(matchesAssigneeFilter("", ASSIGNEE_FILTER_UNASSIGNED, "m1")).toBe(
      true,
    );
    expect(matchesAssigneeFilter("m1", ASSIGNEE_FILTER_UNASSIGNED, "m1")).toBe(
      false,
    );
    expect(matchesAssigneeFilter("m2", "m2", "m1")).toBe(true);
  });
});

describe("names off a spreadsheet", () => {
  it("matches a member ignoring case and surrounding space", () => {
    const { team, employeeId } = teamWithEmployee();

    expect(matchMemberByName(team, "  小林 ")?.id).toBe(employeeId);
    expect(matchMemberByName(team, "someone else")).toBeNull();
    expect(matchMemberByName(team, "")).toBeNull();
  });
});

describe("storage", () => {
  it("round-trips a team through localStorage", () => {
    const { team } = teamWithEmployee();
    saveTeam(team);

    const loaded = loadTeam();
    expect(loaded.id).toBe(team.id);
    expect(activeMembers(loaded).map((member) => member.name)).toEqual([
      "老板",
      "小林",
    ]);
  });

  it("starts fresh when the stored value is unreadable", () => {
    window.localStorage.setItem(TEAM_STORAGE_KEY, "{not json");

    expect(activeMembers(loadTeam())).toHaveLength(1);
    expect(window.localStorage.getItem(TEAM_STORAGE_KEY)).toBeNull();
  });

  it("promotes someone when the stored team has no owner", () => {
    const repaired = normalizeTeam({
      id: "team-1",
      name: "我的团队",
      members: [
        {
          id: "m1",
          name: "小林",
          email: "",
          role: "member",
          permissions: [],
          createdAt: "2026-09-01T00:00:00.000Z",
        },
      ],
      currentMemberId: "gone",
      updatedAt: "2026-09-01T00:00:00.000Z",
    });

    expect(ownerMember(repaired).id).toBe("m1");
    expect(currentMember(repaired).id).toBe("m1");
  });

  it("keeps exactly one owner when the stored team claims several", () => {
    const repaired = normalizeTeam({
      members: [
        { id: "m1", name: "A", role: "owner", permissions: [] },
        { id: "m2", name: "B", role: "owner", permissions: [] },
      ],
    });

    expect(
      repaired.members.filter((member) => member.role === "owner"),
    ).toHaveLength(1);
  });

  it("drops permissions it does not recognise", () => {
    const repaired = normalizeTeam({
      members: [
        {
          id: "m1",
          name: "A",
          role: "member",
          permissions: ["follow_up", "delete_everything"],
        },
      ],
    });

    expect(repaired.members[0].permissions).toEqual(["follow_up"]);
  });
});
