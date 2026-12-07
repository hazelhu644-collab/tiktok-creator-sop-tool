import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";
import { CREATOR_ROWS_STORAGE_KEY, creatorRowsToCsv } from "./creatorData";
import {
  activeMembers,
  addMember,
  createDefaultTeam,
  saveTeam,
  toggleMemberPermission,
  type Team,
} from "./team";
import { CAMPAIGNS_STORAGE_KEY } from "./campaignData";
import type { CreatorRow } from "./types";

function creatorRow(overrides: Partial<CreatorRow> = {}): CreatorRow {
  return {
    id: "creator-1",
    username: "fluffy_creator",
    profileLink: "@fluffy_creator",
    contactMethod: "TikTok DM",
    product: "智能宠物饮水机",
    currentStatus: "Delivered",
    sampleShippingStatus: "Delivered",
    sampleDeliveredDate: "2026-06-02",
    videoProgress: "0 of 2",
    firstVideoPostedDate: "",
    lastContactDate: "2026-06-01",
    lastFollowUpCount: 0,
    notes: "",
    trackingStatus: "",
    lastMessageScenario: "",
    lastMessageChannel: "",
    lastMessageSentAt: "",
    nextFollowUpDate: "",
    lastCreatorResponse: "",
    followUpHistory: [],
    ...overrides,
  };
}

function seedCreators(rows: CreatorRow[]) {
  window.localStorage.setItem(CREATOR_ROWS_STORAGE_KEY, JSON.stringify(rows));
}

/**
 * Campaigns auto-created from imported creator rows have no platform — the
 * import cannot know one, and guessing is exactly what this app stopped doing.
 * A test that needs a platform's channels has to say which platform, the same
 * way a real user picks one in campaign settings.
 */
function seedTikTokCampaignFor(product: string) {
  window.localStorage.setItem(
    "tiktok-creator-sop-tool.platformBackfill.v1",
    new Date().toISOString(),
  );
  window.localStorage.setItem(
    "tiktok-creator-sop-tool.campaigns.v1",
    JSON.stringify([{ productName: product, platform: "tiktok" }]),
  );
}

async function goTo(
  user: ReturnType<typeof userEvent.setup>,
  moduleName: RegExp,
) {
  const nav = screen.getByRole("navigation", { name: "主导航" });
  await user.click(within(nav).getByRole("button", { name: moduleName }));
}

afterEach(() => {
  window.localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("operations workbench navigation and dashboard", () => {
  it("renders the fixed module navigation and opens each redesigned page", async () => {
    const user = userEvent.setup();
    render(<App />);

    // The chrome deliberately names no platform: this tool already covers
    // TikTok and is meant to grow to Instagram and Facebook, so the brand
    // above the nav must not read as TikTok-only.
    expect(screen.getByText("Hazel 达人营销")).toBeInTheDocument();
    expect(
      screen.queryByText(/TikTok Shop Creator SOP/),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "今日工作台" }),
    ).toBeInTheDocument();

    await goTo(user, /达人数据库/);
    expect(
      screen.getByRole("heading", { name: "达人数据库" }),
    ).toBeInTheDocument();
    expect(screen.getByText("数据导入 / 导出")).toBeInTheDocument();

    await goTo(user, /沟通话术模板/);
    expect(
      screen.getByRole("heading", { name: "沟通话术模板" }),
    ).toBeInTheDocument();

    await goTo(user, /样品追踪/);
    expect(
      screen.getByRole("heading", { name: "样品追踪" }),
    ).toBeInTheDocument();

    await goTo(user, /达人跟进中心/);
    expect(
      screen.getByRole("heading", { name: "达人跟进中心" }),
    ).toBeInTheDocument();

    await goTo(user, /内容审核/);
    expect(
      screen.getByRole("heading", { name: "内容审核" }),
    ).toBeInTheDocument();

    await goTo(user, /投流素材库/);
    expect(
      screen.getByRole("heading", { name: "投流素材库" }),
    ).toBeInTheDocument();

    await goTo(user, /设置/);
    expect(screen.getByRole("heading", { name: "设置" })).toBeInTheDocument();
  });

  it("keeps Chinese sidebar order with Follow-up Center above Creator Database and Templates", () => {
    render(<App />);
    const navText =
      screen.getByRole("navigation", { name: "主导航" }).textContent ?? "";
    expect(navText.indexOf("达人跟进中心")).toBeGreaterThan(
      navText.indexOf("今日工作台"),
    );
    expect(navText.indexOf("达人跟进中心")).toBeLessThan(
      navText.indexOf("达人数据库"),
    );
    expect(navText.indexOf("达人数据库")).toBeLessThan(
      navText.indexOf("沟通话术模板"),
    );
    const database = screen.getByRole("group", { name: "数据库" });
    expect(within(database).getAllByRole("button")).toEqual([
      within(database).getByRole("button", { name: /达人数据库/ }),
    ]);
  });

  it("shows the eight Dashboard metric cards and a priority todo list", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "invite",
        username: "invite_creator",
        currentStatus: "To Contact",
        sampleShippingStatus: "",
        sampleDeliveredDate: "",
        videoProgress: "0 of 2",
      }),
      creatorRow({
        id: "follow",
        username: "follow_creator",
        currentStatus: "Delivered",
        sampleShippingStatus: "Delivered",
        sampleDeliveredDate: "2026-05-20",
        videoProgress: "0 of 2",
      }),
      creatorRow({
        id: "request",
        username: "request_creator",
        currentStatus: "Sample Requested",
        sampleShippingStatus: "Not Shipped",
        sampleDeliveredDate: "",
      }),
      creatorRow({
        id: "approved",
        username: "approved_creator",
        currentStatus: "Sample Approved",
        sampleShippingStatus: "Not Shipped",
        sampleDeliveredDate: "",
      }),
      creatorRow({
        id: "shipped",
        username: "shipped_creator",
        currentStatus: "Sample Shipped",
        sampleShippingStatus: "In Transit",
        sampleDeliveredDate: "",
      }),
      creatorRow({
        id: "posted",
        username: "posted_creator",
        currentStatus: "Posted",
        sampleShippingStatus: "Delivered",
        videoProgress: "1/2",
        firstVideoPostedDate: "2026-06-01",
      }),
      creatorRow({
        id: "revision",
        username: "revision_creator",
        currentStatus: "Need Revision",
        sampleShippingStatus: "Delivered",
        videoProgress: "1/2",
      }),
      creatorRow({
        id: "ads",
        username: "ads_creator",
        currentStatus: "Ready for Ads",
        sampleShippingStatus: "Delivered",
        videoProgress: "2 of 2",
      }),
    ]);

    render(<App />);

    const expectedCardOrder = [
      "今日待跟进达人数量",
      "今日已处理达人人数",
      "已签收待发视频数量",
      "已发布视频数量",
      "本周发布数量",
      "合作完成数量",
      "合作失败数量",
      "样品运输中数量",
    ];
    expectedCardOrder.forEach((label) =>
      expect(
        screen.getByRole("button", { name: new RegExp(`^${label}[^周]*$`) }),
      ).toBeInTheDocument(),
    );
    [
      "今日待邀约达人数量",
      "待寄样达人数量",
      "已寄样待签收数量",
      "待验收视频数量",
      "可投流素材数量",
    ].forEach((label) =>
      expect(
        screen.queryByRole("button", { name: `^${label}[^周]*$` }),
      ).not.toBeInTheDocument(),
    );
    const cardLabels = screen
      .getAllByRole("button")
      .map((button) => button.textContent ?? "")
      .filter((text) =>
        expectedCardOrder.some((label) => text.includes(label)),
      );
    expect(
      cardLabels.map((text) =>
        expectedCardOrder.find((label) => text.includes(label)),
      ),
    ).toEqual(expectedCardOrder);

    expect(screen.queryByTestId("creator-queue")).not.toBeInTheDocument();
    await goTo(user, /达人跟进中心/);
    expect(
      screen.getByRole("heading", { name: "今日待处理达人队列" }),
    ).toBeInTheDocument();
    expect(screen.getByText("follow_creator")).toBeInTheDocument();
    expect(screen.getByTestId("creator-queue")).toHaveClass("compact-queue");
    expect(screen.getByTestId("current-creator-panel")).toBeInTheDocument();
  });

  it("shows and filters Highest work with approved reasons, actions, and ordering", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-05T12:00:00Z"));
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "reply",
        username: "reply_creator",
        trackingStatus: "Reply Pending",
        lastCreatorResponse: "Friday works.",
        sampleShippingStatus: "",
        sampleDeliveredDate: "",
      }),
      creatorRow({
        id: "aged-two",
        username: "aged_two_creator",
        sampleDeliveredDate: "2026-06-03",
        videoProgress: "0 of 2",
      }),
      creatorRow({
        id: "aged-four",
        username: "aged_four_creator",
        sampleDeliveredDate: "2026-06-01",
        videoProgress: "0 of 2",
      }),
      creatorRow({
        id: "missing-date",
        username: "missing_date_creator",
        sampleDeliveredDate: "",
        videoProgress: "0 of 2",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);

    expect(screen.getByText(/最高优先级 3/)).toBeInTheDocument();
    const queueText = screen.getByTestId("creator-queue").textContent ?? "";
    expect(queueText.indexOf("reply_creator")).toBeLessThan(
      queueText.indexOf("aged_four_creator"),
    );
    expect(queueText.indexOf("aged_four_creator")).toBeLessThan(
      queueText.indexOf("aged_two_creator"),
    );
    expect(screen.getByTestId("creator-queue")).toHaveTextContent("最高");

    await user.selectOptions(screen.getByLabelText("紧急程度"), "Highest");
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "reply_creator",
    );
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "aged_four_creator",
    );
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "aged_two_creator",
    );
    expect(screen.getByTestId("creator-queue")).not.toHaveTextContent(
      "missing_date_creator",
    );

    await user.selectOptions(screen.getByLabelText("选择达人"), "aged-two");
    expect(
      screen.getByText("产品已送达 2 天，视频进度仍为 0/2。"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("发送拍摄跟进，提醒达人按照达人拍摄要求完成 2 条视频。"),
    ).toBeInTheDocument();
  });

  it("keeps delivered work without a delivery date High and asks for the date", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-05T12:00:00Z"));
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "missing-date",
        username: "missing_date_creator",
        sampleDeliveredDate: "",
        videoProgress: "0 of 9",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);

    expect(screen.getByTestId("creator-queue")).toHaveTextContent("高");
    expect(screen.getByText("已送达，但缺少到货日期。")).toBeInTheDocument();
    expect(
      screen.getByText("补充到货日期并确认拍摄计划。"),
    ).toBeInTheDocument();
  });

  it("counts actual over-delivered posted video numerators in dashboard and product overview", async () => {
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "over-delivery",
          productName: "Over Delivery Product",
          sellingPoints: "",
          requirements: ["每位达人 1 条视频"],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "每位达人 1 条视频",
          videoLength: "",
          tagRequirement: "必须挂 TikTok Shop 产品链接",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );
    seedCreators([
      creatorRow({
        id: "zero",
        username: "zero_creator",
        product: "Over Delivery Product",
        campaignId: "over-delivery",
        videoProgress: "0/1",
      }),
      creatorRow({
        id: "one",
        username: "one_creator",
        product: "Over Delivery Product",
        campaignId: "over-delivery",
        videoProgress: "1/1",
      }),
      creatorRow({
        id: "two",
        username: "two_creator",
        product: "Over Delivery Product",
        campaignId: "over-delivery",
        videoProgress: "2/1",
      }),
      creatorRow({
        id: "partial",
        username: "partial_creator",
        product: "Over Delivery Product",
        campaignId: "over-delivery",
        videoProgress: "1/2",
      }),
      creatorRow({
        id: "three",
        username: "three_creator",
        product: "Over Delivery Product",
        campaignId: "over-delivery",
        videoProgress: "3/2",
      }),
    ]);

    render(<App />);

    expect(
      screen.getByRole("button", { name: /已发布视频数量7/ }),
    ).toBeInTheDocument();
    const campaignCards = screen.getAllByRole("button", {
      name: /Over Delivery Product5 位达人/,
    });
    expect(
      campaignCards.some((card) => card.textContent?.includes("已发布视频 7")),
    ).toBe(true);
  });

  it("keeps historical cumulative published videos aligned between Dashboard, Campaign, and drill-down", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "history-campaign",
          productName: "History Product",
          sellingPoints: "",
          requirements: ["每位达人 2 条视频"],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "每位达人 2 条视频",
          videoLength: "",
          tagRequirement: "必须挂 TikTok Shop 产品链接",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );
    seedCreators([
      creatorRow({
        id: "history-active",
        username: "history_active_creator",
        product: "History Product",
        campaignId: "history-campaign",
        videoProgress: "1/2",
        currentStatus: "Posted",
      }),
      creatorRow({
        id: "history-completed",
        username: "history_completed_creator",
        product: "History Product",
        campaignId: "history-campaign",
        videoProgress: "2/2",
        currentStatus: "Completed",
        trackingStatus: "合作完成",
        archivedAt: "2026-06-10",
        archiveReason: "Completed",
      }),
      creatorRow({
        id: "history-failed",
        username: "history_failed_creator",
        product: "History Product",
        campaignId: "history-campaign",
        videoProgress: "0/2",
        currentStatus: "Lost",
        trackingStatus: "合作失败",
        archivedAt: "2026-06-10",
        archiveReason: "Failed",
      }),
    ]);

    render(<App />);

    expect(
      screen.getByRole("button", { name: /已发布视频数量3/ }),
    ).toBeInTheDocument();
    const campaignCard = screen.getByRole("button", {
      name: /History Product3 位达人/,
    });
    expect(campaignCard).toHaveTextContent("已发布视频 3");

    await user.click(screen.getByRole("button", { name: /已发布视频数量3/ }));
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "history_active_creator",
    );
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "history_completed_creator",
    );
    expect(screen.getByTestId("creator-queue")).not.toHaveTextContent(
      "history_failed_creator",
    );
    await user.click(screen.getByRole("button", { name: "生成话术" }));
    const historicalPanel = await screen.findByTestId("reply-handling-panel");
    [
      "标记为已发送",
      "标记达人已回复",
      "标记未回复",
      "发布 1 条视频",
      "手动更新视频进度",
      "合作完成",
      "合作失败",
      "今日暂不跟进",
    ].forEach((name) =>
      expect(
        within(historicalPanel).getByRole("button", { name }),
      ).toBeDisabled(),
    );

    await goTo(user, /今日工作台/);
    await user.click(screen.getByRole("button", { name: /合作完成数量1/ }));
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "history_completed_creator",
    );

    await goTo(user, /今日工作台/);
    await user.click(screen.getByRole("button", { name: /合作失败数量1/ }));
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "history_failed_creator",
    );
  });

  it.each([
    ["2/1", "two_of_one"],
    ["3/2", "three_of_two"],
  ])(
    "treats %s as completed and removes it from active follow-up",
    async (videoProgress, username) => {
      seedCreators([
        creatorRow({
          id: username,
          username,
          product: "Completion Product",
          videoProgress,
          currentStatus: "",
          trackingStatus: "",
        }),
      ]);

      render(<App />);

      expect(
        screen.queryByTestId("creator-queue")?.textContent ?? "",
      ).not.toContain(username);
      expect(
        screen.getByRole("button", { name: /合作完成数量1/ }),
      ).toBeInTheDocument();
    },
  );

  it("opens the follow-up page with the pending or processed queue from the overview", async () => {
    vi.setSystemTime(new Date("2026-06-11T10:00:00Z"));
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "pending",
        username: "pending_creator",
        sampleDeliveredDate: "2026-06-01",
      }),
      creatorRow({
        id: "handled",
        username: "handled_creator",
        sampleDeliveredDate: "2026-06-01",
        trackingStatus: "已发送待回复",
        lastHandledDate: "2026-06-11",
        followUpHistory: [
          { date: "2026-06-11", action: "Message Sent", channel: "TikTok DM" },
        ],
      }),
    ]);

    render(<App />);
    await user.click(
      screen.getByRole("button", { name: /今日待跟进达人数量/ }),
    );
    expect(
      screen.getByRole("heading", { name: "达人跟进中心" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "今日待处理达人队列" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "pending_creator",
    );
    expect(screen.getByTestId("creator-queue")).not.toHaveTextContent(
      "handled_creator",
    );

    expect(
      screen.queryByRole("region", { name: "今日概览" }),
    ).not.toBeInTheDocument();

    await goTo(user, /今日工作台/);
    await user.click(
      screen.getByRole("button", { name: /今日已处理达人人数/ }),
    );
    expect(
      screen.getByRole("heading", { name: "达人跟进中心" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("显示今日已处理")).toBeChecked();
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "handled_creator",
    );
    expect(screen.getByTestId("creator-queue")).toHaveTextContent("今日已处理");
  });

  it("uses one editable 联系渠道 selector for selected creator workflow and stores it in sent history", async () => {
    vi.setSystemTime(new Date("2026-06-11T10:00:00Z"));
    const user = userEvent.setup();
    seedTikTokCampaignFor("智能宠物饮水机");
    seedCreators([
      creatorRow({
        id: "channel",
        username: "channel_creator",
        sampleDeliveredDate: "2026-06-01",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    const editableChannelSelectors = screen.getAllByLabelText("联系渠道");
    expect(editableChannelSelectors).toHaveLength(1);
    await user.selectOptions(
      editableChannelSelectors[0],
      "TikTok Shop Affiliate Message",
    );
    expect(
      screen.getByText("当前联系渠道：TikTok Shop Affiliate Message"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/渠道：TikTok Shop Affiliate Message/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "标记为已发送" }));
    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(saved[0].lastMessageChannel).toBe("TikTok Shop Affiliate Message");
      expect(saved[0].followUpHistory?.[0]).toMatchObject({
        action: "Message Sent",
        channel: "TikTok Shop Affiliate Message",
      });
    });
  });

  it("uses product-first workflow to filter overview, queue, and current creator panel while preserving 全部产品", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "fountain",
        username: "fountain_creator",
        product: "Pet Fountain",
        currentStatus: "Delivered",
        sampleShippingStatus: "Delivered",
        sampleDeliveredDate: "2026-05-20",
      }),
      creatorRow({
        id: "comb",
        username: "comb_creator",
        product: "Pet Comb",
        currentStatus: "Delivered",
        sampleShippingStatus: "Delivered",
        sampleDeliveredDate: "2026-05-20",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);

    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "fountain_creator",
    );
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "comb_creator",
    );

    await goTo(user, /今日工作台/);
    await user.click(
      screen.getByRole("button", { name: /Pet Fountain1 位达人/ }),
    );
    expect(
      screen.getByRole("heading", { name: "达人跟进中心" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("当前产品项目")).toHaveDisplayValue(
      "Pet Fountain",
    );
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "fountain_creator",
    );
    expect(screen.getByTestId("creator-queue")).not.toHaveTextContent(
      "comb_creator",
    );
    expect(screen.getByTestId("current-creator-panel")).toHaveTextContent(
      "Pet Fountain",
    );

    await user.selectOptions(
      screen.getAllByLabelText("当前产品项目")[0],
      "ALL",
    );
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "comb_creator",
    );
  });

  it("selecting a creator collapses the compact queue and processing next creator advances within the filter", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "first",
        username: "first_creator",
        product: "Pet Fountain",
        currentStatus: "Delivered",
        sampleShippingStatus: "Delivered",
        sampleDeliveredDate: "2026-05-20",
      }),
      creatorRow({
        id: "second",
        username: "second_creator",
        product: "Pet Fountain",
        currentStatus: "Delivered",
        sampleShippingStatus: "Delivered",
        sampleDeliveredDate: "2026-05-21",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await user.selectOptions(screen.getByLabelText("选择达人"), "first");

    expect(screen.queryByTestId("creator-queue")).not.toBeInTheDocument();
    expect(screen.getByText("达人队列已收起。")).toBeInTheDocument();
    expect(screen.getByTestId("current-creator-panel")).toHaveTextContent(
      "first_creator",
    );

    await user.click(screen.getByRole("button", { name: "生成话术" }));
    await user.click(screen.getByRole("button", { name: "标记为已发送" }));
    const nextButtons = screen.getAllByRole("button", {
      name: "处理下一个达人",
    });
    await user.click(nextButtons[nextButtons.length - 1]);

    expect(screen.getByTestId("current-creator-panel")).toHaveTextContent(
      "second_creator",
    );
  });

  it("opens the follow-up center with the matching queue when an overview card is clicked", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "invite",
        username: "invite_creator",
        currentStatus: "To Contact",
        sampleShippingStatus: "",
        sampleDeliveredDate: "",
      }),
      creatorRow({
        id: "delivered",
        username: "delivered_creator",
        currentStatus: "Delivered",
        sampleShippingStatus: "Delivered",
      }),
    ]);

    render(<App />);
    await user.click(
      screen.getByRole("button", { name: /已签收待发视频数量/ }),
    );

    expect(
      screen.getByRole("heading", { name: "达人跟进中心" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "达人数据库" }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "delivered_creator",
    );
    expect(screen.getByTestId("creator-queue")).not.toHaveTextContent(
      "invite_creator",
    );
    expect(screen.getByTestId("current-creator-panel")).toHaveTextContent(
      "delivered_creator",
    );
  });

  it("shows an actionable empty state when there are no todo items", async () => {
    const user = userEvent.setup();
    render(<App />);
    await goTo(user, /达人跟进中心/);

    expect(screen.getByText("暂无待处理达人。")).toBeInTheDocument();
    expect(
      screen.getByText("请导入达人数据，或切换到「全部产品」查看完整队列。"),
    ).toBeInTheDocument();
  });
});

