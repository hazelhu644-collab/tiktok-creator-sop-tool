/**
 * Accounts: register, sign in, and find out whether this person has been
 * approved to use the tool.
 *
 * Approval is manual and deliberate. `profiles.approved` starts false for
 * everyone and only the seller can set it — the row-level policy grants a
 * signed-in user read access to their own row and no write access at all, so
 * registering gets you a waiting screen, never access. That is the whole point
 * of the model: payment happens on WeChat, and the seller flips the flag once
 * the money arrives.
 *
 * Accounts sit alongside license keys rather than replacing them. Every key
 * already sold keeps working; see `src/license.ts`.
 */
import type { Session } from "@supabase/supabase-js";

import { getSupabase, accountsConfigured } from "./supabaseClient";

export type AccountProfile = {
  id: string;
  email: string;
  approved: boolean;
  /** ISO timestamp, or "" when still waiting. */
  approvedAt: string;
};

export type AccountState =
  /** No Supabase configured, or nobody signed in. */
  | { status: "signed-out" }
  /** Signed in, approval pending — the waiting screen. */
  | { status: "pending"; profile: AccountProfile }
  /** Signed in and approved — the app opens. */
  | { status: "approved"; profile: AccountProfile };

export type AuthOutcome = { ok: true } | { ok: false; error: string };

const GENERIC_ERROR = "操作失败，请稍后重试。";

/**
 * Supabase reports auth failures in English and, for some cases, in terms a
 * buyer cannot act on. These are the ones worth translating; anything else
 * falls through to the original text rather than being flattened into a
 * useless generic message.
 */
const ERROR_MESSAGES: Array<[RegExp, string]> = [
  [/invalid login credentials/i, "邮箱或密码不对，请检查后重试。"],
  [/email not confirmed/i, "邮箱还没验证，请先点开注册邮件里的链接。"],
  [
    /user already registered|already been registered/i,
    "这个邮箱已经注册过了，直接登录即可。",
  ],
  [/password should be at least/i, "密码太短了，至少需要 6 位。"],
  [/unable to validate email|invalid email/i, "邮箱格式不对，请检查一下。"],
  [/rate limit|too many requests/i, "尝试次数过多，请等几分钟再试。"],
  [/network|fetch/i, "连不上服务器，请检查网络后重试。"],
];

export function describeAuthError(raw: string): string {
  for (const [pattern, message] of ERROR_MESSAGES) {
    if (pattern.test(raw)) return message;
  }

  return raw.trim() || GENERIC_ERROR;
}

export async function registerAccount(
  email: string,
  password: string,
): Promise<AuthOutcome> {
  const supabase = getSupabase();
  if (!supabase) return { ok: false, error: "本部署未启用账号功能。" };

  const { error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
  });

  return error
    ? { ok: false, error: describeAuthError(error.message) }
    : { ok: true };
}

export async function signIn(
  email: string,
  password: string,
): Promise<AuthOutcome> {
  const supabase = getSupabase();
  if (!supabase) return { ok: false, error: "本部署未启用账号功能。" };

  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  return error
    ? { ok: false, error: describeAuthError(error.message) }
    : { ok: true };
}

export async function signOut(): Promise<void> {
  await getSupabase()?.auth.signOut();
}

/**
 * Read the signed-in user's own profile row.
 *
 * A missing row is treated as "not approved" rather than an error: the row is
 * created by a database trigger on sign-up, and a person who somehow has none
 * has certainly not been approved.
 */
export async function loadProfile(
  session: Session,
): Promise<AccountProfile | null> {
  const supabase = getSupabase();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, approved, approved_at")
    .eq("id", session.user.id)
    .maybeSingle();

  if (error) return null;

  return {
    id: session.user.id,
    email: data?.email ?? session.user.email ?? "",
    approved: Boolean(data?.approved),
    approvedAt: (data?.approved_at as string | null) ?? "",
  };
}

export function accountStateFor(profile: AccountProfile | null): AccountState {
  if (!profile) return { status: "signed-out" };
  return profile.approved
    ? { status: "approved", profile }
    : { status: "pending", profile };
}

/** Current session, or `null` when signed out or accounts are not configured. */
export async function currentSession(): Promise<Session | null> {
  const supabase = getSupabase();
  if (!supabase) return null;

  const { data } = await supabase.auth.getSession();
  return data.session ?? null;
}

/** The access token paid API calls present, or "" when signed out. */
export async function accountAccessToken(): Promise<string> {
  return (await currentSession())?.access_token ?? "";
}

export { accountsConfigured };
