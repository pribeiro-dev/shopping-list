import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, ChevronLeft, KeyRound, LogOut, Monitor, Moon, Sun } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { SUPPORTED_LANGUAGES, LANGUAGE_NAMES, type Language } from "../i18n";
import { ACCENTS, THEME_MODES, type Accent, type ThemeMode } from "../theme/themes";
import { colorFor, initialsFor } from "../avatar";

const THEME_ICON: Record<ThemeMode, typeof Sun> = {
  light: Sun,
  dark: Moon,
  system: Monitor,
};
const THEME_LABEL = {
  light: "settings.themeLight",
  dark: "settings.themeDark",
  system: "settings.themeAuto",
} as const;

export default function Settings() {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { user, logout, updateProfile } = useAuth();
  const [langBusy, setLangBusy] = useState<Language | null>(null);
  const [error, setError] = useState<string | null>(null);

  const currentLang = i18n.resolvedLanguage;
  const currentAccent = (user?.accent as Accent) ?? "green";
  const currentTheme = (user?.theme as ThemeMode) ?? "system";

  async function pickLang(lang: Language) {
    if (lang === currentLang || langBusy) return;
    setError(null);
    setLangBusy(lang);
    try {
      await updateProfile({ language: lang });
    } catch {
      setError(t("common.genericError"));
    } finally {
      setLangBusy(null);
    }
  }

  async function pickTheme(theme: ThemeMode) {
    if (theme === currentTheme) return;
    setError(null);
    try {
      await updateProfile({ theme });
    } catch {
      setError(t("common.genericError"));
    }
  }

  async function pickAccent(accent: Accent) {
    if (accent === currentAccent) return;
    setError(null);
    try {
      await updateProfile({ accent });
    } catch {
      setError(t("common.genericError"));
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button
          className="icon-btn"
          onClick={() => navigate("/")}
          aria-label={t("a11y.backToLists")}
        >
          <ChevronLeft size={24} />
        </button>
        <h1>{t("settings.title")}</h1>
      </header>

      <div className="content">
        {error && (
          <div className="alert" style={{ marginBottom: 14 }}>
            {error}
          </div>
        )}

        <div className="section-label">{t("settings.account")}</div>
        {user && (
          <div className="item" style={{ marginBottom: 8 }}>
            <span className="avatar lg" style={{ background: colorFor(user.username) }}>
              {initialsFor(user.display_name)}
            </span>
            <div className="body">
              <div className="name">
                {user.display_name}
                {user.is_admin && <span className="badge">{t("admin.badgeAdmin")}</span>}
              </div>
              <div className="sub">@{user.username}</div>
            </div>
          </div>
        )}

        <button
          className="list-card"
          style={{ marginTop: 8 }}
          onClick={() => navigate("/change-password")}
        >
          <span className="avatar lg" style={{ background: "var(--primary-tint)", color: "var(--primary-strong)" }}>
            <KeyRound size={20} />
          </span>
          <div className="grow">
            <div className="name" style={{ fontFamily: "var(--font-body)", fontWeight: 600 }}>
              {t("settings.changePassword")}
            </div>
          </div>
          <ChevronLeft size={20} color="var(--muted)" style={{ transform: "rotate(180deg)" }} />
        </button>

        {/* ---- Appearance ---- */}
        <div className="section-label" style={{ marginTop: 22 }}>
          {t("settings.appearance")}
        </div>
        <div className="segmented" role="group" aria-label={t("settings.appearance")}>
          {THEME_MODES.map((mode) => {
            const Icon = THEME_ICON[mode];
            return (
              <button
                key={mode}
                className={`seg-btn${mode === currentTheme ? " active" : ""}`}
                aria-pressed={mode === currentTheme}
                onClick={() => pickTheme(mode)}
              >
                <Icon size={16} /> {t(THEME_LABEL[mode])}
              </button>
            );
          })}
        </div>

        <div className="label" style={{ margin: "0 0 4px 2px" }}>
          {t("settings.color")}
        </div>
        <div className="swatch-row">
          {ACCENTS.map(({ id, primary }) => {
            const selected = id === currentAccent;
            return (
              <button
                key={id}
                className={`swatch${selected ? " selected" : ""}`}
                onClick={() => pickAccent(id as Accent)}
                aria-label={id}
                aria-pressed={selected}
              >
                <span className="dot" style={{ background: primary }} />
                {selected && (
                  <span className="ring-check">
                    <Check size={18} strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ---- Language ---- */}
        <div className="section-label" style={{ marginTop: 24 }}>
          {t("settings.language")}
        </div>
        {SUPPORTED_LANGUAGES.map((lang) => {
          const selected = lang === currentLang;
          return (
            <button
              key={lang}
              className="list-card"
              style={{ marginBottom: 8 }}
              onClick={() => pickLang(lang)}
            >
              <div className="grow">
                <div className="name" style={{ fontFamily: "var(--font-body)", fontWeight: 600 }}>
                  {LANGUAGE_NAMES[lang]}
                </div>
              </div>
              {langBusy === lang ? (
                <span className="spinner" />
              ) : selected ? (
                <Check size={22} color="var(--primary)" strokeWidth={3} />
              ) : null}
            </button>
          );
        })}

        <button
          className="btn secondary full"
          style={{ marginTop: 24, color: "var(--danger)" }}
          onClick={logout}
        >
          <LogOut size={20} /> {t("settings.signOut")}
        </button>
      </div>
    </div>
  );
}