describe("creator database redesigned table", () => {
  it("uses the requested 1.0-style dense Chinese column order", async () => {
    seedCreators([creatorRow({ id: "columns", username: "columns_creator" })]);
    render(<App />);
    const user = userEvent.setup();
    await goTo(user, /达人数据库/);

    const headers = within(screen.getByRole("table"))
      .getAllByRole("columnheader")
      .map((header) => header.textContent ?? "");
    expect(headers.slice(1, 20)).toEqual([
      "达人账号",
      "主页链接",
      "联系渠道",
      "达人来源",
      "店铺 / 品牌",
      "产品",
      "合作状态",
      "订单号",
      "样品到货日期",
      "视频进度",
      "首条视频发布日期",
      "最近联系日期",
      "跟进次数",
      "跟进状态",
      "最近沟通动作",
      "最近沟通渠道",
      "下次跟进日期",
      "达人回复",
      "达人备注",
    ]);
    expect(screen.getByRole("table")).toHaveClass("spreadsheet-table");
    expect(headers).not.toContain("样品物流状态");
    expect(screen.queryByLabelText("样品物流状态")).not.toBeInTheDocument();
    expect(screen.getByText("样品到货日期")).toBeInTheDocument();
  });

  it("hides legacy sample logistics data in the database table without crashing", async () => {
    seedCreators([
      creatorRow({
        id: "legacy",
        username: "legacy_creator",
        currentStatus: "Sample Shipped",
        sampleShippingStatus: "Not Shipped",
        sampleDeliveredDate: "2026-06-10",
      }),
    ]);
    render(<App />);
    const user = userEvent.setup();
    await goTo(user, /达人数据库/);

    expect(screen.getByDisplayValue("legacy_creator")).toBeInTheDocument();
    expect(screen.queryByText("样品物流状态")).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("Not Shipped")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("2026-06-10")).toBeInTheDocument();
  });

  it("supports search, status filtering, and editable table fields", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "alpha",
        username: "alpha_creator",
        product: "Water Fountain",
        currentStatus: "To Contact",
        sampleShippingStatus: "",
        sampleDeliveredDate: "",
      }),
      creatorRow({
        id: "beta",
        username: "beta_creator",
        product: "Pet Comb",
        currentStatus: "Ready for Ads",
        sampleShippingStatus: "Delivered",
        videoProgress: "2 of 2",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人数据库/);

    await user.type(screen.getByLabelText("搜索"), "alpha");
    expect(screen.getByDisplayValue("alpha_creator")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("beta_creator")).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText("搜索"));
    await user.selectOptions(
      screen.getAllByLabelText("合作状态")[0],
      "Ready for Ads",
    );
    expect(screen.getByDisplayValue("beta_creator")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("alpha_creator")).not.toBeInTheDocument();

    // Product is a picker over the store's own campaigns, so a creator can
    // only be moved to a product that actually has filming requirements.
    const productPicker = screen.getAllByLabelText("产品名称")[0];
    expect(productPicker.tagName).toBe("SELECT");
    await user.selectOptions(productPicker, "Water Fountain");
    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(saved.find((row) => row.id === "beta")?.product).toBe(
        "Water Fountain",
      );
    });
  });

  it("bulk-selects creators, copies outreach scripts, and bulk-updates status", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    seedCreators([
      creatorRow({
        id: "alpha",
        username: "alpha_creator",
        currentStatus: "To Contact",
        sampleShippingStatus: "",
        sampleDeliveredDate: "",
      }),
      creatorRow({
        id: "beta",
        username: "beta_creator",
        currentStatus: "To Contact",
        sampleShippingStatus: "",
        sampleDeliveredDate: "",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人数据库/);

    expect(
      screen.getByRole("button", { name: "批量复制邀约话术" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "批量更新状态" }),
    ).toBeInTheDocument();
    expect(
      within(
        screen
          .getByText("已选择：0")
          .closest(".sticky-action-bar") as HTMLElement,
      ).getByRole("combobox"),
    ).toBeInTheDocument();

    await user.click(screen.getByLabelText("选择 alpha_creator"));
    await user.click(screen.getByLabelText("选择 beta_creator"));
    expect(screen.getByText("已选择：2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "批量复制邀约话术" }));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("@alpha_creator"),
    );
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("@beta_creator"),
    );

    await user.selectOptions(
      within(
        screen
          .getByText("已选择：2")
          .closest(".sticky-action-bar") as HTMLElement,
      ).getByRole("combobox"),
      "Sample Approved",
    );
    await user.click(screen.getByRole("button", { name: "批量更新状态" }));

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(saved.map((row) => row.currentStatus)).toEqual([
        "Sample Approved",
        "Sample Approved",
      ]);
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "已更新 2 位达人状态为 样品已通过。",
    );
  });

  it("adds and archives creators from the redesigned database page", async () => {
    vi.setSystemTime(new Date("2026-06-11T10:00:00Z"));
    const user = userEvent.setup();
    seedCreators([creatorRow({ id: "alpha", username: "alpha_creator" })]);
    vi.spyOn(window, "prompt")
      .mockReturnValueOnce("")
      .mockReturnValueOnce("智能宠物饮水机");

    render(<App />);
    await goTo(user, /达人数据库/);
    await user.click(screen.getByRole("button", { name: "新增达人" }));

    expect(screen.getAllByLabelText("达人账号")).toHaveLength(2);

    const alphaRow = screen.getByDisplayValue("alpha_creator").closest("tr");
    expect(alphaRow).not.toBeNull();
    await user.click(
      within(alphaRow as HTMLElement).getByRole("button", { name: "归档达人" }),
    );
    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(saved).toHaveLength(2);
      expect(saved.find((row) => row.id === "alpha")).toMatchObject({
        archivedAt: "2026-06-11",
        archiveReason: "Manual",
        nextFollowUpDate: "",
      });
      const history =
        saved.find((row) => row.id === "alpha")?.followUpHistory ?? [];
      expect(history[history.length - 1]).toMatchObject({
        date: "2026-06-11",
        action: "Archived",
        note: "从达人数据库手动归档。",
      });
    });
    expect(screen.queryByDisplayValue("alpha_creator")).not.toBeInTheDocument();

    const archiveToggles = screen.getAllByLabelText("显示已归档合作");
    await user.click(archiveToggles[archiveToggles.length - 1]);
    const archivedAlphaRow = screen
      .getByDisplayValue("alpha_creator")
      .closest("tr");
    expect(archivedAlphaRow).not.toBeNull();
    await user.click(
      within(archivedAlphaRow as HTMLElement).getByRole("button", {
        name: "恢复达人",
      }),
    );
    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      const restored = saved.find((row) => row.id === "alpha");
      expect(restored?.archivedAt).toBeUndefined();
      expect(restored?.archiveReason).toBeUndefined();
      const history = restored?.followUpHistory ?? [];
      expect(history[history.length - 1]).toMatchObject({
        date: "2026-06-11",
        action: "Restored",
        note: "从达人数据库恢复到 active workflow。",
      });
    });
  });

  it("shows duplicate options when manually adding an existing creator", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "alpha",
        username: "alpha_creator",
        product: "Pet Brush",
      }),
      creatorRow({
        id: "gamma",
        username: "gamma_creator",
        product: "Cat Teaser Wand",
      }),
    ]);
    // Only the handle is asked for now; the product comes from the campaign
    // picked at the top of the page, so it always names a real campaign.
    const prompt = vi.spyOn(window, "prompt");
    prompt.mockReturnValueOnce("alpha_creator");

    render(<App />);
    await goTo(user, /达人数据库/);
    await user.selectOptions(
      screen.getAllByLabelText("当前产品项目")[0],
      "Pet Brush",
    );
    await user.click(screen.getByRole("button", { name: "新增达人" }));

    expect(screen.getByText("该达人已存在。你可以选择：")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "继续新增为不同样品" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "复制已有达人基础信息" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "取消新增" }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "复制已有达人基础信息" }),
    );

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(saved).toHaveLength(3);
      expect(
        saved.filter((row) => row.username === "alpha_creator"),
      ).toHaveLength(2);
    });

    // The second sample is then pointed at another product from the picker,
    // which only offers campaigns that exist.
    const newRowPicker = screen.getAllByLabelText("产品名称")[0];
    await user.selectOptions(newRowPicker, "Cat Teaser Wand");
    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(saved.map((row) => row.product)).toContain("Cat Teaser Wand");
    });
  });

  it("keeps multi-sample creator rows separate in the workbench and current panel", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "brush",
        username: "multi_creator",
        product: "Pet Brush",
        sampleShippingStatus: "In Transit",
        currentStatus: "Sample Shipped",
        sampleDeliveredDate: "2026-06-08",
      }),
      creatorRow({
        id: "wand",
        username: "multi_creator",
        product: "Cat Teaser Wand",
        sampleShippingStatus: "Delivered",
        currentStatus: "Delivered",
        sampleDeliveredDate: "2026-06-01",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);

    expect(
      screen.getAllByText(/Pet Brush|Cat Teaser Wand/).length,
    ).toBeGreaterThan(0);

    expect(screen.getAllByText("同达人多样品").length).toBeGreaterThan(0);
    expect(screen.getByText(/该达人还有 1 个其他样品合作/)).toBeInTheDocument();
  });

  it("keeps completed and failed rows in the database ledger while hiding them from the daily queue", async () => {
    vi.setSystemTime(new Date("2026-06-11T10:00:00Z"));
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "complete-me",
        username: "complete_creator",
        product: "Pet Fountain",
        sampleDeliveredDate: "2026-06-01",
      }),
      creatorRow({
        id: "fail-me",
        username: "fail_creator",
        product: "Pet Fountain",
        sampleDeliveredDate: "2026-06-01",
      }),
      creatorRow({
        id: "active",
        username: "active_creator",
        product: "Pet Fountain",
        sampleDeliveredDate: "2026-06-01",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await user.selectOptions(screen.getByLabelText("选择达人"), "complete-me");
    await user.click(screen.getAllByRole("button", { name: "合作完成" })[0]);
    await user.selectOptions(screen.getByLabelText("选择达人"), "fail-me");
    await user.click(screen.getAllByRole("button", { name: "合作失败" })[0]);

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(saved).toHaveLength(3);
      expect(saved.find((row) => row.id === "complete-me")).toMatchObject({
        currentStatus: "Completed",
        trackingStatus: "合作完成",
        archivedAt: "2026-06-11",
      });
      expect(saved.find((row) => row.id === "fail-me")).toMatchObject({
        currentStatus: "Lost",
        trackingStatus: "合作失败",
        archivedAt: "2026-06-11",
      });
    });

    const expandQueueButton = screen.queryByRole("button", {
      name: "展开达人队列",
    });
    if (expandQueueButton) await user.click(expandQueueButton);
    expect(screen.getByTestId("creator-queue")).not.toHaveTextContent(
      "complete_creator",
    );
    expect(screen.getByTestId("creator-queue")).not.toHaveTextContent(
      "fail_creator",
    );

    await goTo(user, /达人数据库/);
    await user.selectOptions(
      screen.getAllByLabelText("当前产品项目")[0],
      "Pet Fountain",
    );
    expect(screen.getByText("当前产品总记录：3")).toBeInTheDocument();
    expect(screen.getByText("当前显示：1")).toBeInTheDocument();
    expect(screen.getByText("已归档合作：2")).toBeInTheDocument();
    expect(
      screen.queryByDisplayValue("complete_creator"),
    ).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("搜索"), "complete_creator");
    expect(
      screen.getByText("该达人存在于已归档合作中，可开启显示已归档合作查看。"),
    ).toBeInTheDocument();
    await user.click(
      screen.getAllByLabelText("显示已归档合作")[
        screen.getAllByLabelText("显示已归档合作").length - 1
      ],
    );
    expect(
      screen.getAllByDisplayValue("complete_creator").length,
    ).toBeGreaterThan(1);
  });

  it("reconciles product card totals with database total and keeps selected count separate", async () => {
    const user = userEvent.setup();
    seedCreators([
      ...Array.from({ length: 20 }, (_, index) =>
        creatorRow({
          id: `active-${index}`,
          username: `active_${index}`,
          product: "Count Product",
        }),
      ),
      ...Array.from({ length: 11 }, (_, index) =>
        creatorRow({
          id: `archived-${index}`,
          username: `archived_${index}`,
          product: "Count Product",
          currentStatus: "Completed",
          trackingStatus: "合作完成",
          archivedAt: "2026-06-01",
        }),
      ),
    ]);

    render(<App />);
    expect(
      screen.getByRole("button", { name: /Count Product31 位达人/ }),
    ).toBeInTheDocument();
    await user.selectOptions(
      screen.getAllByLabelText("当前产品项目")[0],
      "Count Product",
    );
    await goTo(user, /达人数据库/);
    expect(screen.getByText("当前产品总记录：31")).toBeInTheDocument();
    expect(screen.getByText("当前显示：20")).toBeInTheDocument();
    expect(screen.getByText("已归档合作：11")).toBeInTheDocument();
    expect(screen.getByText("已选择：0")).toBeInTheDocument();
    expect(screen.queryByText(/已选择 20 位达人/)).not.toBeInTheDocument();
  });

  it("exports completed failed and archived rows without silently dropping history", () => {
    const csv = creatorRowsToCsv([
      creatorRow({ id: "active", username: "active_export" }),
      creatorRow({
        id: "complete",
        username: "complete_export",
        currentStatus: "Completed",
        trackingStatus: "合作完成",
        archivedAt: "2026-06-11",
      }),
      creatorRow({
        id: "failed",
        username: "failed_export",
        currentStatus: "Lost",
        trackingStatus: "合作失败",
        archivedAt: "2026-06-11",
      }),
    ]);

    expect(csv).toContain("active_export");
    expect(csv).toContain("complete_export");
    expect(csv).toContain("failed_export");
  });

  it("keeps CSV export enabled when search hides existing creator history", async () => {
    const user = userEvent.setup();
    seedCreators([creatorRow({ id: "history", username: "history_creator" })]);

    render(<App />);
    await goTo(user, /达人数据库/);
    await user.type(screen.getByLabelText("搜索"), "no matching creator");

    expect(screen.getByText("没有匹配的达人。")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "导出 CSV" })).toBeEnabled();
  });
});

