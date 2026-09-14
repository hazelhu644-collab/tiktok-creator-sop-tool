import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_TEAM_PLAN_SEATS,
  PERSONAL_PLAN_SEATS,
  PLAN_LABELS,
  demoEntitlement,
  entitlementFrom,
  initialEntitlement,
  isTeamPlan,
  normalizePlan,
  seatsForPlan,
  teamPlanSeats,
} from "./entitlement";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("plans", () => {
  it("treats anything that is not the team plan as personal", () => {
    expect(normalizePlan("team")).toBe("team");
    expect(normalizePlan(" TEAM ")).toBe("team");
    expect(normalizePlan("personal")).toBe("personal");
    expect(normalizePlan(undefined)).toBe("personal");
    expect(normalizePlan("enterprise")).toBe("personal");
    expect(normalizePlan(7)).toBe("personal");
  });

  it("gives the personal plan exactly one seat", () => {
    expect(seatsForPlan("personal")).toBe(PERSONAL_PLAN_SEATS);
    expect(PERSONAL_PLAN_SEATS).toBe(1);
    expect(isTeamPlan(entitlementFrom("personal"))).toBe(false);
  });

  it("reads the team size from the environment, within limits", () => {
    expect(teamPlanSeats()).toBe(DEFAULT_TEAM_PLAN_SEATS);

    vi.stubEnv("VITE_TEAM_PLAN_SEATS", "8");
    expect(teamPlanSeats()).toBe(8);

    vi.stubEnv("VITE_TEAM_PLAN_SEATS", "1");
    expect(teamPlanSeats()).toBe(2);

    vi.stubEnv("VITE_TEAM_PLAN_SEATS", "5000");
    expect(teamPlanSeats()).toBe(50);

    vi.stubEnv("VITE_TEAM_PLAN_SEATS", "不是数字");
    expect(teamPlanSeats()).toBe(DEFAULT_TEAM_PLAN_SEATS);
  });

  it("lets a sold seat count raise the plan default, never lower it", () => {
    expect(entitlementFrom("team", 12).seats).toBe(12);
    // A stale 1 on a team account must not strip the seats they paid for.
    expect(entitlementFrom("team", 1).seats).toBe(DEFAULT_TEAM_PLAN_SEATS);
    expect(entitlementFrom("personal", null).seats).toBe(1);
  });

  it("labels the two plans the way the pricing page does", () => {
    expect(PLAN_LABELS.personal).toBe("个人套餐");
    expect(PLAN_LABELS.team).toBe("团队套餐");
  });
});

describe("where the starting plan comes from", () => {
  it("is personal on a normal deployment", () => {
    expect(initialEntitlement(false)).toMatchObject({
      plan: "personal",
      seats: 1,
      source: "default",
    });
  });

  it("opens the team screens in the free demo", () => {
    expect(demoEntitlement().plan).toBe("team");
    expect(initialEntitlement(true)).toMatchObject({
      plan: "team",
      source: "demo",
    });
  });

  it("honours a build that names its own default plan", () => {
    vi.stubEnv("VITE_DEFAULT_PLAN", "team");
    expect(initialEntitlement(false)).toMatchObject({
      plan: "team",
      source: "default",
    });
  });
});
