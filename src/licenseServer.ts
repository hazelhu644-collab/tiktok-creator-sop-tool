/**
 * Request-side license plumbing shared by the serverless functions. SERVER
 * ONLY — it reaches `licenseKeySigning.ts`, and therefore `node:crypto`.
 *
 * The paid endpoints (`deepseek-reply`, `generate-filming-requirements`) spend
 * real money per call, so they check the caller's key here before doing any
 * work. Without that, the paywall would only be guarding the UI while the
 * expensive part of the deployment stayed open to anyone with `curl`.
 */
import {
  parseRevokedSerials,
  verifyLicenseKey,
  type LicenseVerification,
} from "./licenseKeySigning";

/** Header the browser sends its stored key in. */
export const LICENSE_HEADER = "x-license-key";

export const MISSING_LICENSE_SECRET_ERROR =
  "服务端未配置 LICENSE_SIGNING_SECRET，无法校验卡密。";
export const MISSING_LICENSE_ERROR = "未激活：请先输入卡密。";
export const INVALID_LICENSE_ERROR = "卡密无效，请检查后重新输入。";
export const REVOKED_LICENSE_ERROR = "该卡密已被停用，请联系购买渠道。";

export type ServerlessHeaders =
  Record<string, string | string[] | undefined> | undefined;

export type LicenseFailure = { status: number; error: string };

export function readLicenseHeader(headers: ServerlessHeaders): string {
  const raw =
    headers?.[LICENSE_HEADER] ?? headers?.[LICENSE_HEADER.toUpperCase()];
  if (Array.isArray(raw)) return raw[0] ?? "";
  return typeof raw === "string" ? raw : "";
}

/** Translate a verification result into the response the client should see. */
export function licenseFailureFor(
  verification: LicenseVerification,
): LicenseFailure | null {
  if (verification.valid) return null;

  if (verification.reason === "revoked") {
    return { status: 403, error: REVOKED_LICENSE_ERROR };
  }

  return { status: 401, error: INVALID_LICENSE_ERROR };
}

/**
 * `null` means the request may proceed. Anything else is the exact status and
 * message to answer with.
 */
export function checkRequestLicense(
  headers: ServerlessHeaders,
  env: NodeJS.ProcessEnv = process.env,
): LicenseFailure | null {
  const secret = (env.LICENSE_SIGNING_SECRET ?? "").trim();
  if (!secret) {
    return { status: 500, error: MISSING_LICENSE_SECRET_ERROR };
  }

  const key = readLicenseHeader(headers).trim();
  if (!key) {
    return { status: 401, error: MISSING_LICENSE_ERROR };
  }

  return licenseFailureFor(
    verifyLicenseKey(
      key,
      secret,
      parseRevokedSerials(env.LICENSE_REVOKED_SERIALS),
    ),
  );
}
