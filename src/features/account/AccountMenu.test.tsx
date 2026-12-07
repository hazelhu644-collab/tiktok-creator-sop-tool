import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AccountMenu } from "./AccountMenu";
import type { AccountProfile } from "../../account";
import type { SyncStatus } from "../../cloud/cloudSync";

const signOut = vi.hoisted(() => vi.fn(async () => undefined));
const changePassword = vi.hoisted(() =>
  vi.fn(
    async () => ({ ok: true }) as { ok: true } | { ok: false; error: string },
  ),
);

vi.mock("../../account", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../account")>()),
  signOut,
}));
vi.mock("./accountPassword", () => ({ changePassword }));

function profile(patch: Partial<AccountProfile> = {}): AccountProfile {
  return {
    id: "user-1",
    email: "buyer@example.com",
    approved: true,
    approvedAt: "2026-09-01T00:00:00.000Z",
    ...patch,
  };
}

function createProps(
  overrides: Partial<Parameters<typeof AccountMenu>[0]> = {},
) {
  return {
    profile: profile(),
    demoMode: false,
    theme: "system" as const,
    sync: { state: "off", message: "未开启云端同步" } as SyncStatus,
    onThemeChange: vi.fn(),
    onSignedOut: vi.fn(),
    onSyncNow: vi.fn(),
    onOpenTeam: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  signOut.mockClear();
  changePassword.mockClear();
  changePassword.mockResolvedValue({ ok: true });
});

