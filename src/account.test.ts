import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";

import {
  accountStateFor,
  describeAuthError,
  loadProfile,
  registerAccount,
  signIn,
  signOut,
  type AccountProfile,
} from "./account";

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: { value: null as unknown },
}));

vi.mock("./supabaseClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./supabaseClient")>()),
  getSupabase: () => supabaseMock.value,
  accountsConfigured: () => supabaseMock.value !== null,
}));

const USER_ID = "user-1";

function session(): Session {
  return {
    access_token: "token-abc",
    user: { id: USER_ID, email: "buyer@example.com" },
  } as Session;
}

function fakeClient({
  authError = null as string | null,
  row = {
    email: "buyer@example.com",
    approved: false,
    approved_at: null,
  } as Record<string, unknown> | null,
  rowError = null as string | null,
} = {}) {
  const signUp = vi.fn(async () => ({
    error: authError ? { message: authError } : null,
  }));
  const signInWithPassword = vi.fn(async () => ({
    error: authError ? { message: authError } : null,
  }));
  const signOutFn = vi.fn(async () => ({ error: null }));

  const maybeSingle = vi.fn(async () => ({
    data: row,
    error: rowError ? { message: rowError } : null,
  }));
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));

  return {
    auth: { signUp, signInWithPassword, signOut: signOutFn },
    from,
    _spies: { signUp, signInWithPassword, signOutFn, from, select, eq },
  };
}

beforeEach(() => {
  supabaseMock.value = fakeClient();
});

afterEach(() => vi.clearAllMocks());

describe("describeAuthError", () => {
  it("turns Supabase's English into something a buyer can act on", () => {
    expect(describeAuthError("Invalid login credentials")).toBe(
      "邮箱或密码不对，请检查后重试。",
    );
    expect(describeAuthError("Email not confirmed")).toBe(
      "邮箱还没验证，请先点开注册邮件里的链接。",
    );
    expect(describeAuthError("User already registered")).toBe(
      "这个邮箱已经注册过了，直接登录即可。",
    );
    expect(describeAuthError("Password should be at least 6 characters")).toBe(
      "密码太短了，至少需要 6 位。",
    );
  });

  it("passes through anything it does not recognise, rather than hiding it", () => {
    // Flattening an unknown failure into "something went wrong" would leave
    // both the buyer and the seller with nothing to go on.
    expect(describeAuthError("Signups not allowed for this instance")).toBe(
      "Signups not allowed for this instance",
    );
  });

  it("falls back to a generic message only when there is no text at all", () => {
    expect(describeAuthError("   ")).toBe("操作失败，请稍后重试。");
  });
});

describe("registerAccount / signIn", () => {
  it("reports success and forwards a trimmed email", async () => {
    const client = fakeClient();
    supabaseMock.value = client;

    expect(await registerAccount("  buyer@example.com ", "pw")).toEqual({
      ok: true,
    });
    expect(client._spies.signUp).toHaveBeenCalledWith({
      email: "buyer@example.com",
      password: "pw",
    });
  });

  it("translates a failure instead of surfacing raw English", async () => {
    supabaseMock.value = fakeClient({ authError: "Invalid login credentials" });

    expect(await signIn("buyer@example.com", "wrong")).toEqual({
      ok: false,
      error: "邮箱或密码不对，请检查后重试。",
    });
  });

  it("says so plainly when the deployment has no accounts", async () => {
    supabaseMock.value = null;

    expect(await registerAccount("a@b.com", "pw")).toEqual({
      ok: false,
      error: "本部署未启用账号功能。",
    });
    await expect(signOut()).resolves.toBeUndefined();
  });
});

describe("loadProfile", () => {
  it("reads the caller's own row", async () => {
    const client = fakeClient({
      row: {
        email: "buyer@example.com",
        approved: true,
        approved_at: "2026-09-08T00:00:00Z",
      },
    });
    supabaseMock.value = client;

    expect(await loadProfile(session())).toEqual({
      id: USER_ID,
      email: "buyer@example.com",
      approved: true,
      approvedAt: "2026-09-08T00:00:00Z",
    });
    expect(client._spies.eq).toHaveBeenCalledWith("id", USER_ID);
  });

  it("treats a missing row as not approved, not as an error", async () => {
    // The row is created by a database trigger. Someone without one has
    // certainly not been approved, so the safe reading is "no".
    supabaseMock.value = fakeClient({ row: null });

    expect(await loadProfile(session())).toMatchObject({
      approved: false,
      email: "buyer@example.com",
    });
  });

  it("returns null when the row cannot be read", async () => {
    supabaseMock.value = fakeClient({ rowError: "permission denied" });

    expect(await loadProfile(session())).toBeNull();
  });

  it("never reports approved for a row that says otherwise", async () => {
    for (const approved of [false, null, undefined, 0, ""]) {
      supabaseMock.value = fakeClient({
        row: { email: "b@c.com", approved, approved_at: null },
      });

      expect((await loadProfile(session()))?.approved).toBe(false);
    }
  });
});

describe("accountStateFor", () => {
  const profile = (approved: boolean): AccountProfile => ({
    id: USER_ID,
    email: "buyer@example.com",
    approved,
    approvedAt: "",
  });

  it("maps approval onto the three gate states", () => {
    expect(accountStateFor(null)).toEqual({ status: "signed-out" });
    expect(accountStateFor(profile(false))).toEqual({
      status: "pending",
      profile: profile(false),
    });
    expect(accountStateFor(profile(true))).toEqual({
      status: "approved",
      profile: profile(true),
    });
  });
});