describe("templates, follow-up, samples, review, and ads modules", () => {
  it("generates variable-based outreach templates and copies a scenario script", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    render(<App />);
    await goTo(user, /沟通话术模板/);

    await user.type(screen.getByLabelText("达人名称"), "Bella Pets");
    await user.clear(screen.getByLabelText("产品名称"));
    await user.type(screen.getByLabelText("产品名称"), "Paw Cleaner");

    expect(screen.getByText("初次邀约")).toBeInTheDocument();
    expect(screen.getAllByText("英文话术").length).toBeGreaterThan(0);
    expect(screen.getAllByText("中文对照").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Bella Pets/).length).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("button", { name: "复制英文话术" }).length,
    ).toBeGreaterThan(0);

    await user.click(
      screen.getAllByRole("button", { name: "复制英文话术" })[0],
    );
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("Bella Pets"),
    );
    expect(String(writeText.mock.calls[0]?.[0] ?? "")).not.toMatch(
      /[\u3400-\u9fff]/,
    );
  });

  it("tracks sample logistics and shows automatic next-action hints", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "shipped",
        username: "shipped_creator",
        currentStatus: "Sample Shipped",
        sampleShippingStatus: "In Transit",
        sampleDeliveredDate: "",
        notes: "carrier: UPS\ntracking: 1Z999",
      }),
      creatorRow({
        id: "delivered",
        username: "delivered_creator",
        currentStatus: "Delivered",
        sampleShippingStatus: "Delivered",
        sampleDeliveredDate: "2026-05-20",
        videoProgress: "0 of 2",
      }),
    ]);

    render(<App />);
    await goTo(user, /样品追踪/);

    expect(screen.getByText("shipped_creator")).toBeInTheDocument();
    expect(screen.getByText("UPS")).toBeInTheDocument();
    expect(screen.getByText("1Z999")).toBeInTheDocument();
    expect(
      screen.getByText("已寄出但未签收：确认物流是否卡住。"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("已签收 5 天未发布：催发视频并确认拍摄计划。"),
    ).toBeInTheDocument();
  });

  it("shows a local recommended message and tracking actions immediately without DeepSeek", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    seedCreators([
      creatorRow({
        id: "immediate-local",
        username: "local_creator",
        product: "Pet Fountain",
        sampleDeliveredDate: "2026-06-02",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);

    await waitFor(() =>
      expect(screen.getByText("免费本地话术")).toBeInTheDocument(),
    );
    expect(screen.getByText("场景 / 沟通动作")).toBeInTheDocument();
    expect(screen.getByText("中文对照 / 中文解释")).toBeInTheDocument();
    expect(screen.getByText("发送后追踪")).toBeInTheDocument();
    expect(
      screen.getByText(
        "默认先使用本地专业话术。DeepSeek 仅用于复杂回复或需要个性化优化时。",
      ),
    ).toBeInTheDocument();
    const localEnglish = (
      screen.getByLabelText("英文话术") as HTMLTextAreaElement
    ).value;
    expect(localEnglish).toContain("Hi @local_creator");
    expect(localEnglish).toContain("expected posting date");
    expect(localEnglish).not.toMatch(/[㐀-鿿]/);
    [
      "复制英文话术",
      "标记为已发送",
      "标记达人已回复",
      "标记未回复",
      "发布 1 条视频",
      "合作完成",
      "手动更新视频进度",
      "合作完成",
      "合作失败",
      "今日暂不跟进",
    ].forEach((name) =>
      expect(screen.getByRole("button", { name })).toBeInTheDocument(),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("updates video progress from the workbench quick actions and refreshes counts", async () => {
    vi.setSystemTime(new Date("2026-06-11T10:00:00Z"));
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "video-one",
        username: "video_one_creator",
        sampleDeliveredDate: "2026-06-01",
        videoProgress: "0 of 2",
      }),
      creatorRow({
        id: "video-two",
        username: "video_two_creator",
        sampleDeliveredDate: "2026-06-01",
        videoProgress: "1/2",
        firstVideoPostedDate: "2026-06-09",
      }),
    ]);

    render(<App />);
    expect(
      screen.getByRole("button", { name: /今日待跟进达人数量2/ }),
    ).toBeInTheDocument();
    await goTo(user, /达人跟进中心/);
    expect(
      screen.getByRole("button", { name: "发布 1 条视频" }),
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("选择达人"), "video-one");
    await user.click(screen.getByRole("button", { name: "发布 1 条视频" }));

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      const updated = saved.find((row) => row.id === "video-one");
      expect(updated?.videoProgress).toBe("1/2");
      expect(updated?.currentStatus).toBe("已发布 1 条 / 待补剩余视频");
      expect(updated?.trackingStatus).toBe("已发布部分视频");
      expect(updated?.firstVideoPostedDate).toBe("2026-06-11");
      expect(
        updated?.followUpHistory?.[
          Number(updated?.followUpHistory?.length) - 1
        ],
      ).toMatchObject({
        action: "Video Posted",
        note: "已记录达人发布 1 条视频，当前进度 1/2。",
      });
    });
    await goTo(user, /今日工作台/);
    expect(
      screen.getByRole("button", { name: /今日已处理达人人数1/ }),
    ).toBeInTheDocument();
    await goTo(user, /达人跟进中心/);
    expect(
      screen.queryByTestId("creator-queue")?.textContent ?? "",
    ).not.toContain("video_one_creator");

    await user.selectOptions(screen.getByLabelText("选择达人"), "video-two");
    const localEnglish = (
      screen.getByLabelText("英文话术") as HTMLTextAreaElement
    ).value;
    expect(localEnglish).toContain("There is still 1 remaining video");
    expect(localEnglish).toContain("post the second video");

    await user.click(screen.getAllByRole("button", { name: "合作完成" })[0]);
    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      const updated = saved.find((row) => row.id === "video-two");
      expect(updated?.videoProgress).toBe("1/2");
      expect(updated?.currentStatus).toBe("Completed");
      expect(updated?.trackingStatus).toBe("合作完成");
      expect(
        updated?.followUpHistory?.[
          Number(updated?.followUpHistory?.length) - 1
        ],
      ).toMatchObject({
        action: "Completed",
        note: "今日合作完成。",
      });
    });
    await goTo(user, /今日工作台/);
    expect(
      screen.getByRole("button", { name: /今日已处理达人人数1/ }),
    ).toBeInTheDocument();
  });

  it("uses the row per-campaign video requirement when editing progress in the database", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "database-one-video",
          productName: "Database One Video Product",
          sellingPoints: "",
          requirements: ["每位达人 1 条视频"],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "每位达人 1 条视频",
          videoLength: "",
          tagRequirement: "必须挂 TikTok Shop 产品链接",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );
    seedCreators([
      creatorRow({
        id: "database-one-video-row",
        username: "database_one_video_creator",
        product: "Database One Video Product",
        campaignId: "database-one-video",
        videoProgress: "0/1",
        nextFollowUpDate: "2026-06-20",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人数据库/);
    fireEvent.change(screen.getByDisplayValue("0/1"), {
      target: { value: "1/1" },
    });

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(saved[0]).toMatchObject({
        videoProgress: "1/1",
        currentStatus: "合作完成",
        trackingStatus: "合作完成",
        nextFollowUpDate: "",
      });
    });
  });

  it("uses the row per-campaign video requirement for manual workbench progress", async () => {
    vi.setSystemTime(new Date("2026-06-11T10:00:00Z"));
    const user = userEvent.setup();
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "manual-one-video",
          productName: "Manual One Video Product",
          sellingPoints: "",
          requirements: ["每位达人 1 条视频"],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "每位达人 1 条视频",
          videoLength: "",
          tagRequirement: "必须挂 TikTok Shop 产品链接",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );
    seedCreators([
      creatorRow({
        id: "manual-one-video-row",
        username: "manual_one_video_creator",
        product: "Manual One Video Product",
        campaignId: "manual-one-video",
        videoProgress: "0/1",
        nextFollowUpDate: "2026-06-20",
      }),
    ]);
    render(<App />);
    await goTo(user, /达人跟进中心/);
    // The four prompts are one inline form now.
    await user.click(screen.getByRole("button", { name: "手动更新视频进度" }));
    await user.clear(screen.getByLabelText("视频进度"));
    await user.type(screen.getByLabelText("视频进度"), "1/1");
    await user.type(screen.getByLabelText("首条视频发布日期"), "2026-06-11");
    await user.type(screen.getByLabelText("最近视频发布日期"), "2026-06-11");
    await user.type(
      screen.getByLabelText("备注（可留空）"),
      "Campaign complete",
    );
    await user.click(screen.getByRole("button", { name: "保存视频进度" }));

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(saved[0]).toMatchObject({
        videoProgress: "1/1",
        currentStatus: "合作完成",
        trackingStatus: "合作完成",
        nextFollowUpDate: "",
      });
    });
  });

  it("allows manual progress to preserve a valid 2/1 actual published count", async () => {
    vi.setSystemTime(new Date("2026-06-11T10:00:00Z"));
    const user = userEvent.setup();
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "one-video-campaign",
          productName: "One Video Product",
          sellingPoints: "",
          requirements: ["每位达人 1 条视频"],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "每位达人 1 条视频",
          videoLength: "",
          tagRequirement: "必须挂 TikTok Shop 产品链接",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );
    seedCreators([
      creatorRow({
        id: "over-click",
        username: "over_click_creator",
        product: "One Video Product",
        campaignId: "one-video-campaign",
        videoProgress: "1/1",
        firstVideoPostedDate: "2026-06-10",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人数据库/);
    const progressInput = screen.getByDisplayValue("1/1");
    fireEvent.change(progressInput, { target: { value: "2/1" } });

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      const updated = saved.find((row) => row.id === "over-click");
      expect(updated?.videoProgress).toBe("2/1");
      expect(updated?.videoProgressWarning).toBe("超额发布");
    });
  });

  it("processes local-message tracking actions without calling DeepSeek", async () => {
    vi.setSystemTime(new Date("2026-06-11T10:00:00Z"));
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    seedCreators([
      creatorRow({
        id: "local-sent",
        username: "local_sent",
        sampleDeliveredDate: "2026-06-01",
      }),
      creatorRow({
        id: "local-no-reply",
        username: "local_no_reply",
        sampleDeliveredDate: "2026-06-01",
      }),
      creatorRow({
        id: "local-skip",
        username: "local_skip",
        sampleDeliveredDate: "2026-06-01",
      }),
      creatorRow({
        id: "local-complete",
        username: "local_complete",
        sampleDeliveredDate: "2026-06-01",
      }),
      creatorRow({
        id: "local-fail",
        username: "local_fail",
        sampleDeliveredDate: "2026-06-01",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await waitFor(() =>
      expect(screen.getByText("免费本地话术")).toBeInTheDocument(),
    );

    await user.selectOptions(screen.getByLabelText("选择达人"), "local-sent");
    await user.clear(screen.getByLabelText("英文话术"));
    await user.type(screen.getByLabelText("英文话术"), "Manual local message");
    await user.click(screen.getByRole("button", { name: "标记为已发送" }));

    await user.selectOptions(
      screen.getByLabelText("选择达人"),
      "local-no-reply",
    );
    await user.click(screen.getByRole("button", { name: "标记未回复" }));

    await user.selectOptions(screen.getByLabelText("选择达人"), "local-skip");
    await user.click(screen.getByRole("button", { name: "今日暂不跟进" }));

    await user.selectOptions(
      screen.getByLabelText("选择达人"),
      "local-complete",
    );
    await user.click(screen.getAllByRole("button", { name: "合作完成" })[0]);

    await user.selectOptions(screen.getByLabelText("选择达人"), "local-fail");
    await user.click(screen.getAllByRole("button", { name: "合作失败" })[0]);

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(saved.find((row) => row.id === "local-sent")?.trackingStatus).toBe(
        "已发送待回复",
      );
      expect(
        saved.find((row) => row.id === "local-sent")?.lastMessageChannel,
      ).toBe("TikTok DM");
      const sentHistory =
        saved.find((row) => row.id === "local-sent")?.followUpHistory ?? [];
      expect(sentHistory[sentHistory.length - 1]).toMatchObject({
        action: "Message Sent",
        date: "2026-06-11",
        message: "Manual local message",
      });
      expect(
        saved.find((row) => row.id === "local-no-reply")?.trackingStatus,
      ).toBe("未回复待跟进");
      expect(saved.find((row) => row.id === "local-skip")?.trackingStatus).toBe(
        "今日已跳过",
      );
      expect(
        saved.find((row) => row.id === "local-complete")?.trackingStatus,
      ).toBe("合作完成");
      expect(saved.find((row) => row.id === "local-fail")?.trackingStatus).toBe(
        "合作失败",
      );
    });
    const expandQueueButton = screen.queryByRole("button", {
      name: "展开达人队列",
    });
    if (expandQueueButton) await user.click(expandQueueButton);
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "当前筛选下暂无待处理达人。",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("only calls DeepSeek from DeepSeek buttons and keeps the local message visible on failure", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            error: "未配置 DEEPSEEK_API_KEY，无法调用 DeepSeek。",
          }),
          {
            status: 500,
            headers: { "Content-Type": "application/json" },
          },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    seedCreators([
      creatorRow({
        id: "deepseek-optional",
        username: "optional_creator",
        trackingStatus: "达人回复待处理",
        lastCreatorResponse: "Can I post Friday?",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await waitFor(() =>
      expect(screen.getByText("免费本地话术")).toBeInTheDocument(),
    );
    const localMessage = (
      screen.getByLabelText("英文话术") as HTMLTextAreaElement
    ).value;
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "复制英文话术" }));
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(
      screen.getAllByRole("button", { name: "根据上方重点生成英文回复" })[0],
    );
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "未配置 DEEPSEEK_API_KEY，无法调用 DeepSeek。",
      ),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("英文话术")).toHaveValue(localMessage);
    expect(
      screen.getByRole("button", { name: "标记为已发送" }),
    ).toBeInTheDocument();
  });

  it("uses DeepSeek output as the active message for copy and tracking when generation succeeds", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              englishMessage:
                "Hi @ai_creator, thanks for confirming. Please post on Friday so we can review the campaign schedule.",
              chineseExplanation: "DeepSeek 版本用于确认周五发布时间。",
              detectedIntent: "确认发布时间",
              recommendedTrackingStatus: "等待周五发布",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );
    seedCreators([
      creatorRow({
        id: "ai-active",
        username: "ai_creator",
        trackingStatus: "达人回复待处理",
        lastCreatorResponse: "I can post Friday.",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await user.click(
      screen.getAllByRole("button", { name: "根据上方重点生成英文回复" })[0],
    );

    await waitFor(() =>
      expect(screen.getByText("DeepSeek 优化版")).toBeInTheDocument(),
    );
    expect(
      (screen.getByLabelText("英文话术") as HTMLTextAreaElement).value,
    ).toContain("Please post on Friday");
    await user.click(screen.getByRole("button", { name: "复制英文话术" }));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("Please post on Friday"),
    );

    await user.click(screen.getByRole("button", { name: "标记为已发送" }));
    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      const history = saved[0].followUpHistory ?? [];
      expect(history[history.length - 1]?.message).toContain(
        "Please post on Friday",
      );
      expect(saved[0].trackingStatus).toBe("已发送待回复");
    });
  });

  it("uses compact creator selector labels and keeps details in current creator panel", async () => {
    const user = userEvent.setup();
    const longProduct =
      "Pet Brush for Shedding & Grooming Extra Long Campaign Product Name";
    const longActionStatus = "Delivered / Waiting for Video";
    seedCreators([
      creatorRow({
        id: "compact-a",
        username: "callie.the.weenie",
        product: longProduct,
        currentStatus: longActionStatus,
        sampleShippingStatus: "Delivered",
        sampleDeliveredDate: "2026-06-01",
        trackingStatus: "已发送待回复",
      }),
      creatorRow({
        id: "compact-b",
        username: "happyfeet111",
        product: "另一个产品",
        currentStatus: "Invited",
        sampleShippingStatus: "Pending",
        sampleDeliveredDate: "",
        lastContactDate: "2026-06-10",
        trackingStatus: "待跟进",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);

    const selector = screen.getByLabelText("选择达人") as HTMLSelectElement;
    const firstOption = within(selector).getByRole("option", {
      name: /@callie\.the\.weenie · 最高 · 已发送待回复/,
    });
    expect(firstOption).toHaveTextContent(
      "@callie.the.weenie · 最高 · 已发送待回复",
    );
    expect(firstOption).not.toHaveTextContent(longProduct);
    expect(firstOption).not.toHaveTextContent("发送第一次拍摄跟进");
    expect(firstOption).not.toHaveTextContent(longActionStatus);

    await user.selectOptions(selector, "compact-b");
    expect(selector.selectedOptions[0].textContent).toBe(
      "@happyfeet111 · 中 · 待跟进",
    );
    expect(screen.getByTestId("current-creator-panel")).toHaveTextContent(
      "happyfeet111",
    );
    expect(screen.getByTestId("current-creator-panel")).toHaveTextContent(
      "另一个产品",
    );
    expect(screen.getByTestId("current-creator-panel")).toHaveTextContent(
      "Invited",
    );
    expect(
      (screen.getByLabelText("英文话术") as HTMLTextAreaElement).value,
    ).toContain("happyfeet111");

    await user.click(screen.getByRole("button", { name: "展开达人队列" }));
    const search = screen.getByLabelText("搜索队列");
    await user.clear(search);
    await user.type(search, "Grooming Extra Long");
    expect(
      within(screen.getByTestId("creator-queue")).getByText(
        /@callie\.the\.weenie/,
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("creator-queue")).queryByText(/@happyfeet111/),
    ).not.toBeInTheDocument();
  });

  it("shows short priority reason in the current creator panel", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "reason-reply",
        username: "reply_creator",
        trackingStatus: "Replied",
        lastCreatorResponse: "I can post tomorrow.",
        sampleShippingStatus: "",
        sampleDeliveredDate: "",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);

    expect(screen.getByTestId("current-creator-panel")).toHaveTextContent(
      "优先级原因",
    );
    expect(screen.getByTestId("current-creator-panel")).toHaveTextContent(
      "达人已回复，等待处理。",
    );
  });

  it("generates follow-up copy and marks a message as sent", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    seedCreators([
      creatorRow({
        id: "follow",
        username: "follow_creator",
        sampleDeliveredDate: "2026-05-20",
        lastFollowUpCount: 1,
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await user.click(screen.getByRole("button", { name: "生成话术" }));

    expect(screen.getByText("场景 / 沟通动作")).toBeInTheDocument();
    expect(screen.getAllByText("英文话术").length).toBeGreaterThan(0);
    expect(screen.getByText("中文对照 / 中文解释")).toBeInTheDocument();
    expect(screen.getByText("发送后追踪")).toBeInTheDocument();
    expect(screen.getByText(/发送后请点击/)).toBeInTheDocument();
    expect(
      (screen.getByLabelText("英文话术") as HTMLTextAreaElement).value,
    ).not.toMatch(/[\u3400-\u9fff]/);

    await user.click(screen.getByRole("button", { name: "复制英文话术" }));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("follow_creator"),
    );

    await user.click(screen.getByRole("button", { name: "标记为已发送" }));
    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      )[0] as CreatorRow;
      expect(saved.trackingStatus).toBe("已发送待回复");
      expect(saved.lastFollowUpCount).toBe(2);
      expect(saved.followUpHistory?.[0]).toMatchObject({
        action: "Message Sent",
      });
    });
    expect(screen.getAllByText("已记录处理结果。").length).toBeGreaterThan(0);
  });

  it("records no reply without increasing count and removes creator from today's pending queue", async () => {
    vi.setSystemTime(new Date("2026-06-11T10:00:00Z"));
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "no-reply",
        username: "no_reply_creator",
        sampleDeliveredDate: "2026-06-01",
        lastFollowUpCount: 2,
      }),
      creatorRow({
        id: "next",
        username: "next_creator",
        sampleDeliveredDate: "2026-06-01",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await user.selectOptions(screen.getByLabelText("选择达人"), "no-reply");
    expect(screen.getByTestId("current-creator-panel")).toHaveTextContent(
      "no_reply_creator",
    );
    expect(
      screen.getByRole("button", { name: "标记未回复" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "标记未回复" }));

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      const row = saved.find((item) => item.id === "no-reply");
      expect(row?.trackingStatus).toBe("未回复待跟进");
      expect(row?.lastFollowUpCount).toBe(2);
      expect(row?.lastHandledDate).toBe("2026-06-11");
      expect(row?.nextFollowUpDate).toBe("2026-06-12");
      expect(
        row?.followUpHistory?.[row.followUpHistory.length - 1],
      ).toMatchObject({
        action: "No Reply",
        date: "2026-06-11",
        note: "今日检查，达人未回复。",
      });
    });
    await user.click(screen.getByRole("button", { name: "展开达人队列" }));
    expect(
      within(screen.getByTestId("creator-queue")).queryByText(
        /no_reply_creator/,
      ),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText("已记录处理结果。").length).toBeGreaterThan(0);
  });

  it("skips today with an optional note, keeps count unchanged, and can reveal processed creators", async () => {
    vi.setSystemTime(new Date("2026-06-11T10:00:00Z"));
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "skip",
        username: "skip_creator",
        sampleDeliveredDate: "2026-06-01",
        lastFollowUpCount: 1,
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    expect(screen.getByTestId("current-creator-panel")).toHaveTextContent(
      "紧急程度最高",
    );
    expect(
      screen.getByRole("button", { name: "今日暂不跟进" }),
    ).toBeInTheDocument();
    await user.type(
      screen.getByLabelText("处理备注 / 达人备注"),
      "达人说周五发布，今天不催",
    );
    await user.click(screen.getByRole("button", { name: "今日暂不跟进" }));

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(saved[0].trackingStatus).toBe("今日已跳过");
      expect(saved[0].lastFollowUpCount).toBe(1);
      expect(
        saved[0].followUpHistory?.[saved[0].followUpHistory.length - 1],
      ).toMatchObject({
        action: "Skipped Today",
        note: "达人说周五发布，今天不催",
      });
    });
    const expandQueueButton = screen.queryByRole("button", {
      name: "展开达人队列",
    });
    if (expandQueueButton) await user.click(expandQueueButton);
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "当前筛选下暂无待处理达人。",
    );
    await user.click(screen.getByLabelText("显示今日已处理"));
    expect(screen.getByTestId("creator-queue")).toHaveTextContent(
      "skip_creator",
    );
    expect(
      within(screen.getByTestId("creator-queue")).getByText(
        /今日已处理 · 今日已跳过 · 达人说周五发布/,
      ),
    ).toBeInTheDocument();
  });

  it("selects the next creator after processing and shows creator notes in the compact panel and database", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "first",
        username: "first_creator",
        sampleDeliveredDate: "2026-06-01",
        notes: "回复慢，不要每天催",
      }),
      creatorRow({
        id: "second",
        username: "second_creator",
        sampleDeliveredDate: "2026-06-01",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await user.selectOptions(screen.getByLabelText("选择达人"), "first");

    const panel = screen.getByTestId("current-creator-panel");
    expect(panel).toHaveTextContent("处理备注 / 达人备注");
    expect(panel).toHaveTextContent("回复慢，不要每天催");
    expect(panel).toHaveTextContent("更多信息");
    await user.click(screen.getByRole("button", { name: "标记为已发送" }));
    await user.click(
      screen.getAllByRole("button", { name: "处理下一个达人" }).slice(-1)[0],
    );
    expect(screen.getByTestId("current-creator-panel")).toHaveTextContent(
      "second_creator",
    );

    await goTo(user, /达人数据库/);
    expect(
      screen.getByRole("columnheader", { name: "达人备注" }),
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue("回复慢，不要每天催")).toBeInTheDocument();
  });

  it("records a creator reply from Follow-up Center", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "prompt").mockReturnValue("Creator can post Friday");
    seedCreators([creatorRow({ id: "reply", username: "reply_creator" })]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await user.click(screen.getByRole("button", { name: "生成话术" }));
    await user.click(screen.getByRole("button", { name: "标记达人已回复" }));

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      )[0] as CreatorRow;
      expect(saved.currentStatus).toBe("Replied");
      expect(saved.lastCreatorResponse).toBe("Creator can post Friday");
      expect(saved.followUpHistory?.[0]).toMatchObject({
        action: "Creator Replied",
        note: "Creator can post Friday",
      });
    });
  });

  it("shows personalized reply processing fields and lets Chinese focus shape the generated reply", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "reply-focus",
        username: "focus_creator",
        trackingStatus: "达人回复待处理",
        currentStatus: "Replied",
        lastCreatorResponse: "No problem!",
        followUpHistory: [
          {
            date: "2026-06-10",
            action: "Creator Replied",
            note: "No problem!",
          },
        ],
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);

    expect(
      screen.getByRole("heading", { name: "达人回复处理" }),
    ).toBeInTheDocument();
    await user.type(
      screen.getByLabelText("我想回复的重点"),
      "期待你拍的视频，有没有具体的时间让我团队安排投流计划",
    );
    await user.click(screen.getByRole("button", { name: "生成话术" }));

    const english = String(
      screen.getByLabelText("英文话术").getAttribute("value") ??
        (screen.getByLabelText("英文话术") as HTMLTextAreaElement).value,
    );
    expect(english).toContain("estimated posting date");
    expect(english).toMatch(/ad testing|boost timing|campaign planning/);
    expect(english).not.toMatch(/[㐀-鿿]/);
    expect(
      screen.getByText("中文对照 / 中文解释").nextElementSibling?.textContent ??
        "",
    ).toMatch(/[㐀-鿿]/);
  });

  it("shows DeepSeek optional reply buttons and helper text in creator reply handling", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "deepseek-ui",
        trackingStatus: "达人回复待处理",
        lastCreatorResponse: "Can I post Friday?",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);

    expect(
      screen.getByRole("button", { name: "DeepSeek 翻译达人回复" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "根据上方重点生成英文回复" })[0],
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "DeepSeek 翻译只做直译；英文回复会把你的中文重点准确转成 creator-facing English。",
      ),
    ).toBeInTheDocument();
  });

  it("clicking DeepSeek translate shows loading and then AI Chinese understanding", async () => {
    const user = userEvent.setup();
    let resolveFetch!: (response: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    seedCreators([
      creatorRow({
        id: "deepseek-translate",
        product: "Pet Fountain",
        trackingStatus: "达人回复待处理",
        lastCreatorResponse: "I can post Friday.",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    const originalReply = screen.getByLabelText(
      "达人回复原文",
    ) as HTMLTextAreaElement;
    await user.clear(originalReply);
    await user.type(originalReply, "Yes, I fell and sprained my ankle.");
    await user.click(
      screen.getByRole("button", { name: "DeepSeek 翻译达人回复" }),
    );

    expect(screen.getByRole("status")).toHaveTextContent("DeepSeek 生成中…");
    resolveFetch(
      new Response(
        JSON.stringify({
          chineseTranslation: "我可以周五发布。",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    await waitFor(() =>
      expect(screen.getByText("中文翻译")).toBeInTheDocument(),
    );
    expect(screen.getAllByText("我可以周五发布。").length).toBeGreaterThan(0);
    expect(screen.queryByText(/建议下一步/)).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/deepseek-reply",
      expect.objectContaining({ method: "POST" }),
    );
    const payload = JSON.parse(
      String(
        (fetchMock.mock.calls[0] as unknown[])[1] &&
          ((fetchMock.mock.calls[0] as unknown[])[1] as { body?: string }).body,
      ),
    );
    expect(payload).toMatchObject({
      action: "translate_creator_reply",
      channel: "TikTok DM",
      productName: "Pet Fountain",
      creatorReply: "Yes, I fell and sprained my ankle.",
    });
    expect(screen.getAllByText("中文翻译")).toHaveLength(1);
    expect(payload.campaignContext).toContain("Pet Fountain");
  });

  it("clicking DeepSeek generate fills English message and shows Chinese explanation", async () => {
    const user = userEvent.setup();
    let resolveFetch!: (response: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    seedCreators([
      creatorRow({
        id: "deepseek-generate",
        username: "deep_creator",
        product: "Pet Fountain",
        trackingStatus: "达人回复待处理",
        lastCreatorResponse:
          "I sprained my ankle but my daughter is editing today.",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await user.clear(screen.getByLabelText("达人回复原文"));
    await user.type(
      screen.getByLabelText("达人回复原文"),
      "I cannot continue this content.",
    );
    await user.type(screen.getByLabelText("我想回复的重点"), "好的样品寄回来");
    await user.click(
      screen.getAllByRole("button", { name: "根据上方重点生成英文回复" })[0],
    );

    expect(screen.getByRole("status")).toHaveTextContent("DeepSeek 生成中…");
    resolveFetch(
      new Response(
        JSON.stringify({
          englishMessage:
            "Hi @deep_creator, thank you for the update. Could you confirm the expected posting date so our team can plan the ad testing schedule?",
          chineseExplanation:
            "这条回复先表示理解，再确认发布时间，方便投流安排。",
          detectedIntent: "因个人情况延迟但仍会完成",
          recommendedTrackingStatus: "达人已回复，等待确认发布时间",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    await waitFor(() =>
      expect(
        (screen.getByLabelText("英文话术") as HTMLTextAreaElement).value,
      ).toContain("ad testing schedule"),
    );
    expect(
      (screen.getByLabelText("英文话术") as HTMLTextAreaElement).value,
    ).not.toMatch(/[㐀-鿿]/);
    expect(screen.getByText("中文解释")).toBeInTheDocument();
    expect(
      screen.getAllByText("这条回复先表示理解，再确认发布时间，方便投流安排。")
        .length,
    ).toBeGreaterThan(0);
    const payload = JSON.parse(
      String(
        (fetchMock.mock.calls[0] as unknown[])[1] &&
          ((fetchMock.mock.calls[0] as unknown[])[1] as { body?: string }).body,
      ),
    );
    expect(payload).toMatchObject({
      action: "generate_personalized_reply",
      channel: "TikTok DM",
      productName: "Pet Fountain",
      creatorReply: "I cannot continue this content.",
      userReplyFocus: "好的样品寄回来",
      requiredScenes: expect.any(String),
      productSellingPoints: expect.any(String),
      requiredVideoCount: expect.any(String),
      requiredVideoLength: expect.any(String),
      doNotFilmLikeThis: expect.any(String),
      productLinkRequirement: expect.any(String),
      referenceVideoLinks: expect.any(String),
    });
    expect(payload.campaignContext).toContain("产品名称：Pet Fountain");
    expect(payload.campaignContext).toContain("必须展示内容：");
  });

  it("DeepSeek API failure shows a clear error and keeps local fallback message", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              error: "未配置 DEEPSEEK_API_KEY，无法调用 DeepSeek。",
            }),
            { status: 500, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );
    seedCreators([
      creatorRow({
        id: "deepseek-fail",
        username: "fail_creator",
        trackingStatus: "达人回复待处理",
        lastCreatorResponse: "No problem!",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await user.click(screen.getByRole("button", { name: "生成话术" }));
    const localMessage = (
      screen.getByLabelText("英文话术") as HTMLTextAreaElement
    ).value;

    await user.click(
      screen.getAllByRole("button", { name: "根据上方重点生成英文回复" })[0],
    );

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "未配置 DEEPSEEK_API_KEY，无法调用 DeepSeek。",
      ),
    );
    expect(screen.getByLabelText("英文话术")).toHaveValue(localMessage);
  });

  it("marks a selected creator as sent from the standard template library", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "template-creator",
        username: "template_creator",
        product: "Cat Teaser Wand",
      }),
    ]);

    render(<App />);
    await goTo(user, /沟通话术模板/);
    await user.selectOptions(
      screen.getByLabelText("选择模板达人"),
      "template-creator",
    );
    await user.click(
      screen.getAllByRole("button", { name: "标记为已发送" })[0],
    );

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      )[0] as CreatorRow;
      expect(saved.trackingStatus).toBe("已发送待回复");
      expect(saved.lastFollowUpCount).toBe(1);
      expect(saved.lastMessageScenario).toBe("初次邀约");
      expect(saved.followUpHistory?.[0]).toMatchObject({
        action: "Message Sent",
        scenario: "初次邀约",
      });
    });
  });

  it("renders content review checklists and ads material tags", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "ads",
        username: "ads_creator",
        currentStatus: "Ready for Ads",
        videoProgress: "2 of 2",
        notes: "video url: https://tiktok.com/video/1\nhook: Before After",
      }),
    ]);

    render(<App />);
    await goTo(user, /内容审核/);
    expect(screen.getByText(/是否展示必须展示内容/)).toBeInTheDocument();
    // A campaign with no platform chosen does not name one.
    expect(screen.getByText(/是否按要求放了产品链接/)).toBeInTheDocument();
    expect(screen.queryByText(/TikTok Shop 产品链接/)).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("审核通过")).toBeInTheDocument();

    await goTo(user, /投流素材库/);
    expect(screen.getByText("https://tiktok.com/video/1")).toBeInTheDocument();
    expect(screen.getAllByText("Before After").length).toBeGreaterThan(0);
    // Hook tags come from the material on screen, not a hard-coded pet list,
    // and they are buttons that actually filter.
    expect(
      screen.queryByRole("button", { name: "爪部清洁" }),
    ).not.toBeInTheDocument();
    const hookTag = screen.getByRole("button", { name: "Before After" });
    await user.click(hookTag);
    expect(screen.getByText("https://tiktok.com/video/1")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "全部 Hook" }));
    expect(screen.getByText("https://tiktok.com/video/1")).toBeInTheDocument();
  });
});

