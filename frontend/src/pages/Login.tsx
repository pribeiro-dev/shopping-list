import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ShoppingBasket } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";

export default function Login() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      await login(username.trim(), password);
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) {
        setError(t("auth.tooManyAttempts"));
      } else if (e instanceof ApiError && e.status === 401) {
        setError(t("auth.wrongCredentials"));
      } else {
        setError(t("common.genericError"));
      }
    } finally {
      setBusy(false);
    }
  }

  const canSubmit = username.trim().length >= 1 && password.length >= 1;

  return (
    <div className="auth">
      <div className="hero">
        <div className="brand-mark">
          <ShoppingBasket size={30} strokeWidth={2.2} />
        </div>
        <h1>{t("app.name")}</h1>
        <p>{t("auth.signInSubtitle")}</p>
      </div>

      <div className="stack">
        {error && <div className="alert">{error}</div>}

        <div>
          <label className="label" htmlFor="username">
            {t("auth.username")}
          </label>
          <input
            id="username"
            className="field"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={t("auth.usernamePlaceholder")}
          />
        </div>

        <div>
          <label className="label" htmlFor="password">
            {t("auth.password")}
          </label>
          <input
            id="password"
            className="field"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && canSubmit && submit()}
            placeholder={t("auth.passwordPlaceholder")}
          />
        </div>

        <button className="btn full" disabled={!canSubmit || busy} onClick={submit}>
          {busy ? <span className="spinner" /> : t("auth.signIn")}
        </button>

        <p style={{ textAlign: "center", color: "var(--muted)", fontSize: "0.85rem", margin: 0 }}>
          {t("auth.needAccount")}
        </p>
      </div>
    </div>
  );
}
