/**
 * Which plan this account is on, and therefore how many seats it has.
 *
 * The tool was sold as one flat one-time price. It is moving to two: 个人套餐
 * for a single operator, 团队套餐 for a boss plus their staff. The difference
 * in the product is exactly one number — how many people can sit at the team —
 * so that number lives here, alone, and both the team screen and the paywall
 * read it from this module rather than each deciding for themselves.
 *
 * Everything already sold is 个人套餐. That is the whole compatibility story:
 * a license key carries no plan (the signature covers the serial and nothing
 * else — see `licenseKeyFormat.ts`), and an account with no `plan` column, or
 * no value in it, is personal too. Nobody who has already paid loses anything;
 * they simply have the one seat they have always had.
 *
 * 团队套餐 therefore requires an account rather than a key, which is the
 * honest shape anyway: seats are people, and people need somewhere to sign in.
 */

export type PlanId = "personal" | "team";

export type Entitlement = {
  plan: PlanId;
  /** How many people may be active on the team at once, the boss included. */
  seats: number;
  /** Where the plan came from. Useful in support, and in tests. */
  source: "default" | "account" | "demo";
};

export const PERSONAL_PLAN_SEATS = 1;

/** The fallback team size, overridable per deployment while pricing settles. */
export const DEFAULT_TEAM_PLAN_SEATS = 5;

export const PLAN_LABELS: Record<PlanId, string> = {
  personal: "个人套餐",
  team: "团队套餐",
};

function envValue(name: string): string {
  return ((import.meta.env?.[name] as string | undefined) ?? "").trim();
}

/**
 * Seats on 团队套餐. Configurable so the number can be tuned — or a single
 * buyer given more — without a code change, and clamped so a typo in the
 * environment cannot hand out an unbounded team or take the boss's own seat.
 */
export function teamPlanSeats(): number {
  const parsed = Number.parseInt(envValue("VITE_TEAM_PLAN_SEATS"), 10);
  if (!Number.isFinite(parsed)) return DEFAULT_TEAM_PLAN_SEATS;
  return Math.min(50, Math.max(2, parsed));
}

export function seatsForPlan(plan: PlanId): number {
  return plan === "team" ? teamPlanSeats() : PERSONAL_PLAN_SEATS;
}

/** Anything that is not exactly `"team"` is personal. Unknown means personal. */
export function normalizePlan(raw: unknown): PlanId {
  return typeof raw === "string" && raw.trim().toLowerCase() === "team"
    ? "team"
    : "personal";
}

export const PERSONAL_ENTITLEMENT: Entitlement = {
  plan: "personal",
  seats: PERSONAL_PLAN_SEATS,
  source: "default",
};

/**
 * Build the entitlement from what the account row said.
 *
 * `seats` overrides the plan default when the seller has sold someone a larger
 * team, and is ignored when it is smaller than the plan's own floor — a stale
 * `1` on a team account should not silently strip the seats they paid for.
 */
export function entitlementFrom(
  plan: unknown,
  seats?: number | null,
  source: Entitlement["source"] = "account",
): Entitlement {
  const planId = normalizePlan(plan);
  const base = seatsForPlan(planId);
  const override =
    typeof seats === "number" && Number.isFinite(seats)
      ? Math.min(50, Math.floor(seats))
      : 0;

  return { plan: planId, seats: Math.max(base, override), source };
}

/** The demo shows the team screen with room to try it, and saves nothing. */
export function demoEntitlement(): Entitlement {
  return { plan: "team", seats: teamPlanSeats(), source: "demo" };
}

/**
 * What the app starts with, before an account has answered.
 *
 * `VITE_DEFAULT_PLAN` exists so the seller can run a build — their own laptop,
 * their own deployment — where the team screens are usable without a Supabase
 * row to flip. It is build-time configuration on a deployment the seller
 * controls, so it grants nothing to anyone else; a buyer's browser cannot set
 * it. Unset, which is how a normal deployment ships, everyone starts on
 * 个人套餐 and only an account can say otherwise.
 */
export function initialEntitlement(demo: boolean): Entitlement {
  if (demo) return demoEntitlement();

  const configured = envValue("VITE_DEFAULT_PLAN");
  return configured
    ? entitlementFrom(configured, null, "default")
    : PERSONAL_ENTITLEMENT;
}

export function isTeamPlan(entitlement: Entitlement): boolean {
  return entitlement.plan === "team";
}
