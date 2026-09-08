import { useState } from "react";

import {
  describeAuthError,
  registerAccount,
  signIn,
  signOut,
  type AccountProfile,
} from "../../account";
import { licenseSalesInfo } from "../../licenseSalesInfo";

/**
 * The two account screens: signing in or registering, and the wait between
 * registering and being approved.
 *
 * Registering deliberately does not grant access. `profiles.approved` starts
 * false and only the seller can flip it, so a new account lands on the waiting
 * screen until payment is confirmed on WeChat. Saying that plainly here is the
 * difference between a buyer who waits and one who thinks the site is broken.
 */

type Mode = "sign-in" | "register";

export function AccountPanel({ onSignedIn }: { onSignedIn: () => void }) {
  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setError("");
    setNotice("");

    const result =
      mode === "register"
        ? await registerAccount(email, password)
        : await signIn(email, password);

    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    if (mode === "register") {
      setNotice(
        "账号已创建。如果收到验证邮件，请先点开里面的链接，然后回来登录。",
      );
      setMode("sign-in");
      setPassword("");
      return;
    }

    onSignedIn();
  }

  return (
    <div className="access-account">
      <div className="access-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "sign-in"}
          className={mode === "sign-in" ? "active" : "secondary"}
          onClick={() => {
            setMode("sign-in");
            setError("");
          }}
        >
          登录
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "register"}
          className={mode === "register" ? "active" : "secondary"}
          onClick={() => {
            setMode("register");
            setError("");
          }}
        >
          注册
        </button>
      </div>

      <form onSubmit={submit}>
        <label>
          邮箱
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
          />
        </label>
        <label>
          密码
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={
              mode === "register" ? "new-password" : "current-password"
            }
            required
          />
        </label>
        {mode === "register" && (
          <p className="muted">至少 6 位。注册后需要我开通才能使用。</p>
        )}
        <button type="submit" disabled={busy}>
          {busy ? "处理中…" : mode === "register" ? "注册" : "登录"}
        </button>
      </form>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p className="access-notice">{notice}</p>}
    </div>
  );
}

export function PendingApprovalPage({
  profile,
  onRecheck,
  onSignedOut,
}: {
  profile: AccountProfile;
  onRecheck: () => void;
  onSignedOut: () => void;
}) {
  const sales = licenseSalesInfo();
  const [checking, setChecking] = useState(false);

  async function recheck() {
    setChecking(true);
    await Promise.resolve(onRecheck());
    setChecking(false);
  }

  return (
    <div className="paywall">
      <section className="paywall-card">
        <p className="eyebrow">TikTok 达人 SOP 工具</p>
        <h1>账号已创建，等待开通</h1>
        <p className="muted">
          你的账号 <strong>{profile.email}</strong> 已经注册好了，
          还差最后一步：付款后由我手动开通。
        </p>

        <div className="access-pending-steps">
          <p>
            微信搜索{" "}
            <strong className="paywall-contact">{sales.contact}</strong>{" "}
            加我，备注「SOP 工具」，并告诉我你注册用的邮箱。
          </p>
          <p className="muted">
            我会把收款方式发给你，转账 {sales.priceLabel} 后我立刻给你开通。
            开通是一次性的，之后这个账号永久可用。
          </p>
        </div>

        <div className="inline-actions">
          <button type="button" onClick={recheck} disabled={checking}>
            {checking ? "检查中…" : "我已付款，刷新看看"}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => void signOut().then(onSignedOut)}
          >
            退出登录
          </button>
        </div>

        <p className="paywall-footnote muted">
          等待期间可以
          <a href="?demo=1">用演示数据先看一遍</a>
          ，那是一套假达人数据，完全免费。
        </p>
      </section>
    </div>
  );
}

export { describeAuthError };
