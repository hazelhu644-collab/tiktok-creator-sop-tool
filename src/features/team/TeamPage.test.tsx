import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { TeamPage } from "./TeamPage";
import type { TeamPageProps } from "./teamTypes";

function createProps(overrides: Partial<TeamPageProps> = {}): TeamPageProps {
  const base: TeamPageProps = {
    data: {
      teamName: "我的团队",
      members: [
        {
          id: "owner-1",
          name: "老板",
          email: "",
          role: "owner",
          roleLabel: "老板",
          isCurrent: true,
          permissions: [],
          assignedCount: 3,
        },
        {
          id: "member-1",
          name: "小林",
          email: "lin@example.com",
          role: "member",
          roleLabel: "员工",
          isCurrent: false,
          permissions: ["follow_up"],
          assignedCount: 7,
        },
      ],
      assignablePermissions: [
        { id: "follow_up", label: "跟进达人 / 生成话术", helper: "" },
        { id: "manage_campaigns", label: "修改产品项目设置", helper: "" },
      ],
      entitlement: { plan: "team", seats: 5, source: "account" },
      planLabel: "团队套餐",
      seats: { used: 2, limit: 5, remaining: 3, full: false },
      canManageMembers: true,
      unassignedCount: 4,
      sync: { state: "off", message: "未开启云端同步" },
      localCreatorCount: 12,
    },
    uiState: { newMemberName: "", newMemberEmail: "", error: "" },
    actions: {
      setNewMemberName: vi.fn(),
      setNewMemberEmail: vi.fn(),
      addMember: vi.fn(),
      removeMember: vi.fn(),
      togglePermission: vi.fn(),
      renameMember: vi.fn(),
      setCurrentMember: vi.fn(),
      syncNow: vi.fn(),
      uploadLocalAsStart: vi.fn(),
      adoptCloudAsStart: vi.fn(),
      exportBackup: vi.fn(),
    },
    ...overrides,
  };

  return base;
}