describe("settings and prompt helper", () => {
  it("saves, displays, and restores optional reference links in Settings", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    await goTo(user, /设置/);

    fireEvent.change(screen.getByLabelText("参考视频链接"), {
      target: {
        value:
          " https://tiktok.com/reference-one \n\nhttps://shop.tiktok.com/reference-two ",
      },
    });

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CAMPAIGNS_STORAGE_KEY) ?? "[]",
      );
      expect(saved[0].referenceLinks).toEqual([
        "https://tiktok.com/reference-one",
        "https://shop.tiktok.com/reference-two",
      ]);
    });

    unmount();
    render(<App />);
    await goTo(user, /设置/);
    expect(screen.getByLabelText("参考视频链接")).toHaveValue(
      "https://tiktok.com/reference-one\nhttps://shop.tiktok.com/reference-two",
    );
  });

  it("uses a store selector for campaigns and allows multiple products under the same store", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "linked-row",
        storeId: "terrapaw",
        storeName: "TerraPaw",
        product: "Pet Brush",
        campaignId: "pet-brush",
      }),
    ]);
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "pet-brush",
          storeId: "terrapaw",
          storeName: "TerraPaw",
          productName: "Pet Brush",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
        {
          id: "cat-toy-wand",
          storeId: "terrapaw",
          storeName: "TerraPaw",
          productName: "Cat Toy Wand",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
        {
          id: "cat-toy-wand",
          storeId: "pinepaw",
          storeName: "PinePaw",
          productName: "Cat Toy Wand",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );

    render(<App />);
    fireEvent.change(screen.getByLabelText("当前店铺 / 品牌"), {
      target: { value: "terrapaw" },
    });
    await goTo(user, /设置/);

    const form = within(screen.getByTestId("campaign-settings-form"));
    expect(form.getByLabelText("店铺 / 品牌")).toHaveValue("terrapaw");
    expect(form.getByLabelText("店铺 / 品牌").tagName).toBe("SELECT");
    expect(
      screen.queryByText("该店铺 / 品牌名称已存在，请换一个名称。"),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("当前产品项目")).toHaveTextContent(
      "Pet Brush",
    );
    expect(screen.getByLabelText("当前产品项目")).toHaveTextContent(
      "Cat Toy Wand",
    );
  });

  it("validates duplicate product names only within the selected store", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "brush",
          storeId: "terrapaw",
          storeName: "TerraPaw",
          productName: "Pet Brush",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
        {
          id: "wand",
          storeId: "terrapaw",
          storeName: "TerraPaw",
          productName: "Cat Toy Wand",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
        {
          id: "pine-wand",
          storeId: "pinepaw",
          storeName: "PinePaw",
          productName: "Cat Toy Wand",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );

    render(<App />);
    fireEvent.change(screen.getByLabelText("当前店铺 / 品牌"), {
      target: { value: "terrapaw" },
    });
    await goTo(user, /设置/);

    fireEvent.change(
      within(screen.getByTestId("campaign-settings-form")).getByLabelText(
        "产品名称",
      ),
      { target: { value: "Cat Toy Wand" } },
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "当前店铺下已存在同名产品，请换一个产品名称。",
    );
    expect(
      screen.queryByText("该店铺 / 品牌名称已存在，请换一个名称。"),
    ).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("当前店铺 / 品牌"), {
      target: { value: "pinepaw" },
    });
    await waitFor(() =>
      expect(screen.getByLabelText("当前产品项目")).toHaveTextContent(
        "Cat Toy Wand",
      ),
    );
    expect(
      within(screen.getByTestId("campaign-settings-form")).getByLabelText(
        "店铺 / 品牌",
      ),
    ).toHaveValue("pinepaw");
  });

  it("moves a campaign to another store and keeps linked creator history", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "wrong-row",
        storeId: "terra-pa-w",
        storeName: "Terra pa w",
        product: "Pet Dental Wipes",
        campaignId: "pet-dental-wipes",
        sampleShippingStatus: "Shipped",
        videoProgress: "1/2",
        notes: "keep note",
        trackingStatus: "Completed",
        archivedAt: "2026-06-10",
      }),
    ]);
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "pet-dental-wipes",
          storeId: "terra-pa-w",
          storeName: "Terra pa w",
          productName: "Pet Dental Wipes",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
        {
          id: "pet-brush",
          storeId: "terrapaw",
          storeName: "TerraPaw",
          productName: "Pet Brush",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );

    render(<App />);
    fireEvent.change(screen.getByLabelText("当前店铺 / 品牌"), {
      target: { value: "terra-pa-w" },
    });
    await goTo(user, /设置/);
    fireEvent.change(
      within(screen.getByTestId("campaign-settings-form")).getByLabelText(
        "店铺 / 品牌",
      ),
      { target: { value: "terrapaw" } },
    );

    expect(screen.getByRole("status")).toHaveTextContent("迁移 1 条达人记录");
    const rows = JSON.parse(
      window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
    );
    expect(rows[0]).toEqual(
      expect.objectContaining({
        storeId: "terrapaw",
        storeName: "TerraPaw",
        campaignId: "pet-dental-wipes",
        product: "Pet Dental Wipes",
        sampleShippingStatus: "Shipped",
        videoProgress: "1/2",
        notes: "keep note",
        trackingStatus: "Completed",
        archivedAt: "2026-06-10",
      }),
    );
  });

  it("merges duplicate product campaigns across stores after confirmation without overwriting target requirements", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    seedCreators([
      creatorRow({
        id: "wrong-row",
        storeId: "terra-pa-w",
        storeName: "Terra pa w",
        product: "Pet Dental Wipes",
        campaignId: "wrong-dental",
        sampleShippingStatus: "Delivered",
        videoProgress: "1/2",
        notes: "preserve note",
        trackingStatus: "Completed",
        lastContactDate: "2026-06-20",
        followUpHistory: [
          {
            date: "2026-06-20",
            action: "Message Sent",
            scenario: "Follow-up",
            channel: "TikTok DM",
            message: "ping",
          },
        ],
      }),
    ]);
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "wrong-dental",
          storeId: "terra-pa-w",
          storeName: "Terra pa w",
          productName: "Pet Dental Wipes",
          sellingPoints: "source only",
          requirements: ["source requirement"],
          keyContentPoints: ["source shot"],
          avoidShots: "",
          videoCount: "3",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
        {
          id: "target-dental",
          storeId: "terrapaw",
          storeName: "TerraPaw",
          productName: "Pet Dental Wipes",
          sellingPoints: "target",
          requirements: ["target requirement"],
          keyContentPoints: ["target shot"],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );

    render(<App />);
    fireEvent.change(screen.getByLabelText("当前店铺 / 品牌"), {
      target: { value: "terra-pa-w" },
    });
    await goTo(user, /设置/);
    fireEvent.change(
      within(screen.getByTestId("campaign-settings-form")).getByLabelText(
        "店铺 / 品牌",
      ),
      { target: { value: "terrapaw" } },
    );

    expect(confirm).toHaveBeenCalledWith(
      "目标店铺下已存在同名产品。是否将当前产品及其达人记录合并到目标产品？",
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "已将 1 条达人记录合并到 TerraPaw · Pet Dental Wipes",
    );
    expect(screen.getByRole("status")).toHaveTextContent("已保留目标产品配置");
    const rows = JSON.parse(
      window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
    );
    expect(rows[0]).toEqual(
      expect.objectContaining({
        storeId: "terrapaw",
        storeName: "TerraPaw",
        campaignId: "target-dental",
        product: "Pet Dental Wipes",
        sampleShippingStatus: "Delivered",
        videoProgress: "1/2",
        notes: "preserve note",
        trackingStatus: "Completed",
        lastContactDate: "2026-06-20",
      }),
    );
    expect(rows[0].followUpHistory).toHaveLength(1);
    const campaigns = JSON.parse(
      window.localStorage.getItem(CAMPAIGNS_STORAGE_KEY) ?? "[]",
    );
    expect(campaigns).toContainEqual(
      expect.objectContaining({
        id: "target-dental",
        requirements: ["target requirement"],
        keyContentPoints: ["target shot"],
      }),
    );
    expect(campaigns).toContainEqual(
      expect.objectContaining({
        id: "wrong-dental",
        archivedAt: expect.any(String),
      }),
    );
  });

  it("hides empty archived typo stores from the top selector unless archived products are shown", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "wrong-dental",
          storeId: "terra-pa-w",
          storeName: "Terra pa w",
          productName: "Pet Dental Wipes",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
          archivedAt: "2026-06-22",
        },
        {
          id: "target-dental",
          storeId: "terrapaw",
          storeName: "TerraPaw",
          productName: "Pet Dental Wipes",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );

    render(<App />);
    expect(screen.getByLabelText("当前店铺 / 品牌")).not.toHaveTextContent(
      "Terra pa w",
    );
    await goTo(user, /设置/);
    await user.click(screen.getByLabelText("显示已归档产品"));
    expect(screen.getByLabelText("当前店铺 / 品牌")).toHaveTextContent(
      "Terra pa w",
    );
  });

  it("creates new campaigns under the current store and requires a store in all-store view", async () => {
    const user = userEvent.setup();
    const prompt = vi.spyOn(window, "prompt");
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "brush",
          storeId: "terrapaw",
          storeName: "TerraPaw",
          productName: "Pet Brush",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
        {
          id: "pine-brush",
          storeId: "pinepaw",
          storeName: "PinePaw",
          productName: "Pet Brush",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );

    render(<App />);
    fireEvent.change(screen.getByLabelText("当前店铺 / 品牌"), {
      target: { value: "terrapaw" },
    });
    await goTo(user, /设置/);
    prompt.mockReturnValueOnce("Pet Ear Finger Wipes");
    await user.click(screen.getByRole("button", { name: "新增产品" }));

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CAMPAIGNS_STORAGE_KEY) ?? "[]",
      );
      expect(saved).toContainEqual(
        expect.objectContaining({
          storeId: "terrapaw",
          storeName: "TerraPaw",
          productName: "Pet Ear Finger Wipes",
        }),
      );
    });

    fireEvent.change(screen.getByLabelText("当前店铺 / 品牌"), {
      target: { value: "ALL_STORES" },
    });
    // A store name that does not exist yet creates that store, which is the
    // only way to add one — stores are derived from what references them.
    prompt
      .mockReturnValueOnce("Cat Scratching Patches")
      .mockReturnValueOnce("BrandNewStore");
    await user.click(screen.getByRole("button", { name: "新增产品" }));

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CAMPAIGNS_STORAGE_KEY) ?? "[]",
      );
      expect(saved).toContainEqual(
        expect.objectContaining({
          storeName: "BrandNewStore",
          productName: "Cat Scratching Patches",
        }),
      );
    });

    expect(
      within(screen.getByLabelText("当前店铺 / 品牌")).getByRole("option", {
        name: "BrandNewStore",
      }),
    ).toBeInTheDocument();
  });

  it("requires a store name when creating a product", async () => {
    const user = userEvent.setup();
    const prompt = vi.spyOn(window, "prompt");
    render(<App />);

    await goTo(user, /设置/);
    prompt
      .mockReturnValueOnce("Nameless Store Product")
      .mockReturnValueOnce("");
    await user.click(screen.getByRole("button", { name: "新增产品" }));

    expect(screen.getByRole("status")).toHaveTextContent(
      "创建产品前需要填写店铺 / 品牌名称。",
    );
  });

  it("migrates missing storeId data and stays usable when selected campaign lookup is missing", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "legacy",
        storeId: undefined,
        storeName: undefined,
        product: "Legacy Product",
      }),
    ]);
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "legacy-product",
          storeName: undefined,
          productName: "Legacy Product",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );

    render(<App />);
    fireEvent.change(screen.getByLabelText("当前产品项目"), {
      target: { value: "missing-store::missing-campaign" },
    });
    expect(
      await screen.findByText(/当前产品项目不存在或不属于当前店铺/),
    ).toBeInTheDocument();
    await goTo(user, /达人数据库/);
    expect(screen.getByDisplayValue("默认店铺")).toBeInTheDocument();
    expect(screen.getAllByLabelText("产品名称")[0]).toHaveValue(
      "Legacy Product",
    );
  });

  it("prefills saved reference links in the optional ChatGPT helper form", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "蒸汽梳毛器",
          productName: "蒸汽梳毛器",
          sellingPoints: "",
          requirements: ["每位达人 2 条视频"],
          keyContentPoints: ["展示雾化功能"],
          avoidShots: "",
          videoCount: "每位达人 2 条视频",
          videoLength: "",
          tagRequirement: "必须挂 TikTok Shop 产品链接",
          productLink: "",
          referenceLinks: ["https://tiktok.com/prefill-reference"],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );

    render(<App />);
    await goTo(user, /设置/);
    await user.click(screen.getByRole("button", { name: "展开辅助生成" }));

    expect(screen.getByLabelText("对标视频链接（可选，每行一个）")).toHaveValue(
      "https://tiktok.com/prefill-reference",
    );
  });

  it("generates and copies a local ChatGPT prompt without calling an API", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    render(<App />);
    await goTo(user, /设置/);
    await user.click(screen.getByRole("button", { name: "展开辅助生成" }));
    await user.type(
      screen.getAllByLabelText("产品卖点").slice(-1)[0] as HTMLElement,
      "静音循环水",
    );
    await user.click(screen.getByRole("button", { name: "生成可复制提示词" }));

    const prompt = screen.getByLabelText("ChatGPT 提示词");
    expect((prompt as HTMLTextAreaElement).value).toContain("静音循环水");
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "复制提示词" }));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("静音循环水"),
    );
    expect(screen.getAllByText("已复制提示词。").length).toBeGreaterThan(0);
  });

  it("clears local creator data from Settings once the wipe is confirmed", async () => {
    const user = userEvent.setup();
    seedCreators([creatorRow({ id: "alpha", username: "alpha_creator" })]);
    vi.spyOn(window, "prompt")
      .mockReturnValueOnce("")
      .mockReturnValueOnce("智能宠物饮水机");
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);

    render(<App />);
    await goTo(user, /设置/);
    await user.click(screen.getByRole("button", { name: "清空当前数据" }));

    await waitFor(() =>
      expect(window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY)).toBeNull(),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "已清空本地达人数据。",
    );
    // The count is what tells the operator how much is about to go.
    expect(confirmSpy.mock.calls[0][0]).toContain("全部 1 条达人记录");
  });

  it("keeps local creator data when the wipe is cancelled", async () => {
    const user = userEvent.setup();
    seedCreators([creatorRow({ id: "alpha", username: "alpha_creator" })]);
    vi.spyOn(window, "prompt")
      .mockReturnValueOnce("")
      .mockReturnValueOnce("智能宠物饮水机");
    vi.spyOn(window, "confirm").mockReturnValue(false);

    render(<App />);
    await goTo(user, /设置/);
    await user.click(screen.getByRole("button", { name: "清空当前数据" }));

    expect(
      window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY),
    ).not.toBeNull();
  });

  it("syncs product video count to creator progress and shows database ledger counts", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "cat-patches",
          productName: "Cat Scratching Patches",
          sellingPoints: "",
          requirements: ["每位达人 1 条视频"],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "每位达人 1 条视频",
          videoLength: "",
          tagRequirement: "必须挂 TikTok Shop 产品链接",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );
    seedCreators([
      creatorRow({
        id: "safe",
        username: "safe_creator",
        product: "Cat Scratching Patches",
        videoProgress: "0/2",
      }),
      creatorRow({
        id: "posted",
        username: "posted_creator",
        product: "Cat Scratching Patches",
        videoProgress: "1/2",
        firstVideoPostedDate: "2026-06-10",
      }),
      creatorRow({
        id: "done",
        username: "done_creator",
        product: "Cat Scratching Patches",
        videoProgress: "1/1",
        currentStatus: "Completed",
        trackingStatus: "合作完成",
        archivedAt: "2026-06-11",
        archiveReason: "Completed",
      }),
    ]);

    render(<App />);
    await goTo(user, /设置/);
    await user.selectOptions(
      screen.getByLabelText("选择产品 / Campaign"),
      "default-store::cat-patches",
    );
    await user.click(
      screen.getByRole("button", { name: "同步视频数量到达人记录" }),
    );

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(saved.find((row) => row.id === "safe")?.videoProgress).toBe("0/1");
      expect(saved.find((row) => row.id === "posted")?.videoProgress).toBe(
        "1/1",
      );
      expect(saved.find((row) => row.id === "done")?.videoProgress).toBe("1/1");
    });

    await goTo(user, /达人数据库/);
    expect(screen.getByText("当前产品总记录：3")).toBeInTheDocument();
    expect(screen.getByText("当前显示：2")).toBeInTheDocument();
    expect(screen.getByText("已选择：0")).toBeInTheDocument();
    expect(screen.getByText("已归档合作：1")).toBeInTheDocument();
  });

  it("syncs immediately edited campaign video count 1 instead of stale fallback 2", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "cat-patches",
          productName: "Cat Scratching Patches",
          sellingPoints: "",
          requirements: ["每位达人 2 条视频"],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "每位达人 2 条视频",
          videoLength: "",
          tagRequirement: "必须挂 TikTok Shop 产品链接",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );
    seedCreators([
      creatorRow({
        id: "safe",
        username: "safe_creator",
        product: "Cat Scratching Patches",
        videoProgress: "0/2",
      }),
    ]);

    render(<App />);
    await goTo(user, /设置/);
    await user.selectOptions(
      screen.getByLabelText("选择产品 / Campaign"),
      "default-store::cat-patches",
    );
    const videoCountInput = screen.getByLabelText("视频数量要求");
    await user.clear(videoCountInput);
    await user.type(videoCountInput, "1");
    await user.click(
      screen.getByRole("button", { name: "同步视频数量到达人记录" }),
    );

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(saved.find((row) => row.id === "safe")?.videoProgress).toBe("0/1");
    });
    expect(screen.getByRole("status")).toHaveTextContent("目标视频数量：1");
    expect(screen.getByRole("status")).not.toHaveTextContent("2 条视频要求");

    await goTo(user, /达人数据库/);
    expect(screen.getByDisplayValue("0/1")).toBeInTheDocument();
  });

  it("matches sync rows by campaignId before product fallback and preserves over-delivered counts", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "cat-patches-stable",
          productName: "Cat Scratching Patches",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "1",
          videoLength: "",
          tagRequirement: "必须挂 TikTok Shop 产品链接",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );
    seedCreators([
      {
        ...creatorRow({
          id: "stable-match",
          username: "stable_creator",
          product: "Old Display Name",
          videoProgress: "0/2",
        }),
        campaignId: "cat-patches-stable",
      } as CreatorRow,
      creatorRow({
        id: "preserve",
        username: "preserve_creator",
        product: "Cat Scratching Patches",
        videoProgress: "1/2",
      }),
      creatorRow({
        id: "invalid",
        username: "invalid_creator",
        product: "Cat Scratching Patches",
        videoProgress: "2/2",
      }),
    ]);

    render(<App />);
    await goTo(user, /设置/);
    await user.selectOptions(
      screen.getByLabelText("选择产品 / Campaign"),
      "default-store::cat-patches-stable",
    );
    await user.click(
      screen.getByRole("button", { name: "同步视频数量到达人记录" }),
    );

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(
        saved.find((row) => row.id === "stable-match")?.videoProgress,
      ).toBe("0/1");
      expect(saved.find((row) => row.id === "preserve")?.videoProgress).toBe(
        "1/1",
      );
      expect(saved.find((row) => row.id === "invalid")?.videoProgress).toBe(
        "2/1",
      );
      expect(
        saved.find((row) => row.id === "invalid")?.videoProgressWarning,
      ).toBe("超额发布");
    });
    expect(screen.getByRole("status")).toHaveTextContent("目标视频数量：1");
    expect(screen.getByRole("status")).toHaveTextContent("已同步 3 条达人记录");
    expect(screen.getByRole("status")).toHaveTextContent(
      "保留 2 条已有发布进度",
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "跳过 0 条需要手动检查",
    );
  });

  it("keeps completed and failed collaborations in the Creator Database, hides them from today queue, and searches archived rows", async () => {
    vi.setSystemTime(new Date("2026-06-11T10:00:00Z"));
    const user = userEvent.setup();
    seedCreators([
      creatorRow({
        id: "complete",
        username: "complete_creator",
        product: "Pet Brush",
      }),
      creatorRow({
        id: "fail",
        username: "fail_creator",
        product: "Pet Brush",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await user.selectOptions(screen.getByLabelText("选择达人"), "complete");
    await user.click(screen.getAllByRole("button", { name: "合作完成" })[0]);
    await user.selectOptions(screen.getByLabelText("选择达人"), "fail");
    await user.click(screen.getAllByRole("button", { name: "合作失败" })[0]);

    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(saved.find((row) => row.id === "complete")?.trackingStatus).toBe(
        "合作完成",
      );
      expect(saved.find((row) => row.id === "fail")?.trackingStatus).toBe(
        "合作失败",
      );
      expect(saved).toHaveLength(2);
    });
    expect(
      screen.queryByTestId("creator-queue")?.textContent ?? "",
    ).not.toContain("complete_creator");
    expect(
      screen.queryByTestId("creator-queue")?.textContent ?? "",
    ).not.toContain("fail_creator");

    await goTo(user, /达人数据库/);
    await user.type(screen.getByLabelText("搜索"), "complete_creator");
    expect(
      screen.getByText("该达人存在于已归档合作中，可开启显示已归档合作查看。"),
    ).toBeInTheDocument();
    await user.click(screen.getAllByLabelText("显示已归档合作")[0]);
    expect(
      screen.getAllByDisplayValue("complete_creator").length,
    ).toBeGreaterThan(1);

    const csv = creatorRowsToCsv(
      JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[],
    );
    expect(csv).toContain("complete_creator");
    expect(csv).toContain("fail_creator");
  });
});

