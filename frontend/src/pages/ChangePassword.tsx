import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ShieldCheck } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";

export default function ChangePassword({ forced = false }: { forced?: boolean }) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { changePassword } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const canSubmit = current.length >= 1 && next.length >= 8;

  async function submit() {
    if (!canSubmit || busy) return;
    setError(null);
    setBusy(true);
    try {
      await changePassword(current, next);
      // On the forced path, must_change_password flips to false and App
      // re-renders to the real app — no navigation needed.
      if (!forced) navigate("/settings");
    } catch (e) {
      if (e instanceof ApiError && e.status === 400) {
        setError(t("auth.wrongCurrentPassword"));
      } else if (e instanceof ApiError && e.status === 422) {
        setError(t("auth.newPasswordHint"));
      } else {
        setError(t("common.genericError"));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        {!forced && (
          <button
            className="icon-btn"
            onClick={() => navigate("/settings")}
            aria-label={t("a11y.back")}
          >
            <ChevronLeft size={24} />
          </button>
        )}
        <h1>{forced ? t("admin.setNewPassword") : t("settings.changePassword")}</h1>
      </header>

      <div className="content">
        {forced && (
          <div className="notice">
            <ShieldCheck size={20} />
            <span>{t("auth.mustChangeSubtitle")}</span>
          </div>
        )}
        {error && (
          <div className="alert" style={{ marginBottom: 14 }}>
            {error}
          </div>
        )}

        <div className="stack">
          <div>
            <label className="label" htmlFor="current-password">
              {t("auth.currentPassword")}
            </label>
            <input
              id="current-password"
              className="field"
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              placeholder={t("auth.currentPassword")}
            />
          </div>
          <div>
            <label className="label" htmlFor="new-password">
              {t("auth.newPassword")}
            </label>
            <input
              id="new-password"
              className="field"
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              placeholder={t("auth.newPassword")}
            />
            <p className="hint">{t("auth.newPasswordHint")}</p>
          </div>
          <button className="btn full" disabled={!canSubmit || busy} onClick={submit}>
            {busy ? <span className="spinner" /> : t("admin.setNewPassword")}
          </button>
        </div>
      </div>
    </div>
  );
}
