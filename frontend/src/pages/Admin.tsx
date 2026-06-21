import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, KeyRound, Plus, Trash2, Users } from "lucide-react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { colorFor, initialsFor } from "../avatar";
import type { User } from "../types";

// Backend error codes -> translation keys, so admin edge cases localise.
const ERROR_KEYS: Record<string, string> = {
  username_taken: "errors.usernameTaken",
  cannot_delete_self: "errors.cannotDeleteSelf",
  cannot_delete_last_admin: "errors.cannotDeleteLastAdmin",
  user_not_found: "errors.userNotFound",
};

export default function Admin() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user: me } = useAuth();
  const qc = useQueryClient();

  // Prefer a localised message for a known error code; else a sensible fallback.
  const errorMessage = (e: unknown, fallbackKey: string): string => {
    const key =
      e instanceof ApiError && e.code && ERROR_KEYS[e.code]
        ? ERROR_KEYS[e.code]
        : fallbackKey;
    // Keys are known-valid at runtime; `as never` satisfies the strict
    // literal-key typing without widening the whole call site.
    return t(key as never);
  };

  const [showAdd, setShowAdd] = useState(false);
  const [uname, setUname] = useState("");
  const [dname, setDname] = useState("");
  const [pass, setPass] = useState("");
  const [makeAdmin, setMakeAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [resettingId, setResettingId] = useState<number | null>(null);
  const [resetPw, setResetPw] = useState("");

  const { data: users, isLoading } = useQuery({
    queryKey: ["users"],
    queryFn: api.getUsers,
  });

  const createUser = useMutation({
    mutationFn: () =>
      api.register({
        username: uname.trim(),
        display_name: dname.trim() || uname.trim(),
        password: pass,
        is_admin: makeAdmin,
      }),
    onSuccess: () => {
      setUname("");
      setDname("");
      setPass("");
      setMakeAdmin(false);
      setShowAdd(false);
      setError(null);
      qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e) => setError(errorMessage(e, "admin.createError")),
  });

  const deleteUser = useMutation({
    mutationFn: (id: number) => api.deleteUser(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
    onError: (e) => setError(errorMessage(e, "admin.removeError")),
  });

  const resetPassword = useMutation({
    mutationFn: (id: number) => api.resetPassword(id, resetPw),
    onSuccess: () => {
      setResettingId(null);
      setResetPw("");
      setError(null);
    },
    onError: (e) => setError(errorMessage(e, "admin.resetError")),
  });

  function onDelete(u: User) {
    if (confirm(t("admin.removeConfirm", { name: u.display_name }))) {
      deleteUser.mutate(u.id);
    }
  }

  const canCreate = uname.trim().length >= 2 && pass.length >= 8;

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
        <h1>{t("admin.title")}</h1>
        <button
          className="icon-btn"
          onClick={() => {
            setShowAdd((s) => !s);
            setError(null);
          }}
          aria-label={t("a11y.addMember")}
        >
          <Plus size={22} />
        </button>
      </header>

      <div className="content" style={{ paddingBottom: 40 }}>
        {error && (
          <div className="alert" style={{ marginBottom: 14 }}>
            {error}
          </div>
        )}

        {showAdd && (
          <div className="panel">
            <input
              className="field"
              autoFocus
              autoCapitalize="none"
              autoCorrect="off"
              placeholder={t("admin.usernamePlaceholder")}
              value={uname}
              onChange={(e) => setUname(e.target.value)}
            />
            <input
              className="field"
              placeholder={t("admin.displayNamePlaceholder")}
              value={dname}
              onChange={(e) => setDname(e.target.value)}
            />
            <input
              className="field"
              type="password"
              placeholder={t("admin.tempPasswordPlaceholder")}
              value={pass}
              onChange={(e) => setPass(e.target.value)}
            />
            <label className="switch">
              {t("admin.makeAdmin")}
              <input
                type="checkbox"
                checked={makeAdmin}
                onChange={(e) => setMakeAdmin(e.target.checked)}
              />
            </label>
            <button
              className="btn full"
              disabled={!canCreate || createUser.isPending}
              onClick={() => createUser.mutate()}
            >
              {createUser.isPending ? <span className="spinner" /> : t("admin.addMember")}
            </button>
          </div>
        )}

        {isLoading && (
          <div className="center-screen" style={{ minHeight: 160 }}>
            <div className="spinner" />
          </div>
        )}

        {!isLoading && users?.length === 0 && (
          <div className="empty">
            <div className="icon">
              <Users size={32} />
            </div>
            <h2>{t("admin.emptyTitle")}</h2>
            <p>{t("admin.emptySubtitle")}</p>
          </div>
        )}

        {users?.map((u) => (
          <div key={u.id} style={{ marginBottom: 8 }}>
            <div className="item" style={{ marginBottom: 0 }}>
              <span className="avatar lg" style={{ background: colorFor(u.username) }}>
                {initialsFor(u.display_name)}
              </span>
              <div className="body">
                <div className="name">
                  {u.display_name}
                  {u.is_admin && <span className="badge">{t("admin.badgeAdmin")}</span>}
                  {u.id === me?.id && (
                    <span
                      className="badge"
                      style={{ color: "var(--green-dark)", background: "var(--green-tint)" }}
                    >
                      {t("admin.badgeYou")}
                    </span>
                  )}
                </div>
                <div className="sub">@{u.username}</div>
              </div>
              <button
                className="del"
                onClick={() => {
                  setResettingId(resettingId === u.id ? null : u.id);
                  setResetPw("");
                }}
                aria-label={t("a11y.resetPasswordFor", { name: u.display_name })}
              >
                <KeyRound size={18} />
              </button>
              {u.id !== me?.id && (
                <button
                  className="del"
                  onClick={() => onDelete(u)}
                  aria-label={t("a11y.removeMember", { name: u.display_name })}
                >
                  <Trash2 size={18} />
                </button>
              )}
            </div>

            {resettingId === u.id && (
              <div className="panel" style={{ marginTop: 8, marginBottom: 0 }}>
                <input
                  className="field"
                  type="password"
                  autoFocus
                  placeholder={t("admin.newPasswordPlaceholder", { name: u.display_name })}
                  value={resetPw}
                  onChange={(e) => setResetPw(e.target.value)}
                />
                <button
                  className="btn full"
                  disabled={resetPw.length < 8 || resetPassword.isPending}
                  onClick={() => resetPassword.mutate(u.id)}
                >
                  {resetPassword.isPending ? <span className="spinner" /> : t("admin.setNewPassword")}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
