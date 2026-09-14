import { beforeEach, describe, expect, it, vi } from "vitest";

import { changePassword } from "./accountPassword";

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: { value: null as unknown },
}));

vi.mock("../../supabaseClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../supabaseClient")>()),
  getSupabase: () => supabaseMock.value,
  accountsConfigured: () => supabaseMock.value !== null,
}));

function fakeClient({
  email = "buyer@example.com" as string | null,
  reauthError = null as string | null,
  updateError = null as string | null,
} = {}) {
  const signInWithPassword = vi.fn(async () => ({
    error: reauthError ? { message: reauthError } : null,
  }));
  const updateUser = vi.fn(async () => ({
    error: updateError ? { message: updateError } : null,
  }));
  const getUser = vi.fn(async () => ({
    data: { user: email ? { id: "user-1", email } : null },
  }));

  return { auth: { getUser, signInWithPassword, updateUser } };
}

beforeEach(() => {
  supabaseMock.value = null;
});

describe("changePassword", () => {
  it("proves the current password before setting a new one", async () => {
    const client = fakeClient();
    supabaseMock.value = client;

    const result = await changePassword("oldpass", "newpass1");

    expect(result).toEqual({ ok: true });
    expect(client.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "buyer@example.com",
      password: "oldpass",
    });
    expect(client.auth.updateUser).toHaveBeenCalledWith({
      password: "newpass1",
    });
  });

  it("never reaches updateUser when the current password is wrong", async () => {
    const client = fakeClient({ reauthError: "Invalid login credentials" });
    supabaseMock.value = client;

    const result = await changePassword("guess", "newpass1");

    expect(result).toEqual({
      ok: false,
      error: "当前密码不对，请重新输入。",
    });
    // The whole point of re-authenticating: a wrong guess changes nothing.
    expect(client.auth.updateUser).not.toHaveBeenCalled();
  });

  it("translates any other failure rather than showing the raw message", async () => {
    supabaseMock.value = fakeClient({ reauthError: "rate limit exceeded" });
    expect(await changePassword("oldpass", "newpass1")).toEqual({
      ok: false,
      error: "尝试次数过多，请等几分钟再试。",
    });

    supabaseMock.value = fakeClient({
      updateError: "Password should be at least 6 characters",
    });
    expect(await changePassword("oldpass", "short")).toEqual({
      ok: false,
      error: "密码太短了，至少需要 6 位。",
    });
  });

  it("asks for a fresh login when the session has no user left", async () => {
    supabaseMock.value = fakeClient({ email: null });

    expect(await changePassword("oldpass", "newpass1")).toEqual({
      ok: false,
      error: "登录已过期，请重新登录。",
    });
  });

  it("says so on a deployment with no accounts at all", async () => {
    expect(await changePassword("oldpass", "newpass1")).toEqual({
      ok: false,
      error: "本部署未启用账号功能。",
    });
  });
});
