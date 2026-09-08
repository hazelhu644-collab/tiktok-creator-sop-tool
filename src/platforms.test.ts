import { describe, expect, it } from "vitest";

import {
  DEFAULT_PLATFORM,
  PLATFORM_SPECS,
  channelStyle,
  channelsForPlatform,
  isDirectMessage,
  isPlatform,
  isShortFormChannel,
  platformLabel,
  platformOf,
  platformSpec,
  resolveChannelForPlatform,
} from "./platforms";
import type { Platform } from "./types";

describe("platformOf", () => {
  it("treats a campaign with no platform as TikTok", () => {
    // Every campaign saved before platforms existed is a TikTok campaign.
    // Reading the field directly anywhere would silently change their scripts.
    expect(platformOf(undefined)).toBe("tiktok");
    expect(platformOf(null)).toBe("tiktok");
    expect(platformOf({})).toBe("tiktok");
    expect(DEFAULT_PLATFORM).toBe("tiktok");
  });

  it("reads a platform that was set", () => {
    expect(platformOf({ platform: "instagram" })).toBe("instagram");
    expect(platformOf({ platform: "facebook" })).toBe("facebook");
  });

  it("falls back rather than trusting a stored value it does not know", () => {
    // localStorage is user-editable and survives across versions.
    expect(platformOf({ platform: "twitter" as Platform })).toBe("tiktok");
    expect(platformOf({ platform: "" as Platform })).toBe("tiktok");
  });
});

describe("isPlatform", () => {
  it("accepts exactly the platforms that have a spec", () => {
    for (const spec of PLATFORM_SPECS) expect(isPlatform(spec.id)).toBe(true);
    for (const bad of ["twitter", "", null, undefined, 3, {}]) {
      expect(isPlatform(bad)).toBe(false);
    }
  });
});

describe("platform specs", () => {
  it("gives every platform channels and both link fallbacks", () => {
    for (const spec of PLATFORM_SPECS) {
      expect(spec.channels.length).toBeGreaterThan(0);
      expect(spec.productLinkFallbackEn.trim()).not.toBe("");
      expect(spec.productLinkFallbackZh.trim()).not.toBe("");
      expect(platformLabel(spec.id)).toBe(spec.label);
      expect(platformSpec(spec.id)).toBe(spec);
    }
  });

  it("never offers a channel belonging to another platform", () => {
    // Offering "TikTok Shop Affiliate Message" on an Instagram campaign would
    // compose a message with nowhere to send it.
    const exclusive: Record<string, Platform> = {
      "TikTok DM": "tiktok",
      "TikTok Shop Affiliate Message": "tiktok",
      "Instagram DM": "instagram",
      "Facebook Messenger": "facebook",
    };

    for (const spec of PLATFORM_SPECS) {
      for (const channel of spec.channels) {
        const owner = exclusive[channel];
        if (owner) expect(owner).toBe(spec.id);
      }
    }
  });

  it("only claims a shop where one exists", () => {
    expect(platformSpec("tiktok").hasShop).toBe(true);
    expect(platformSpec("instagram").hasShop).toBe(false);
    expect(platformSpec("facebook").hasShop).toBe(false);
  });

  it("does not tell an Instagram or Facebook creator to attach a TikTok link", () => {
    for (const spec of PLATFORM_SPECS) {
      if (spec.id === "tiktok") continue;
      expect(spec.productLinkFallbackEn).not.toMatch(/tiktok/i);
      expect(spec.productLinkFallbackZh).not.toMatch(/TikTok/);
    }
  });
});

describe("channelStyle", () => {
  it("maps every platform's direct message onto the same short style", () => {
    // This is what lets a new platform's DM inherit the right tone without
    // adding a branch to the message generator.
    expect(channelStyle("TikTok DM")).toBe("dm");
    expect(channelStyle("Instagram DM")).toBe("dm");
    expect(channelStyle("Facebook Messenger")).toBe("dm");
  });

  it("keeps email, WhatsApp and the platform inbox distinct", () => {
    expect(channelStyle("Email")).toBe("email");
    expect(channelStyle("WhatsApp")).toBe("whatsapp");
    expect(channelStyle("TikTok Shop Affiliate Message")).toBe("affiliate");
  });

  it("classifies short-form and direct-message channels", () => {
    expect(isDirectMessage("Instagram DM")).toBe(true);
    expect(isDirectMessage("WhatsApp")).toBe(false);
    expect(isShortFormChannel("WhatsApp")).toBe(true);
    expect(isShortFormChannel("Facebook Messenger")).toBe(true);
    expect(isShortFormChannel("Email")).toBe(false);
    expect(isShortFormChannel("TikTok Shop Affiliate Message")).toBe(false);
  });
});

describe("resolveChannelForPlatform", () => {
  it("leaves a channel the platform already supports alone", () => {
    expect(resolveChannelForPlatform("Email", "instagram")).toBe("Email");
    expect(resolveChannelForPlatform("TikTok DM", "tiktok")).toBe("TikTok DM");
  });

  it("moves a DM to the new platform's DM rather than to the first option", () => {
    expect(resolveChannelForPlatform("TikTok DM", "instagram")).toBe(
      "Instagram DM",
    );
    expect(resolveChannelForPlatform("Instagram DM", "facebook")).toBe(
      "Facebook Messenger",
    );
    expect(resolveChannelForPlatform("Facebook Messenger", "tiktok")).toBe(
      "TikTok DM",
    );
  });

  it("falls back to a usable channel when nothing matches the style", () => {
    // Instagram has no platform inbox, so the affiliate channel has to go
    // somewhere rather than staying selected and unsendable.
    const resolved = resolveChannelForPlatform(
      "TikTok Shop Affiliate Message",
      "instagram",
    );
    expect(channelsForPlatform("instagram")).toContain(resolved);
    expect(resolved).not.toBe("TikTok Shop Affiliate Message");
  });

  it("always returns something the platform actually offers", () => {
    for (const spec of PLATFORM_SPECS) {
      for (const other of PLATFORM_SPECS) {
        for (const channel of other.channels) {
          expect(spec.channels).toContain(
            resolveChannelForPlatform(channel, spec.id),
          );
        }
      }
    }
  });
});
