import { useEffect, useRef, useState } from "react";

import { signOut, type AccountProfile } from "../../account";
import { THEME_OPTIONS, type ThemePreference } from "../../theme";
import type { SyncStatus } from "../../cloud/cloudSync";
import { changePassword } from "./accountPassword";

/**
 * The account corner, bottom-left of the sidebar.
 *
 * It answers "who am I signed in as, and what can I change about that" — the
 * two things that have no home on any of the nine pages, because they are
 * about this browser and this person rather than about any campaign.
 *
 * There are three kinds of visitor and they get different menus. Someone
 * signed into an account can change their password and sign out. Someone who
 * unlocked with a license key has neither — there is no account to change and
 * nothing to sign out of — so saying "卡密已激活" is the whole truth for them.
 * A demo visitor has no data at all. All three can change the theme, which is
 * why that sits above the divider.
 *
 * It also answers the question a person actually asks of an account corner —
 * "is my work saved?" — because the alternative was opening the team page to
 * find out. Only the answer lives here; the first-run choice stays on the team
 * page, where there is room to explain what is being chosen between.
 */
/** "12:03" rather than an ISO string, which nobody reads as a time. */
function syncedAtLabel(syncedAt: string | undefined): string {
  if (!syncedAt) return "";
  const when = new Date(syncedAt);
  if (Number.isNaN(when.getTime())) return "";
  return when.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AccountMenu({
  profile,
  demoMode,
  theme,
  sync,
  onThemeChange,
  onSignedOut,
  onSyncNow,
  onOpenTeam,
}: {
  profile: AccountProfile | null;
  demoMode: boolean;
  theme: ThemePreference;
  /** Where cloud sync stands, or "off" when it does not apply here. */
  sync: SyncStatus;
  onThemeChange: (preference: ThemePreference) => void;
  onSignedOut: () => void;
  onSyncNow: () => void;
  /** Opens the team page, where the first-run choice is made. */
  onOpenTeam: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // A popover that survives a click elsewhere is a popover that covers the
  // page. Escape closes it too, since it traps nothing and should not need
  // the mouse.
  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  /**
   * States worth interrupting someone about. A dot is only ever the second
   * signal — the popover says it in words, and the dot carries its own label
   * for anyone who cannot see colour or does not use a screen.
   */
  const needsAttention =
    sync.state === "offline" ||
    sync.state === "error" ||
    sync.state === "needs-choice";
  const attentionLabel =
    sync.state === "needs-choice"
      ? "云端同步等你选择"
      : sync.state === "offline"
        ? "离线，改动还没上传"
        : "同步出错";

  const label = demoMode ? "演示模式" : (profile?.email ?? "卡密用户");
  const sublabel = demoMode
    ? "示例数据，不会保存"
    : profile
      ? "账号已开通"
      : "卡密已激活";

  return (
    <div className="sidebar-account" ref={containerRef}>
      {open && (
        <div className="account-popover" role="dialog" aria-label="账号">
          <div className="account-popover-head">
            <strong>{label}</strong>
            <small>{sublabel}</small>
          </div>

          {sync.state !== "off" && (
            <div className="account-section">
              <p className="account-section-label">云端同步</p>
              <p className="account-note muted">
                {sync.state === "synced"
                  ? `${sync.message}${syncedAtLabel(sync.syncedAt) ? ` · ${syncedAtLabel(sync.syncedAt)}` : ""}`
                  : sync.message}
              </p>
              {sync.state === "needs-choice" ? (
                <button
                  type="button"
                  className="account-action secondary"
                  onClick={onOpenTeam}
                >
                  去团队协作页处理
                </button>
              ) : (
                <button
                  type="button"
                  className="account-action secondary"
                  onClick={onSyncNow}
                  disabled={sync.state === "syncing"}
                >
                  {sync.state === "syncing" ? "同步中…" : "立即同步"}
                </button>
              )}
            </div>
          )}

          <div className="account-section">
            <p className="account-section-label">外观</p>
            <div
              className="account-theme"
              role="radiogroup"
              aria-label="外观主题"
            >
              {THEME_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={theme === option.value}
                  className={
                    theme === option.value
                      ? "account-theme-option active"
                      : "account-theme-option secondary"
                  }
                  onClick={() => onThemeChange(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {profile && (
            <div className="account-section">
              {passwordOpen ? (
                <ChangePasswordForm onClose={() => setPasswordOpen(false)} />
              ) : (
                <button
                  type="button"
                  className="account-action secondary"
                  onClick={() => setPasswordOpen(true)}
                >
                  修改密码
                </button>
              )}
              <button
                type="button"
                className="account-action secondary"
                onClick={() => void signOut().then(onSignedOut)}
              >
                退出登录
              </button>
            </div>
          )}

          {!profile && !demoMode && (
            <div className="account-section">
              <p className="muted account-note">
                这台电脑用卡密激活，没有绑定账号，所以没有密码可以改。
              </p>
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        className="account-trigger"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="account-avatar" aria-hidden="true">
          {label.slice(0, 1).toUpperCase()}
        </span>
        <span className="account-identity">
          <strong>{label}</strong>
          <small>{sublabel}</small>
        </span>
        {needsAttention && (
          <span
            className="account-dot"
            role="img"
            aria-label={attentionLabel}
          />
        )}
      </button>
    </div>
  );
}

function ChangePasswordForm({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;

    if (next !== confirmation) {
      setError("两次输入的新密码不一样，请检查一下。");
      return;
    }
    if (next.length < 6) {
      setError("新密码太短了，至少需要 6 位。");
      return;
    }
    if (next === current) {
      setError("新密码和当前密码一样，没有改动。");
      return;
    }

    setBusy(true);
    setError("");
    const result = await changePassword(current, next);
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    // Staying signed in on purpose: the session is the one that just proved it
    // knows the old password, so there is nothing to re-prove.
    setNotice("密码已经改好了，下次登录用新密码。");
    setCurrent("");
    setNext("");
    setConfirmation("");
  }

  return (
    <form className="account-password" onSubmit={submit}>
      <label>
        当前密码
        <input
          type="password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          autoComplete="current-password"
          required
        />
      </label>
      <label>
        新密码
        <input
          type="password"
          value={next}
          onChange={(event) => setNext(event.target.value)}
          autoComplete="new-password"
          required
        />
      </label>
      <label>
        再输一次
        <input
          type="password"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          autoComplete="new-password"
          required
        />
      </label>
      <div className="inline-actions">
        <button type="submit" disabled={busy}>
          {busy ? "保存中…" : "保存"}
        </button>
        <button type="button" className="secondary" onClick={onClose}>
          取消
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p className="access-notice">{notice}</p>}
    </form>
  );
}