describe("AccountMenu", () => {
  it("stays shut until it is asked for", async () => {
    const user = userEvent.setup();
    render(<AccountMenu {...createProps()} />);

    expect(screen.queryByRole("dialog", { name: "账号" })).toBeNull();
    await user.click(
      screen.getByRole("button", { name: /buyer@example\.com/ }),
    );
    expect(screen.getByRole("dialog", { name: "账号" })).toBeVisible();
  });

  it("closes on Escape and on a click elsewhere", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <button type="button">别处</button>
        <AccountMenu {...createProps()} />
      </div>,
    );

    const trigger = screen.getByRole("button", { name: /buyer@example\.com/ });
    await user.click(trigger);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "账号" })).toBeNull();

    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "别处" }));
    expect(screen.queryByRole("dialog", { name: "账号" })).toBeNull();
  });

  it("tells an account holder who they are, and offers both account actions", async () => {
    const user = userEvent.setup();
    const props = createProps();
    render(<AccountMenu {...props} />);
    await user.click(
      screen.getByRole("button", { name: /buyer@example\.com/ }),
    );

    const menu = screen.getByRole("dialog", { name: "账号" });
    expect(within(menu).getByText("账号已开通")).toBeVisible();
    expect(
      within(menu).getByRole("button", { name: "修改密码" }),
    ).toBeVisible();

    await user.click(within(menu).getByRole("button", { name: "退出登录" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
    expect(props.onSignedOut).toHaveBeenCalledTimes(1);
  });

  it("tells a license-key buyer the truth: there is no account to change", async () => {
    const user = userEvent.setup();
    render(<AccountMenu {...createProps({ profile: null })} />);
    await user.click(screen.getByRole("button", { name: /卡密用户/ }));

    const menu = screen.getByRole("dialog", { name: "账号" });
    expect(within(menu).getByText(/没有绑定账号/)).toBeVisible();
    expect(within(menu).queryByRole("button", { name: "修改密码" })).toBeNull();
    expect(within(menu).queryByRole("button", { name: "退出登录" })).toBeNull();
  });

  it("says the demo is a demo, and still lets it change the theme", async () => {
    const user = userEvent.setup();
    const props = createProps({ profile: null, demoMode: true });
    render(<AccountMenu {...props} />);
    await user.click(screen.getByRole("button", { name: /演示模式/ }));

    const menu = screen.getByRole("dialog", { name: "账号" });
    expect(within(menu).getByText("示例数据，不会保存")).toBeVisible();
    expect(within(menu).queryByRole("button", { name: "退出登录" })).toBeNull();

    await user.click(within(menu).getByRole("radio", { name: "深色" }));
    expect(props.onThemeChange).toHaveBeenCalledWith("dark");
  });

  it("offers the three theme choices and marks the current one", async () => {
    const user = userEvent.setup();
    render(<AccountMenu {...createProps({ theme: "dark" })} />);
    await user.click(
      screen.getByRole("button", { name: /buyer@example\.com/ }),
    );

    const group = screen.getByRole("radiogroup", { name: "外观主题" });
    expect(within(group).getAllByRole("radio")).toHaveLength(3);
    expect(within(group).getByRole("radio", { name: "深色" })).toBeChecked();
    expect(
      within(group).getByRole("radio", { name: "跟随系统" }),
    ).not.toBeChecked();
  });

  describe("the sync line", () => {
    it("says nothing at all when syncing does not apply", async () => {
      const user = userEvent.setup();
      render(<AccountMenu {...createProps()} />);
      await user.click(
        screen.getByRole("button", { name: /buyer@example\.com/ }),
      );

      expect(screen.queryByText("云端同步")).toBeNull();
      expect(screen.queryByRole("button", { name: "立即同步" })).toBeNull();
    });

    it("answers 'is my work saved' without opening another page", async () => {
      const user = userEvent.setup();
      const props = createProps({
        sync: {
          state: "synced",
          message: "已同步",
          syncedAt: "2026-09-14T04:03:00.000Z",
        },
      });
      render(<AccountMenu {...props} />);
      await user.click(
        screen.getByRole("button", { name: /buyer@example\.com/ }),
      );

      expect(screen.getByText(/已同步 · /)).toBeVisible();
      await user.click(screen.getByRole("button", { name: "立即同步" }));
      expect(props.onSyncNow).toHaveBeenCalledTimes(1);
    });

    it("marks the trigger when something needs a person, in words too", () => {
      render(
        <AccountMenu
          {...createProps({
            sync: { state: "offline", message: "连不上服务器" },
          })}
        />,
      );

      // Colour alone would be no signal at all to some people.
      expect(screen.getByLabelText("离线，改动还没上传")).toBeInTheDocument();
    });

    it("sends the first-run choice to the page that can explain it", async () => {
      const user = userEvent.setup();
      const props = createProps({
        sync: { state: "needs-choice", message: "第一次同步要你决定" },
      });
      render(<AccountMenu {...props} />);
      await user.click(
        screen.getByRole("button", { name: /buyer@example\.com/ }),
      );

      expect(screen.getByLabelText("云端同步等你选择")).toBeInTheDocument();
      // The choice itself is not duplicated here; there is no room to say
      // what is being chosen between.
      expect(screen.queryByRole("button", { name: "立即同步" })).toBeNull();
      await user.click(
        screen.getByRole("button", { name: "去团队协作页处理" }),
      );
      expect(props.onOpenTeam).toHaveBeenCalledTimes(1);
    });
  });

  describe("changing the password", () => {
    async function openForm() {
      const user = userEvent.setup();
      const props = createProps();
      render(<AccountMenu {...props} />);
      await user.click(
        screen.getByRole("button", { name: /buyer@example\.com/ }),
      );
      await user.click(screen.getByRole("button", { name: "修改密码" }));
      return { user, props };
    }

    it("refuses a mismatch, a short password, and no change at all", async () => {
      const { user } = await openForm();

      await user.type(screen.getByLabelText("当前密码"), "oldpass");
      await user.type(screen.getByLabelText("新密码"), "newpass1");
      await user.type(screen.getByLabelText("再输一次"), "newpass2");
      await user.click(screen.getByRole("button", { name: "保存" }));
      expect(screen.getByRole("alert")).toHaveTextContent(
        "两次输入的新密码不一样",
      );
      expect(changePassword).not.toHaveBeenCalled();

      await user.clear(screen.getByLabelText("新密码"));
      await user.clear(screen.getByLabelText("再输一次"));
      await user.type(screen.getByLabelText("新密码"), "123");
      await user.type(screen.getByLabelText("再输一次"), "123");
      await user.click(screen.getByRole("button", { name: "保存" }));
      expect(screen.getByRole("alert")).toHaveTextContent("至少需要 6 位");

      await user.clear(screen.getByLabelText("新密码"));
      await user.clear(screen.getByLabelText("再输一次"));
      await user.type(screen.getByLabelText("新密码"), "oldpass");
      await user.type(screen.getByLabelText("再输一次"), "oldpass");
      await user.click(screen.getByRole("button", { name: "保存" }));
      expect(screen.getByRole("alert")).toHaveTextContent("没有改动");
      expect(changePassword).not.toHaveBeenCalled();
    });

    it("sends both passwords, and says so when it worked", async () => {
      const { user } = await openForm();

      await user.type(screen.getByLabelText("当前密码"), "oldpass");
      await user.type(screen.getByLabelText("新密码"), "newpass1");
      await user.type(screen.getByLabelText("再输一次"), "newpass1");
      await user.click(screen.getByRole("button", { name: "保存" }));

      await waitFor(() =>
        expect(changePassword).toHaveBeenCalledWith("oldpass", "newpass1"),
      );
      expect(await screen.findByText(/密码已经改好了/)).toBeVisible();
      // Cleared, so the new password is not left sitting in three boxes.
      expect(screen.getByLabelText("当前密码")).toHaveValue("");
    });

    it("shows what the server said when it did not work", async () => {
      changePassword.mockResolvedValue({
        ok: false,
        error: "当前密码不对，请重新输入。",
      });
      const { user } = await openForm();

      await user.type(screen.getByLabelText("当前密码"), "wrongpass");
      await user.type(screen.getByLabelText("新密码"), "newpass1");
      await user.type(screen.getByLabelText("再输一次"), "newpass1");
      await user.click(screen.getByRole("button", { name: "保存" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "当前密码不对",
      );
    });
  });
});
