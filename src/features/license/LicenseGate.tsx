import { useCallback, useEffect, useState, type ReactNode } from "react";

import { isDemoMode } from "../../demoMode";
import {
  activateLicense,
  isLicenseGateActive,
  loadActivation,
  needsRevalidation,
  revalidateActivation,
  type LicenseActivation,
} from "../../license";
import { formatLicenseKey, normalizeLicenseKey } from "../../licenseKeyFormat";
import {
  LICENSE_INCLUDED_FEATURES,
  licenseSalesInfo,
} from "../../licenseSalesInfo";

/**
 * The paywall. Everything behind it is the paid app; in front of it is the
 * purchase page and the key box.
 *
 * Two paths deliberately walk straight through:
 *
 * - Safe Demo Mode (`?demo=1`) is the free preview a buyer looks at before
 *   paying, and it only ever shows fake data.
 * - Development builds, because `vite dev` never serves `/api` and a key
 *   could not be verified there. See `isLicenseGateActive`.
 */

type GateStatus = "checking" | "locked" | "unlocked";

const DEMO_URL = "?demo=1";

export function LicenseGate({ children }: { children: ReactNode }) {
  const [demoMode] = useState(isDemoMode);
  const [status, setStatus] = useState<GateStatus>(() =>
    demoMode || !isLicenseGateActive() ? "unlocked" : "checking",
  );
  const [activation, setActivation] = useState<LicenseActivation | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (status !== "checking") return;

    const saved = loadActivation();
    if (!saved) {
      setStatus("locked");
      return;
    }

    setActivation(saved);
    setStatus("unlocked");
  }, [status]);

  // Re-check a stored key from time to time, so a refunded or leaked key can
  // be taken back. A server that cannot be reached leaves access untouched.
  useEffect(() => {
    if (status !== "unlocked" || !activation) return;
    if (!needsRevalidation(activation)) return;

    let cancelled = false;
    void revalidateActivation(activation).then((outcome) => {
      if (cancelled) return;

      if (outcome.status === "rejected") {
        setActivation(null);
        setNotice(outcome.error);
        setStatus("locked");
        return;
      }

      if (outcome.status === "renewed") setActivation(outcome.activation);
    });

    return () => {
      cancelled = true;
    };
  }, [status, activation]);

  const handleActivated = useCallback((next: LicenseActivation) => {
    setActivation(next);
    setNotice("");
    setStatus("unlocked");
  }, []);

  if (status === "checking") return null;
  if (status === "unlocked") return <>{children}</>;

  return <LicensePurchasePage notice={notice} onActivated={handleActivated} />;
}

function LicensePurchasePage({
  notice,
  onActivated,
}: {
  notice: string;
  onActivated: (activation: LicenseActivation) => void;
}) {
  const sales = licenseSalesInfo();
  const [keyInput, setKeyInput] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const normalized = normalizeLicenseKey(keyInput);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setError("");
    const result = await activateLicense(keyInput);
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    onActivated(result.activation);
  }

  return (
    <div className="paywall">
      <section className="paywall-card">
        <p className="eyebrow">TikTok 达人 SOP 工具</p>
        <h1>{sales.priceLabel} 一次付清，永久使用</h1>
        <p className="muted">
          没有月费，没有续费。付款后你会收到一串卡密，在下面输入一次就永久解锁这台浏览器。
        </p>

        <ul className="paywall-features">
          {LICENSE_INCLUDED_FEATURES.map((feature) => (
            <li key={feature}>{feature}</li>
          ))}
        </ul>

        <div className="paywall-columns">
          <div className="paywall-buy">
            <h2>1. 加微信拿卡密</h2>
            {sales.payQrUrl && (
              <img
                className="paywall-qr"
                src={sales.payQrUrl}
                alt="付款二维码"
              />
            )}
            {sales.buyUrl && (
              <p>
                <a
                  className="paywall-buy-link"
                  href={sales.buyUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  去付款页面
                </a>
              </p>
            )}
            {sales.contact ? (
              <>
                <p>
                  微信搜索{" "}
                  <strong className="paywall-contact">{sales.contact}</strong>{" "}
                  加我，备注「SOP 工具」。
                </p>
                <p className="muted">
                  我会把收款方式发给你，转账 {sales.priceLabel}{" "}
                  后我把卡密发回来。买之前想问什么，也可以先在微信里聊。
                </p>
              </>
            ) : (
              <p className="muted">
                付款方式还没有配置。请联系本工具的提供者获取卡密。
              </p>
            )}
          </div>

          <div className="paywall-activate">
            <h2>2. 输入卡密</h2>
            <form onSubmit={submit}>
              <label>
                卡密
                <input
                  value={keyInput}
                  onChange={(event) => setKeyInput(event.target.value)}
                  placeholder="SOP-XXXX-XXXX-XXXX-XXXX-XXXX"
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby="paywall-key-hint"
                />
              </label>
              <p id="paywall-key-hint" className="muted">
                大小写和中间的横线都不影响，整段粘贴进来就行。
                {normalized.length > 0 && (
                  <>
                    {" "}
                    已识别：<code>{formatLicenseKey(normalized)}</code>
                  </>
                )}
              </p>
              <button type="submit" disabled={submitting}>
                {submitting ? "校验中…" : "激活"}
              </button>
            </form>
            {(error || notice) && (
              <p className="error" role="alert">
                {error || notice}
              </p>
            )}
          </div>
        </div>

        <p className="paywall-footnote">
          还没决定？
          <a href={DEMO_URL}>先用演示数据看一遍</a>
          —— 演示模式完全免费，用的是一套假达人数据，不会读写你的真实数据。
        </p>
        <p className="paywall-footnote muted">
          卡密解锁的是这台浏览器。换电脑或清空浏览器数据后，再输入同一串卡密即可。
          你的达人数据一直存在自己的浏览器里，我们的服务器不保存。
        </p>
      </section>
    </div>
  );
}
