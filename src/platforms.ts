/**
 * What each platform means to the rest of the tool.
 *
 * The app began as TikTok-only and every campaign saved before this module
 * existed is a TikTok campaign. So nothing reads `campaign.platform`
 * directly — `platformOf` supplies the default, and an old campaign keeps
 * behaving exactly as it did.
 *
 * The point of collecting this here is that adding a platform should be one
 * entry in `PLATFORM_SPECS`, not a hunt through the message generator. What
 * genuinely differs between platforms is narrow: which channels can reach a
 * creator, and what "attach the product link" means when a campaign has not
 * written its own requirement.
 */
import type { Campaign, Channel, Platform } from "./types";

/** What a campaign is when it does not say. Every pre-platform campaign. */
export const DEFAULT_PLATFORM: Platform = "tiktok";

export type PlatformSpec = {
  id: Platform;
  /** Shown in pickers and on badges. */
  label: string;
  /** Channels a creator on this platform can actually be reached on. */
  channels: Channel[];
  /**
   * The brief's link requirement when the campaign leaves it blank. These are
   * not interchangeable: TikTok Shop puts a product card on the video itself,
   * Instagram has no in-post link and needs a Stories sticker, and Facebook
   * takes a plain link in the post body.
   */
  productLinkFallbackEn: string;
  productLinkFallbackZh: string;
  /**
   * Whether the platform runs a shop/affiliate programme. The affiliate-link
   * collaboration model and the ad-ready statuses both assume one.
   */
  hasShop: boolean;
};

export const PLATFORM_SPECS: PlatformSpec[] = [
  {
    id: "tiktok",
    label: "TikTok",
    channels: [
      "TikTok DM",
      "TikTok Shop Affiliate Message",
      "Email",
      "WhatsApp",
    ],
    productLinkFallbackEn: "make sure the TikTok Shop product link is attached",
    productLinkFallbackZh: "必须挂 TikTok Shop 产品链接",
    hasShop: true,
  },
  {
    id: "instagram",
    label: "Instagram",
    channels: ["Instagram DM", "Email", "WhatsApp"],
    productLinkFallbackEn:
      "tag the brand account and add the product link with a link sticker in Stories",
    productLinkFallbackZh: "必须 @ 品牌账号，并在 Stories 用链接贴纸放产品链接",
    hasShop: false,
  },
  {
    id: "facebook",
    label: "Facebook",
    channels: ["Facebook Messenger", "Email", "WhatsApp"],
    productLinkFallbackEn:
      "tag the brand page and include the product link in the post",
    productLinkFallbackZh: "必须 @ 品牌主页，并在正文里放产品链接",
    hasShop: false,
  },
];

export function isPlatform(value: unknown): value is Platform {
  return PLATFORM_SPECS.some((spec) => spec.id === value);
}

export function platformSpec(platform: Platform): PlatformSpec {
  return (
    PLATFORM_SPECS.find((spec) => spec.id === platform) ?? PLATFORM_SPECS[0]
  );
}

/** The platform of a campaign, defaulting for everything saved before this. */
export function platformOf(
  campaign: Pick<Campaign, "platform"> | undefined | null,
): Platform {
  const value = campaign?.platform;
  return isPlatform(value) ? value : DEFAULT_PLATFORM;
}

export function platformLabel(platform: Platform): string {
  return platformSpec(platform).label;
}

export function channelsForPlatform(platform: Platform): Channel[] {
  return platformSpec(platform).channels;
}

/**
 * Keep a chosen channel valid when the platform changes. Switching a campaign
 * from TikTok to Instagram must not leave "TikTok Shop Affiliate Message"
 * selected, which would generate a message nobody can send.
 */
export function resolveChannelForPlatform(
  channel: Channel,
  platform: Platform,
): Channel {
  const allowed = channelsForPlatform(platform);
  if (allowed.includes(channel)) return channel;

  // Prefer the same kind of channel rather than dropping to the first one.
  const preferred = allowed.find(
    (item) => channelStyle(item) === channelStyle(channel),
  );
  return preferred ?? allowed[0];
}

/**
 * How a message should read, independent of which platform's inbox it lands
 * in. Adding a platform's DM to `Channel` gives it the right tone for free —
 * the generator branches on style, not on channel names.
 */
export type ChannelStyle = "dm" | "affiliate" | "email" | "whatsapp";

export function channelStyle(channel: Channel | string): ChannelStyle {
  if (channel === "Email") return "email";
  if (channel === "WhatsApp") return "whatsapp";
  if (channel === "TikTok Shop Affiliate Message") return "affiliate";
  return "dm";
}

/** Whether this channel is a short, casual direct message. */
export function isDirectMessage(channel: Channel | string): boolean {
  return channelStyle(channel) === "dm";
}

/**
 * Channels that want the compact wording: a DM on any platform, and WhatsApp.
 * The platform inbox and email both get the fuller version.
 */
export function isShortFormChannel(channel: Channel | string): boolean {
  const style = channelStyle(channel);
  return style === "dm" || style === "whatsapp";
}