describe("safe demo mode", () => {
  afterEach(() => {
    window.history.replaceState({}, "", "/");
  });

  it("builds the prompt without reaching for any paid endpoint", async () => {
    // The OpenAI-backed draft button is gone — the deployment has no
    // OPENAI_API_KEY, so it could only fail in front of a paying user. What
    // is left builds a prompt locally, and must stay free of network calls.
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    await goTo(user, /设置/);
    await user.click(screen.getByRole("button", { name: "展开辅助生成" }));
    expect(
      screen.queryByRole("button", { name: /用 AI 直接生成草稿/ }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "生成可复制提示词" }));

    expect(
      await screen.findByText("提示词已生成。请复制到 ChatGPT 使用。"),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("regressions found in the deep pass over the deployed build", () => {
  /**
   * The template library used to bail out to "[Product Name]" the moment a
   * field contained a Chinese character. Every field on this page is written
   * in Chinese by the seller, so the page emitted brackets on every campaign
   * while the copy button stayed live.
   */
  it("translates a Chinese campaign into English templates instead of leaving placeholders", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "steam-brush",
          storeName: "默认店铺",
          productName: "宠物蒸汽梳毛器",
          platform: "tiktok",
          sellingPoints: "蒸汽软化浮毛，梳毛同时收集毛发。",
          requirements: ["每位达人 2 条视频"],
          keyContentPoints: ["展示雾化功能", "展示清理过程"],
          avoidShots: "",
          videoCount: "每位达人 2 条视频",
          videoLength: "每条视频 60 秒以上",
          tagRequirement: "必须挂 TikTok Shop 产品链接",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );
    seedCreators([
      creatorRow({
        id: "zh",
        username: "zh_creator",
        product: "宠物蒸汽梳毛器",
      }),
    ]);

    render(<App />);
    await goTo(user, /沟通话术模板/);

    const templates = screen.getByRole("heading", {
      name: "沟通话术模板",
    }).parentElement?.parentElement?.parentElement;
    const text = templates?.textContent ?? "";
    expect(text).not.toContain("[Product Name]");
    expect(text).not.toContain("[Product Selling Point]");
    expect(text).not.toContain("[Number of Videos]");
    expect(text).not.toContain("[Video Length]");
    expect(text).not.toContain("[Product Tag Requirement]");
    // And the Chinese configuration actually reached the English copy.
    expect(text).toContain("steam grooming brush");
    expect(text).toContain("2 videos");
  });

  /**
   * A 401 from the paid-endpoint guard says "未激活：请先登录，或输入卡密。".
   * The UI used to replace every failure with "请检查 API Key", sending a
   * buyer after a key that is not theirs to set.
   */
  it("shows the server's own DeepSeek error instead of blaming an API key", async () => {
    const user = userEvent.setup();
    seedTikTokCampaignFor("智能宠物饮水机");
    seedCreators([
      creatorRow({
        id: "replied",
        username: "replied_creator",
        currentStatus: "Replied",
        trackingStatus: "Replied",
        lastCreatorResponse: "Sure, Friday works.",
      }),
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 401,
        json: async () => ({ error: "未激活：请先登录，或输入卡密。" }),
      })),
    );

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await user.click(
      screen.getAllByRole("button", {
        name: "根据上方重点生成英文回复",
      })[0],
    );

    expect(
      await screen.findByText("未激活：请先登录，或输入卡密。"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/请检查 API Key/)).not.toBeInTheDocument();
  });

  /**
   * Marking a message sent drops that creator out of the queue and selects the
   * next one without a click, so the click handler's cleanup never ran and the
   * failure sat on top of the next creator's panel.
   */
  it("drops a DeepSeek error when the queue moves to the next creator", async () => {
    const user = userEvent.setup();
    seedTikTokCampaignFor("智能宠物饮水机");
    seedCreators([
      creatorRow({
        id: "first",
        username: "first_creator",
        currentStatus: "Replied",
        trackingStatus: "Replied",
        lastCreatorResponse: "Sure, Friday works.",
      }),
      creatorRow({
        id: "second",
        username: "second_creator",
        currentStatus: "Delivered",
        sampleShippingStatus: "Delivered",
        sampleDeliveredDate: "2026-06-01",
      }),
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 401,
        json: async () => ({ error: "未激活：请先登录，或输入卡密。" }),
      })),
    );

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await user.click(
      screen.getAllByRole("button", {
        name: "根据上方重点生成英文回复",
      })[0],
    );
    expect(
      await screen.findByText("未激活：请先登录，或输入卡密。"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "标记为已发送" }));

    await waitFor(() =>
      expect(
        screen.queryByText("未激活：请先登录，或输入卡密。"),
      ).not.toBeInTheDocument(),
    );
  });

  /**
   * The platform dimension reached the outgoing English but not the Chinese
   * surfaces the seller reads, so an Instagram campaign was audited against a
   * TikTok Shop checklist.
   */
  it("keeps TikTok out of an Instagram campaign's audit checklist and script explanation", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "ig-serum",
          storeName: "默认店铺",
          productName: "Glow Serum",
          platform: "instagram",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );
    seedCreators([
      creatorRow({
        id: "ig",
        username: "ig_creator",
        product: "Glow Serum",
        contactMethod: "Instagram DM",
        currentStatus: "Delivered",
        sampleShippingStatus: "Delivered",
        sampleDeliveredDate: "2026-06-01",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);

    // The explanation under the generated script names Instagram, not TikTok.
    const explanation = await screen.findByText(/这条消息用于/);
    expect(explanation.textContent).toContain("Instagram");
    expect(explanation.textContent).not.toContain("TikTok Shop");

    await goTo(user, /内容审核/);
    expect(screen.queryByText(/TikTok Shop/)).not.toBeInTheDocument();
    expect(
      screen.getByText(/必须 @ 品牌账号，并在 Stories 用链接贴纸放产品链接/),
    ).toBeInTheDocument();
  });

  /**
   * A typo in the old free-text product prompt created a campaign with no
   * filming requirements, which then appeared in the product dropdown for good
   * and handed the creator a brief built from category defaults.
   */
  it("never invents a product when adding a creator", async () => {
    const user = userEvent.setup();
    seedCreators([
      creatorRow({ id: "alpha", username: "alpha_creator", product: "Comb A" }),
    ]);
    const prompt = vi
      .spyOn(window, "prompt")
      .mockReturnValueOnce("brand_new_creator");

    render(<App />);
    await goTo(user, /达人数据库/);
    await user.click(screen.getByRole("button", { name: "新增达人" }));

    // One prompt, for the handle. The product is no longer typed.
    expect(prompt).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
      ) as CreatorRow[];
      expect(saved).toHaveLength(2);
      expect(new Set(saved.map((row) => row.product))).toEqual(
        new Set(["Comb A"]),
      );
    });

    // And the product cell offers only campaigns that exist.
    const options = Array.from(
      (screen.getAllByLabelText("产品名称")[0] as HTMLSelectElement).options,
    ).map((option) => option.value);
    expect(options).toEqual(["Comb A"]);
  });
});

