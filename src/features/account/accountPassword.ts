/**
 * Changing your password while signed in.
 *
 * Beside the menu that calls it rather than in `account.ts`, because this is
 * the only screen that changes a password from inside the app: `account.ts`
 * carries the calls the paywall itself needs to decide whether to open, and
 * this is not one of them. The password *reset* flow, which runs in front of
 * the gate, stays there.
 *
 * Supabase will change a password on the strength of the session alone. This
 * asks for the current one first and checks it, because the session is not
 * proof that the person at the keyboard is the owner — a borrowed laptop or a
 * forgotten logout is enough. Getting the current password wrong should cost
 * nothing, and getting it right is the only way to lock the owner out.
 */
import { describeAuthError, type AuthOutcome } from "../../account";
import { getSupabase } from "../../supabaseClient";

export async function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<AuthOutcome> {
  const supabase = getSupabase();
  if (!supabase) return { ok: false, error: "本部署未启用账号功能。" };

  const { data } = await supabase.auth.getUser();
  const email = data.user?.email ?? "";
  if (!email) return { ok: false, error: "登录已过期，请重新登录。" };

  // Re-authenticating rather than trusting the session. `signInWithPassword`
  // on the same account refreshes the session it already has, so a correct
  // password is a no-op and a wrong one costs nothing.
  const { error: reauthError } = await supabase.auth.signInWithPassword({
    email,
    password: currentPassword,
  });
  if (reauthError) {
    return {
      ok: false,
      error: /invalid login credentials/i.test(reauthError.message)
        ? "当前密码不对，请重新输入。"
        : describeAuthError(reauthError.message),
    };
  }

  const { error } = await supabase.auth.updateUser({ password: newPassword });
  return error
    ? { ok: false, error: describeAuthError(error.message) }
    : { ok: true };
}
