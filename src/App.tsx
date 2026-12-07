import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  applyAssignee,
  buildDuplicateImportSummary,
  clearSavedCreatorRows,
  copyCreatorBaseFields,
  creatorIdentityKeys,
  countActiveCreatorSamples,
  createBlankCreatorRow,
  downloadCreatorRowsCsv,
  getDuplicateCheck,
  normalizeCreatorRowStore,
  loadCreatorRows,
  saveCreatorRows,
  updateCreatorField,
  type EditableCreatorField,
} from "./creatorData";
import { parseCreatorFile } from "./fileParser";
import {
  analyzeCreators,
  compareTasks,
  daysSince,
  isDeliveredLogisticsStatus,
  isInTransitLogisticsStatus,
  normalizeVideoProgress,
  parseRequiredVideos,
} from "./sopRules";
import {
  defaultCollaborationTerms,
  defaultCreatorFilmingRequirements,
  generateMessage,
  toEnglishRequirement,
  type CreatorFilmingRequirements,
  type ReplyTone,
} from "./messageGenerator";
import { DEFAULT_CREATOR_TIER, type CreatorTier } from "./messageVariants";
import {
  detectProductCategory,
  getProductCategory,
  translateContentPointsDetailed,
  translateProductName,
  type ProductCategoryId,
} from "./productCategories";
import {
  ALL_STORES,
  DEFAULT_STORE_ID,
  DEFAULT_STORE_NAME,
  campaignIdentity,
  campaignIdFromName,
  campaignToFilmingRequirements,
  createCampaignFromName,
  loadCampaigns,
  mergeDetectedCampaigns,
  productIdForCampaign,
  rowMatchesCampaignIdentity,
  saveCampaigns,
  normalizeStoreId,
  normalizeStoreName,
  storeIdFromName,
  currentRoundOf,
  roundOf,
  rowsInRound,
} from "./campaignData";
import type {
  Campaign,
  Channel,
  CreatorRow,
  GeneratedMessage,
  Platform,
  Task,
} from "./types";
import { CreatorDatabasePage } from "./features/creators/CreatorDatabasePage";
import type {
  CreatorDatabaseRowView,
  CreatorStatusOption,
} from "./features/creators/creatorDatabaseTypes";
import type {
  CampaignSettingsOption,
  CampaignSettingsTargetView,
  CampaignStoreCleanupView,
} from "./features/campaigns/campaignSettingsTypes";
import { DashboardPage } from "./features/dashboard/DashboardPage";
import { SettingsPage } from "./features/settings/SettingsPage";
import { RoundReviewPage } from "./features/rounds/RoundReviewPage";
import type { RoundSummary } from "./features/rounds/roundReviewTypes";
import { exitDemoModeUrl, isDemoMode } from "./demoMode";
import {
  accountAccessToken,
  currentSession,
  loadAccountEntitlement,
} from "./account";
import {
  initialEntitlement,
  PLAN_LABELS,
  type Entitlement,
} from "./entitlement";
import {
  ASSIGNEE_FILTER_ALL,
  activeMembers,
  addMember as addTeamMember,
  canSeeAssignment,
  currentMember,
  hasPermission,
  loadTeam,
  matchMemberByName,
  matchesAssigneeFilter,
  memberById,
  memberLabel,
  removeMember as removeTeamMember,
  renameMember as renameTeamMember,
  saveTeam,
  seatUsage,
  setCurrentMember as setCurrentTeamMember,
  toggleMemberPermission,
  TEAM_PERMISSIONS,
  type Team,
  type TeamPermissionId,
} from "./team";
import { TeamPage } from "./features/team/TeamPage";
import { useCloudSync } from "./cloud/useCloudSync";
import { AccountMenu } from "./features/account/AccountMenu";
import { useAccountAccess } from "./features/access/accountContext";
import type { TeamMemberView } from "./features/team/teamTypes";
import {
  campaignPlatform,
  channelsForPlatform,
  fieldsNamingOtherPlatform,
  linkRequirementFallback,
  linkRequirementFallbackZh,
  platformLabel,
  platformSpec,
  resolveChannelForPlatform,
} from "./platforms";
import { activeLicenseKey } from "./license";
import {
  applyThemePreference,
  loadThemePreference,
  saveThemePreference,
  type ThemePreference,
} from "./theme";
import { licenseSalesInfo } from "./licenseSalesInfo";
import type { SettingsPromptHelperField } from "./features/settings/settingsTypes";
import type {
  DashboardCampaignCardView,
  DashboardCreatorView,
  DashboardMetricCardView,
  WorkbenchFilterKey,
} from "./features/dashboard/dashboardTypes";
import type {
  MessageComposerProps,
  VideoProgressDraft,
} from "./features/messaging/messageComposerTypes";
import "./styles.css";

const FILMING_REQUIREMENTS_STORAGE_KEY = "tiktokCreatorSop.filmingRequirements";

const creatorStatuses = [
  "Not Contacted",
  "Invited",
  "Replied",
  "Sample Requested",
  "Sample Approved",
  "Sample Shipped",
  "Delivered",
  "Waiting Video",
  "Posted",
  "Need Revision",
  "Product Tag Missing",
  "Ready for Ads",
  "Spark Ads Requested",
  "Completed",
  "Lost",
] as const;

type CreatorStatus = (typeof creatorStatuses)[number];
type ModuleKey =
  | "dashboard"
  | "creators"
  | "templates"
  | "samples"
  | "followup"
  | "rounds"
  | "review"
  | "ads"
  | "team"
  | "settings";
type Toast = { tone: "success" | "warning"; text: string } | null;
type DeepSeekAction = "translate_creator_reply" | "generate_personalized_reply";
type MessageSource = "local" | "deepseek";
type MessageOverride = { message: GeneratedMessage; source: MessageSource };
type PendingDuplicateAdd = { draft: CreatorRow; existing: CreatorRow } | null;
type DeepSeekTranslateResult = { chineseTranslation: string };
type DeepSeekGenerateResult = {
  englishMessage: string;
  chineseExplanation: string;
  detectedIntent: string;
  recommendedTrackingStatus: string;
};

type TemplateForm = {
  creatorName: string;
  productName: string;
  sellingPoint: string;
  requirement: string;
  length: string;
  videos: string;
  tagRequirement: string;
  trackingNumber: string;
  deadline: string;
};

const emptyTemplateForm: TemplateForm = {
  creatorName: "",
  productName: defaultCreatorFilmingRequirements.productName,
  sellingPoint: "",
  // Left blank rather than seeded with pet- and TikTok-specific wording: the
  // form is refilled from the selected campaign, and a stale default is how a
  // beauty campaign ended up asking for a real pet on camera.
  requirement: "",
  length: "40s+",
  videos: "2",
  tagRequirement: "",
  trackingNumber: "",
  deadline: "",
};

const statusLabels: Record<CreatorStatus, string> = {
  "Not Contacted": "未联系",
  Invited: "已邀约",
  Replied: "已回复",
  "Sample Requested": "申请样品",
  "Sample Approved": "样品已通过",
  "Sample Shipped": "样品已寄出",
  Delivered: "样品已签收",
  "Waiting Video": "等待视频",
  Posted: "已发布",
  "Need Revision": "需修改",
  "Product Tag Missing": "未挂商品卡",
  "Ready for Ads": "可投流",
  "Spark Ads Requested": "已申请 Spark Ads",
  Completed: "合作完成",
  Lost: "合作失败",
};

const templateFieldLabels: Record<keyof TemplateForm, string> = {
  creatorName: "达人名称",
  productName: "产品名称",
  sellingPoint: "产品卖点",
  requirement: "拍摄要求",
  length: "视频时长",
  videos: "视频数量",
  tagRequirement: "挂车 / Tag 要求",
  trackingNumber: "物流单号",
  deadline: "截止时间",
};

type TemplateMessage = {
  name: string;
  english: string;
  chinese: string;
};

const navIcons: Record<ModuleKey, string> = {
  dashboard: "⌁",
  creators: "◌",
  templates: "✦",
  samples: "◇",
  followup: "↗",
  rounds: "⟳",
  review: "✓",
  ads: "◆",
  team: "⚇",
  settings: "⚙",
};

/**
 * Nav is grouped rather than flat. Nine items was already the practical
 * ceiling for a single list, and this tool is growing — more features, and
 * eventually other platforms beyond TikTok. Groups give those somewhere to
 * land without the sidebar becoming a wall of equally-weighted links.
 */
const navGroups: Array<{ label: string; keys: ModuleKey[] }> = [
  { label: "每日跟进", keys: ["dashboard", "followup"] },
  { label: "数据库", keys: ["creators"] },
  { label: "达人管理", keys: ["rounds", "samples"] },
  { label: "内容与投放", keys: ["templates", "review", "ads"] },
  { label: "系统设置", keys: ["team", "settings"] },
];

/**
 * The section a screen sits in. Used as its eyebrow, so the line above each
 * page title says where you are rather than repeating the product name — which
 * also stops that line from naming a single platform.
 */
function sectionLabelFor(moduleKey: ModuleKey): string {
  return navGroups.find((group) => group.keys.includes(moduleKey))?.label ?? "";
}

const navItems: Array<{ key: ModuleKey; label: string; helper: string }> = [
  { key: "dashboard", label: "今日工作台", helper: "产品优先日常跟进" },
  { key: "followup", label: "达人跟进中心", helper: "同工作台处理队列" },
  { key: "creators", label: "达人数据库", helper: "搜索、筛选、批量更新" },
  { key: "rounds", label: "轮次复盘", helper: "历史轮次与未完成达人" },
  { key: "samples", label: "样品追踪", helper: "物流与到货跟进" },
  { key: "templates", label: "沟通话术模板", helper: "标准英文话术库" },
  { key: "review", label: "内容审核", helper: "视频验收清单" },
  { key: "ads", label: "投流素材库", helper: "可投流 UGC 素材" },
  { key: "team", label: "团队协作", helper: "成员、权限与分工" },
  { key: "settings", label: "设置", helper: "数据与 SOP 默认值" },
];

function loadFilmingRequirements(): CreatorFilmingRequirements {
  if (typeof window === "undefined") return defaultCreatorFilmingRequirements;
  if (isDemoMode()) return defaultCreatorFilmingRequirements;

  const savedRequirements = window.localStorage.getItem(
    FILMING_REQUIREMENTS_STORAGE_KEY,
  );
  if (!savedRequirements) return defaultCreatorFilmingRequirements;

  try {
    const parsedRequirements = JSON.parse(
      savedRequirements,
    ) as Partial<CreatorFilmingRequirements>;
    return {
      ...defaultCreatorFilmingRequirements,
      ...parsedRequirements,
      productName:
        typeof parsedRequirements.productName === "string" &&
        parsedRequirements.productName.trim()
          ? parsedRequirements.productName
          : defaultCreatorFilmingRequirements.productName,
      requirements: Array.isArray(parsedRequirements.requirements)
        ? parsedRequirements.requirements.filter(Boolean)
        : defaultCreatorFilmingRequirements.requirements,
      keyContentPoints: Array.isArray(parsedRequirements.keyContentPoints)
        ? parsedRequirements.keyContentPoints.filter(Boolean)
        : defaultCreatorFilmingRequirements.keyContentPoints,
      referenceLinks: Array.isArray(parsedRequirements.referenceLinks)
        ? parsedRequirements.referenceLinks.filter(Boolean)
        : [],
    };
  } catch {
    return defaultCreatorFilmingRequirements;
  }
}

function todayString() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function normalizeListText(value: string): string[] {
  return value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
}

function listToText(value: string[] | undefined): string {
  return (value ?? []).join("\n");
}

function displayName(row: Pick<CreatorRow, "username">): string {
  return row.username.trim() || "未命名达人";
}

function creatorHandle(row: Pick<CreatorRow, "username">): string {
  const name = displayName(row);
  return name === "未命名达人" || name.startsWith("@") ? name : `@${name}`;
}

function displayStatus(status: CreatorStatus): string {
  return statusLabels[status] ?? status;
}

function priorityLabel(task: Task): string {
  return task.priority === "Highest"
    ? "最高"
    : task.priority === "High"
      ? "高"
      : task.priority === "Medium"
        ? "中"
        : "低";
}

function isHandledToday(task: Task) {
  const today = todayString();
  const handledActions = [
    "Message Sent",
    "No Reply",
    "Skipped Today",
    "Creator Replied",
    "Video Posted",
    "Completed",
    "Failed",
  ];
  return (
    task.lastHandledDate === today ||
    task.lastMessageSentAt === today ||
    task.followUpHistory?.some(
      (entry) => entry.date === today && handledActions.includes(entry.action),
    )
  );
}

/**
 * Rows saved while a sample was still in transit keep saying so even after the
 * expected arrival date passes. Applied when rows are first loaded rather than
 * from an effect, so the first render already shows the corrected state instead
 * of causing a second one.
 */
function markArrivedSamplesDelivered(rows: CreatorRow[]): CreatorRow[] {
  const today = todayString();
  const specialStatus =
    /lost|returned|canceled|failed|completed|合作失败|合作完成|已归档/i;
  let changed = false;

  const nextRows = rows.map((row) => {
    if (
      row.archivedAt ||
      specialStatus.test(
        `${row.currentStatus} ${row.sampleShippingStatus} ${row.trackingStatus ?? ""}`,
      )
    )
      return row;
    if (
      !isInTransitLogisticsStatus(row.sampleShippingStatus) ||
      !row.sampleDeliveredDate ||
      row.sampleDeliveredDate > today
    )
      return row;

    changed = true;
    return {
      ...row,
      sampleShippingStatus: row.sampleShippingStatus.match(/[㐀-鿿]/)
        ? "已签收"
        : "Delivered",
      currentStatus: "Delivered",
      trackingStatus: "确认样品是否收到 / 确认拍摄计划",
      lastMessageScenario: "确认样品是否收到 / 确认拍摄计划",
      nextFollowUpDate: today,
      followUpHistory: [
        ...(row.followUpHistory ?? []),
        {
          date: today,
          action: "Creator Replied" as const,
          note: "系统根据样品到货日期自动更新为 Delivered。",
        },
      ],
    };
  });

  return changed ? nextRows : rows;
}

function priorityActionLabel(task: Task): string {
  if (task.priority === "Highest") return "必须处理";
  if (task.priority === "High") return "待跟进";
  if (task.priority === "Medium") return "轻跟进";
  return "稍后复查";
}

function containsChinese(value: string): boolean {
  return /[\u3400-\u9fff]/.test(value);
}

function outgoingEnglishValue(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed || containsChinese(trimmed)) return fallback;
  return trimmed;
}

/**
 * The same guard, for clauses a message can do without. Returning "" lets the
 * caller drop the clause; a bracketed placeholder in an outgoing English
 * message is worse than not mentioning the thing at all.
 */
function outgoingEnglishText(value: string): string {
  const trimmed = value.trim();
  return !trimmed || containsChinese(trimmed) ? "" : trimmed;
}

