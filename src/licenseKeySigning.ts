/**
 * Signing and verification for license keys. SERVER ONLY — this module imports
 * `node:crypto` and must never be reachable from the browser bundle. The
 * paywall UI imports `licenseKeyFormat.ts` instead.
 *
 * Keys are self-authenticating: the signature half is an HMAC of the serial
 * half under `LICENSE_SIGNING_SECRET`. That means a key can be issued and
 * verified with no database, which is what lets the paid version ship on the
 * existing static + serverless deployment. The trade-offs that come with it:
 *
 * - A key cannot be un-issued, only revoked, via `LICENSE_REVOKED_SERIALS`.
 * - Nothing here counts devices, so one key shared publicly unlocks every
 *   browser it is pasted into. Revoking the serial is the answer to that.
 * - Rotating `LICENSE_SIGNING_SECRET` invalidates every key ever sold.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import {
  LICENSE_KEY_ALPHABET,
  LICENSE_SERIAL_LENGTH,
  LICENSE_SIGNATURE_LENGTH,
  formatLicenseKey,
  normalizeLicenseKey,
  splitLicenseKey,
} from "./licenseKeyFormat";

/** Map raw bytes onto the key alphabet, one character per byte. */
function encodeToAlphabet(bytes: Uint8Array, length: number): string {
  let encoded = "";
  for (let index = 0; index < length; index += 1) {
    encoded += LICENSE_KEY_ALPHABET[bytes[index] % LICENSE_KEY_ALPHABET.length];
  }

  return encoded;
}

export function signSerial(serial: string, secret: string): string {
  const digest = createHmac("sha256", secret).update(serial).digest();
  return encodeToAlphabet(digest, LICENSE_SIGNATURE_LENGTH);
}

/** Mint a brand new key. The caller is responsible for authenticating first. */
export function issueLicenseKey(secret: string): string {
  const serial = encodeToAlphabet(
    randomBytes(LICENSE_SERIAL_LENGTH),
    LICENSE_SERIAL_LENGTH,
  );

  return formatLicenseKey(`${serial}${signSerial(serial, secret)}`);
}

export type LicenseVerification =
  | { valid: true; serial: string }
  | { valid: false; reason: "malformed" | "signature" | "revoked" };

function signaturesMatch(expected: string, provided: string): boolean {
  // Both strings are already known to be the same length and drawn from the
  // key alphabet, so the encoding can never throw here.
  const expectedBytes = Buffer.from(expected, "utf8");
  const providedBytes = Buffer.from(provided, "utf8");
  if (expectedBytes.length !== providedBytes.length) return false;

  return timingSafeEqual(expectedBytes, providedBytes);
}

/** Parse `LICENSE_REVOKED_SERIALS`: a comma or whitespace separated list. */
export function parseRevokedSerials(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .toUpperCase()
      .split(/[\s,]+/)
      .map((serial) => serial.trim())
      .filter((serial) => serial.length === LICENSE_SERIAL_LENGTH),
  );
}

export function verifyLicenseKey(
  raw: string,
  secret: string,
  revokedSerials: Set<string> = new Set(),
): LicenseVerification {
  const parts = splitLicenseKey(normalizeLicenseKey(raw));
  if (!parts) return { valid: false, reason: "malformed" };

  if (!signaturesMatch(signSerial(parts.serial, secret), parts.signature)) {
    return { valid: false, reason: "signature" };
  }

  if (revokedSerials.has(parts.serial)) {
    return { valid: false, reason: "revoked" };
  }

  return { valid: true, serial: parts.serial };
}