describe("P2 details from the deep pass", () => {
  it("offers the DeepSeek reply button once, in the column that has the 重点 field", async () => {
    const user = userEvent.setup();
    seedTikTokCampaignFor("智能宠物饮水机");
    seedCreators([
      creatorRow({
        id: "one",
        username: "one_creator",
        currentStatus: "Replied",
        trackingStatus: "Replied",
        lastCreatorResponse: "Sure.",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);

    // There were two, wired to the same handler; the one in the 达人回复 column
    // pointed at a field that lives in the other column.
    expect(
      screen.getAllByRole("button", { name: "根据上方重点生成英文回复" }),
    ).toHaveLength(1);
  });

  it("states the processing outcome once, not three times over", async () => {
    const user = userEvent.setup();
    seedTikTokCampaignFor("智能宠物饮水机");
    seedCreators([
      creatorRow({
        id: "one",
        username: "one_creator",
        currentStatus: "Delivered",
        sampleShippingStatus: "Delivered",
        sampleDeliveredDate: "2026-06-01",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await user.click(screen.getByRole("button", { name: "标记为已发送" }));

    await waitFor(() =>
      expect(
        screen.getAllByText("已记录处理结果。").length,
      ).toBeLessThanOrEqual(1),
    );
  });

  it("puts you at the top of the page you switch to", async () => {
    const user = userEvent.setup();
    seedCreators([creatorRow({ id: "one", username: "one_creator" })]);

    render(<App />);
    const scroller = document.scrollingElement ?? document.documentElement;
    scroller.scrollTop = 900;

    await goTo(user, /设置/);

    expect(scroller.scrollTop).toBe(0);
  });

  it("marks the open page for assistive tech, not just with a colour", async () => {
    const user = userEvent.setup();
    seedCreators([creatorRow({ id: "one", username: "one_creator" })]);

    render(<App />);
    await goTo(user, /样品追踪/);

    const nav = screen.getByRole("navigation", { name: "主导航" });
    const current = within(nav)
      .getAllByRole("button")
      .filter((button) => button.getAttribute("aria-current") === "page");
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain("样品追踪");
  });

  it("reads a future delivery date as an arrival, not a negative age", async () => {
    const user = userEvent.setup();
    const inTwoDays = new Date(Date.now() + 2 * 86400000)
      .toISOString()
      .slice(0, 10);
    seedCreators([
      creatorRow({
        id: "transit",
        username: "transit_creator",
        currentStatus: "Sample Shipped",
        sampleShippingStatus: "Sample Shipped",
        sampleDeliveredDate: inTwoDays,
      }),
    ]);

    render(<App />);
    await goTo(user, /样品追踪/);

    expect(screen.getByText("预计 2 天后到")).toBeInTheDocument();
    expect(screen.queryByText("-2")).not.toBeInTheDocument();
  });

  it("edits video progress in one form instead of four prompts in a row", async () => {
    const user = userEvent.setup();
    const prompt = vi.spyOn(window, "prompt");
    seedTikTokCampaignFor("智能宠物饮水机");
    seedCreators([
      creatorRow({
        id: "one",
        username: "one_creator",
        currentStatus: "Delivered",
        sampleShippingStatus: "Delivered",
        sampleDeliveredDate: "2026-06-01",
        videoProgress: "0/2",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人跟进中心/);
    await user.click(screen.getByRole("button", { name: "手动更新视频进度" }));

    expect(prompt).not.toHaveBeenCalled();
    expect(screen.getByLabelText("视频进度")).toBeInTheDocument();

    // Cancelling keeps the row untouched, where the old chain could lose three
    // answers on the fourth dialog.
    await user.click(screen.getByRole("button", { name: "取消" }));
    expect(screen.queryByLabelText("视频进度")).not.toBeInTheDocument();
  });

  it("keeps a creator's contact channel to what the campaign platform allows", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      CAMPAIGNS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "ig-serum",
          storeName: "默认店铺",
          productName: "Glow Serum",
          platform: "instagram",
          sellingPoints: "",
          requirements: [],
          keyContentPoints: [],
          avoidShots: "",
          videoCount: "2",
          videoLength: "",
          tagRequirement: "",
          productLink: "",
          referenceLinks: [],
          defaultMessageSetting: "",
          notes: "",
        },
      ]),
    );
    seedCreators([
      creatorRow({
        id: "ig",
        username: "ig_creator",
        product: "Glow Serum",
        contactMethod: "TikTok DM",
      }),
    ]);

    render(<App />);
    await goTo(user, /达人数据库/);

    const channel = screen.getAllByLabelText(
      "联系渠道",
    )[0] as HTMLSelectElement;
    expect(channel.tagName).toBe("SELECT");
    const options = Array.from(channel.options).map((option) => option.value);
    // The stale TikTok value stays selectable rather than being reassigned
    // behind the operator's back, but it is labelled for what it is.
    expect(options).toContain("Instagram DM");
    expect(
      Array.from(channel.options).find((o) => o.value === "TikTok DM")
        ?.textContent,
    ).toContain("该平台不支持");
  });

  it("gives the free demo a way to buy, not only a way out", () => {
    window.history.replaceState({}, "", "/?demo=1");
    render(<App />);

    expect(screen.getByRole("link", { name: /去开通/ })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "退出演示模式" }),
    ).toBeInTheDocument();
    window.history.replaceState({}, "", "/");
  });

  it("shows real logistics and ad material in the demo instead of a wall of dashes", async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/?demo=1");
    render(<App />);

    await goTo(user, /样品追踪/);
    expect(screen.getAllByText(/USPS|UPS|FedEx/).length).toBeGreaterThan(0);

    await goTo(user, /投流素材库/);
    expect(screen.getAllByText(/tiktok\.com/).length).toBeGreaterThan(0);
    expect(
      screen.getByRole("button", { name: "产品演示" }),
    ).toBeInTheDocument();
    window.history.replaceState({}, "", "/");
  });
});

describe("team collaboration", () => {
  /**
   * A boss and one employee, already saved, which is the state the assignment
   * controls appear in. The seat limit is passed straight through, so this
   * says nothing about which plan the app thinks it is on.
   */
  function seedTeam(employeeName = "小林"): {
    team: Team;
    ownerId: string;
    employeeId: string;
  } {
    const outcome = addMember(
      createDefaultTeam("老板"),
      { name: employeeName },
      5,
    );
    if (!outcome.ok) throw new Error(outcome.error);
    const members = activeMembers(outcome.team);
    saveTeam(outcome.team);
    return {
      team: outcome.team,
      ownerId: members.find((member) => member.role === "owner")!.id,
      employeeId: members.find((member) => member.role === "member")!.id,
    };
  }

  it("keeps the database exactly as it was for someone working alone", async () => {
    const user = userEvent.setup();
    seedCreators([creatorRow({ id: "solo", username: "solo_creator" })]);
    render(<App />);
    await goTo(user, /达人数据库/);

    const headers = within(screen.getByRole("table"))
      .getAllByRole("columnheader")
      .map((header) => header.textContent ?? "");
    expect(headers).not.toContain("负责人");
    expect(screen.queryByLabelText("负责人筛选")).toBeNull();
    expect(screen.queryByLabelText("批量指派负责人")).toBeNull();
  });

  it("assigns a creator to a member and filters the database down to them", async () => {
    const user = userEvent.setup();
    const { employeeId } = seedTeam();
    seedCreators([
      creatorRow({ id: "a", username: "alpha_creator" }),
      creatorRow({ id: "b", username: "beta_creator" }),
    ]);
    render(<App />);
    await goTo(user, /达人数据库/);

    await user.selectOptions(
      screen.getByLabelText("负责人：alpha_creator"),
      employeeId,
    );
    await user.selectOptions(screen.getByLabelText("负责人筛选"), employeeId);

    expect(screen.getByDisplayValue("alpha_creator")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("beta_creator")).toBeNull();
  });

  it("hands a batch of creators over in one go", async () => {
    const user = userEvent.setup();
    const { employeeId } = seedTeam();
    seedCreators([
      creatorRow({ id: "a", username: "alpha_creator" }),
      creatorRow({ id: "b", username: "beta_creator" }),
    ]);
    render(<App />);
    await goTo(user, /达人数据库/);

    await user.click(screen.getByLabelText("选择 alpha_creator"));
    await user.click(screen.getByLabelText("选择 beta_creator"));
    await user.selectOptions(
      screen.getByLabelText("批量指派负责人"),
      employeeId,
    );
    await user.click(screen.getByRole("button", { name: "批量指派" }));

    expect(screen.getByText(/已把 2 位达人指派给 小林/)).toBeInTheDocument();
    expect(screen.getByLabelText("负责人：alpha_creator")).toHaveValue(
      employeeId,
    );
    expect(screen.getByLabelText("负责人：beta_creator")).toHaveValue(
      employeeId,
    );
  });

  it("shows a narrowed member only the creators assigned to them", async () => {
    const user = userEvent.setup();
    const { team, employeeId } = seedTeam();
    // Take away 查看全部达人 and sit at that member's screen.
    const narrowed = toggleMemberPermission(
      team,
      employeeId,
      "view_all_creators",
    );
    saveTeam({ ...narrowed, currentMemberId: employeeId });
    seedCreators([
      creatorRow({
        id: "mine",
        username: "mine_creator",
        assigneeId: employeeId,
        assigneeName: "小林",
      }),
      creatorRow({ id: "theirs", username: "theirs_creator" }),
    ]);
    render(<App />);
    await goTo(user, /达人数据库/);

    expect(screen.getByDisplayValue("mine_creator")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("theirs_creator")).toBeNull();
  });

  it("hides the product settings from a member who may not change them", async () => {
    const user = userEvent.setup();
    const { team, employeeId } = seedTeam();
    saveTeam({ ...team, currentMemberId: employeeId });
    seedCreators([creatorRow({ id: "a", username: "alpha_creator" })]);
    render(<App />);
    await goTo(user, /设置/);

    expect(
      screen.getByText(/没有「修改产品项目设置」权限/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "清空当前数据" })).toBeNull();
  });

  it("records who sent the message in the creator's history", async () => {
    const user = userEvent.setup();
    const { team, employeeId } = seedTeam();
    saveTeam({ ...team, currentMemberId: employeeId });
    seedCreators([creatorRow({ id: "a", username: "alpha_creator" })]);
    render(<App />);
    await goTo(user, /达人跟进中心/);

    await user.click(screen.getByRole("button", { name: "生成话术" }));
    await user.click(screen.getByRole("button", { name: "标记为已发送" }));

    const saved = JSON.parse(
      window.localStorage.getItem(CREATOR_ROWS_STORAGE_KEY) ?? "[]",
    ) as CreatorRow[];
    const sent = saved[0].followUpHistory?.find(
      (entry) => entry.action === "Message Sent",
    );
    expect(sent?.actorName).toBe("小林");
    expect(sent?.actorId).toBe(employeeId);
  });

  it("adds a member on the team plan and counts the seat", async () => {
    vi.stubEnv("VITE_DEFAULT_PLAN", "team");
    const user = userEvent.setup();
    render(<App />);
    await goTo(user, /团队协作/);

    expect(screen.getByText(/当前套餐：/)).toHaveTextContent("团队套餐");
    await user.type(screen.getByLabelText("成员名字"), "小周");
    await user.click(screen.getByRole("button", { name: "添加成员" }));

    expect(screen.getByDisplayValue("小周")).toBeInTheDocument();
    expect(screen.getByText(/席位 2 \/ 5/)).toBeVisible();
    vi.unstubAllEnvs();
  });

  it("offers the upgrade rather than a broken form on the personal plan", async () => {
    const user = userEvent.setup();
    render(<App />);
    await goTo(user, /团队协作/);

    expect(screen.getByText(/当前套餐：/)).toHaveTextContent(
      "当前套餐：个人套餐，席位 1 / 1",
    );
    expect(screen.getByText(/个人套餐只有你自己一个席位/)).toBeVisible();
    expect(screen.getByRole("button", { name: "添加成员" })).toBeDisabled();
  });
});

describe("the account corner", () => {
  it("sits in the sidebar and opens on click", async () => {
    const user = userEvent.setup();
    render(<App />);

    // Rendered without the gate's provider, which is what a license-key
    // session looks like: unlocked, but no account behind it.
    const trigger = screen.getByRole("button", { name: /卡密用户/ });
    expect(
      trigger.closest("aside.sidebar"),
      "the corner belongs to the sidebar, not the page",
    ).not.toBeNull();

    await user.click(trigger);
    expect(screen.getByRole("dialog", { name: "账号" })).toBeVisible();
    expect(screen.getByText(/没有绑定账号/)).toBeVisible();
  });

  it("changes the theme from the corner and remembers it", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /卡密用户/ }));
    await user.click(screen.getByRole("radio", { name: "深色" }));

    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(
      window.localStorage.getItem("tiktok-creator-sop-tool.theme.v1"),
    ).toBe("dark");
  });

  it("no longer offers 外观 on the settings page", async () => {
    const user = userEvent.setup();
    render(<App />);
    await goTo(user, /设置/);

    expect(screen.queryByRole("heading", { name: "外观" })).toBeNull();
  });
});