function joinEnglishList(items: string[]): string {
  const parts = items.filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

function safeLower(value: string | undefined) {
  return (value ?? "").trim().toLowerCase();
}

function parseRequiredVideoCountText(value: string | undefined): number | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const parsed = Number.parseInt(trimmed, 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  const parsed = parseRequiredVideos(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function campaignRequiredVideoCount(
  campaign: Campaign,
  fallback: CreatorFilmingRequirements,
): number {
  return (
    parseRequiredVideoCountText(campaign.videoCount) ??
    parseRequiredVideos(campaignToFilmingRequirements(campaign, fallback))
  );
}

function campaignOptionValue(campaign: Campaign): string {
  return campaignIdentity(
    normalizeStoreId(campaign.storeId, campaign.storeName),
    campaign.id,
  );
}

function campaignSelectValue(campaign: Campaign): string {
  return campaignOptionValue(campaign);
}

function campaignLabel(campaign: Campaign, showStore = true): string {
  return showStore
    ? `${normalizeStoreName(campaign.storeName)} · ${campaign.productName}`
    : campaign.productName;
}

function rowStoreId(row: CreatorRow): string {
  return normalizeStoreId(row.storeId, row.storeName);
}

function rowMatchesStore(row: CreatorRow, selectedStore: string): boolean {
  return selectedStore === ALL_STORES || rowStoreId(row) === selectedStore;
}

function rowMatchesCampaign(row: CreatorRow, campaign: Campaign): boolean {
  return rowMatchesCampaignIdentity(row, campaign);
}

function hasAny(value: string, terms: string[]) {
  const normalized = safeLower(value);
  return terms.some((term) => normalized.includes(term));
}

function isCurrentWeek(dateValue: string) {
  if (!dateValue) return false;
  const date = new Date(`${dateValue}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return false;
  const now = new Date();
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const day = today.getUTCDay() || 7;
  const weekStart = new Date(today);
  weekStart.setUTCDate(today.getUTCDate() - day + 1);
  const weekEnd = new Date(weekStart);
  weekEnd.setUTCDate(weekStart.getUTCDate() + 7);
  return date >= weekStart && date < weekEnd;
}

function videoProgressCounts(
  row: Pick<CreatorRow, "videoProgress">,
  requiredVideos: number,
) {
  const progress = normalizeVideoProgress(row.videoProgress, requiredVideos);
  return {
    posted: progress.postedCount ?? 0,
    required: progress.requiredVideos ?? requiredVideos,
  };
}

function isSampleDeliveredForVideo(row: CreatorRow, requiredVideos: number) {
  return ["Delivered", "Waiting Video"].includes(
    inferStatus(row, requiredVideos),
  );
}

function isSampleInTransitForDaily(row: CreatorRow, requiredVideos: number) {
  return inferStatus(row, requiredVideos) === "Sample Shipped";
}

function inferStatus(row: CreatorRow, requiredVideos: number): CreatorStatus {
  const status = safeLower(row.currentStatus);
  const progress = normalizeVideoProgress(row.videoProgress, requiredVideos);
  const notes = safeLower(row.notes);
  const tracking = safeLower(row.trackingStatus);

  if (
    hasAny(status, ["lost", "failed", "cancel", "失败"]) ||
    hasAny(tracking, ["failed", "失败"])
  )
    return "Lost";
  if (
    hasAny(status, ["completed", "complete", "已完成", "合作完成", "完成"]) ||
    hasAny(tracking, ["completed", "合作完成", "完成"])
  )
    return "Completed";
  if (hasAny(status, ["spark"])) return "Spark Ads Requested";
  if (
    hasAny(status, ["ready for ads"]) ||
    hasAny(notes, ["ready for ads", "high ctr", "投流"])
  )
    return "Ready for Ads";
  if (
    hasAny(status, ["tag missing"]) ||
    hasAny(notes, ["product tag missing", "missing product card", "未挂"])
  )
    return "Product Tag Missing";
  if (hasAny(status, ["revision", "revise", "修改"])) return "Need Revision";
  if (
    typeof progress.postedCount === "number" &&
    progress.postedCount >= requiredVideos
  )
    return "Completed";
  if ((progress.postedCount ?? 0) > 0 || hasAny(status, ["posted"]))
    return "Posted";
  if (hasAny(status, ["waiting video", "waiting for video"]))
    return "Waiting Video";
  if (
    isDeliveredLogisticsStatus(row.sampleShippingStatus) ||
    hasAny(status, [
      "delivered",
      "已签收",
      "已到货",
      "waiting video",
      "等待视频",
    ])
  )
    return "Delivered";
  if (
    isInTransitLogisticsStatus(row.sampleShippingStatus) ||
    hasAny(status, ["sample shipped", "in transit", "运输中", "已发货"])
  )
    return "Sample Shipped";
  if (hasAny(status, ["approved"])) return "Sample Approved";
  if (hasAny(status, ["sample requested", "requested"]))
    return "Sample Requested";
  if (
    hasAny(status, ["replied"]) ||
    tracking === "replied" ||
    tracking === "reply pending"
  )
    return "Replied";
  if (
    hasAny(status, ["invited", "contacted", "followed up"]) ||
    tracking === "followed up"
  )
    return "Invited";
  return "Not Contacted";
}

function statusTone(status: CreatorStatus) {
  return `status-pill status-${status.toLowerCase().replace(/\s+/g, "-")}`;
}

/**
 * Whether a creator delivered what the round asked for. Same rule the follow-up
 * engine uses: an explicit Completed status, or enough posted videos.
 */
function isRoundCreatorCompleted(
  row: CreatorRow,
  requiredVideos: number,
): boolean {
  if (hasAny(`${row.currentStatus} ${row.trackingStatus ?? ""}`, ["completed"]))
    return true;
  const posted = normalizeVideoProgress(
    row.videoProgress,
    requiredVideos,
  ).postedCount;
  return typeof posted === "number" && posted >= requiredVideos;
}

function isArchivedCollaboration(
  row: Pick<CreatorRow, "archivedAt" | "currentStatus" | "trackingStatus">,
): boolean {
  return Boolean(
    row.archivedAt ||
    hasAny(`${row.currentStatus} ${row.trackingStatus ?? ""}`, [
      "completed",
      "complete",
      "已完成",
      "合作完成",
      "failed",
      "lost",
      "失败",
      "归档",
    ]),
  );
}

function isActiveDailyCollaboration(
  row: CreatorRow,
  requiredVideos: number,
): boolean {
  const status = inferStatus(row, requiredVideos);
  return (
    !isArchivedCollaboration(row) && status !== "Completed" && status !== "Lost"
  );
}

function parseNumberFromNotes(notes: string, keys: string[]): string {
  for (const key of keys) {
    const expression = new RegExp(`${key}\\s*[:：]\\s*([^,;\\n]+)`, "i");
    const match = notes.match(expression);
    if (match?.[1]) return match[1].trim();
  }
  return "—";
}

function creatorType(row: CreatorRow) {
  return parseNumberFromNotes(row.notes, ["niche", "creator type", "type"]) ===
    "—"
    ? "Pet / UGC"
    : parseNumberFromNotes(row.notes, ["niche", "creator type", "type"]);
}

function followerCount(row: CreatorRow) {
  return parseNumberFromNotes(row.notes, [
    "followers",
    "follower count",
    "粉丝",
  ]);
}

function avgViews(row: CreatorRow) {
  return parseNumberFromNotes(row.notes, [
    "avg views",
    "average views",
    "播放",
  ]);
}

function gmvRange(row: CreatorRow) {
  return parseNumberFromNotes(row.notes, ["gmv", "gmv range"]);
}

function daysDelivered(row: CreatorRow) {
  return row.sampleDeliveredDate ? daysSince(row.sampleDeliveredDate) : null;
}

/**
 * A delivery date in the future is a scheduled arrival, not a negative age.
 * The column printed the raw difference, so a sample still in transit read
 * "签收后天数 -2", which looks like a bug in the tool rather than a date.
 */
function deliveredDaysLabel(row: CreatorRow): string {
  const days = daysDelivered(row);
  if (days === null) return "—";
  if (days < 0) return `预计 ${Math.abs(days)} 天后到`;
  if (days === 0) return "今天签收";
  return String(days);
}

function sampleHint(row: CreatorRow, requiredVideos: number) {
  const status = inferStatus(row, requiredVideos);
  const deliveredDays = daysDelivered(row);
  const progress = normalizeVideoProgress(row.videoProgress, requiredVideos);

  if (status === "Sample Shipped") return "已寄出但未签收：确认物流是否卡住。";
  if (
    status === "Delivered" &&
    deliveredDays !== null &&
    deliveredDays >= 5 &&
    (progress.postedCount ?? 0) === 0
  )
    return "已签收 5 天未发布：催发视频并确认拍摄计划。";
  if (status === "Delivered" && deliveredDays !== null && deliveredDays >= 3)
    return "已签收 3 天未回复：发送签收后跟进。";
  if (status === "Lost") return "达人取消合作：确认是否需退样。";
  return "按下一次跟进日期复查。";
}

/**
 * What the template library needs to turn a campaign's Chinese configuration
 * into English a creator can read: the product category supplies the
 * vocabulary, the platform supplies the link requirement.
 */
type TemplateContext = {
  categoryId: ProductCategoryId | undefined;
  platform: Platform | undefined;
};

/** Joins the parts of a sentence that survived, dropping the ones that did not. */
function sentence(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

function buildTemplateMessages(
  form: TemplateForm,
  context: TemplateContext,
): TemplateMessage[] {
  const category = getProductCategory(context.categoryId);
  const creator = outgoingEnglishValue(form.creatorName, "[Creator Name]");

  // Every campaign field below is written in Chinese by the seller. Running
  // them through the same translators the daily workbench uses is the whole
  // point: this page used to bail out to "[Product Name]" the moment it saw a
  // Chinese character, which for a Chinese seller meant always.
  const product = translateProductName(form.productName, category.id);
  const sellingPoint = outgoingEnglishText(form.sellingPoint);
  const requirement = joinEnglishList(
    translateContentPointsDetailed(
      form.requirement.split(/[；;\n]/),
      category.id,
    ).points,
  );
  const length = toEnglishRequirement(form.length, context.platform);
  const videoCount = parseRequiredVideoCountText(form.videos);
  const videos = videoCount
    ? `${videoCount} ${videoCount === 1 ? "video" : "videos"}`
    : "";
  const tag =
    outgoingEnglishText(form.tagRequirement) ||
    linkRequirementFallback(context.platform);
  const tracking = outgoingEnglishValue(
    form.trackingNumber,
    "[Tracking Number]",
  );
  const deadline = outgoingEnglishValue(form.deadline, "[Deadline]");

  const spec = context.platform ? platformSpec(context.platform) : undefined;
  const linkReminderName = spec?.hasShop ? "提醒挂商品卡" : "提醒补产品链接";
  const adAuthEn = spec?.adAuthorizationEn ?? "ad authorization";
  const adAuthZh = spec?.adAuthorizationZh ?? "投流授权";

  return [
    {
      name: "初次邀约",
      english: sentence(
        `Hi ${creator}, we love ${category.outreachHook} and would like to invite you to collaborate on ${product}.`,
        sellingPoint && `Key selling point: ${sellingPoint}.`,
        (videos || length || tag) &&
          `The requirement is ${joinEnglishList([videos, length, tag])}.`,
        "Are you open to receiving a sample?",
      ),
      chinese: `向 ${creator} 发起首次合作邀约，说明 ${product} 的核心卖点、视频数量、时长和挂车要求，并询问是否愿意收样。`,
    },
    {
      name: "达人同意合作",
      english: sentence(
        `Amazing, ${creator}!`,
        requirement && `For ${product}, please cover: ${requirement}.`,
        (length || videos || tag) &&
          `Please ${joinEnglishList([length, videos && `publish ${videos}`, tag])}.`,
        `Deadline target: ${deadline}.`,
      ),
      chinese: `达人同意合作后，确认 ${product} 的拍摄要求、视频时长、视频数量、挂车要求和目标截止时间。`,
    },
    {
      name: "样品已寄出",
      english: `Your ${product} sample has been shipped. Tracking number: ${tracking}. Once it arrives, please try it in ${category.useCasePhrase} and share your posting plan.`,
      chinese: `通知达人样品已寄出，提供物流单号，并提醒签收后在真实使用场景中测试产品、反馈发布计划。`,
    },
    {
      name: "样品已签收跟进",
      english: `Hi ${creator}, tracking shows the ${product} sample was delivered. Could you confirm you received it and let us know your filming schedule?`,
      chinese: `物流显示已签收后，确认达人是否收到 ${product}，并推进达人给出拍摄排期。`,
    },
    {
      name: "催发视频",
      english: sentence(
        `Hi ${creator}, just checking in on the ${product} content.`,
        videos
          ? `The target is ${videos} by ${deadline}.`
          : `The target date is ${deadline}.`,
        "Please let us know if you need anything before posting.",
      ),
      chinese: `达人已收样但视频未发布时，提醒视频数量和 ${deadline} 截止时间，同时保留支持口径。`,
    },
    {
      // The link requirement is the campaign's own, so this reads correctly on
      // a platform that has no shop and no product card to attach.
      name: linkReminderName,
      english: sentence(
        "Thanks for posting! One important fix:",
        tag
          ? `for the ${product} post, please ${tag.replace(/^please\s+/i, "")}.`
          : `please add the product link for ${product} to the post.`,
      ),
      chinese: `达人已发布但没按要求放产品链接时，提醒其为 ${product} 补上。`,
    },
    {
      name: "要求修改视频",
      english: sentence(
        "Thanks for the draft/post.",
        requirement && `Could you revise it to include: ${requirement}.`,
        length
          ? `Please also ${length.replace(/^please\s+/i, "")} and avoid unsupported claims.`
          : "Please also avoid unsupported claims.",
      ),
      chinese: `视频草稿或已发布内容不符合要求时，清楚说明需要补充的拍摄点、时长要求和合规风险。`,
    },
    {
      name: `索要${adAuthZh}`,
      english: `This video looks strong for paid boosting. Could you grant ${adAuthEn} for the ${product} post?`,
      chinese: `视频表现适合投流时，向达人索要 ${product} 内容的${adAuthZh}。`,
    },
    {
      name: "合作取消",
      english: `Understood. We will cancel this collaboration for ${product}. Please confirm no further posts will be made under this campaign.`,
      chinese: `合作终止时，确认取消 ${product} 合作，并要求达人不要继续发布该 campaign 下的内容。`,
    },
    {
      name: "要求退回样品",
      english: `Since the collaboration is cancelled, please return the ${product} sample. We can share the return details and next steps.`,
      chinese: `合作取消且需要追回样品时，说明需退回 ${product} 样品，并表示会提供退回信息。`,
    },
  ];
}

function App() {
  const accountAccess = useAccountAccess();
  const [demoMode] = useState(isDemoMode);
  const [rows, setRows] = useState<CreatorRow[]>(() =>
    markArrivedSamplesDelivered(loadCreatorRows()),
  );
  /**
   * The team and who this browser is acting as. Creator rows are still local,
   * so this divides the work rather than sharing it — see `src/team.ts`.
   */
  const [team, setTeam] = useState<Team>(() => loadTeam());
  /**
   * Seats come from the plan. Everything sold so far is 个人套餐, so that is
   * what this starts as and stays as until an account says otherwise.
   */
  const [entitlement, setEntitlement] = useState<Entitlement>(() =>
    initialEntitlement(isDemoMode()),
  );
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberEmail, setNewMemberEmail] = useState("");
  const [teamError, setTeamError] = useState("");
  /** Shared by the workbench and the database, like the archive toggle is. */
  const [assigneeFilter, setAssigneeFilter] = useState(ASSIGNEE_FILTER_ALL);
  const [bulkAssigneeId, setBulkAssigneeId] = useState("");
  const [activeModule, setActiveModule] = useState<ModuleKey>("dashboard");
  /**
   * Switching pages puts you at the top of the new one — see the effect below.
   */
  function goToModule(key: ModuleKey) {
    setActiveModule(key);
  }
  const [fileName, setFileName] = useState("");
  /** Selected hook angle in the ads library, or "" for all of them. */
  const [adsHookFilter, setAdsHookFilter] = useState("");
  const [videoProgressDraft, setVideoProgressDraft] =
    useState<VideoProgressDraft | null>(null);
  /**
   * Light/dark is the one setting that is about this browser rather than the
   * business, so it lives beside the app rather than in campaign data. The
   * attribute is already on <html> by the time React mounts — see main.tsx —
   * and this only keeps the picker in step with it.
   */
  const [theme, setThemeState] = useState<ThemePreference>(loadThemePreference);
  /** The one place the preference is written; the account corner calls it. */
  const setTheme = useCallback((preference: ThemePreference) => {
    setThemeState(preference);
    saveThemePreference(preference);
    applyThemePreference(preference);
  }, []);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<Toast>(null);
  const [importSummary, setImportSummary] = useState("");
  const [pendingDuplicateAdd, setPendingDuplicateAdd] =
    useState<PendingDuplicateAdd>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<CreatorStatus | "All">(
    "All",
  );
  const [creatorTypeFilter, setCreatorTypeFilter] = useState("All");
  const [followerFilter, setFollowerFilter] = useState("All");
  const [avgViewsFilter, setAvgViewsFilter] = useState("All");
  const [gmvFilter, setGmvFilter] = useState("All");
  const [bulkStatus, setBulkStatus] = useState<CreatorStatus>("Invited");
  const [channel, setChannel] = useState<Channel>("TikTok DM");
  const [selectedCreatorId, setSelectedCreatorId] = useState("");
  /**
   * The shown message is normally derived from the selected task (see
   * `localMessage` below). This holds the exceptions — a DeepSeek result, or an
   * English edit made by hand — and is cleared to fall back to the derived one.
   */
  const [messageOverride, setMessageOverride] =
    useState<MessageOverride | null>(null);
  const [trackingStatus, setTrackingStatus] = useState("");
  const [templateCreatorId, setTemplateCreatorId] = useState("");
  const [followupSearch, setFollowupSearch] = useState("");
  const [followupUrgency, setFollowupUrgency] = useState<
    "All" | "Highest" | "High" | "Medium" | "Low"
  >("All");
  const [replyFocus, setReplyFocus] = useState("");
  const [replyRelationshipNote, setReplyRelationshipNote] = useState("");
  const [replyTone, setReplyTone] = useState<ReplyTone>("中立专业");
  const [replyGoal, setReplyGoal] = useState("");
  const [replyConcession, setReplyConcession] = useState("");
  /**
   * Which script angle the local generator should use. Reset whenever the
   * selected creator changes so a new creator starts from the default wording
   * rather than inheriting the previous creator's angle.
   */
  const [messageVariantIndex, setMessageVariantIndex] = useState(0);
  const [creatorTier, setCreatorTier] =
    useState<CreatorTier>(DEFAULT_CREATOR_TIER);
  const [templateForm, setTemplateForm] = useState<TemplateForm>(
    () => emptyTemplateForm,
  );
  // Campaign settings own the editable filming requirements now; this holds the
  // saved fallback used when no campaign is selected, and is never reassigned.
  const [filmingRequirements] = useState<CreatorFilmingRequirements>(() =>
    loadFilmingRequirements(),
  );
  const [campaigns, setCampaigns] = useState<Campaign[]>(() => loadCampaigns());
  const [selectedStore, setSelectedStore] = useState(ALL_STORES);
  const [selectedCampaign, setSelectedCampaign] = useState("ALL");
  const [expandedRound, setExpandedRound] = useState<number | null>(null);
  const [isPromptHelperOpen, setIsPromptHelperOpen] = useState(false);
  const [promptHelperForm, setPromptHelperForm] = useState({
    sellingPoints: "",
    videoCount: "",
    durationRequirement: "",
    targetSceneOrAudience: "",
    mustShowShots: "",
    avoidShots: "",
    referenceLinks: "",
  });
  const [generatedChatGptPrompt, setGeneratedChatGptPrompt] = useState("");
  const [promptCopyStatus, setPromptCopyStatus] = useState("");
  const [deepSeekLoadingAction, setDeepSeekLoadingAction] =
    useState<DeepSeekAction | null>(null);
  const [deepSeekError, setDeepSeekError] = useState("");
  const [deepSeekChineseTranslation, setDeepSeekChineseTranslation] =
    useState("");
  const [deepSeekChineseExplanation, setDeepSeekChineseExplanation] =
    useState("");
  const [workbenchFilter, setWorkbenchFilter] = useState<{
    key: WorkbenchFilterKey;
    label: string;
  } | null>(null);
  const [editedCreatorReplies, setEditedCreatorReplies] = useState<
    Record<string, string>
  >({});
  const [isTranslationExpanded, setIsTranslationExpanded] = useState(false);
  const [isTranslationEditing, setIsTranslationEditing] = useState(false);
  const [isQueueExpanded, setIsQueueExpanded] = useState(true);
  const [onlyCurrentCreator, setOnlyCurrentCreator] = useState(false);
  const [isAdvancedReplyOpen, setIsAdvancedReplyOpen] = useState(false);
  const [showNextCreatorPrompt, setShowNextCreatorPrompt] = useState(false);
  const [showProcessedToday, setShowProcessedToday] = useState(false);
  const [showArchivedCollaborations, setShowArchivedCollaborations] =
    useState(false);
  const [showArchivedProducts, setShowArchivedProducts] = useState(false);
  const [creatorSearchStatus, setCreatorSearchStatus] = useState("");
  const [lastProcessingResult, setLastProcessingResult] = useState("");
  const queueRef = useRef<HTMLElement | null>(null);
  const currentCreatorRef = useRef<HTMLDivElement | null>(null);
  const messageAreaRef = useRef<HTMLDivElement | null>(null);

  const mergedCampaigns = useMemo(
    () =>
      mergeDetectedCampaigns(
        campaigns,
        rows.map(normalizeCreatorRowStore),
        filmingRequirements,
      ),
    [campaigns, rows, filmingRequirements],
  );
  /**
   * Cloud sync, when there is an account behind this session.
   *
   * Local-first: everything above and below still reads `localStorage`
   * synchronously, and this runs beside it. The campaigns it carries are the
   * merged ones, because that is what `saveCampaigns` writes — syncing the raw
   * state would drop every campaign the importer detected.
   */
  const cloudSync = useCloudSync({
    enabled: !demoMode && Boolean(accountAccess.profile),
    userId: accountAccess.profile?.id ?? "",
    email: accountAccess.profile?.email ?? "",
    canOwnTeam: entitlement.plan === "team",
    team,
    rows,
    campaigns: mergedCampaigns,
    apply: (result) => {
      if (result.team) setTeam(result.team);
      if (result.rows) setRows(result.rows);
      if (result.campaigns) setCampaigns(result.campaigns);
    },
  });

  const stores = useMemo(() => {
    const byId = new Map<string, string>();
    rows.forEach((row) => {
      const id = rowStoreId(row);
      if (!byId.has(id)) byId.set(id, normalizeStoreName(row.storeName));
    });
    mergedCampaigns.forEach((campaign) => {
      if (campaign.archivedAt && !showArchivedProducts) return;
      const id = normalizeStoreId(campaign.storeId, campaign.storeName);
      const name = normalizeStoreName(campaign.storeName);
      if (!byId.has(id) || byId.get(id) === DEFAULT_STORE_NAME)
        byId.set(id, name);
    });
    if (byId.size === 0) byId.set(DEFAULT_STORE_ID, DEFAULT_STORE_NAME);
    return Array.from(byId, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [rows, mergedCampaigns, showArchivedProducts]);
  const storeFilteredCampaigns = useMemo(
    () =>
      mergedCampaigns.filter(
        (campaign) =>
          selectedStore === ALL_STORES ||
          normalizeStoreId(campaign.storeId, campaign.storeName) ===
            selectedStore,
      ),
    [mergedCampaigns, selectedStore],
  );
  const activeCampaigns = useMemo(
    () =>
      storeFilteredCampaigns.filter(
        (campaign) => showArchivedProducts || !campaign.archivedAt,
      ),
    [storeFilteredCampaigns, showArchivedProducts],
  );
  const showStoreLabels =
    selectedStore === ALL_STORES &&
    stores.some((store) => store.name !== DEFAULT_STORE_NAME);
  const activeCampaign =
    selectedCampaign === "ALL"
      ? undefined
      : (activeCampaigns.find(
          (campaign) => campaignOptionValue(campaign) === selectedCampaign,
        ) ??
        mergedCampaigns.find(
          (campaign) => campaignOptionValue(campaign) === selectedCampaign,
        ));
  /**
   * The campaign the Settings page edits, and the one an AI draft is generated
   * for and written back to. Generation and apply must agree on this, otherwise
   * the draft describes one product and lands on another.
   */
  const settingsTargetCampaign =
    activeCampaign ?? activeCampaigns[0] ?? mergedCampaigns[0];
  const selectedCampaignName =
    selectedCampaign === "ALL"
      ? "全部产品"
      : activeCampaign
        ? campaignLabel(activeCampaign, showStoreLabels)
        : "产品项目不可用";
  const activeFilmingRequirements = useMemo(
    () => campaignToFilmingRequirements(activeCampaign, filmingRequirements),
    [activeCampaign, filmingRequirements],
  );
  const requiredVideos = useMemo(
    () => parseRequiredVideos(activeFilmingRequirements),
    [activeFilmingRequirements],
  );
  // Memoized so the derivations below can depend on these directly instead of
  // restating their inputs, and so they are declared before their first use.
  const campaignForRow = useCallback(
    (
      row: Pick<
        CreatorRow,
        "storeId" | "storeName" | "product" | "campaignId" | "productId"
      >,
    ): Campaign | undefined =>
      mergedCampaigns.find((campaign) =>
        rowMatchesCampaignIdentity(row, campaign),
      ),
    [mergedCampaigns],
  );
  const requiredVideosForRow = useCallback(
    (row: CreatorRow): number =>
      parseRequiredVideos(
        campaignToFilmingRequirements(
          campaignForRow(row),
          activeFilmingRequirements,
        ),
      ),
    [campaignForRow, activeFilmingRequirements],
  );
  /**
   * Creators we have finished a collaboration with before, keyed by handle.
   *
   * A returning creator gets a fresh record each outreach round, so their new
   * record carries no history of its own — only a sweep across every record can
   * tell a genuine returning creator apart from someone newly added while the
   * campaign happens to sit on a later round.
   */
  const priorCollaborationHandles = useMemo(() => {
    const handles = new Set<string>();
    rows.forEach((row) => {
      const handle = row.username.trim().toLowerCase().replace(/^@/, "");
      if (!handle) return;
      const finished =
        row.archiveReason === "Completed" ||
        /completed/i.test(row.currentStatus) ||
        row.followUpHistory?.some((entry) => entry.action === "Completed");
      if (finished) handles.add(handle);
    });
    return handles;
  }, [rows]);
  const hasPriorCollaborationWith = useCallback(
    (row: CreatorRow): boolean => {
      const handle = row.username.trim().toLowerCase().replace(/^@/, "");
      if (!handle || !priorCollaborationHandles.has(handle)) return false;
      // The record that finished the earlier collaboration is not itself a
      // returning creator, so ignore a match against the row we are looking at.
      return !(
        row.archiveReason === "Completed" ||
        /completed/i.test(row.currentStatus)
      );
    },
    [priorCollaborationHandles],
  );
  /**
   * Builds the message the local rules produce for a task. Memoized and hoisted
   * above `selectedTask` so the derived `localMessage` below can depend on it.
   */
  const buildLocalMessageForTask = useCallback(
    (task: Task): GeneratedMessage =>
      generateMessage(
        task,
        channel,
        campaignToFilmingRequirements(
          campaignForRow(task),
          activeFilmingRequirements,
        ),
        replyFocus,
        {
          relationshipNote: replyRelationshipNote,
          replyTone,
          replyGoal,
          acceptableConcession: replyConcession,
        },
        {
          variantIndex: messageVariantIndex,
          creatorTier,
          hasPriorCollaboration: hasPriorCollaborationWith(task),
        },
      ),
    [
      channel,
      campaignForRow,
      activeFilmingRequirements,
      replyFocus,
      replyRelationshipNote,
      replyTone,
      replyGoal,
      replyConcession,
      messageVariantIndex,
      creatorTier,
      hasPriorCollaborationWith,
    ],
  );
  const me = useMemo(() => currentMember(team), [team]);
  /**
   * Stamped onto every history entry a person causes, so a handover can say
   * who sent what. The automatic sweeps — a sample marked delivered by date,
   * say — deliberately carry no actor: nobody did those.
   */
  const actor = useMemo(() => ({ actorId: me.id, actorName: me.name }), [me]);
  const teamMembers = useMemo(() => activeMembers(team), [team]);
  const canFollowUp = hasPermission(me, "follow_up");
  const canEditCreators = hasPermission(me, "edit_creators");
  const canImportExport = hasPermission(me, "import_export");
  const canArchiveCreators = hasPermission(me, "archive_creators");
  const canManageCampaigns = hasPermission(me, "manage_campaigns");
  const canManageMembers = hasPermission(me, "manage_members");
  /**
   * What the current member is allowed to see at all. Everything the screens
   * derive hangs off this rather than off `rows`, so a member without
   * 查看全部达人 cannot reach another person's creators through a filter, a
   * search, or the round review. `rows` itself stays whole — it is what gets
   * saved, exported, and duplicate-checked against.
   */
  const teamRows = useMemo(
    () => rows.filter((row) => canSeeAssignment(me, row.assigneeId)),
    [rows, me],
  );
  /** The 负责人 filter on top of that, which is a view and not a boundary. */
  const assigneeScopedRows = useMemo(
    () =>
      teamRows.filter((row) =>
        matchesAssigneeFilter(row.assigneeId, assigneeFilter, me.id),
      ),
    [teamRows, assigneeFilter, me.id],
  );
  const scopedRows = useMemo(
    () =>
      selectedCampaign === "ALL"
        ? assigneeScopedRows.filter(
            (row) =>
              rowMatchesStore(row, selectedStore) &&
              (showArchivedProducts || !campaignForRow(row)?.archivedAt),
          )
        : assigneeScopedRows.filter((row) =>
            activeCampaign ? rowMatchesCampaign(row, activeCampaign) : false,
          ),
    [
      assigneeScopedRows,
      selectedStore,
      selectedCampaign,
      activeCampaign,
      showArchivedProducts,
      campaignForRow,
    ],
  );
  const visibleRows = useMemo(
    () =>
      scopedRows.filter(
        (row) => showArchivedCollaborations || !isArchivedCollaboration(row),
      ),
    [scopedRows, showArchivedCollaborations],
  );
  const dailyQueueRows = useMemo(
    () =>
      visibleRows.filter((row) =>
        isActiveDailyCollaboration(row, requiredVideosForRow(row)),
      ),
    [visibleRows, requiredVideosForRow],
  );
  const tasks = useMemo(
    () =>
      dailyQueueRows
        .flatMap((row) =>
          analyzeCreators([row], undefined, requiredVideosForRow(row)),
        )
        .sort((a, b) => compareTasks(a, b)),
    [dailyQueueRows, requiredVideosForRow],
  );
  const historicalTasks = useMemo(
    () =>
      scopedRows.flatMap((row) =>
        analyzeCreators([row], undefined, requiredVideosForRow(row)),
      ),
    [scopedRows, requiredVideosForRow],
  );
  const usesHistoricalTaskSource =
    workbenchFilter?.key === "published_video" ||
    workbenchFilter?.key === "completed" ||
    workbenchFilter?.key === "failed";
  const workbenchTasks = usesHistoricalTaskSource ? historicalTasks : tasks;
  const highestPendingCount = workbenchTasks.filter(
    (task) => task.priority === "Highest" && !isHandledToday(task),
  ).length;
  const tasksById = useMemo(
    () => new Map(tasks.map((task) => [task.id, task])),
    [tasks],
  );
  const activeSampleCounts = useMemo(
    () =>
      new Map(
        rows.map((row) => [row.id, countActiveCreatorSamples(row, rows)]),
      ),
    [rows],
  );
  const matchesWorkbenchFilter = useCallback(
    (task: Task, key: WorkbenchFilterKey) => {
      const taskRequiredVideos = requiredVideosForRow(task);
      const status = inferStatus(task, taskRequiredVideos);
      const taskMeta = tasksById.get(task.id);
      const progress = normalizeVideoProgress(
        task.videoProgress,
        taskRequiredVideos,
      );
      switch (key) {
        case "follow_up_today":
          return (
            Boolean(taskMeta?.needsFollowUp || task.needsFollowUp) &&
            !isHandledToday(task)
          );
        case "processed_today":
          return isHandledToday(task);
        case "sample_shipped":
          return isSampleInTransitForDaily(task, taskRequiredVideos);
        case "delivered_waiting_video":
          return (
            isSampleDeliveredForVideo(task, taskRequiredVideos) &&
            (progress.postedCount ?? 0) === 0
          );
        case "published_video":
          return (progress.postedCount ?? 0) > 0;
        case "posted_this_week":
          return (
            isCurrentWeek(task.firstVideoPostedDate) ||
            isCurrentWeek(task.latestVideoPostedDate ?? "")
          );
        case "completed":
          return status === "Completed";
        case "failed":
          return status === "Lost";
        default:
          return true;
      }
    },
    [requiredVideosForRow, tasksById],
  );

  function queueStatusLabel(task: Task) {
    const handledToday = isHandledToday(task);
    const latestTodayEntry = task.followUpHistory
      ?.slice()
      .reverse()
      .find((entry) => entry.date === todayString());
    if (handledToday && latestTodayEntry?.action === "No Reply") {
      return `今日已处理 · 未回复 · 明日再跟进`;
    }
    if (handledToday && latestTodayEntry?.action === "Skipped Today") {
      const note = latestTodayEntry.note
        ?.replace(/^今日暂不跟进。?/, "")
        .trim();
      return `今日已处理 · 今日已跳过${note ? ` · ${note}` : ""}`;
    }
    if (handledToday && task.trackingStatus)
      return `今日已处理 · ${task.trackingStatus}`;
    if (task.trackingStatus) return task.trackingStatus;
    return priorityActionLabel(task);
  }

  const filteredTasks = useMemo(() => {
    const normalized = followupSearch.trim().toLowerCase();
    return workbenchTasks
      .filter((task) => {
        const urgencyLabel =
          task.priority === "Highest"
            ? "最高"
            : task.priority === "High"
              ? "高"
              : task.priority === "Medium"
                ? "中"
                : "低";
        const haystack = [
          task.username,
          task.profileLink,
          task.storeName,
          task.product,
          task.currentStatus,
          task.sampleShippingStatus,
          task.suggestedAction,
          task.triggerReason,
          task.trackingStatus ?? "",
          task.notes,
          urgencyLabel,
        ]
          .join(" ")
          .toLowerCase();
        return (
          (showProcessedToday ||
            usesHistoricalTaskSource ||
            !isHandledToday(task)) &&
          (!workbenchFilter ||
            matchesWorkbenchFilter(task, workbenchFilter.key)) &&
          (followupUrgency === "All" || task.priority === followupUrgency) &&
          (!normalized || haystack.includes(normalized))
        );
      })
      .sort((a, b) => compareTasks(a, b));
  }, [
    workbenchTasks,
    followupSearch,
    followupUrgency,
    workbenchFilter,
    matchesWorkbenchFilter,
    showProcessedToday,
    usesHistoricalTaskSource,
  ]);
  const selectedTask =
    (selectedCreatorId &&
      workbenchTasks.find((task) => task.id === selectedCreatorId)) ||
    filteredTasks[0];
  /**
   * The message the local rules produce for the current selection. Derived
   * during render rather than regenerated from an effect, so it always matches
   * the selected task and the reply inputs without an extra render.
   */
  const localMessage = useMemo(
    () => (selectedTask ? buildLocalMessageForTask(selectedTask) : null),
    [selectedTask, buildLocalMessageForTask],
  );
  const message = messageOverride?.message ?? localMessage;
  const messageSource: MessageSource = messageOverride?.source ?? "local";

  /**
   * Which platform the composer is working in. The creator's own campaign
   * decides it — the store/product filter above is often "全部产品", and a
   * message is always written for one specific creator.
   */
  const composerPlatform = campaignPlatform(
    (selectedTask ? campaignForRow(selectedTask) : undefined) ?? activeCampaign,
  );

  const selectedTemplateCreator =
    visibleRows.find((row) => row.id === templateCreatorId) ??
    visibleRows.find((row) => row.id === selectedCreatorId);

  const currentTaskIndex = selectedTask
    ? filteredTasks.findIndex((task) => task.id === selectedTask.id)
    : -1;
  const nextTask =
    currentTaskIndex >= 0
      ? filteredTasks.find(
          (task, index) =>
            index > currentTaskIndex && task.id !== selectedTask?.id,
        )
      : filteredTasks[0];

  function scrollToQueue() {
    window.requestAnimationFrame(() =>
      queueRef.current?.scrollIntoView?.({
        behavior: "smooth",
        block: "start",
      }),
    );
  }

  function scrollToCurrentCreator() {
    window.requestAnimationFrame(() =>
      currentCreatorRef.current?.scrollIntoView?.({
        behavior: "smooth",
        block: "start",
      }),
    );
  }

  function scrollToMessageArea() {
    window.requestAnimationFrame(() =>
      (messageAreaRef.current ?? currentCreatorRef.current)?.scrollIntoView?.({
        behavior: "smooth",
        block: "start",
      }),
    );
  }

  function handleSelectCreator(creatorId: string) {
    setSelectedCreatorId(creatorId);
    setIsQueueExpanded(false);
    setShowNextCreatorPrompt(false);
    setDeepSeekError("");
    setDeepSeekChineseTranslation("");
    setDeepSeekChineseExplanation("");
    setIsTranslationEditing(false);
    // The message for the newly selected creator is derived, not assigned.
    setMessageOverride(null);
    setMessageVariantIndex(0);
    scrollToCurrentCreator();
  }

  function handleProcessNextCreator() {
    if (!nextTask) {
      setTrackingStatus("当前筛选下暂无更多待处理达人。");
      setLastProcessingResult("当前筛选下暂无更多待处理达人。");
      return;
    }
    setTrackingStatus("");
    setLastProcessingResult("");
    setShowNextCreatorPrompt(false);
    setIsQueueExpanded(false);
    // handleSelectCreator clears the override.
    handleSelectCreator(nextTask.id);
  }

  useEffect(() => saveCreatorRows(rows), [rows]);
  useEffect(() => saveTeam(team), [team]);
  /**
   * Ask the account which plan it is on, once.
   *
   * A license key carries no plan and a signed-out browser has no account, so
   * both simply keep the personal entitlement this started with. A project
   * whose `profiles` table predates the columns answers the same way — see
   * `loadAccountEntitlement`.
   */
  useEffect(() => {
    if (isDemoMode()) return;

    let cancelled = false;
    void (async () => {
      const session = await currentSession();
      if (!session || cancelled) return;
      const loaded = await loadAccountEntitlement(session);
      if (!cancelled) setEntitlement(loaded);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Scroll position used to carry over between pages, so leaving the workbench
   * part-way down and opening Settings landed you in the middle of it with the
   * heading off screen — and on a shorter page the browser clamped to the
   * bottom, which read as the page having loaded wrong.
   *
   * `scrollingElement` rather than `window.scrollTo` so this stays silent in
   * jsdom, which has no layout to scroll.
   */
  useEffect(() => {
    const scroller = document.scrollingElement ?? document.documentElement;
    if (scroller) scroller.scrollTop = 0;
  }, [activeModule]);

  /**
   * Clear a DeepSeek failure as soon as it stops being about the creator on
   * screen. `handleSelectCreator` clears it too, but the queue also moves on
   * its own — marking a message sent drops that creator out of the queue and
   * the next one becomes selected without any click. The error used to ride
   * along, so a failure on one creator sat on top of the next one's panel, and
   * survived a trip through another page.
   *
   * Adjusted during render rather than in an effect, the same way the template
   * form resyncs below: React's own pattern for state derived from a change in
   * what is selected, and it avoids the extra render an effect would cause.
   */
  const selectedTaskId = selectedTask?.id ?? "";
  const [deepSeekErrorTaskId, setDeepSeekErrorTaskId] =
    useState(selectedTaskId);
  if (deepSeekErrorTaskId !== selectedTaskId) {
    setDeepSeekErrorTaskId(selectedTaskId);
    if (deepSeekError) setDeepSeekError("");
  }

  useEffect(() => saveCampaigns(mergedCampaigns), [mergedCampaigns]);
  /*
   * A store or campaign can stop existing while it is selected — deleted,
   * archived, or merged away in Settings. Correcting that during render rather
   * than from an effect means the invalid selection is never rendered and no
   * second render is needed.
   *
   * Both branches terminate: the replacement store is either ALL_STORES or one
   * that exists, and the replacement campaign is "ALL", so neither condition
   * can still hold on the immediate re-render.
   */
  if (
    selectedStore !== ALL_STORES &&
    !stores.some((store) => store.id === selectedStore)
  ) {
    setSelectedStore(stores[0]?.id ?? ALL_STORES);
    setSelectedCampaign("ALL");
    setToast({ tone: "warning", text: "当前店铺不存在，已切换到可用店铺。" });
  } else if (
    selectedCampaign !== "ALL" &&
    !activeCampaigns.some(
      (campaign) => campaignOptionValue(campaign) === selectedCampaign,
    )
  ) {
    setSelectedCampaign("ALL");
    setToast({
      tone: "warning",
      text: "当前产品项目不存在或不属于当前店铺，已切换到全部产品。",
    });
  }
  /**
   * The template form refills only when the operator picks a different campaign
   * or creator — identified here by id, not by object identity.
   *
   * This used to run from two effects keyed on `mergedCampaigns`, which changes
   * whenever any campaign is edited anywhere. Editing an unrelated field on the
   * Settings page therefore wiped whatever the operator was typing here. Edits
   * now survive until they actually change the selection.
   *
   * Adjusting state during render rather than in an effect is React's own
   * pattern for this, and avoids the extra render an effect would cause.
   */
  const templateCampaignTarget = activeCampaign ?? mergedCampaigns[0];

  /**
   * The vocabulary the templates translate into. Taken from the creator's own
   * campaign when one is selected, so a template for an Instagram campaign
   * stops asking for a TikTok Shop product card.
   */
  const templateContext = useMemo<TemplateContext>(() => {
    const campaign = selectedTemplateCreator
      ? campaignForRow(selectedTemplateCreator)
      : templateCampaignTarget;
    const requirements = campaignToFilmingRequirements(
      campaign,
      filmingRequirements,
    );
    return {
      categoryId:
        requirements.categoryId ??
        detectProductCategory(
          requirements.productName,
          requirements.sellingPoints,
          requirements.requiredScenes,
        ),
      platform: campaignPlatform(campaign),
    };
  }, [
    selectedTemplateCreator,
    templateCampaignTarget,
    campaignForRow,
    filmingRequirements,
  ]);

  const templateMessages = useMemo(
    () => buildTemplateMessages(templateForm, templateContext),
    [templateForm, templateContext],
  );
  const templateSyncKey = `${
    templateCampaignTarget ? campaignOptionValue(templateCampaignTarget) : ""
  }|${selectedTemplateCreator?.id ?? ""}`;
  const [syncedTemplateKey, setSyncedTemplateKey] = useState<string | null>(
    null,
  );

  /**
   * Fills the form from the selected campaign and creator. Used both by the
   * automatic refill on selection change and by the manual refill button, so
   * the two can never drift apart.
   */
  const fillTemplateFormFromSources = useCallback(
    (form: TemplateForm): TemplateForm => {
      let next = form;

      if (templateCampaignTarget) {
        const target = templateCampaignTarget;
        next = {
          ...next,
          productName: target.productName,
          sellingPoint: target.sellingPoints,
          requirement: target.keyContentPoints.filter(Boolean).join("; "),
          length: target.videoLength || next.length,
          videos:
            target.videoCount ||
            String(
              parseRequiredVideos(
                campaignToFilmingRequirements(target, filmingRequirements),
              ),
            ),
          tagRequirement:
            [target.tagRequirement, target.productLink]
              .filter(Boolean)
              .join("; ") || next.tagRequirement,
        };
      }

      if (selectedTemplateCreator) {
        const creatorRequirements = campaignToFilmingRequirements(
          campaignForRow(selectedTemplateCreator),
          activeFilmingRequirements,
        );
        const trackingNumber = parseNumberFromNotes(
          selectedTemplateCreator.notes,
          ["tracking", "tracking number"],
        );
        next = {
          ...next,
          creatorName: selectedTemplateCreator.username || next.creatorName,
          productName:
            selectedTemplateCreator.product || creatorRequirements.productName,
          sellingPoint: creatorRequirements.sellingPoints || next.sellingPoint,
          requirement: creatorRequirements.requiredScenes || next.requirement,
          length: creatorRequirements.videoLength || next.length,
          videos:
            creatorRequirements.videoCount ||
            String(parseRequiredVideos(creatorRequirements)),
          tagRequirement:
            creatorRequirements.productLinkRequirement || next.tagRequirement,
          trackingNumber:
            trackingNumber === "—" ? next.trackingNumber : trackingNumber,
          deadline: selectedTemplateCreator.nextFollowUpDate || next.deadline,
        };
      }

      return next;
    },
    [
      templateCampaignTarget,
      selectedTemplateCreator,
      campaignForRow,
      filmingRequirements,
      activeFilmingRequirements,
    ],
  );

  if (templateSyncKey !== syncedTemplateKey) {
    setSyncedTemplateKey(templateSyncKey);
    setTemplateForm(fillTemplateFormFromSources);
  }

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const databaseRows = scopedRows;
  const productTotalCount = databaseRows.length;
  const archivedProductCount = databaseRows.filter(
    isArchivedCollaboration,
  ).length;
  const databaseVisibleRows = useMemo(
    () =>
      databaseRows.filter(
        (row) => showArchivedCollaborations || !isArchivedCollaboration(row),
      ),
    [databaseRows, showArchivedCollaborations],
  );

  const enrichedRows = useMemo(
    () =>
      databaseVisibleRows.map((row) => ({
        row,
        task: tasksById.get(row.id),
        status: inferStatus(row, requiredVideosForRow(row)),
        creatorType: creatorType(row),
        followers: followerCount(row),
        avgViews: avgViews(row),
        gmv: gmvRange(row),
      })),
    [databaseVisibleRows, tasksById, requiredVideosForRow],
  );

  const archivedSearchMatches = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    if (!normalized || showArchivedCollaborations) return [];
    return databaseRows.filter((row) => {
      if (!isArchivedCollaboration(row)) return false;
      return [
        row.username,
        row.profileLink,
        row.product,
        row.currentStatus,
        row.sampleShippingStatus,
        row.notes,
        row.trackingStatus ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalized);
    });
  }, [databaseRows, search, showArchivedCollaborations]);

  const filteredRows = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    return enrichedRows.filter((entry) => {
      const haystack = [
        entry.row.username,
        entry.row.profileLink,
        entry.row.storeName,
        entry.row.product,
        entry.row.currentStatus,
        entry.row.sampleShippingStatus,
        entry.row.notes,
        entry.status,
      ]
        .join(" ")
        .toLowerCase();
      return (
        (!normalized || haystack.includes(normalized)) &&
        (statusFilter === "All" || entry.status === statusFilter) &&
        (creatorTypeFilter === "All" ||
          entry.creatorType
            .toLowerCase()
            .includes(creatorTypeFilter.toLowerCase())) &&
        (followerFilter === "All" ||
          entry.followers.includes(followerFilter)) &&
        (avgViewsFilter === "All" || entry.avgViews.includes(avgViewsFilter)) &&
        (gmvFilter === "All" ||
          entry.gmv.toLowerCase().includes(gmvFilter.toLowerCase()))
      );
    });
  }, [
    enrichedRows,
    search,
    statusFilter,
    creatorTypeFilter,
    followerFilter,
    avgViewsFilter,
    gmvFilter,
  ]);

  /**
   * What the 负责人 cell should say when the options cannot cover the row: a
   * member who has since been removed, or a name that came in on a spreadsheet
   * and matched nobody. Both read better than an empty cell that claims the
   * creator is nobody's job.
   */
  const assigneeMissingLabelFor = useCallback(
    (row: CreatorRow): string => {
      if (row.assigneeId) {
        if (teamMembers.some((member) => member.id === row.assigneeId)) {
          return "";
        }
        return memberLabel(team, row.assigneeId, row.assigneeName ?? "");
      }
      const importedName = (row.assigneeName ?? "").trim();
      return importedName ? `${importedName}（未匹配成员）` : "";
    },
    [team, teamMembers],
  );

  const creatorDatabaseRows = useMemo<CreatorDatabaseRowView[]>(
    () =>
      filteredRows.map((entry) => {
        const duplicate = getDuplicateCheck(entry.row, rows);
        return {
          row: entry.row,
          displayName: displayName(entry.row),
          archived: isArchivedCollaboration(entry.row),
          // Closing a round archives its stragglers as Failed; those are the
          // rows the review pass needs to spot at a glance.
          roundIncomplete:
            Boolean(entry.row.archivedAt) &&
            entry.row.archiveReason === "Failed",
          canRestore:
            isArchivedCollaboration(entry.row) &&
            entry.row.archiveReason === "Manual",
          duplicate: {
            possibleDuplicate: duplicate.possibleDuplicate,
            multiSample: duplicate.multiSample,
            crossStoreCreator: duplicate.crossStoreCreator,
          },
          productOptions: mergedCampaigns
            .filter(
              (campaign) =>
                normalizeStoreId(campaign.storeId, campaign.storeName) ===
                normalizeStoreId(entry.row.storeId, entry.row.storeName),
            )
            .map((campaign) => campaign.productName),
          channelOptions: channelsForPlatform(
            campaignPlatform(campaignForRow(entry.row)),
          ),
          assigneeMissingLabel: assigneeMissingLabelFor(entry.row),
        };
      }),
    [
      filteredRows,
      rows,
      mergedCampaigns,
      campaignForRow,
      assigneeMissingLabelFor,
    ],
  );

  const memberOptions = useMemo(
    () => teamMembers.map((member) => ({ id: member.id, name: member.name })),
    [teamMembers],
  );
  const unassignedCount = useMemo(
    () => teamRows.filter((row) => !row.assigneeId).length,
    [teamRows],
  );
  const assignedCounts = useMemo(() => {
    const counts = new Map<string, number>();
    rows.forEach((row) => {
      if (!row.assigneeId) return;
      counts.set(row.assigneeId, (counts.get(row.assigneeId) ?? 0) + 1);
    });
    return counts;
  }, [rows]);
  const teamMemberViews = useMemo<TeamMemberView[]>(
    () =>
      teamMembers.map((member) => ({
        id: member.id,
        name: member.name,
        email: member.email,
        role: member.role,
        roleLabel: member.role === "owner" ? "老板" : "员工",
        isCurrent: member.id === me.id,
        permissions: member.permissions,
        assignedCount: assignedCounts.get(member.id) ?? 0,
      })),
    [teamMembers, me.id, assignedCounts],
  );

  const creatorStatusOptions: CreatorStatusOption[] = creatorStatuses.map(
    (status) => ({ value: status, label: displayStatus(status) }),
  );

  const processedTodayCount = tasks.filter((task) =>
    isHandledToday(task),
  ).length;
  const pendingFollowUpCount = tasks.filter(
    (task) => task.needsFollowUp && !isHandledToday(task),
  ).length;

  const activeEnrichedRows = enrichedRows.filter((entry) =>
    isActiveDailyCollaboration(entry.row, requiredVideosForRow(entry.row)),
  );

  const deliveredWaitingVideoCount = activeEnrichedRows.filter((entry) => {
    const rowRequiredVideos = requiredVideosForRow(entry.row);
    const { posted } = videoProgressCounts(entry.row, rowRequiredVideos);
    return (
      isSampleDeliveredForVideo(entry.row, rowRequiredVideos) && posted === 0
    );
  }).length;
  const postedVideoCount = scopedRows.reduce(
    (sum, row) =>
      sum + videoProgressCounts(row, requiredVideosForRow(row)).posted,
    0,
  );
  const postedThisWeekCount = activeEnrichedRows.reduce((count, entry) => {
    const dateSet = new Set(
      [
        entry.row.firstVideoPostedDate,
        entry.row.latestVideoPostedDate ?? "",
      ].filter((date) => date && isCurrentWeek(date)),
    );
    return count + dateSet.size;
  }, 0);

  const dashboardCards: DashboardMetricCardView[] = [
    {
      label: "今日待跟进达人数量",
      value: pendingFollowUpCount,
      filterKey: "follow_up_today",
    },
    {
      label: "今日已处理达人人数",
      value: processedTodayCount,
      filterKey: "processed_today",
    },
    {
      label: "已签收待发视频数量",
      value: deliveredWaitingVideoCount,
      filterKey: "delivered_waiting_video",
    },
    {
      label: "已发布视频数量",
      value: postedVideoCount,
      filterKey: "published_video",
    },
    {
      label: "本周发布数量",
      value: postedThisWeekCount,
      filterKey: "posted_this_week",
    },
    {
      label: "合作完成数量",
      value: databaseRows.filter(
        (row) => inferStatus(row, requiredVideosForRow(row)) === "Completed",
      ).length,
      filterKey: "completed",
    },
    {
      label: "合作失败数量",
      value: databaseRows.filter(
        (row) => inferStatus(row, requiredVideosForRow(row)) === "Lost",
      ).length,
      filterKey: "failed",
    },
    {
      label: "样品运输中数量",
      value: activeEnrichedRows.filter((entry) =>
        isSampleInTransitForDaily(entry.row, requiredVideosForRow(entry.row)),
      ).length,
      filterKey: "sample_shipped",
    },
  ];

  const dashboardCampaignCards: DashboardCampaignCardView[] =
    storeFilteredCampaigns.map((campaign) => {
      const stats = campaignStats(campaign);
      const label = campaignLabel(campaign, showStoreLabels);
      return {
        value: campaignOptionValue(campaign),
        label,
        ariaLabel: `${label}${stats.creatorCount} 位达人`,
        creatorCount: stats.creatorCount,
        activeCount: stats.activeCount,
        todayFollowUp: stats.todayFollowUp,
        highPriority: stats.highPriority,
        inTransit: stats.inTransit,
        deliveredPending: stats.deliveredPending,
        postedVideos: stats.postedVideos,
        completed: stats.completed,
        failed: stats.failed,
      };
    });

  const dashboardQueueItems = filteredTasks.map((task) => ({
    id: task.id,
    creatorHandle: creatorHandle(task),
    priorityLabel: priorityLabel(task),
    statusLabel: queueStatusLabel(task),
    multiSample: (activeSampleCounts.get(task.id) ?? 0) > 1,
    subLine: `${selectedStore === ALL_STORES ? `${task.storeName || DEFAULT_STORE_NAME} · ` : ""}${task.product || "缺少产品名称"} · ${task.currentStatus || displayStatus(inferStatus(task, requiredVideosForRow(task)))}`,
  }));

  const dashboardSelectedCreator: DashboardCreatorView | null = selectedTask
    ? {
        id: selectedTask.id,
        displayName: displayName(selectedTask),
        storeName: selectedTask.storeName || DEFAULT_STORE_NAME,
        productName: selectedTask.product || "缺少产品名称",
        statusLabel:
          selectedTask.currentStatus ||
          displayStatus(
            inferStatus(selectedTask, requiredVideosForRow(selectedTask)),
          ),
        priorityLabel: priorityLabel(selectedTask),
        triggerReason: selectedTask.triggerReason,
        suggestedAction: selectedTask.suggestedAction,
        trackingStatus: selectedTask.trackingStatus || "—",
        notes: selectedTask.notes.trim() || "—",
        crossStoreCreator: getDuplicateCheck(selectedTask, rows)
          .crossStoreCreator,
        otherActiveSampleCount: Math.max(
          (activeSampleCounts.get(selectedTask.id) ?? 1) - 1,
          0,
        ),
        filmingRequirements: campaignRequirementEntries(
          selectedTaskCampaignRequirements(selectedTask),
        ),
        moreInfo: [
          { label: "联系渠道", value: channel },
          { label: "最近联系日期", value: selectedTask.lastContactDate || "—" },
          {
            label: "样品状态",
            value: selectedTask.sampleShippingStatus || "—",
          },
          {
            label: "样品到货日期",
            value: selectedTask.sampleDeliveredDate || "—",
          },
          { label: "视频进度", value: selectedTask.videoProgress || "—" },
          {
            label: "首条视频发布时间",
            value: selectedTask.firstVideoPostedDate || "—",
          },
          {
            label: "最近回复日期",
            value:
              selectedTask.followUpHistory
                ?.slice()
                .reverse()
                .find((entry) => entry.action === "Creator Replied")?.date ||
              "—",
          },
          { label: "主页链接", value: selectedTask.profileLink || "—" },
        ],
      }
    : null;

  const shouldShowReplyBlock = Boolean(
    selectedTask &&
    (message ||
      (selectedTask.trackingStatus ?? "").match(
        /Replied|Reply Pending|达人已回复|达人回复待处理/i,
      ) ||
      selectedTask.lastCreatorResponse?.trim() ||
      selectedTask.notes.trim()),
  );
  const isHistoricalReadOnly = Boolean(
    selectedTask &&
    (usesHistoricalTaskSource || isArchivedCollaboration(selectedTask)),
  );
  /**
   * The server already says exactly what went wrong — "未激活：请先登录，或输入
   * 卡密。", "登录已过期，请重新登录。", "未配置 DEEPSEEK_API_KEY…". This used
   * to overwrite all of them with "请检查 API Key", which sent a buyer looking
   * for a key they never had and could not set. Only a failure with no message
   * of its own (a dropped connection) gets the generic line now.
   */
  const deepSeekDisplayError = deepSeekError || "";
  const dashboardMessageComposerProps: MessageComposerProps | null =
    shouldShowReplyBlock && selectedTask
      ? {
          data: {
            creatorReply: currentCreatorReply(selectedTask),
            notes: selectedTask.notes,
            channel,
            chineseTranslation: deepSeekChineseTranslation,
            errorMessage: deepSeekDisplayError,
            message,
            messageSource,
            chineseExplanation: deepSeekChineseExplanation,
            trackingStatus,
            lastProcessingResult,
            hasNextTask: Boolean(nextTask),
          },
          uiState: {
            historicalReadOnly: isHistoricalReadOnly,
            loadingAction: deepSeekLoadingAction,
            deepSeekUnavailableReason: demoMode
              ? "演示模式不调用 DeepSeek，上面的英文话术仍然是完整的本地生成结果。"
              : "",
            translationExpanded: isTranslationExpanded,
            translationEditing: isTranslationEditing,
            advancedReplyOpen: isAdvancedReplyOpen,
            replyFocus,
            relationshipNote: replyRelationshipNote,
            replyTone,
            replyGoal,
            replyConcession,
            creatorTier,
            showNextCreatorPrompt,
            videoProgressDraft,
            messageOutputRef: messageAreaRef,
          },
          actions: {
            updateCreatorReply: (value) =>
              updateCurrentCreatorReply(selectedTask, value),
            updateNotes: (value) => updateRow(selectedTask.id, "notes", value),
            generateDeepSeekReply: () =>
              void callDeepSeek("generate_personalized_reply"),
            translateCreatorReply: () =>
              void callDeepSeek("translate_creator_reply"),
            copyTranslation: () =>
              void copyText(deepSeekChineseTranslation, "已复制中文翻译。"),
            updateTranslation: setDeepSeekChineseTranslation,
            setTranslationExpanded: setIsTranslationExpanded,
            setTranslationEditing: setIsTranslationEditing,
            setReplyFocus,
            setReplyTone,
            setAdvancedReplyOpen: setIsAdvancedReplyOpen,
            setRelationshipNote: setReplyRelationshipNote,
            setReplyGoal,
            setReplyConcession,
            setCreatorTier: handleSelectCreatorTier,
            selectMessageVariant: handleSelectMessageVariant,
            cycleMessageVariant: handleCycleMessageVariant,
            updateEnglishMessage: updateGeneratedEnglishMessage,
            copyEnglishMessage: () => void handleCopyGeneratedMessage(),
            copyEmailSubject: () =>
              void copyText(message?.emailSubject ?? "", "已复制邮件主题。"),
            markMessageSent: handleMarkMessageSent,
            markCreatorReplied: handleMarkCreatorReplied,
            markCreatorNoReply,
            markVideoProgress,
            updateVideoProgressManually: handleManualVideoProgressUpdate,
            updateVideoProgressDraft: (field, value) =>
              setVideoProgressDraft((draft) =>
                draft ? { ...draft, [field]: value } : draft,
              ),
            submitVideoProgressDraft,
            cancelVideoProgressDraft: () => setVideoProgressDraft(null),
            markCreatorOutcome,
            markCreatorSkippedToday,
            processNextCreator: handleProcessNextCreator,
            stayOnCurrentCreator: () => setShowNextCreatorPrompt(false),
          },
        }
      : null;

  async function handleFile(file: File | undefined) {
    if (!file) return;
    try {
      setError("");
      const { rows: parsedRows, report } = await parseCreatorFile(
        file,
        requiredVideos,
        selectedStore === ALL_STORES
          ? "未分配店铺"
          : (stores.find((store) => store.id === selectedStore)?.name ??
              DEFAULT_STORE_NAME),
      );
      // Imported creators join whichever round their product is currently on,
      // so a fresh CSV after 结束本轮 lands in the new round rather than
      // colliding with the closed one.
      // A spreadsheet's 负责人 column is a name; the board filters on an id.
      // A name that matches nobody on the team keeps the text and stays
      // unassigned, so an import never quietly drops who was written down.
      const parsedRowsWithRound = parsedRows.map((row) => {
        const matched = matchMemberByName(team, row.assigneeName);
        return {
          ...row,
          round: currentRoundOf(campaignForRow(row)),
          assigneeId: matched?.id ?? "",
        };
      });
      // What the parser understood, so a bad import can be diagnosed from the
      // screen instead of guessed at.
      const readNotes = [
        report.sheetCount > 1
          ? `读取工作表「${report.sheetName}」（共 ${report.sheetCount} 个表）`
          : "",
        report.headerRow > 1 ? `表头在第 ${report.headerRow} 行` : "",
        report.encoding && report.encoding !== "UTF-8"
          ? `编码 ${report.encoding}`
          : "",
        report.unmatchedColumns.length > 0
          ? `未识别的列：${report.unmatchedColumns.join("、")}`
          : "",
      ].filter(Boolean);

      if (parsedRows.length === 0) {
        setFileName(file.name);
        setError(
          `没有读到达人数据。已读取「${report.sheetName}」，表头在第 ${report.headerRow} 行，识别到 ${report.matchedColumns.length} 个已知列，但表头下方没有数据行。${readNotes.length ? `（${readNotes.join("；")}）` : ""}`,
        );
        return;
      }

      const summary = buildDuplicateImportSummary(parsedRowsWithRound, rows);
      const summaryText = `检测到 ${summary.possibleDuplicateCount} 个可能重复达人；检测到 ${summary.multiSampleCount} 个同达人多样品记录。`;
      setRows((currentRows) => [...parsedRowsWithRound, ...currentRows]);
      setImportSummary(
        [
          `识别到 ${report.matchedColumns.length + report.unmatchedColumns.length} 列，其中 ${report.matchedColumns.length} 列已匹配。`,
          ...readNotes,
          summaryText,
        ].join(" "),
      );
      setFileName(file.name);
      setSelectedIds([]);
      // A file whose creator column was not recognised imports as Creator 1,
      // Creator 2 … — say so rather than reporting a clean success.
      const namedCreators = parsedRows.filter(
        (row) => !/^Creator \d+$/.test(row.username),
      ).length;
      setToast(
        namedCreators === 0
          ? {
              tone: "warning",
              text: `已导入 ${parsedRowsWithRound.length} 条，但没认出「达人账号」这一列，名字暂时用编号代替。请检查表头。`,
            }
          : {
              tone: "success",
              text: `导入成功，已追加 ${parsedRowsWithRound.length} 条记录。${summaryText}`,
            },
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "无法解析该文件。");
    }
  }

  function updateRow(
    rowId: string,
    field: EditableCreatorField,
    value: string,
  ) {
    setRows((currentRows) =>
      currentRows.map((row) => {
        if (row.id !== rowId) return row;
        const rowRequiredVideos = requiredVideosForRow(row);
        let updated = updateCreatorField(row, field, value, rowRequiredVideos);
        if (field === "storeName") {
          const storeName = normalizeStoreName(value);
          const storeId = normalizeStoreId(undefined, storeName);
          const matchedCampaign = mergedCampaigns.find(
            (campaign) =>
              normalizeStoreId(campaign.storeId, campaign.storeName) ===
                storeId && campaign.productName === updated.product,
          );
          const campaignId =
            matchedCampaign?.id ?? campaignIdFromName(updated.product);
          updated = {
            ...updated,
            storeName,
            storeId,
            campaignId,
            productId:
              matchedCampaign?.productId ??
              productIdForCampaign(storeId, campaignId),
          };
        }
        if (field === "product") {
          const storeId = normalizeStoreId(updated.storeId, updated.storeName);
          const matchedCampaign = mergedCampaigns.find(
            (campaign) =>
              normalizeStoreId(campaign.storeId, campaign.storeName) ===
                storeId && campaign.productName === value,
          );
          const campaignId = matchedCampaign?.id ?? campaignIdFromName(value);
          updated = {
            ...updated,
            campaignId,
            productId:
              matchedCampaign?.productId ??
              productIdForCampaign(storeId, campaignId),
          };
          const newRequirement = parseRequiredVideos(
            campaignToFilmingRequirements(matchedCampaign, filmingRequirements),
          );
          const progress = normalizeVideoProgress(
            row.videoProgress,
            rowRequiredVideos,
          );
          if ((progress.postedCount ?? 0) === 0) {
            updated = {
              ...updated,
              videoProgress: `0/${newRequirement}`,
              videoProgressWarning: undefined,
            };
          } else if (
            window.confirm(
              "当前达人已有视频进度，是否根据新产品要求更新视频数量？",
            )
          ) {
            updated = {
              ...updated,
              videoProgress: `${progress.postedCount}/${newRequirement}`,
              videoProgressWarning: undefined,
            };
          }
        }
        if (
          field === "username" ||
          field === "profileLink" ||
          field === "product"
        ) {
          const duplicate = getDuplicateCheck(updated, currentRows);
          if (duplicate.possibleDuplicate) {
            setToast({
              tone: "warning",
              text: "该达人在当前店铺的同一产品项目下可能已重复录入，建议检查是否需要合并。",
            });
          } else if (duplicate.duplicateCreator) {
            setToast({
              tone: "warning",
              text: duplicate.crossStoreCreator
                ? "跨店铺达人：该达人在其他店铺也有合作记录，请确认本次沟通是否需要区分店铺。"
                : "同店铺多样品：该达人在当前店铺有不同产品合作，可继续保存。",
            });
          }
        }
        return updated;
      }),
    );
    setMessageOverride(null);
  }

  function archiveCreator(rowId: string) {
    const today = todayString();
    setRows((currentRows) =>
      currentRows.map((row) =>
        row.id === rowId
          ? {
              ...row,
              archivedAt: today,
              archiveReason: "Manual",
              nextFollowUpDate: "",
              followUpHistory: [
                ...(row.followUpHistory ?? []),
                {
                  date: today,
                  action: "Archived",
                  note: "从达人数据库手动归档。",
                  ...actor,
                },
              ],
            }
          : row,
      ),
    );
    setSelectedIds((current) => current.filter((id) => id !== rowId));
    setToast({ tone: "success", text: "达人合作已归档，历史记录仍会保留。" });
  }

  function restoreCreator(rowId: string) {
    const today = todayString();
    setRows((currentRows) =>
      currentRows.map((row) =>
        row.id === rowId
          ? {
              ...row,
              archivedAt: undefined,
              archiveReason: undefined,
              followUpHistory: [
                ...(row.followUpHistory ?? []),
                {
                  date: today,
                  action: "Restored",
                  note: "从达人数据库恢复到 active workflow。",
                  ...actor,
                },
              ],
            }
          : row,
      ),
    );
    setToast({ tone: "success", text: "达人合作已恢复到 active workflow。" });
  }

  function assignCreator(rowId: string, memberId: string) {
    const member = memberId ? memberById(team, memberId) : null;
    setRows((currentRows) =>
      currentRows.map((row) =>
        row.id === rowId
          ? applyAssignee(
              row,
              member ? { id: member.id, name: member.name } : null,
            )
          : row,
      ),
    );
  }

  function handleBulkAssign() {
    if (selectedIds.length === 0) return;
    const member = bulkAssigneeId ? memberById(team, bulkAssigneeId) : null;
    const ids = new Set(selectedIds);
    setRows((currentRows) =>
      currentRows.map((row) =>
        ids.has(row.id)
          ? applyAssignee(
              row,
              member ? { id: member.id, name: member.name } : null,
            )
          : row,
      ),
    );
    setToast({
      tone: "success",
      text: member
        ? `已把 ${selectedIds.length} 位达人指派给 ${member.name}。`
        : `已取消 ${selectedIds.length} 位达人的负责人。`,
    });
  }

  function handleAddMember() {
    const outcome = addTeamMember(
      team,
      { name: newMemberName, email: newMemberEmail },
      entitlement.seats,
    );
    if (!outcome.ok) {
      setTeamError(outcome.error);
      return;
    }

    setTeam(outcome.team);
    setNewMemberName("");
    setNewMemberEmail("");
    setTeamError("");
    setToast({ tone: "success", text: "已添加成员，请勾选他的权限。" });
  }

  function handleRemoveMember(memberId: string) {
    const member = memberById(team, memberId);
    if (
      member &&
      !window.confirm(
        `确定移除「${member.name}」吗？\n\n` +
          "他负责的达人会变回未指派，历史记录里他做过的跟进仍然保留。",
      )
    ) {
      return;
    }

    const outcome = removeTeamMember(team, memberId);
    if (!outcome.ok) {
      setTeamError(outcome.error);
      return;
    }

    setTeam(outcome.team);
    setTeamError("");
    // The rows keep the name for the record, but stop being anyone's job.
    setRows((currentRows) =>
      currentRows.map((row) =>
        row.assigneeId === memberId ? { ...row, assigneeId: "" } : row,
      ),
    );
    setToast({ tone: "success", text: "成员已移除，席位已释放。" });
  }

  function handleDashboardCardClick(card: (typeof dashboardCards)[number]) {
    goToModule("dashboard");
    setWorkbenchFilter({ key: card.filterKey, label: card.label });
    setFollowupSearch("");
    setFollowupUrgency("All");
    setShowProcessedToday(card.filterKey === "processed_today");
    setOnlyCurrentCreator(false);
    setIsQueueExpanded(true);
    const cardTaskSource =
      card.filterKey === "published_video" ||
      card.filterKey === "completed" ||
      card.filterKey === "failed"
        ? historicalTasks
        : tasks;
    const firstMatch = cardTaskSource.find((task) =>
      matchesWorkbenchFilter(task, card.filterKey),
    );
    setSelectedCreatorId(firstMatch?.id ?? "");
    setMessageOverride(null);
    setMessageVariantIndex(0);
    setShowNextCreatorPrompt(false);
    scrollToQueue();
  }

  function ensureCampaign(
    productName: string,
    storeId: string,
    storeName: string,
  ) {
    if (
      !mergedCampaigns.some(
        (campaign) =>
          normalizeStoreId(campaign.storeId, campaign.storeName) === storeId &&
          campaign.productName === productName,
      )
    ) {
      setCampaigns((current) => [
        ...current,
        createCampaignFromName(
          productName,
          filmingRequirements,
          storeName,
          storeId,
        ),
      ]);
    }
  }

  function addCreatorDraft(draft: CreatorRow, copyBaseFrom?: CreatorRow) {
    // Whoever adds a creator by hand owns them until someone says otherwise.
    // Leaving them unassigned would hide them from the person who just typed
    // them in, if that person cannot see everyone's creators.
    const newRow = applyAssignee(
      copyBaseFrom ? copyCreatorBaseFields(draft, copyBaseFrom) : draft,
      { id: me.id, name: me.name },
    );
    ensureCampaign(
      newRow.product,
      normalizeStoreId(newRow.storeId, newRow.storeName),
      normalizeStoreName(newRow.storeName),
    );
    setRows((currentRows) => [newRow, ...currentRows]);
    setSelectedCreatorId(newRow.id);
    goToModule("creators");
    setPendingDuplicateAdd(null);
    setToast({
      tone: "success",
      text: `已新增达人到「${newRow.product}」，可在表格里直接编辑字段或改产品。`,
    });
  }

  function handleAddCreator() {
    const creatorName =
      window.prompt("达人账号（可留空后在表格中填写）：", "")?.trim() ?? "";
    let draftStore =
      selectedStore === ALL_STORES
        ? undefined
        : stores.find((store) => store.id === selectedStore);

    if (!draftStore) {
      if (stores.length === 1) {
        draftStore = stores[0];
      } else {
        const storeChoice = window
          .prompt(
            `请选择店铺/品牌后再新增达人：${stores.map((store) => store.name).join(" / ")}`,
            "",
          )
          ?.trim();
        draftStore = stores.find(
          (store) =>
            store.id === storeChoice ||
            store.name.toLowerCase() === (storeChoice ?? "").toLowerCase(),
        );
        if (!draftStore) {
          setToast({ tone: "warning", text: "请选择店铺/品牌后再新增达人" });
          goToModule("creators");
          return;
        }
      }
    }

    const storeId = draftStore.id;
    const storeName = draftStore.name;
    const storeCampaigns = mergedCampaigns.filter(
      (campaign) =>
        normalizeStoreId(campaign.storeId, campaign.storeName) === storeId &&
        (showArchivedProducts || !campaign.archivedAt),
    );
    /**
     * The product comes from the campaign picker at the top of the page, not
     * from a free-text prompt.
     *
     * Typing it was how a single typo created a whole phantom product: the name
     * matched no campaign, so `ensureCampaign` quietly built one with no
     * filming requirements, it appeared in the product dropdown for good, and
     * the creator's brief silently fell back to category defaults that looked
     * plausible. There is no product here that is not already a campaign.
     */
    if (storeCampaigns.length === 0) {
      setToast({
        tone: "warning",
        text: `${storeName} 还没有产品项目，请先在「设置」里新增产品，再添加达人。`,
      });
      goToModule("settings");
      return;
    }
    const matchedCampaign =
      (activeCampaign &&
      normalizeStoreId(activeCampaign.storeId, activeCampaign.storeName) ===
        storeId
        ? storeCampaigns.find((campaign) => campaign.id === activeCampaign.id)
        : undefined) ?? storeCampaigns[0];
    const productName = matchedCampaign.productName;
    const productRequirement = parseRequiredVideos(
      campaignToFilmingRequirements(matchedCampaign, filmingRequirements),
    );
    const draft = {
      ...createBlankCreatorRow(
        productName,
        productRequirement,
        storeId,
        storeName,
        matchedCampaign?.id ?? campaignIdFromName(productName),
        matchedCampaign?.productId ??
          productIdForCampaign(
            storeId,
            matchedCampaign?.id ?? campaignIdFromName(productName),
          ),
      ),
      username: creatorName,
      round: currentRoundOf(matchedCampaign),
    };
    const duplicate = getDuplicateCheck(draft, rows);
    // Re-contacting someone from a closed round is the normal way a new round
    // starts, so it is added straight away — only same-round or cross-product
    // matches are worth stopping for.
    if (
      creatorName &&
      duplicate.earlierRound &&
      !duplicate.possibleDuplicate &&
      !duplicate.multiSample &&
      !duplicate.crossStoreCreator
    ) {
      const previousRounds = Array.from(
        new Set(duplicate.earlierRoundRows.map((item) => roundOf(item))),
      ).sort((a, b) => a - b);
      addCreatorDraft(draft);
      setToast({
        tone: "success",
        text: `已加入第 ${roundOf(draft)} 轮。该达人在第 ${previousRounds.join("、")} 轮合作过，历史记录仍保留。`,
      });
      return;
    }
    if (
      creatorName &&
      duplicate.duplicateCreator &&
      duplicate.matchingRows[0]
    ) {
      setPendingDuplicateAdd({ draft, existing: duplicate.matchingRows[0] });
      setToast({
        tone: "warning",
        text: duplicate.possibleDuplicate
          ? "该达人在当前店铺的同一产品项目下可能已重复录入，建议检查是否需要合并。"
          : "同店铺多样品：该达人在当前店铺有不同产品合作，可继续保存。",
      });
      goToModule("creators");
      return;
    }
    if (creatorName && duplicate.multiSample) {
      setToast({
        tone: "warning",
        text: "同店铺多样品：该达人在当前店铺有不同产品合作，可继续保存。",
      });
    } else if (creatorName && duplicate.crossStoreCreator) {
      setToast({
        tone: "warning",
        text: "跨店铺达人：该达人在其他店铺也有合作记录，请确认本次沟通是否需要区分店铺。",
      });
    }
    addCreatorDraft(draft);
  }

  function toggleSelected(rowId: string) {
    setSelectedIds((ids) =>
      ids.includes(rowId) ? ids.filter((id) => id !== rowId) : [...ids, rowId],
    );
  }

  function toggleAllFilteredCreators(checked: boolean) {
    setSelectedIds(checked ? filteredRows.map((entry) => entry.row.id) : []);
  }

  function applyStatusToRows(ids: string[], status: CreatorStatus) {
    setRows((currentRows) =>
      currentRows.map((row) =>
        ids.includes(row.id) ? { ...row, currentStatus: status } : row,
      ),
    );
    setToast({
      tone: "success",
      text: `已更新 ${ids.length} 位达人状态为 ${displayStatus(status)}。`,
    });
  }

  function selectedRowsSpanMultipleStores() {
    const storeIds = new Set(
      rows.filter((row) => selectedIds.includes(row.id)).map(rowStoreId),
    );
    return storeIds.size > 1;
  }

  function handleBulkStatusUpdate() {
    if (selectedIds.length === 0) return;
    if (
      selectedRowsSpanMultipleStores() &&
      !window.confirm(
        "本次选择包含多个店铺的达人记录，请确认是否继续批量操作。",
      )
    )
      return;
    applyStatusToRows(selectedIds, bulkStatus);
  }

  async function copyText(text: string, successText = "复制成功。") {
    try {
      await navigator.clipboard.writeText(text);
      setToast({ tone: "success", text: successText });
    } catch {
      setToast({ tone: "warning", text: "复制失败，请手动复制。" });
    }
  }

  function copyCreatorOutreach(rowId: string) {
    const row = rows.find((candidate) => candidate.id === rowId);
    if (!row) return;
    void copyText(buildOutreachForRow(row), "已复制邀约话术。");
  }

  function buildOutreachForRow(row: CreatorRow) {
    const campaignRequirements = campaignToFilmingRequirements(
      campaignForRow(row),
      filmingRequirements,
    );
    const product = outgoingEnglishValue(
      row.product || campaignRequirements.productName,
      "[Product Name]",
    );
    const creator = outgoingEnglishValue(
      displayName(row),
      "[Creator Name]",
    ).replace(/^@/, "");
    const greetingName = creator.startsWith("[") ? creator : `@${creator}`;
    return `Hi ${greetingName}, this is for ${row.storeName || DEFAULT_STORE_NAME}. We love your TikTok pet content and would like to invite you to collaborate on ${product}. Are you open to receiving a sample and creating ${parseRequiredVideos(campaignRequirements)} TikTok Shop video(s)?`;
  }

  function handleBulkCopyOutreach() {
    const selectedRows = rows.filter((row) => selectedIds.includes(row.id));
    if (selectedRows.length === 0) return;
    if (
      selectedRowsSpanMultipleStores() &&
      !window.confirm(
        "本次选择包含多个店铺的达人记录，请确认是否继续批量操作。",
      )
    )
      return;
    void copyText(
      selectedRows.map(buildOutreachForRow).join("\n\n---\n\n"),
      `已复制 ${selectedRows.length} 条邀约话术。`,
    );
  }

  function handleGenerateMessage() {
    if (!selectedTask) return;
    // The boundary a member can actually be stopped at, until the data is
    // shared and the database can enforce this itself.
    if (!canFollowUp) {
      setToast({
        tone: "warning",
        text: "你的账号没有「跟进达人 / 生成话术」权限，请找老板开通。",
      });
      return;
    }
    // Dropping the override reveals the derived local message, which is exactly
    // what this button used to assign.
    setMessageOverride(null);
    setSelectedCreatorId(selectedTask.id);
    setIsQueueExpanded(false);
    scrollToMessageArea();
  }

  /**
   * Switching angle or tier regenerates the local message, so any hand-edited
   * override has to be dropped first — otherwise the override would keep
   * showing the old wording and the switch would look broken.
   */
  function handleSelectMessageVariant(index: number) {
    setMessageOverride(null);
    setMessageVariantIndex(index);
  }

  function handleCycleMessageVariant() {
    setMessageOverride(null);
    setMessageVariantIndex((current) => current + 1);
  }

  function handleSelectCreatorTier(tier: CreatorTier) {
    setMessageOverride(null);
    setCreatorTier(tier);
  }

  function updateGeneratedEnglishMessage(english: string) {
    if (!message) return;
    // A hand edit becomes an override, keeping whatever produced the text.
    setMessageOverride({
      message: { ...message, english },
      source: messageSource,
    });
  }

  function baseCreatorReply(task: Task): string {
    const latestCreatorReply = task.followUpHistory
      ?.slice()
      .reverse()
      .find((entry) => entry.action === "Creator Replied" && entry.note?.trim())
      ?.note?.trim();
    return (
      task.lastCreatorResponse?.trim() ||
      latestCreatorReply ||
      task.notes.trim()
    );
  }

  function currentCreatorReply(task: Task): string {
    return editedCreatorReplies[task.id] ?? baseCreatorReply(task);
  }

  function updateCurrentCreatorReply(task: Task, value: string) {
    setEditedCreatorReplies((current) => ({ ...current, [task.id]: value }));
    setDeepSeekChineseTranslation("");
    setDeepSeekChineseExplanation("");
  }

  function selectedTaskCampaignRequirements(
    task: Task,
  ): CreatorFilmingRequirements {
    return campaignToFilmingRequirements(
      campaignForRow(task),
      activeFilmingRequirements,
    );
  }

  function campaignRequirementEntries(
    requirements: CreatorFilmingRequirements,
  ): Array<{ label: string; value: string }> {
    return [
      { label: "产品名称", value: requirements.productName },
      { label: "必须展示内容", value: requirements.requiredScenes },
      { label: "产品卖点", value: requirements.sellingPoints },
      { label: "视频时长要求", value: requirements.videoLength },
      { label: "视频数量要求", value: requirements.videoCount },
      { label: "不希望达人这样拍", value: requirements.avoidShots },
      {
        label: "产品链接要求",
        value: requirements.productLinkRequirement,
      },
      { label: "参考视频链接", value: requirements.referenceVideoLinks },
    ];
  }

  function buildCampaignContext(task: Task): string {
    const campaign = campaignForRow(task);
    const requirements = campaignToFilmingRequirements(
      campaign,
      activeFilmingRequirements,
    );
    return [
      `店铺 / 品牌：${task.storeName}`,
      `产品名称：${task.product || requirements.productName}`,
      `必须展示内容：${requirements.requiredScenes}`,
      `产品卖点：${requirements.sellingPoints}`,
      `视频时长要求：${requirements.videoLength}`,
      `视频数量要求：${requirements.videoCount}`,
      `不希望达人这样拍：${requirements.avoidShots}`,
      `产品链接要求：${requirements.productLinkRequirement}`,
      `参考视频链接：${requirements.referenceVideoLinks}`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  function buildDeepSeekPayload(task: Task, action: DeepSeekAction) {
    const campaign = campaignForRow(task);
    const requirements = campaignToFilmingRequirements(
      campaign,
      activeFilmingRequirements,
    );
    return {
      action,
      creatorUsername: displayName(task),
      storeName: task.storeName,
      creatorReply: currentCreatorReply(task),
      userReplyFocus: replyFocus,
      creatorRelationshipNote: replyRelationshipNote,
      replyTone,
      replyGoal,
      acceptableConcession: replyConcession,
      channel,
      productName: task.product || requirements.productName,
      requiredScenes: requirements.requiredScenes,
      productSellingPoints: requirements.sellingPoints,
      filmingRequirements: requirements.requiredScenes,
      requiredVideoCount: requirements.videoCount,
      requiredVideoLength: requirements.videoLength,
      doNotFilmLikeThis: requirements.avoidShots,
      productLinkRequirement: requirements.productLinkRequirement,
      referenceVideoLinks: requirements.referenceVideoLinks,
      currentStatus:
        task.currentStatus ||
        displayStatus(inferStatus(task, requiredVideosForRow(task))),
      campaignContext: buildCampaignContext(task),
      chineseUnderstanding: deepSeekChineseTranslation,
    };
  }

  function deepSeekErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message) return error.message;
    return "DeepSeek 调用失败，请稍后重试。";
  }

  async function callDeepSeek(action: DeepSeekAction) {
    if (!selectedTask) return;
    setDeepSeekLoadingAction(action);
    setDeepSeekError("");
    try {
      // No need to seed a local message first: `message` is derived from the
      // selected task, and this function already returned if there is none.
      // Either credential gets through the server-side guard. Both are sent
      // because a buyer may hold a license key, an approved account, or (after
      // redeeming a key into an account) both.
      const accessToken = await accountAccessToken();
      const response = await fetch("/api/deepseek-reply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-License-Key": activeLicenseKey(),
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(buildDeepSeekPayload(selectedTask, action)),
      });
      const result = (await response.json()) as Partial<
        DeepSeekTranslateResult & DeepSeekGenerateResult & { error: string }
      >;
      if (!response.ok)
        throw new Error(result.error || "DeepSeek 调用失败，请稍后重试。");

      if (action === "translate_creator_reply") {
        setDeepSeekChineseTranslation(result.chineseTranslation || "");
        return;
      }

      const localFallback = message ?? buildLocalMessageForTask(selectedTask);
      setMessageOverride({
        message: {
          ...localFallback,
          english: result.englishMessage || localFallback.english,
          chineseExplanation:
            result.chineseExplanation || localFallback.chineseExplanation,
        },
        source: result.englishMessage ? "deepseek" : "local",
      });
      setDeepSeekChineseExplanation(result.chineseExplanation || "");
    } catch (error) {
      setDeepSeekError(deepSeekErrorMessage(error));
    } finally {
      setDeepSeekLoadingAction(null);
    }
  }

  async function handleCopyGeneratedMessage() {
    if (!message) return;
    await copyText(message.english, "已复制英文话术。");
    setTrackingStatus("已复制英文话术。");
  }

  function markCreatorMessageSent(
    rowId: string,
    scenario: string,
    english: string,
    selectedChannel: Channel,
  ) {
    const today = todayString();
    setRows((currentRows) =>
      currentRows.map((row) =>
        row.id === rowId
          ? {
              ...row,
              currentStatus:
                inferStatus(row, requiredVideosForRow(row)) === "Not Contacted"
                  ? "Invited"
                  : row.currentStatus,
              lastContactDate: today,
              lastFollowUpCount: row.lastFollowUpCount + 1,
              trackingStatus: "已发送待回复",
              lastMessageScenario: scenario,
              lastMessageChannel: selectedChannel,
              lastMessageSentAt: today,
              lastHandledDate: today,
              nextFollowUpDate: addDays(2),
              lastCreatorResponse:
                editedCreatorReplies[rowId] ?? row.lastCreatorResponse,
              followUpHistory: [
                ...(row.followUpHistory ?? []),
                {
                  date: today,
                  action: "Message Sent",
                  channel: selectedChannel,
                  scenario,
                  message: english,
                  ...actor,
                },
              ],
            }
          : row,
      ),
    );
  }

  function handleMarkMessageSent() {
    if (!selectedTask || !message) return;
    markCreatorMessageSent(
      selectedTask.id,
      message.scenario,
      message.english,
      channel,
    );
    finishProcessing("已记录处理结果。");
  }

  function markCreatorNoReply() {
    if (!selectedTask) return;
    const today = todayString();
    setRows((currentRows) =>
      currentRows.map((row) =>
        row.id === selectedTask.id
          ? {
              ...row,
              lastContactDate: today,
              lastHandledDate: today,
              trackingStatus: "未回复待跟进",
              nextFollowUpDate: addDays(1),
              followUpHistory: [
                ...(row.followUpHistory ?? []),
                {
                  date: today,
                  action: "No Reply",
                  note: row.notes.trim() || "今日检查，达人未回复。",
                  ...actor,
                },
              ],
            }
          : row,
      ),
    );
    finishProcessing("已记录处理结果。");
  }

  function markCreatorSkippedToday() {
    if (!selectedTask) return;
    const today = todayString();
    const note = selectedTask.notes.trim() || "今日暂不跟进。";
    setRows((currentRows) =>
      currentRows.map((row) =>
        row.id === selectedTask.id
          ? {
              ...row,
              lastHandledDate: today,
              trackingStatus: "今日已跳过",
              nextFollowUpDate: addDays(1),
              followUpHistory: [
                ...(row.followUpHistory ?? []),
                { date: today, action: "Skipped Today", note, ...actor },
              ],
            }
          : row,
      ),
    );
    finishProcessing("已记录今日暂不跟进。");
  }

  function finishProcessing(messageText: string) {
    /**
     * The outcome is shown once, on the "处理下一个达人" card that appears with
     * it, plus a toast. `trackingStatus` is the inline line for actions that
     * do not raise that card ("已复制英文话术。"), and setting it here printed
     * the same sentence three times in a row down the panel.
     */
    setTrackingStatus("");
    setLastProcessingResult(messageText);
    setShowNextCreatorPrompt(true);
    setToast({ tone: "success", text: messageText });
  }

  function markVideoProgress() {
    if (!selectedTask) return;
    const today = todayString();
    const selectedRequiredVideos = parseRequiredVideos(
      selectedTaskCampaignRequirements(selectedTask),
    );
    const current = normalizeVideoProgress(
      selectedTask.videoProgress,
      selectedRequiredVideos,
    );
    const nextPosted = (current.postedCount ?? 0) + 1;
    const reachedRequirement = nextPosted >= selectedRequiredVideos;
    setRows((currentRows) =>
      currentRows.map((row) => {
        if (row.id !== selectedTask.id) return row;
        return {
          ...row,
          currentStatus: reachedRequirement
            ? "视频已达要求，待确认合作完成"
            : `已发布 ${nextPosted} 条 / 待补剩余视频`,
          trackingStatus: reachedRequirement
            ? "视频数量已达要求"
            : "已发布部分视频",
          videoProgress: `${nextPosted}/${selectedRequiredVideos}`,
          videoProgressWarning: undefined,
          firstVideoPostedDate: row.firstVideoPostedDate || today,
          latestVideoPostedDate: today,
          lastHandledDate: today,
          nextFollowUpDate: reachedRequirement ? today : addDays(2),
          followUpHistory: [
            ...(row.followUpHistory ?? []),
            {
              date: today,
              action: "Video Posted",
              note: `已记录达人发布 1 条视频，当前进度 ${nextPosted}/${selectedRequiredVideos}。`,
              ...actor,
            },
          ],
        };
      }),
    );
    finishProcessing(
      reachedRequirement
        ? "已达到产品视频数量要求，请确认是否合作完成。"
        : "已记录达人发布 1 条视频。",
    );
  }

  /**
   * Opens the inline edit rather than walking the operator through four
   * `window.prompt` dialogs. The old chain showed one field at a time, took
   * dates as free text with no validation, and dropped everything already
   * typed if the last dialog was cancelled.
   */
  function handleManualVideoProgressUpdate() {
    if (!selectedTask) return;
    setVideoProgressDraft({
      progress:
        selectedTask.videoProgress || `0/${requiredVideosForRow(selectedTask)}`,
      firstDate: selectedTask.firstVideoPostedDate || "",
      latestDate: selectedTask.latestVideoPostedDate || "",
      note: "",
    });
  }

  function submitVideoProgressDraft() {
    if (!selectedTask || !videoProgressDraft) return;
    const { progress, firstDate, latestDate, note } = videoProgressDraft;
    const selectedRequiredVideos = requiredVideosForRow(selectedTask);
    const today = todayString();
    const normalizedProgress = normalizeVideoProgress(
      progress,
      selectedRequiredVideos,
    );
    setRows((currentRows) =>
      currentRows.map((row) => {
        if (row.id !== selectedTask.id) return row;
        const updated = updateCreatorField(
          row,
          "videoProgress",
          progress,
          selectedRequiredVideos,
        );
        return {
          ...updated,
          firstVideoPostedDate: firstDate,
          latestVideoPostedDate: latestDate,
          lastHandledDate: today,
          nextFollowUpDate:
            typeof normalizedProgress.postedCount === "number" &&
            normalizedProgress.postedCount >= selectedRequiredVideos
              ? ""
              : row.nextFollowUpDate,
          followUpHistory: [
            ...(row.followUpHistory ?? []),
            {
              date: today,
              action: "Video Posted",
              note: note || `手动更新视频进度为 ${progress}。`,
              ...actor,
            },
          ],
        };
      }),
    );
    setVideoProgressDraft(null);
    finishProcessing("已手动更新视频进度。");
  }

  function markCreatorOutcome(outcome: "Completed" | "Failed") {
    if (!selectedTask) return;
    const today = todayString();
    setRows((currentRows) =>
      currentRows.map((row) =>
        row.id === selectedTask.id
          ? {
              ...row,
              currentStatus: outcome === "Completed" ? "Completed" : "Lost",
              trackingStatus: outcome === "Completed" ? "合作完成" : "合作失败",
              lastHandledDate: today,
              nextFollowUpDate: "",
              archivedAt: today,
              archiveReason: outcome,
              followUpHistory: [
                ...(row.followUpHistory ?? []),
                {
                  date: today,
                  action: outcome,
                  note:
                    outcome === "Completed"
                      ? "今日合作完成。"
                      : "今日合作失败。",
                },
              ],
            }
          : row,
      ),
    );
    setTrackingStatus("");
    setLastProcessingResult("已记录处理结果。");
    setShowNextCreatorPrompt(true);
    setToast({
      tone: "success",
      text: outcome === "Completed" ? "已合作完成。" : "已合作失败。",
    });
  }

  function handleMarkCreatorReplied() {
    if (!selectedTask) return;
    const note = window.prompt("记录达人回复内容或下一步重点：") ?? "";
    const today = todayString();
    setRows((currentRows) =>
      currentRows.map((row) =>
        row.id === selectedTask.id
          ? {
              ...row,
              currentStatus: "Replied",
              trackingStatus: "达人回复待处理",
              lastContactDate: today,
              lastCreatorResponse: note,
              lastHandledDate: today,
              nextFollowUpDate: addDays(1),
              followUpHistory: [
                ...(row.followUpHistory ?? []),
                { date: today, action: "Creator Replied", note, ...actor },
              ],
            }
          : row,
      ),
    );
    finishProcessing("已记录达人回复。");
  }

  function handleOpenPromptHelper() {
    const helperRequirements = campaignToFilmingRequirements(
      activeCampaign ?? mergedCampaigns[0],
      filmingRequirements,
    );
    setPromptHelperForm({
      sellingPoints: "",
      videoCount: String(parseRequiredVideos(helperRequirements)),
      durationRequirement: "",
      targetSceneOrAudience: "",
      mustShowShots: "",
      avoidShots: "",
      referenceLinks:
        helperRequirements.referenceVideoLinks ||
        listToText(helperRequirements.referenceLinks),
    });
    setGeneratedChatGptPrompt("");
    setPromptCopyStatus("");
    setIsPromptHelperOpen(true);
  }

  function buildChatGptPrompt() {
    return `请你作为熟悉美国 TikTok Shop 达人合作沟通的内容运营，基于下面的产品信息，生成一版可以直接发给达人的中文「达人拍摄要求」。\n\n【产品信息】\n- 产品名称：${activeFilmingRequirements.productName}\n- 产品卖点：${promptHelperForm.sellingPoints || "请补充"}\n- 目标视频数量：${promptHelperForm.videoCount || requiredVideos}\n- 单条视频时长要求：${promptHelperForm.durationRequirement || "40s+"}\n- 目标使用场景 / 人群：${promptHelperForm.targetSceneOrAudience || "真实日常使用场景"}\n- 必须展示的画面：${promptHelperForm.mustShowShots || "开箱、使用过程、CTA"}\n- 不希望达人这样拍：${promptHelperForm.avoidShots || "避免违规表述"}\n- 对标视频链接（可选）：${promptHelperForm.referenceLinks || "无"}\n\n请按以下结构输出，全部使用简体中文：\n1. 产品名称\n2. 达人拍摄要求\n3. 重点拍摄内容`;
  }

  function renderPageHeader(
    title: string,
    description: string,
    action?: ReactNode,
  ) {
    return (
      <div className="page-header">
        <div>
          <p className="eyebrow">{sectionLabelFor(activeModule)}</p>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {action}
      </div>
    );
  }

  function renderCampaignSelector() {
    return (
      <section className="campaign-switcher" aria-label="当前店铺和产品项目">
        <label>
          当前店铺 / 品牌
          <select
            value={selectedStore}
            onChange={(event) => {
              setSelectedStore(event.target.value);
              setSelectedCampaign("ALL");
              setSelectedIds([]);
              setSelectedCreatorId("");
              setMessageOverride(null);
            }}
          >
            <option value={ALL_STORES}>全部店铺</option>
            {stores.map((store) => (
              <option key={store.id} value={store.id}>
                {store.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          当前产品项目
          <select
            value={selectedCampaign}
            onChange={(event) => {
              setSelectedCampaign(event.target.value);
              setSelectedIds([]);
              setSelectedCreatorId("");
              setMessageOverride(null);
              setIsQueueExpanded(true);
              setOnlyCurrentCreator(false);
            }}
          >
            <option value="ALL">全部产品</option>
            {activeCampaigns.map((campaign) => (
              <option
                key={campaignOptionValue(campaign)}
                value={campaignSelectValue(campaign)}
              >
                {campaignLabel(campaign, showStoreLabels)}
                {campaign.archivedAt ? "（已归档）" : ""}
              </option>
            ))}
          </select>
        </label>
        <div className="campaign-context">
          <strong>
            {selectedCampaign === "ALL"
              ? selectedStore === ALL_STORES
                ? "全部店铺 · 全部产品组合视图"
                : `${stores.find((store) => store.id === selectedStore)?.name ?? "未分配店铺"} · 全部产品`
              : activeCampaign
                ? campaignLabel(activeCampaign, showStoreLabels)
                : "未分配店铺 · 产品项目不可用"}
          </strong>
          <span>
            {selectedCampaign === "ALL"
              ? "看板、表格、队列按当前店铺过滤；全部店铺视图会显示店铺标签，且不会合并同名产品。"
              : "当前页面按该产品项目过滤，并使用该产品的拍摄要求与参考链接。"}
          </span>
        </div>
      </section>
    );
  }

  function campaignStats(campaign: Campaign) {
    const campaignRows = rows.filter((row) =>
      rowMatchesCampaign(row, campaign),
    );
    const campaignRequirements = campaignToFilmingRequirements(
      campaign,
      filmingRequirements,
    );
    const campaignRequiredVideos = parseRequiredVideos(campaignRequirements);
    const activeCampaignRows = campaignRows.filter((row) =>
      isActiveDailyCollaboration(row, campaignRequiredVideos),
    );
    const campaignTasks = analyzeCreators(
      activeCampaignRows,
      undefined,
      campaignRequiredVideos,
    );
    const campaignTaskMap = new Map(
      campaignTasks.map((task) => [task.id, task]),
    );
    return {
      creatorCount: campaignRows.length,
      activeCount: activeCampaignRows.length,
      todayFollowUp: campaignTasks.filter(
        (task) => task.needsFollowUp && !isHandledToday(task),
      ).length,
      highPriority: campaignTasks.filter((task) => task.priority === "High")
        .length,
      inTransit: activeCampaignRows.filter(
        (row) => inferStatus(row, campaignRequiredVideos) === "Sample Shipped",
      ).length,
      deliveredPending: activeCampaignRows.filter((row) =>
        ["Delivered", "Waiting Video"].includes(
          inferStatus(row, campaignRequiredVideos),
        ),
      ).length,
      postedVideos: campaignRows.reduce(
        (sum, row) =>
          sum +
          (normalizeVideoProgress(row.videoProgress, campaignRequiredVideos)
            .postedCount ?? 0),
        0,
      ),
      completed: campaignRows.filter(
        (row) =>
          inferStatus(row, campaignRequiredVideos) === "Completed" ||
          campaignTaskMap.get(row.id)?.trackingStatus === "Completed",
      ).length,
      failed: campaignRows.filter(
        (row) =>
          inferStatus(row, campaignRequiredVideos) === "Lost" ||
          campaignTaskMap.get(row.id)?.trackingStatus === "Failed",
      ).length,
    };
  }

  function handleLocateCreator() {
    const normalized = followupSearch.trim().toLowerCase();
    if (!normalized) {
      setCreatorSearchStatus("请输入达人账号或关键词。");
      return;
    }
    const matches = tasks.filter((task) =>
      [task.username, task.profileLink, task.product, task.notes]
        .join(" ")
        .toLowerCase()
        .includes(normalized),
    );
    if (matches.length === 0) {
      setCreatorSearchStatus("未找到该达人。");
      return;
    }
    if (matches.length === 1) {
      handleSelectCreator(matches[0].id);
      setCreatorSearchStatus(`已定位 ${displayName(matches[0])}。`);
      return;
    }
    setIsQueueExpanded(true);
    setCreatorSearchStatus(`找到 ${matches.length} 条结果，请在下方列表选择。`);
  }

  function renderDashboard() {
    return (
      <DashboardPage
        data={{
          campaignCards: dashboardCampaignCards,
          metricCards: dashboardCards,
          selectedCampaignName,
          workbenchFilterLabel: workbenchFilter?.label ?? "",
          highestPendingCount,
          queueItems: dashboardQueueItems,
          selectedCreator: dashboardSelectedCreator,
          hasNextTask: Boolean(nextTask),
          channelOptions: channelsForPlatform(composerPlatform),
          messageComposerProps: dashboardMessageComposerProps,
          memberOptions,
        }}
        uiState={{
          onlyCurrentCreator,
          queueExpanded: isQueueExpanded,
          followupSearch,
          creatorSearchStatus,
          showArchivedCollaborations,
          urgency: followupUrgency,
          assigneeFilter,
          showProcessedToday,
          selectedCreatorId: selectedTask?.id ?? "",
          channel,
          historicalReadOnly: isHistoricalReadOnly,
          queueRef,
          currentCreatorRef,
        }}
        actions={{
          openCreatorDatabase: () => goToModule("creators"),
          selectCampaignCard: setSelectedCampaign,
          selectMetricCard: handleDashboardCardClick,
          toggleOnlyCurrentCreator: () =>
            setOnlyCurrentCreator((value) => !value),
          clearWorkbenchFilter: () => {
            setWorkbenchFilter(null);
            setSelectedCreatorId("");
          },
          toggleQueue: () => setIsQueueExpanded((value) => !value),
          setFollowupSearch,
          locateCreator: handleLocateCreator,
          setShowArchivedCollaborations,
          setUrgency: setFollowupUrgency,
          setAssigneeFilter,
          setShowProcessedToday,
          selectCreator: handleSelectCreator,
          setChannel,
          generateMessage: handleGenerateMessage,
          processNextCreator: handleProcessNextCreator,
          showOtherSamples: () => {
            if (!selectedTask) return;
            setFollowupSearch(displayName(selectedTask));
            setOnlyCurrentCreator(false);
            setIsQueueExpanded(true);
          },
          showMultiSampleReminder: () =>
            setToast({
              tone: "success",
              text: "生成多样品合并提醒：请在一条消息中列出多个产品，并分别确认每个样品的到货、拍摄和发布时间。",
            }),
        }}
      />
    );
  }
  function renderCreatorDatabase() {
    return (
      <CreatorDatabasePage
        data={{
          rows: creatorDatabaseRows,
          exportableRowCount: rows.length,
          statusOptions: creatorStatusOptions,
          productTotalCount,
          archivedProductCount,
          archivedSearchMatchCount: archivedSearchMatches.length,
          defaultStoreName: DEFAULT_STORE_NAME,
          memberOptions,
          // Handing work out is the boss's job, and anyone who may edit
          // creators can hand their own row to someone else.
          canAssign: canManageMembers || canEditCreators,
          canEditCreators,
          canImportExport,
          canArchiveCreators,
        }}
        uiState={{
          search,
          statusFilter,
          creatorTypeFilter,
          followerFilter,
          avgViewsFilter,
          gmvFilter,
          selectedIds,
          showArchivedCollaborations,
          bulkStatus,
          assigneeFilter,
          bulkAssigneeId,
          fileName,
          importSummary,
          error,
          pendingDuplicate: pendingDuplicateAdd,
        }}
        actions={{
          setSearch,
          setStatusFilter: (value) =>
            setStatusFilter(value as CreatorStatus | "All"),
          setCreatorTypeFilter,
          setFollowerFilter,
          setAvgViewsFilter,
          setGmvFilter,
          setShowArchivedCollaborations,
          setBulkStatus: (value) => setBulkStatus(value as CreatorStatus),
          setAssigneeFilter,
          setBulkAssigneeId,
          assignRow: assignCreator,
          bulkAssign: handleBulkAssign,
          toggleSelected,
          toggleSelectAll: toggleAllFilteredCreators,
          updateRow,
          bulkCopyOutreach: handleBulkCopyOutreach,
          bulkUpdateStatus: handleBulkStatusUpdate,
          copyOutreach: copyCreatorOutreach,
          archiveCreator,
          restoreCreator,
          importFile: (file) => handleFile(file),
          exportCsv: () => downloadCreatorRowsCsv(rows),
          addCreator: handleAddCreator,
          continueDuplicate: () => {
            if (!pendingDuplicateAdd) return;
            addCreatorDraft(
              pendingDuplicateAdd.draft,
              pendingDuplicateAdd.existing,
            );
          },
          copyDuplicateBase: () => {
            if (!pendingDuplicateAdd) return;
            addCreatorDraft(
              pendingDuplicateAdd.draft,
              pendingDuplicateAdd.existing,
            );
          },
          cancelDuplicate: () => setPendingDuplicateAdd(null),
        }}
      />
    );
  }

  function applyTemplateToSelectedCreator() {
    if (!selectedTemplateCreator) {
      setToast({ tone: "warning", text: "请先选择达人。" });
      return;
    }
    const creatorCampaign = campaignForRow(selectedTemplateCreator);
    const creatorRequirements = campaignToFilmingRequirements(
      creatorCampaign,
      activeFilmingRequirements,
    );
    setTemplateForm((form) => ({
      ...form,
      creatorName: selectedTemplateCreator.username,
      productName:
        selectedTemplateCreator.product || creatorRequirements.productName,
      sellingPoint: creatorCampaign?.sellingPoints || form.sellingPoint,
      requirement: [
        ...creatorRequirements.requirements,
        ...creatorRequirements.keyContentPoints,
      ]
        .filter(Boolean)
        .join("; "),
      length: creatorCampaign?.videoLength || form.length,
      videos:
        creatorCampaign?.videoCount ||
        String(parseRequiredVideos(creatorRequirements)),
      tagRequirement: creatorCampaign?.tagRequirement || form.tagRequirement,
      trackingNumber:
        parseNumberFromNotes(selectedTemplateCreator.notes, [
          "tracking",
          "tracking number",
        ]) === "—"
          ? ""
          : parseNumberFromNotes(selectedTemplateCreator.notes, [
              "tracking",
              "tracking number",
            ]),
      deadline: selectedTemplateCreator.nextFollowUpDate || "",
    }));
    setSelectedCreatorId(selectedTemplateCreator.id);
    setToast({ tone: "success", text: "已套用当前达人和产品项目数据。" });
  }

  function markTemplateSent(template: TemplateMessage) {
    if (!selectedTemplateCreator) {
      setToast({ tone: "warning", text: "请先选择达人。" });
      return;
    }
    markCreatorMessageSent(
      selectedTemplateCreator.id,
      template.name,
      template.english,
      channel,
    );
    setSelectedCreatorId(selectedTemplateCreator.id);
    setTrackingStatus("已标记为发送，并同步更新数据表格。");
    setToast({
      tone: "success",
      text: "模板已标记为已发送，并同步到达人跟进记录。",
    });
  }

  function renderTemplates() {
    return (
      <>
        {renderPageHeader(
          "沟通话术模板",
          "标准话术库：维护常用英文模板，可套用到具体达人，但不替代每日跟进队列。",
        )}
        <section className="panel template-selector-panel">
          <div className="section-heading">
            <div>
              <h2>模板套用对象</h2>
              <p className="muted">
                选择达人后，模板会读取同一份达人数据库和产品项目要求。
              </p>
            </div>
          </div>
          <div className="generator-controls">
            <label>
              当前产品项目
              <input value={selectedCampaignName} readOnly />
            </label>
            <label>
              选择达人
              <select
                aria-label="选择模板达人"
                value={selectedTemplateCreator?.id ?? ""}
                onChange={(event) => {
                  setTemplateCreatorId(event.target.value);
                  setSelectedCreatorId(event.target.value);
                }}
              >
                <option value="">不选择达人，使用通用占位符</option>
                {visibleRows.map((row) => (
                  <option key={row.id} value={row.id}>
                    {displayName(row)} · {row.product || "缺少产品名称"}
                  </option>
                ))}
              </select>
            </label>
            <label>
              联系渠道
              <select
                aria-label="模板联系渠道"
                value={channel}
                onChange={(event) => setChannel(event.target.value as Channel)}
              >
                {/* The template page's own campaign decides this, not whichever
                    creator happens to be selected over on the workbench. The
                    two lists disagreed: the workbench offered Instagram DM
                    while this page showed only the platform-neutral pair. */}
                {channelsForPlatform(templateContext.platform).map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
          </div>
        </section>
        <section className="panel template-layout">
          <div className="template-form">
            {(Object.keys(templateForm) as Array<keyof TemplateForm>).map(
              (key) => (
                <label key={key}>
                  {templateFieldLabels[key]}
                  <input
                    value={templateForm[key]}
                    onChange={(event) =>
                      setTemplateForm((form) => ({
                        ...form,
                        [key]: event.target.value,
                      }))
                    }
                  />
                </label>
              ),
            )}
            <div className="template-form-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setTemplateForm(fillTemplateFormFromSources);
                  setToast({
                    tone: "success",
                    text: "已用当前产品项目和达人资料重新填充表单。",
                  });
                }}
              >
                从产品项目重新填充
              </button>
              <p className="muted">
                表单内容会保留到你切换产品或达人为止。在设置里改了拍摄要求后，点这里同步过来。
              </p>
            </div>
          </div>
          <div className="template-results">
            {templateMessages.map((template) => (
              <article className="template-card" key={template.name}>
                <h3>{template.name}</h3>
                <h4>英文话术</h4>
                <p>{template.english}</p>
                <h4>中文对照</h4>
                <p>{template.chinese}</p>
                <div className="inline-actions">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      void copyText(template.english, "英文话术已复制。")
                    }
                  >
                    复制英文话术
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={applyTemplateToSelectedCreator}
                    disabled={!selectedTemplateCreator}
                  >
                    应用到当前达人
                  </button>
                  <button
                    type="button"
                    onClick={() => markTemplateSent(template)}
                    disabled={!selectedTemplateCreator}
                  >
                    标记为已发送
                  </button>
                </div>
                {!selectedTemplateCreator && (
                  <p className="muted">请先选择达人。</p>
                )}
              </article>
            ))}
          </div>
        </section>
      </>
    );
  }

  /**
   * Groups a product's creator records by round for the review view. Rounds
   * belong to one product, so this only has an answer when a single product is
   * selected.
   */
  function buildRoundSummaries(): RoundSummary[] {
    if (!activeCampaign) return [];

    const campaign = activeCampaign;
    const productRows = rows.filter((row) => rowMatchesCampaign(row, campaign));
    if (productRows.length === 0) return [];

    const requiredVideos = campaignRequiredVideoCount(
      campaign,
      activeFilmingRequirements,
    );
    const current = currentRoundOf(campaign);
    const roundsPresent = new Set(productRows.map((row) => roundOf(row)));
    roundsPresent.add(current);

    // Which rounds each creator shows up in, so a repeat can be spotted from
    // either round without hunting through the database.
    const roundsByCreator = new Map<string, Set<number>>();
    productRows.forEach((row) => {
      const key = creatorIdentityKeys(row)[0] ?? row.id;
      const seen = roundsByCreator.get(key) ?? new Set<number>();
      seen.add(roundOf(row));
      roundsByCreator.set(key, seen);
    });

    return Array.from(roundsPresent)
      .sort((a, b) => b - a)
      .map((round) => {
        const roundRows = productRows.filter((row) => roundOf(row) === round);
        const creators = roundRows.map((row) => {
          const completed = isRoundCreatorCompleted(row, requiredVideos);
          const key = creatorIdentityKeys(row)[0] ?? row.id;
          return {
            rowId: row.id,
            displayName: displayName(row),
            completed,
            statusLabel:
              row.currentStatus ||
              displayStatus(inferStatus(row, requiredVideos)),
            videoProgress: row.videoProgress || `0/${requiredVideos}`,
            followUpCount: row.lastFollowUpCount,
            notes: row.notes.trim(),
            alsoInRounds: Array.from(roundsByCreator.get(key) ?? [])
              .filter((item) => item !== round)
              .sort((a, b) => a - b),
          };
        });

        return {
          round,
          isCurrent: round === current,
          total: creators.length,
          completed: creators.filter((item) => item.completed).length,
          incomplete: creators.filter((item) => !item.completed).length,
          active: roundRows.filter((row) => !row.archivedAt).length,
          creators,
        };
      });
  }

  function renderRounds() {
    return (
      <>
        {renderPageHeader(
          "轮次复盘",
          "按轮次回看每一批达人的结果，未完成履约的会标红。",
        )}
        <RoundReviewPage
          data={{
            productName: activeCampaign?.productName ?? "",
            rounds: buildRoundSummaries(),
            needsProductSelection: !activeCampaign,
          }}
          uiState={{ expandedRound }}
          actions={{
            toggleRound: (round) =>
              setExpandedRound((current) => (current === round ? null : round)),
            openCreatorInDatabase: (rowId) => {
              const row = rows.find((item) => item.id === rowId);
              if (!row) return;
              // Closed rounds are archived, so the database has to be showing
              // archived records for the search to land on anything.
              setSearch(displayName(row));
              setShowArchivedCollaborations(true);
              goToModule("creators");
            },
          }}
        />
      </>
    );
  }

  function renderSamples() {
    return (
      <>
        {renderPageHeader(
          "样品追踪",
          "围绕物流状态跟踪样品，自动提示卡点动作。",
        )}
        <section className="panel table-panel">
          <div className="table-wrap">
            <table className="ops-table">
              <thead>
                <tr>
                  <th>达人名称</th>
                  <th>产品名称</th>
                  <th>样品状态</th>
                  <th>物流商</th>
                  <th>物流单号</th>
                  <th>寄出日期</th>
                  <th>签收日期</th>
                  <th>签收后天数</th>
                  <th>下一步跟进动作</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr key={row.id}>
                    <td>{displayName(row)}</td>
                    <td>{row.product || "—"}</td>
                    <td>
                      <span
                        className={statusTone(
                          inferStatus(row, requiredVideosForRow(row)),
                        )}
                      >
                        {displayStatus(
                          inferStatus(row, requiredVideosForRow(row)),
                        )}
                      </span>
                    </td>
                    <td>{parseNumberFromNotes(row.notes, ["carrier"])}</td>
                    <td>
                      {parseNumberFromNotes(row.notes, [
                        "tracking",
                        "tracking number",
                      ])}
                    </td>
                    <td>{parseNumberFromNotes(row.notes, ["shipped date"])}</td>
                    <td>{row.sampleDeliveredDate || "—"}</td>
                    <td>{deliveredDaysLabel(row)}</td>
                    <td>{sampleHint(row, requiredVideosForRow(row))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </>
    );
  }

  function renderFollowup() {
    return renderDashboard();
  }

  function reviewChecklistForRow(row: CreatorRow) {
    const campaign = campaignForRow(row);
    const requirements = campaignToFilmingRequirements(
      campaign,
      activeFilmingRequirements,
    );
    /**
     * The link the reviewer checks for is whatever the campaign asked for, and
     * failing that the one its platform implies. The label used to name TikTok
     * Shop outright, so an Instagram campaign was audited against a product
     * card it has no way to attach.
     *
     * The label stays generic even when the platform is known: pairing it with
     * the campaign's own wording produced a line that contradicted itself when
     * the two disagreed. Flagging that disagreement is already
     * `fieldsNamingOtherPlatform`'s job on the settings page.
     */
    const linkFallbackZh = linkRequirementFallbackZh(
      campaignPlatform(campaign),
    );
    const linkCheckLabel = "是否按要求放了产品链接";
    return [
      `是否展示必须展示内容：${requirements.requiredScenes || "按 Campaign 配置"}`,
      `是否体现产品卖点：${requirements.sellingPoints || "按 Campaign 配置"}`,
      `是否满足视频时长要求：${requirements.videoLength || "按 Campaign 配置"}`,
      `是否满足视频数量要求：${requirements.videoCount || "按 Campaign 配置"}`,
      `是否避免“不希望达人这样拍”的内容：${requirements.avoidShots || "按 Campaign 配置"}`,
      `${linkCheckLabel}：${requirements.productLinkRequirement || linkFallbackZh || "按 Campaign 配置"}`,
      `是否参考了正确的视频方向：${requirements.referenceVideoLinks || "按 Campaign 配置"}`,
    ];
  }

  function renderReview() {
    return (
      <>
        {renderPageHeader(
          "内容审核",
          "逐条验收达人视频，输出可执行的验收状态。",
        )}
        <section className="panel review-grid">
          {visibleRows.map((row) => (
            <article className="review-card" key={row.id}>
              <div>
                <h3>{displayName(row)}</h3>
                <span
                  className={statusTone(
                    inferStatus(row, requiredVideosForRow(row)),
                  )}
                >
                  {displayStatus(inferStatus(row, requiredVideosForRow(row)))}
                </span>
              </div>
              {reviewChecklistForRow(row).map((item) => (
                <label key={item} className="check-row">
                  <input type="checkbox" />
                  {item}
                </label>
              ))}
              <select defaultValue="Approved">
                <option value="Approved">审核通过</option>
                <option value="Need Revision">需要修改</option>
                <option value="Product Tag Missing">未挂商品卡</option>
                <option value="Not Usable for Ads">不可投流</option>
                <option value="Ready for Ads">可投流</option>
              </select>
            </article>
          ))}
        </section>
      </>
    );
  }

  function renderAds() {
    const adRows = visibleRows.filter((row) =>
      ["Ready for Ads", "Spark Ads Requested", "Posted"].includes(
        inferStatus(row, requiredVideosForRow(row)),
      ),
    );
    /**
     * Hook angles come from the rows on screen, not from a hard-coded list.
     *
     * This used to be eight pet-grooming phrases rendered as plain spans:
     * a beauty seller saw 猫咪互动 and 狗狗梳毛, and nobody saw anything happen
     * when they clicked. Reading the values out of the material means every
     * tag matches something, and they now filter.
     */
    const hookTags = Array.from(
      new Set(
        adRows
          .map((row) => parseNumberFromNotes(row.notes, ["hook"]))
          .filter((hook) => hook && hook !== "—"),
      ),
    ).sort();
    const shownAdRows = adsHookFilter
      ? adRows.filter(
          (row) => parseNumberFromNotes(row.notes, ["hook"]) === adsHookFilter,
        )
      : adRows;
    const adAuthLabel =
      (activeCampaign && campaignPlatform(activeCampaign)
        ? platformSpec(campaignPlatform(activeCampaign)!).adAuthorizationZh
        : "投流授权") + "状态";
    return (
      <>
        {renderPageHeader(
          "投流素材库",
          "沉淀可投流 UGC 视频，管理投流授权和素材授权。",
        )}
        <section className="panel table-panel">
          {hookTags.length > 0 && (
            <div className="tag-cloud">
              <button
                type="button"
                className={adsHookFilter === "" ? "tag-active" : ""}
                onClick={() => setAdsHookFilter("")}
              >
                全部 Hook
              </button>
              {hookTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={adsHookFilter === tag ? "tag-active" : ""}
                  onClick={() =>
                    setAdsHookFilter(adsHookFilter === tag ? "" : tag)
                  }
                >
                  {tag}
                </button>
              ))}
            </div>
          )}
          <div className="table-wrap">
            <table className="ops-table">
              <thead>
                <tr>
                  <th>达人名称</th>
                  <th>产品名称</th>
                  <th>视频链接</th>
                  <th>Hook 角度</th>
                  <th>受众 / 类型</th>
                  <th>使用场景</th>
                  <th>视频时长</th>
                  <th>自然播放量</th>
                  <th>互动表现</th>
                  <th>转化潜力</th>
                  <th>{adAuthLabel}</th>
                  <th>素材授权状态</th>
                  <th>达人备注</th>
                </tr>
              </thead>
              <tbody>
                {shownAdRows.map((row) => (
                  <tr key={row.id}>
                    <td>{displayName(row)}</td>
                    <td>{row.product}</td>
                    <td>
                      {parseNumberFromNotes(row.notes, ["video url", "url"])}
                    </td>
                    <td>{parseNumberFromNotes(row.notes, ["hook"])}</td>
                    <td>
                      {parseNumberFromNotes(row.notes, [
                        "pet type",
                        "audience",
                        "受众",
                      ])}
                    </td>
                    <td>{parseNumberFromNotes(row.notes, ["scene"])}</td>
                    <td>{parseNumberFromNotes(row.notes, ["length"])}</td>
                    <td>{parseNumberFromNotes(row.notes, ["views"])}</td>
                    <td>{parseNumberFromNotes(row.notes, ["engagement"])}</td>
                    <td>{parseNumberFromNotes(row.notes, ["potential"])}</td>
                    <td>
                      {inferStatus(row, requiredVideosForRow(row)) ===
                      "Spark Ads Requested"
                        ? "已申请"
                        : "未申请"}
                    </td>
                    <td>{parseNumberFromNotes(row.notes, ["rights"])}</td>
                    <td>{row.notes || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </>
    );
  }

  function renderSettings() {
    const targetCampaign = settingsTargetCampaign;
    const targetCampaignIdentity = targetCampaign
      ? campaignOptionValue(targetCampaign)
      : "";
    const updateCampaign = (patch: Partial<Campaign>) => {
      if (!targetCampaign) return;
      setCampaigns(
        mergedCampaigns.map((campaign) =>
          campaignOptionValue(campaign) === targetCampaignIdentity
            ? { ...campaign, ...patch }
            : campaign,
        ),
      );
    };
    const duplicateProductInStore = (
      campaign: Campaign,
      productName: string,
      storeId = normalizeStoreId(campaign.storeId, campaign.storeName),
    ) =>
      mergedCampaigns.some(
        (item) =>
          campaignOptionValue(item) !== campaignOptionValue(campaign) &&
          normalizeStoreId(item.storeId, item.storeName) === storeId &&
          item.productName.trim().toLowerCase() ===
            productName.trim().toLowerCase(),
      );
    const updateCampaignProductName = (
      campaign: Campaign,
      productName: string,
    ) => {
      if (duplicateProductInStore(campaign, productName)) {
        setToast({
          tone: "warning",
          text: "当前店铺下已存在同名产品，请换一个产品名称。",
        });
        return;
      }
      const linkedRows = rows.filter((row) =>
        rowMatchesCampaign(row, campaign),
      );
      updateCampaign({ productName });
      if (linkedRows.length > 0) {
        const linkedIds = new Set(linkedRows.map((row) => row.id));
        setRows(
          rows.map((row) =>
            linkedIds.has(row.id) ? { ...row, product: productName } : row,
          ),
        );
      }
    };
    const campaignFieldsDiffer = (source: Campaign, target: Campaign) => {
      const serialize = (value: unknown) =>
        Array.isArray(value)
          ? value.join("\n").trim()
          : String(value ?? "").trim();
      return (
        [
          "sellingPoints",
          "requirements",
          "keyContentPoints",
          "avoidShots",
          "videoCount",
          "videoLength",
          "tagRequirement",
          "productLink",
          "referenceLinks",
          "defaultMessageSetting",
          "notes",
        ] as const
      ).some(
        (field) =>
          serialize(source[field]) &&
          serialize(target[field]) &&
          serialize(source[field]) !== serialize(target[field]),
      );
    };
    const mergeMissingCampaignConfig = (
      source: Campaign,
      target: Campaign,
    ): Campaign => {
      const next = { ...target };
      (
        [
          "sellingPoints",
          "avoidShots",
          "videoCount",
          "videoLength",
          "tagRequirement",
          "productLink",
          "defaultMessageSetting",
          "notes",
        ] as const
      ).forEach((field) => {
        if (
          !String(next[field] ?? "").trim() &&
          String(source[field] ?? "").trim()
        )
          next[field] = source[field] as never;
      });
      (["requirements", "keyContentPoints", "referenceLinks"] as const).forEach(
        (field) => {
          if (
            (next[field] ?? []).length === 0 &&
            (source[field] ?? []).length > 0
          )
            next[field] = source[field] as never;
        },
      );
      return next;
    };
    const moveRowsToCampaign = (source: Campaign, target: Campaign) => {
      const movedRows = rows.filter((row) => rowMatchesCampaign(row, source));
      setRows(
        rows.map((row) =>
          rowMatchesCampaign(row, source)
            ? {
                ...row,
                storeId: normalizeStoreId(target.storeId, target.storeName),
                storeName: normalizeStoreName(target.storeName),
                campaignId: target.id,
                productId:
                  target.productId ||
                  productIdForCampaign(
                    normalizeStoreId(target.storeId, target.storeName),
                    target.id,
                  ),
                product: target.productName,
              }
            : row,
        ),
      );
      return movedRows.length;
    };
    const assignCampaignStore = (campaign: Campaign, nextStoreId: string) => {
      const nextStore = stores.find((store) => store.id === nextStoreId);
      if (!nextStore) return;
      const targetDuplicate = mergedCampaigns.find(
        (item) =>
          campaignOptionValue(item) !== campaignOptionValue(campaign) &&
          normalizeStoreId(item.storeId, item.storeName) === nextStore.id &&
          item.productName.trim().toLowerCase() ===
            campaign.productName.trim().toLowerCase(),
      );
      if (targetDuplicate) {
        if (
          !window.confirm(
            "目标店铺下已存在同名产品。是否将当前产品及其达人记录合并到目标产品？",
          )
        )
          return;
        const movedCount = moveRowsToCampaign(campaign, targetDuplicate);
        const hasConfigDiff = campaignFieldsDiffer(campaign, targetDuplicate);
        setCampaigns(
          mergedCampaigns.map((item) => {
            if (
              campaignOptionValue(item) === campaignOptionValue(targetDuplicate)
            )
              return mergeMissingCampaignConfig(campaign, targetDuplicate);
            if (campaignOptionValue(item) === campaignOptionValue(campaign))
              return { ...item, archivedAt: todayString() };
            return item;
          }),
        );
        setSelectedStore(nextStore.id);
        setSelectedCampaign(campaignOptionValue(targetDuplicate));
        setToast({
          tone: hasConfigDiff ? "warning" : "success",
          text: `已将 ${movedCount} 条达人记录合并到 ${nextStore.name} · ${targetDuplicate.productName}。${hasConfigDiff ? "两个产品配置存在不同拍摄要求，已保留目标产品配置，请手动检查。" : ""}`,
        });
        return;
      }
      const movedCount = moveRowsToCampaign(campaign, {
        ...campaign,
        storeId: nextStore.id,
        storeName: nextStore.name,
      });
      updateCampaign({ storeId: nextStore.id, storeName: nextStore.name });
      setSelectedStore(nextStore.id);
      setToast({
        tone: "success",
        text: `已将产品关联到所选店铺 / 品牌，并迁移 ${movedCount} 条达人记录。`,
      });
    };
    const createCampaign = () => {
      const productName = window.prompt("产品 / Campaign 名称：", "")?.trim();
      if (!productName) return;
      let targetStore =
        selectedStore === ALL_STORES
          ? undefined
          : stores.find((store) => store.id === selectedStore);
      if (!targetStore) {
        const storeName = window
          .prompt(
            "该产品属于哪个店铺 / 品牌？输入现有名称可归入该店铺，输入新名称会创建新店铺：",
            stores[0]?.name ?? DEFAULT_STORE_NAME,
          )
          ?.trim();
        if (!storeName) {
          setToast({
            tone: "warning",
            text: "创建产品前需要填写店铺 / 品牌名称。",
          });
          return;
        }
        // A store the operator has not used before is created here. Stores are
        // derived from the campaigns and rows that reference them, so naming one
        // on a new campaign is the only way to bring it into existence.
        targetStore = stores.find(
          (store) => store.name.toLowerCase() === storeName.toLowerCase(),
        ) ?? { id: storeIdFromName(storeName), name: storeName };
      }
      if (
        mergedCampaigns.some(
          (campaign) =>
            normalizeStoreId(campaign.storeId, campaign.storeName) ===
              targetStore.id &&
            campaign.productName.trim().toLowerCase() ===
              productName.toLowerCase(),
        )
      ) {
        setToast({
          tone: "warning",
          text: "当前店铺下已存在同名产品，请换一个产品名称。",
        });
        return;
      }
      const nextCampaign = createCampaignFromName(
        productName,
        filmingRequirements,
        targetStore.name,
        targetStore.id,
      );
      setCampaigns([...mergedCampaigns, nextCampaign]);
      setSelectedStore(targetStore.id);
      setSelectedCampaign(campaignOptionValue(nextCampaign));
      setToast({
        tone: "success",
        text: "已新增产品项目，并关联到当前店铺 / 品牌。",
      });
    };
    const linkedRowsCount = (campaign: Campaign) =>
      rows.filter((row) => rowMatchesCampaign(row, campaign)).length;
    const syncCampaignVideoCount = (campaign: Campaign) => {
      const latestCampaign =
        mergedCampaigns.find(
          (item) => campaignOptionValue(item) === campaignOptionValue(campaign),
        ) ?? campaign;
      const targetRequiredVideos = campaignRequiredVideoCount(
        latestCampaign,
        activeFilmingRequirements,
      );
      let updatedCount = 0;
      let preservedPublishedCount = 0;
      let skippedCount = 0;
      const nextRows = rows.map((row) => {
        if (!rowMatchesCampaign(row, latestCampaign)) return row;
        const progress = normalizeVideoProgress(
          row.videoProgress,
          targetRequiredVideos,
        );
        const postedFromText = row.videoProgress.match(
          /^\s*(\d+)\s*(?:\/|of)\s*\d+/i,
        )?.[1];
        const postedCount =
          typeof progress.postedCount === "number"
            ? progress.postedCount
            : postedFromText
              ? Number.parseInt(postedFromText, 10)
              : undefined;
        if (typeof postedCount !== "number" || !Number.isFinite(postedCount)) {
          skippedCount += 1;
          return row;
        }
        if (postedCount > 0) preservedPublishedCount += 1;
        const nextProgress = `${postedCount}/${targetRequiredVideos}`;
        if (row.videoProgress === nextProgress && !row.videoProgressWarning)
          return row;
        updatedCount += 1;
        const normalized = normalizeVideoProgress(
          nextProgress,
          targetRequiredVideos,
        );
        return {
          ...row,
          videoProgress: normalized.normalized,
          videoProgressWarning: normalized.warning,
        };
      });
      setRows(nextRows);
      setToast({
        tone: skippedCount > 0 ? "warning" : "success",
        text: `目标视频数量：${targetRequiredVideos}；已同步 ${updatedCount} 条达人记录；保留 ${preservedPublishedCount} 条已有发布进度；跳过 ${skippedCount} 条需要手动检查。`,
      });
    };
    /**
     * Closes the product's current outreach round and opens the next one.
     *
     * Every record in the round is archived, whether or not the creator
     * delivered — the round is over either way. Those who did not finish are
     * archived as Failed so the review view and the table can pick them out.
     * New creators added afterwards land in the next round, which is what lets
     * the same creator be contacted again without counting as a duplicate.
     */
    const endCurrentRound = (campaign: Campaign) => {
      const round = currentRoundOf(campaign);
      const roundRows = rowsInRound(rows, campaign, round).filter(
        (row) => !row.archivedAt,
      );
      if (roundRows.length === 0) {
        setToast({
          tone: "warning",
          text: `第 ${round} 轮没有进行中的达人记录，无需结束。`,
        });
        return;
      }

      const requiredVideos = campaignRequiredVideoCount(
        campaign,
        activeFilmingRequirements,
      );
      const finished = roundRows.filter((row) =>
        isRoundCreatorCompleted(row, requiredVideos),
      );
      if (
        !window.confirm(
          `结束「${campaign.productName}」第 ${round} 轮？\n\n` +
            `共 ${roundRows.length} 位达人，其中 ${finished.length} 位已完成、` +
            `${roundRows.length - finished.length} 位未完成。\n` +
            `全部会被归档（不会删除），未完成的会标红。之后新增的达人进入第 ${round + 1} 轮。`,
        )
      )
        return;

      const today = todayString();
      const roundRowIds = new Set(roundRows.map((row) => row.id));
      setRows(
        rows.map((row) => {
          if (!roundRowIds.has(row.id)) return row;
          const completed = isRoundCreatorCompleted(row, requiredVideos);
          return {
            ...row,
            round,
            archivedAt: today,
            archiveReason: completed ? "Completed" : "Failed",
            followUpHistory: [
              ...(row.followUpHistory ?? []),
              {
                date: today,
                action: completed
                  ? ("Completed" as const)
                  : ("Failed" as const),
                note: `第 ${round} 轮结束${completed ? "" : "，未完成履约"}。`,
              },
            ],
          };
        }),
      );
      setCampaigns(
        mergedCampaigns.map((item) =>
          campaignOptionValue(item) === campaignOptionValue(campaign)
            ? { ...item, currentRound: round + 1 }
            : item,
        ),
      );
      setToast({
        tone: finished.length === roundRows.length ? "success" : "warning",
        text: `第 ${round} 轮已结束：${finished.length} 位完成、${roundRows.length - finished.length} 位未完成。现在是第 ${round + 1} 轮。`,
      });
    };

    const duplicateCampaign = (campaign: Campaign) => {
      const id = `${campaign.id}-copy-${Date.now()}`;
      const storeId = normalizeStoreId(campaign.storeId, campaign.storeName);
      const copy = {
        ...campaign,
        id,
        productId: productIdForCampaign(storeId, id),
        productName: `${campaign.productName} Copy`,
        archivedAt: undefined,
      };
      setCampaigns([...mergedCampaigns, copy]);
      setToast({ tone: "success", text: "已复制产品项目。" });
    };
    const archiveCampaign = (campaign: Campaign) => {
      setCampaigns(
        mergedCampaigns.map((item) =>
          campaignOptionValue(item) === campaignOptionValue(campaign)
            ? { ...item, archivedAt: todayString() }
            : item,
        ),
      );
      setToast({
        tone: "success",
        text: "已归档产品，历史达人记录和导出数据会保留。",
      });
    };
    const restoreCampaign = (campaign: Campaign) => {
      setCampaigns(
        mergedCampaigns.map((item) =>
          campaignOptionValue(item) === campaignOptionValue(campaign)
            ? { ...item, archivedAt: undefined }
            : item,
        ),
      );
      setToast({ tone: "success", text: "已恢复产品。" });
    };
    const deleteCampaign = (campaign: Campaign) => {
      const linked = linkedRowsCount(campaign);
      if (linked > 0) {
        setToast({
          tone: "warning",
          text: `该产品已关联 ${linked} 条达人记录，直接删除可能导致历史数据丢失。建议归档该产品。`,
        });
        return;
      }
      setCampaigns(
        mergedCampaigns.filter(
          (item) => campaignOptionValue(item) !== campaignOptionValue(campaign),
        ),
      );
      setToast({ tone: "success", text: "该产品暂无关联数据，可以安全删除。" });
    };
    const campaignSettingsTarget: CampaignSettingsTargetView | null =
      targetCampaign
        ? {
            campaign: targetCampaign,
            currentRound: currentRoundOf(targetCampaign),
            activeRoundCreatorCount: rowsInRound(
              rows,
              targetCampaign,
              currentRoundOf(targetCampaign),
            ).filter((row) => !row.archivedAt).length,
            selectValue: campaignSelectValue(targetCampaign),
            storeId: normalizeStoreId(
              targetCampaign.storeId,
              targetCampaign.storeName,
            ),
            keyContentPointsText: listToText(targetCampaign.keyContentPoints),
            productLinkRequirementText: [
              targetCampaign.tagRequirement,
              targetCampaign.productLink,
            ]
              .filter(Boolean)
              .join("\n"),
            referenceLinksText: listToText(targetCampaign.referenceLinks),
            categoryId:
              targetCampaign.categoryId ??
              detectProductCategory(
                targetCampaign.productName,
                targetCampaign.sellingPoints,
                targetCampaign.keyContentPoints,
              ),
            categoryIsDetected: !targetCampaign.categoryId,
            platform: campaignPlatform(targetCampaign),
            collabModel:
              targetCampaign.collabModel ??
              defaultCollaborationTerms.collabModel,
            discountCode: targetCampaign.discountCode ?? "",
            audienceDiscount: targetCampaign.audienceDiscount ?? "",
            creatorCommission: targetCampaign.creatorCommission ?? "",
            commissionWindow: targetCampaign.commissionWindow ?? "",
            orderMethod:
              targetCampaign.orderMethod ??
              defaultCollaborationTerms.orderMethod,
            contentUsageMonths: targetCampaign.contentUsageMonths ?? "",
            requiresDisclosure:
              targetCampaign.requiresDisclosure ??
              defaultCollaborationTerms.requiresDisclosure,
          }
        : null;

    const campaignSettingsOptions: CampaignSettingsOption[] =
      activeCampaigns.map((campaign) => ({
        value: campaignSelectValue(campaign),
        label: `${campaignLabel(campaign, showStoreLabels)}${
          campaign.archivedAt ? "（已归档）" : ""
        }`,
      }));

    const campaignStoreCleanupItems: CampaignStoreCleanupView[] = stores.map(
      (store) => {
        const linkedCampaigns = mergedCampaigns.filter(
          (campaign) =>
            normalizeStoreId(campaign.storeId, campaign.storeName) ===
              store.id && !campaign.archivedAt,
        ).length;
        const linkedRows = rows.filter(
          (row) => rowStoreId(row) === store.id,
        ).length;
        return {
          id: store.id,
          name: store.name,
          canHide: linkedCampaigns === 0 && linkedRows === 0,
        };
      },
    );
    return (
      <SettingsPage
        data={{
          campaignSettingsProps: {
            data: {
              target: campaignSettingsTarget,
              campaignOptions: campaignSettingsOptions,
              storeOptions: stores,
              storeCleanupItems: campaignStoreCleanupItems,
            },
            uiState: { showArchivedProducts },
            actions: {
              selectCampaign: setSelectedCampaign,
              setShowArchivedProducts,
              createCampaign,
              announceEditable: () =>
                setToast({
                  tone: "success",
                  text: "可直接在下方编辑产品字段。",
                }),
              duplicateCampaign: () => {
                if (targetCampaign) duplicateCampaign(targetCampaign);
              },
              archiveCampaign: () => {
                if (targetCampaign) archiveCampaign(targetCampaign);
              },
              restoreCampaign: () => {
                if (targetCampaign) restoreCampaign(targetCampaign);
              },
              deleteCampaign: () => {
                if (targetCampaign) deleteCampaign(targetCampaign);
              },
              assignStore: (storeId) => {
                if (targetCampaign)
                  assignCampaignStore(targetCampaign, storeId);
              },
              renameProduct: (productName) => {
                if (targetCampaign)
                  updateCampaignProductName(targetCampaign, productName);
              },
              selectCategory: (categoryId) => updateCampaign({ categoryId }),
              applyCategoryPreset: () => {
                if (!campaignSettingsTarget) return;
                const category = getProductCategory(
                  campaignSettingsTarget.categoryId,
                );
                updateCampaign({
                  categoryId: category.id,
                  keyContentPoints: category.defaultKeyContentPoints,
                  sellingPoints: category.defaultSellingPoints,
                  videoLength: category.defaultVideoLength,
                  videoCount: category.defaultVideoCount,
                  avoidShots: category.defaultAvoidShots,
                });
                setToast({
                  tone: "success",
                  text: `已套用「${category.label}」预设拍摄要求。`,
                });
              },
              selectPlatform: (platform) => {
                // Instagram and Facebook have no shop, so the affiliate-link
                // model cannot apply there — leaving it selected would put a
                // TikTok Shop commission line into an Instagram script.
                const keepsAffiliate = platformSpec(platform).hasShop;
                updateCampaign({
                  platform,
                  ...(keepsAffiliate ? {} : { collabModel: "discount-code" }),
                });

                // Your own wording is never rewritten — but if it still names
                // the old platform, the brief would tell a creator to do
                // something their platform cannot do, so say which fields.
                const stale = targetCampaign
                  ? fieldsNamingOtherPlatform(targetCampaign, platform)
                  : [];
                if (stale.length > 0) {
                  setToast({
                    tone: "warning",
                    text: `已切到 ${platformLabel(platform)}。${stale.join("、")}里还写着别的平台，需要你自己改一下 —— 这些是你写的文案，我不会自动改。`,
                  });
                }
                // A channel from the old platform would generate a message
                // nobody can send, so move it to the nearest equivalent.
                setChannel((current) =>
                  resolveChannelForPlatform(current, platform),
                );
              },
              selectCollabModel: (collabModel) =>
                updateCampaign({ collabModel }),
              selectOrderMethod: (orderMethod) =>
                updateCampaign({ orderMethod }),
              updateDiscountCode: (discountCode) =>
                updateCampaign({ discountCode }),
              updateAudienceDiscount: (audienceDiscount) =>
                updateCampaign({ audienceDiscount }),
              updateCreatorCommission: (creatorCommission) =>
                updateCampaign({ creatorCommission }),
              updateCommissionWindow: (commissionWindow) =>
                updateCampaign({ commissionWindow }),
              updateContentUsageMonths: (contentUsageMonths) =>
                updateCampaign({ contentUsageMonths }),
              setRequiresDisclosure: (requiresDisclosure) =>
                updateCampaign({ requiresDisclosure }),
              updateKeyContentPoints: (value) =>
                updateCampaign({ keyContentPoints: normalizeListText(value) }),
              updateSellingPoints: (value) =>
                updateCampaign({ sellingPoints: value }),
              updateVideoLength: (value) =>
                updateCampaign({ videoLength: value }),
              updateVideoCount: (value) =>
                updateCampaign({ videoCount: value }),
              syncVideoCount: () => {
                if (targetCampaign) syncCampaignVideoCount(targetCampaign);
              },
              endCurrentRound: () => {
                if (targetCampaign) endCurrentRound(targetCampaign);
              },
              updateAvoidShots: (value) =>
                updateCampaign({ avoidShots: value }),
              updateProductLinkRequirement: (value) =>
                updateCampaign({ tagRequirement: value, productLink: "" }),
              updateReferenceLinks: (value) =>
                updateCampaign({ referenceLinks: normalizeListText(value) }),
              inspectStore: (storeId) => {
                const item = campaignStoreCleanupItems.find(
                  (entry) => entry.id === storeId,
                );
                if (!item) return;
                setToast(
                  item.canHide
                    ? {
                        tone: "success",
                        text: `${item.name} 已无关联产品或达人记录，会从店铺下拉中隐藏。`,
                      }
                    : {
                        tone: "warning",
                        text: "该店铺仍有关联产品或达人记录，请先迁移或合并后再删除。",
                      },
                );
              },
            },
          },
          generatedPrompt: generatedChatGptPrompt,
          promptCopyStatus,
          canManageCampaigns,
          canClearData: canArchiveCreators,
        }}
        uiState={{
          promptHelperOpen: isPromptHelperOpen,
          promptHelperForm,
        }}
        actions={{
          togglePromptHelper: () =>
            isPromptHelperOpen
              ? setIsPromptHelperOpen(false)
              : handleOpenPromptHelper(),
          updatePromptHelperField: (
            field: SettingsPromptHelperField,
            value: string,
          ) => setPromptHelperForm((form) => ({ ...form, [field]: value })),
          generatePrompt: () => {
            setGeneratedChatGptPrompt(buildChatGptPrompt());
            setPromptCopyStatus("");
          },
          copyPrompt: () =>
            void copyText(generatedChatGptPrompt, "已复制提示词。").then(() =>
              setPromptCopyStatus("已复制提示词。"),
            ),
          clearLocalCreatorData: () => {
            /**
             * The one irreversible action in the app, and the only one that
             * had no confirmation at all. Creator data lives in this browser
             * and nowhere else — no server copy, no undo — so a single stray
             * click used to end the whole database. The count is in the prompt
             * because "清空当前数据" does not convey how much is at stake.
             */
            if (rows.length > 0) {
              const confirmed = window.confirm(
                `确定清空这台电脑上的全部 ${rows.length} 条达人记录吗？\n\n` +
                  "数据只存在本浏览器里，服务器没有备份，清空后无法恢复。\n" +
                  "建议先用「导出 CSV」备份一份。",
              );
              if (!confirmed) return;
            }
            clearSavedCreatorRows();
            setRows([]);
            setToast({ tone: "success", text: "已清空本地达人数据。" });
          },
        }}
      />
    );
  }

  function renderTeam() {
    return (
      <TeamPage
        data={{
          teamName: team.name,
          members: teamMemberViews,
          // The boss's own permissions are not a checklist — they are all of
          // them — so 管理成员 never appears as a box anyone can tick.
          assignablePermissions: TEAM_PERMISSIONS.filter(
            (permission) => !permission.ownerOnly,
          ).map(({ id, label, helper }) => ({ id, label, helper })),
          entitlement,
          planLabel: PLAN_LABELS[entitlement.plan],
          seats: seatUsage(team, entitlement.seats),
          canManageMembers,
          unassignedCount,
          sync: cloudSync.status,
          localCreatorCount: rows.length,
        }}
        uiState={{
          newMemberName,
          newMemberEmail,
          error: teamError,
        }}
        actions={{
          setNewMemberName,
          setNewMemberEmail,
          addMember: handleAddMember,
          removeMember: handleRemoveMember,
          togglePermission: (memberId, permission: TeamPermissionId) =>
            setTeam((current) =>
              toggleMemberPermission(current, memberId, permission),
            ),
          renameMember: (memberId, name) =>
            setTeam((current) => renameTeamMember(current, memberId, name)),
          setCurrentMember: (memberId) =>
            setTeam((current) => setCurrentTeamMember(current, memberId)),
          syncNow: cloudSync.syncNow,
          uploadLocalAsStart: cloudSync.uploadLocal,
          adoptCloudAsStart: () => {
            // The only button in the app besides 清空当前数据 that can drop
            // local creator records, so it says how many and waits for a yes.
            if (
              rows.length > 0 &&
              !window.confirm(
                `确定用团队云端的数据替换这台电脑上的 ${rows.length} 条达人记录吗？\n\n` +
                  "本机这份会被覆盖，无法撤销。建议先导出 CSV 备份。",
              )
            ) {
              return;
            }
            cloudSync.adoptCloud();
          },
          exportBackup: () => downloadCreatorRowsCsv(rows),
        }}
      />
    );
  }

  function renderActiveModule() {
    if (activeModule === "dashboard") return renderDashboard();
    if (activeModule === "creators") return renderCreatorDatabase();
    if (activeModule === "templates") return renderTemplates();
    if (activeModule === "rounds") return renderRounds();
    if (activeModule === "samples") return renderSamples();
    if (activeModule === "followup") return renderFollowup();
    if (activeModule === "review") return renderReview();
    if (activeModule === "ads") return renderAds();
    if (activeModule === "team") return renderTeam();
    return renderSettings();
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          {/* Two linked rings: the dark one crosses over the warm one at the
              lower intersection and under it at the upper, with a hairline of
              the sidebar behind left as clearance. Same geometry as
              public/favicon.svg, minus that file's panel — here the mark sits
              on the sidebar itself. */}
          <svg
            className="brand-mark"
            viewBox="0 0 100 100"
            role="img"
            aria-label="Hazel 达人营销"
          >
            <g fill="none">
              <circle
                cx="39.07"
                cy="58.23"
                r="22.67"
                stroke="var(--ink)"
                strokeWidth="10.8"
              />
              <circle
                cx="69.3"
                cy="33.4"
                r="15.65"
                stroke="var(--mark-warm)"
                strokeWidth="8.1"
              />
              <path
                d="M 48.15 37.46 A 22.67 22.67 0 0 1 61.21 53.36"
                stroke="var(--surface)"
                strokeWidth="15.8"
              />
              <path
                d="M 48.15 37.46 A 22.67 22.67 0 0 1 61.21 53.36"
                stroke="var(--ink)"
                strokeWidth="10.8"
              />
            </g>
          </svg>
          <div>
            <strong>Hazel 达人营销</strong>
            <small>多平台达人运营</small>
          </div>
        </div>
        <nav aria-label="主导航">
          {navGroups.map((group) => (
            <div
              className="nav-group"
              key={group.label}
              role="group"
              aria-label={group.label}
            >
              <p className="nav-group-label">{group.label}</p>
              {group.keys.map((key) => {
                const item = navItems.find((entry) => entry.key === key);
                if (!item) return null;

                return (
                  <button
                    type="button"
                    key={item.key}
                    className={activeModule === item.key ? "active" : ""}
                    aria-current={
                      activeModule === item.key ? "page" : undefined
                    }
                    onClick={() => goToModule(item.key)}
                  >
                    <i>{navIcons[item.key]}</i>
                    <span>{item.label}</span>
                    <small>{item.helper}</small>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        {/* Who this browser is signed in as, and the two settings that belong
            to the person rather than to a campaign. Bottom-left, under the
            nav, where an account corner is looked for. */}
        <AccountMenu
          profile={accountAccess.profile}
          demoMode={demoMode}
          theme={theme}
          sync={cloudSync.status}
          onThemeChange={setTheme}
          onSignedOut={accountAccess.recheck}
          onSyncNow={cloudSync.syncNow}
          onOpenTeam={() => goToModule("team")}
        />
      </aside>
      <main className="workspace">
        {demoMode && (
          <div className="demo-banner" role="status">
            <div>
              <strong>演示模式</strong>
              <p>
                当前显示的是示例数据。本次会话不会读取或写入你的真实达人数据，所有改动刷新后即清空。
              </p>
            </div>
            {/* The demo is the top of the funnel and used to have no way out
                but "leave". The buy link goes to the same page the paywall
                shows, so trying the tool and paying for it are one step
                apart. */}
            <div className="demo-banner-actions">
              <a className="demo-banner-buy" href={exitDemoModeUrl()}>
                去开通（{licenseSalesInfo().priceLabel} 一次付清）
              </a>
              <a className="demo-banner-exit" href={exitDemoModeUrl()}>
                退出演示模式
              </a>
            </div>
          </div>
        )}
        {renderCampaignSelector()}
        {renderActiveModule()}
      </main>
      {toast && (
        <div className={`toast ${toast.tone}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
}

export default App;
