import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Settings, ShoppingBasket, Trash2, Users } from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import type { ShoppingList } from "../types";

function ProgressRing({ total, done }: { total: number; done: number }) {
  const radius = 19;
  const circ = 2 * Math.PI * radius;
  const pct = total === 0 ? 0 : done / total;
  return (
    <div className="ring">
      <svg width="46" height="46" viewBox="0 0 46 46">
        <circle cx="23" cy="23" r={radius} fill="none" stroke="var(--line)" strokeWidth="4" />
        <circle
          cx="23"
          cy="23"
          r={radius}
          fill="none"
          stroke="var(--green)"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - pct)}
          style={{ transition: "stroke-dashoffset 0.4s" }}
        />
      </svg>
      <span>
        {done}/{total}
      </span>
    </div>
  );
}

export default function Lists() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);

  const { data: lists, isLoading } = useQuery({
    queryKey: ["lists"],
    queryFn: api.getLists,
    refetchInterval: 8000,
  });

  const createList = useMutation({
    mutationFn: (name: string) => api.createList(name),
    onSuccess: () => {
      setNewName("");
      setAdding(false);
      qc.invalidateQueries({ queryKey: ["lists"] });
    },
  });

  const deleteList = useMutation({
    mutationFn: (id: number) => api.deleteList(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lists"] }),
  });

  function onCreate() {
    const name = newName.trim();
    if (name) createList.mutate(name);
  }

  function onDelete(e: React.MouseEvent, list: ShoppingList) {
    e.stopPropagation();
    if (confirm(t("lists.deleteConfirm", { name: list.name }))) {
      deleteList.mutate(list.id);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-mark">
          <ShoppingBasket size={22} strokeWidth={2.2} />
        </div>
        <h1>{t("lists.title")}</h1>
        {user?.is_admin && (
          <button
            className="icon-btn"
            onClick={() => navigate("/admin")}
            aria-label={t("a11y.manageMembers")}
          >
            <Users size={20} />
          </button>
        )}
        <button
          className="icon-btn"
          onClick={() => navigate("/settings")}
          aria-label={t("a11y.settings")}
        >
          <Settings size={20} />
        </button>
      </header>

      <div className="content">
        {adding ? (
          <div className="item" style={{ padding: 10, marginBottom: 16 }}>
            <input
              className="field"
              autoFocus
              value={newName}
              placeholder={t("lists.newListPlaceholder")}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") onCreate();
                if (e.key === "Escape") {
                  setAdding(false);
                  setNewName("");
                }
              }}
            />
            <button
              className="add-btn"
              disabled={!newName.trim() || createList.isPending}
              onClick={onCreate}
              aria-label={t("a11y.createList")}
            >
              <Plus size={24} />
            </button>
          </div>
        ) : (
          <button
            className="btn full"
            style={{ marginBottom: 16 }}
            onClick={() => setAdding(true)}
          >
            <Plus size={20} /> {t("lists.newList")}
          </button>
        )}

        {isLoading && (
          <div className="center-screen" style={{ minHeight: 200 }}>
            <div className="spinner" />
          </div>
        )}

        {!isLoading && lists && lists.length === 0 && (
          <div className="empty">
            <div className="icon">
              <ShoppingBasket size={32} />
            </div>
            <h2>{t("lists.emptyTitle")}</h2>
            <p>{t("lists.emptySubtitle")}</p>
          </div>
        )}

        {lists?.map((list) => (
          <button
            key={list.id}
            className="list-card"
            onClick={() => navigate(`/lists/${list.id}`)}
          >
            <ProgressRing total={list.item_count} done={list.checked_count} />
            <div className="grow">
              <div className="name">{list.name}</div>
              <div className="meta">
                {list.item_count === 0
                  ? t("lists.cardEmpty")
                  : t("lists.cardSummary", {
                      left: list.item_count - list.checked_count,
                      total: list.item_count,
                    })}
              </div>
            </div>
            <span
              className="del"
              role="button"
              tabIndex={0}
              aria-label={t("a11y.deleteList", { name: list.name })}
              onClick={(e) => onDelete(e, list)}
            >
              <Trash2 size={18} />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
