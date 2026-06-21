import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, setUnauthorizedHandler } from "../api/client";
import i18n, { type Language } from "../i18n";
import {
  applyAppearance,
  onSystemThemeChange,
  DEFAULT_ACCENT,
  DEFAULT_THEME,
  type Accent,
  type ThemeMode,
} from "../theme/themes";
import type { User } from "../types";

interface ProfilePatch {
  language?: Language;
  accent?: Accent;
  theme?: ThemeMode;
}

interface AuthState {
  user: User | null;
  ready: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  updateProfile: (patch: ProfilePatch) => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

function syncLanguage(user: User | null) {
  if (user && user.language && i18n.resolvedLanguage !== user.language) {
    void i18n.changeLanguage(user.language);
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const logout = useCallback(() => {
    // Clear the server cookie, then drop local state regardless of the result.
    void api.logout().catch(() => {}).finally(() => setUser(null));
  }, []);

  // On first load, ask the server who we are — the httpOnly cookie (if any) is
  // sent automatically. A 401 just means "not signed in".
  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    api
      .me()
      .then((u) => {
        setUser(u);
        syncLanguage(u);
      })
      .catch(() => setUser(null))
      .finally(() => setReady(true));
  }, []);

  // Apply accent + light/dark to <html>, and track OS changes while on "system".
  const accent = (user?.accent as Accent) ?? DEFAULT_ACCENT;
  const theme = (user?.theme as ThemeMode) ?? DEFAULT_THEME;
  useEffect(() => {
    applyAppearance(accent, theme);
    if (theme !== "system") return;
    return onSystemThemeChange(() => applyAppearance(accent, theme));
  }, [accent, theme]);

  const login = useCallback(async (username: string, password: string) => {
    const res = await api.login(username, password);
    setUser(res.user);
    syncLanguage(res.user);
  }, []);

  const updateProfile = useCallback(
    async (patch: ProfilePatch) => {
      const previous = user;
      const prevLng = i18n.resolvedLanguage;
      // Optimistic: reflect the change immediately, then persist to the account.
      setUser((u) => (u ? { ...u, ...patch } : u));
      if (patch.language) await i18n.changeLanguage(patch.language);
      try {
        const updated = await api.updateProfile(patch);
        setUser(updated);
      } catch (err) {
        if (previous) setUser(previous);
        if (patch.language && prevLng) await i18n.changeLanguage(prevLng);
        throw err;
      }
    },
    [user]
  );

  const changePassword = useCallback(async (current: string, next: string) => {
    const res = await api.changePassword(current, next);
    setUser(res.user);
  }, []);

  const value = useMemo(
    () => ({ user, ready, login, logout, updateProfile, changePassword }),
    [user, ready, login, logout, updateProfile, changePassword]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