describe("TeamPage", () => {
  it("shows the plan, the seats, and who is at this browser", () => {
    const props = createProps();
    render(<TeamPage {...props} />);

    expect(screen.getByText(/团队套餐/)).toBeVisible();
    expect(screen.getByText(/席位 2 \/ 5/)).toBeVisible();
    expect(screen.getByText(/还可以添加 3 位成员/)).toBeVisible();
    expect(screen.getByLabelText("当前成员")).toHaveValue("owner-1");
    expect(screen.getByRole("heading", { name: "当前身份" })).toBeVisible();
    // The badge marks which row is the person sitting here.
    expect(screen.getAllByText("当前身份")).toHaveLength(2);
    expect(screen.getByText(/未指派的达人有 4 位/)).toBeVisible();
  });

  it("ticks every box for the boss and locks them", () => {
    render(<TeamPage {...createProps()} />);

    const ownerFollowUp = screen.getByLabelText("老板：跟进达人 / 生成话术");
    expect(ownerFollowUp).toBeChecked();
    expect(ownerFollowUp).toBeDisabled();

    expect(screen.getByLabelText("小林：跟进达人 / 生成话术")).toBeChecked();
    expect(screen.getByLabelText("小林：修改产品项目设置")).not.toBeChecked();
    // 管理成员 is the boss's alone, so it is not offered as a box at all.
    expect(screen.queryByLabelText("小林：管理成员与权限")).toBeNull();
  });

  it("forwards granting, renaming, removing, and switching identity", async () => {
    const user = userEvent.setup();
    const props = createProps();
    render(<TeamPage {...props} />);

    await user.click(screen.getByLabelText("小林：修改产品项目设置"));
    expect(props.actions.togglePermission).toHaveBeenCalledWith(
      "member-1",
      "manage_campaigns",
    );

    await user.type(screen.getByLabelText("成员名字：小林"), "A");
    expect(props.actions.renameMember).toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText("当前成员"), "member-1");
    expect(props.actions.setCurrentMember).toHaveBeenCalledWith("member-1");

    const employeeRow = screen
      .getByDisplayValue("小林")
      .closest("tr") as HTMLElement;
    await user.click(within(employeeRow).getByRole("button", { name: "移除" }));
    expect(props.actions.removeMember).toHaveBeenCalledWith("member-1");
  });

  it("adds a member, and shows why one could not be added", async () => {
    const user = userEvent.setup();
    const props = createProps({
      uiState: {
        newMemberName: "小周",
        newMemberEmail: "",
        error: "已经有同名成员了，换个名字吧。",
      },
    });
    render(<TeamPage {...props} />);

    await user.click(screen.getByRole("button", { name: "添加成员" }));
    expect(props.actions.addMember).toHaveBeenCalledTimes(1);
    expect(screen.getByText("已经有同名成员了，换个名字吧。")).toBeVisible();
  });

  it("sells the upgrade instead of the form on the personal plan", () => {
    const props = createProps();
    render(
      <TeamPage
        {...createProps({
          data: {
            ...props.data,
            members: [props.data.members[0]],
            entitlement: { plan: "personal", seats: 1, source: "default" },
            planLabel: "个人套餐",
            seats: { used: 1, limit: 1, remaining: 0, full: true },
          },
        })}
      />,
    );

    expect(screen.getByText(/个人套餐只有你自己一个席位/)).toBeVisible();
    expect(screen.getByRole("button", { name: "添加成员" })).toBeDisabled();
  });

  describe("the sync panel", () => {
    it("says when syncing is not running, and offers nothing to press", () => {
      render(<TeamPage {...createProps()} />);

      expect(screen.getByText("未开启云端同步")).toBeVisible();
      expect(screen.queryByRole("button", { name: "立即同步" })).toBeNull();
    });

    it("shows the time of the last sync and can be run by hand", async () => {
      const user = userEvent.setup();
      const props = createProps();
      props.data.sync = {
        state: "synced",
        message: "已同步",
        syncedAt: "2026-09-14T04:03:00.000Z",
      };
      render(<TeamPage {...props} />);

      expect(screen.getByText(/已同步 · /)).toBeVisible();
      await user.click(screen.getByRole("button", { name: "立即同步" }));
      expect(props.actions.syncNow).toHaveBeenCalledTimes(1);
    });

    it("asks rather than guesses on the first sync, and offers a backup first", async () => {
      const user = userEvent.setup();
      const props = createProps({
        data: {
          ...createProps().data,
          sync: {
            state: "needs-choice",
            message: "这台电脑有 12 条达人，团队云端有 30 条。",
          },
        },
      });
      render(<TeamPage {...props} />);

      expect(screen.getByText(/必须你来定/)).toBeVisible();
      // Running a sync is not on offer while the question is open.
      expect(screen.queryByRole("button", { name: "立即同步" })).toBeNull();

      await user.click(screen.getByRole("button", { name: "先导出 CSV 备份" }));
      expect(props.actions.exportBackup).toHaveBeenCalledTimes(1);

      await user.click(
        screen.getByRole("button", { name: "用本机数据作为团队起点" }),
      );
      expect(props.actions.uploadLocalAsStart).toHaveBeenCalledTimes(1);

      await user.click(
        screen.getByRole("button", { name: "用团队云端数据替换本机" }),
      );
      expect(props.actions.adoptCloudAsStart).toHaveBeenCalledTimes(1);
    });

    it("promises nothing was lost when the network is down", () => {
      const props = createProps();
      render(
        <TeamPage
          {...createProps({
            data: {
              ...props.data,
              sync: { state: "offline", message: "连不上服务器" },
            },
          })}
        />,
      );

      expect(screen.getByText(/网络恢复后会自动补传/)).toBeVisible();
    });

    it("says out loud when two people changed the same record", () => {
      const props = createProps();
      render(
        <TeamPage
          {...createProps({
            data: {
              ...props.data,
              sync: {
                state: "synced",
                message: "已同步",
                syncedAt: "2026-09-14T04:03:00.000Z",
                conflicts: 2,
              },
            },
          })}
        />,
      );

      expect(screen.getByText(/有 2 条记录同时被两个人改过/)).toBeVisible();
    });
  });

  it("hides every control from a member who may not manage the team", () => {
    const props = createProps();
    render(
      <TeamPage
        {...createProps({
          data: { ...props.data, canManageMembers: false },
        })}
      />,
    );

    expect(screen.queryByRole("button", { name: "添加成员" })).toBeNull();
    expect(screen.getByLabelText("小林：修改产品项目设置")).toBeDisabled();
    expect(screen.getByRole("button", { name: "移除" })).toBeDisabled();
  });
});
