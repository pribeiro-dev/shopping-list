import { useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, Hash, Plus, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { colorFor, initialsFor } from "../avatar";
import type { Item } from "../types";

function sortItems(items: Item[]): Item[] {
  return [...items].sort((a, b) => {
    if (a.is_checked !== b.is_checked) return a.is_checked ? 1 : -1;
    return a.created_at.localeCompare(b.created_at);
  });
}

export default function ListDetail() {
  const { listId } = useParams();
  const id = Number(listId);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user } = useAuth();
  const qc = useQueryClient();
  const itemsKey = ["items", id];

  const [name, setName] = useState("");
  const [qty, setQty] = useState("");
  const [showQty, setShowQty] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const { data: list } = useQuery({
    queryKey: ["list", id],
    queryFn: () => api.getList(id),
  });

  const { data: items, isLoading } = useQuery({
    queryKey: itemsKey,
    queryFn: () => api.getItems(id),
    refetchInterval: 4000,
  });

  const sorted = useMemo(() => sortItems(items ?? []), [items]);
  const pending = sorted.filter((i) => !i.is_checked);
  const done = sorted.filter((i) => i.is_checked);

  const addItem = useMutation({
    mutationFn: (vars: { name: string; quantity: string | null }) =>
      api.addItem(id, vars.name, vars.quantity),
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: itemsKey });
      const prev = qc.getQueryData<Item[]>(itemsKey) ?? [];
      const optimistic: Item = {
        id: -Date.now(),
        list_id: id,
        name: vars.name,
        quantity: vars.quantity,
        is_checked: false,
        added_by: user!,
        checked_by: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      qc.setQueryData<Item[]>(itemsKey, [...prev, optimistic]);
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx && qc.setQueryData(itemsKey, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: itemsKey }),
  });

  const toggleItem = useMutation({
    mutationFn: (item: Item) =>
      api.updateItem(item.id, { is_checked: !item.is_checked }),
    onMutate: async (item) => {
      await qc.cancelQueries({ queryKey: itemsKey });
      const prev = qc.getQueryData<Item[]>(itemsKey) ?? [];
      qc.setQueryData<Item[]>(
        itemsKey,
        prev.map((i) =>
          i.id === item.id
            ? {
                ...i,
                is_checked: !i.is_checked,
                checked_by: !i.is_checked ? user! : null,
              }
            : i
        )
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx && qc.setQueryData(itemsKey, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: itemsKey }),
  });

  const deleteItem = useMutation({
    mutationFn: (itemId: number) => api.deleteItem(itemId),
    onMutate: async (itemId) => {
      await qc.cancelQueries({ queryKey: itemsKey });
      const prev = qc.getQueryData<Item[]>(itemsKey) ?? [];
      qc.setQueryData<Item[]>(itemsKey, prev.filter((i) => i.id !== itemId));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx && qc.setQueryData(itemsKey, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: itemsKey }),
  });

  const clearChecked = useMutation({
    mutationFn: () => api.clearChecked(id),
    onSettled: () => qc.invalidateQueries({ queryKey: itemsKey }),
  });

  function onAdd() {
    const trimmed = name.trim();
    if (!trimmed) return;
    addItem.mutate({ name: trimmed, quantity: qty.trim() || null });
    setName("");
    setQty("");
    inputRef.current?.focus();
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
        <h1>{list?.name ?? t("list.headerFallback")}</h1>
        {done.length > 0 && (
          <button
            className="btn ghost"
            onClick={() => clearChecked.mutate()}
            style={{ padding: "0 10px" }}
          >
            {t("list.clearDone")}
          </button>
        )}
      </header>

      <div className="content">
        {isLoading && (
          <div className="center-screen" style={{ minHeight: 200 }}>
            <div className="spinner" />
          </div>
        )}

        {!isLoading && sorted.length === 0 && (
          <div className="empty">
            <div className="icon">
              <Check size={32} />
            </div>
            <h2>{t("list.emptyTitle")}</h2>
            <p>{t("list.emptySubtitle")}</p>
          </div>
        )}

        {pending.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
            onToggle={() => toggleItem.mutate(item)}
            onDelete={() => deleteItem.mutate(item.id)}
          />
        ))}

        {done.length > 0 && (
          <div className="section-label">
            {t("list.inCart")}
            <span className="rule" />
            {done.length}
          </div>
        )}

        {done.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
            onToggle={() => toggleItem.mutate(item)}
            onDelete={() => deleteItem.mutate(item.id)}
          />
        ))}
      </div>

      <div className="addbar">
        <div className="row" style={{ marginBottom: showQty ? 10 : 0 }}>
          <input
            ref={inputRef}
            className="field"
            value={name}
            placeholder={t("list.addPlaceholder")}
            enterKeyHint="done"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onAdd()}
          />
          <button
            className={`qty-toggle${showQty ? " active" : ""}`}
            onClick={() => setShowQty((s) => !s)}
            aria-label={t("a11y.toggleQuantity")}
          >
            <Hash size={20} />
          </button>
          <button
            className="add-btn"
            disabled={!name.trim() || addItem.isPending}
            onClick={onAdd}
            aria-label={t("a11y.addItem")}
          >
            <Plus size={26} />
          </button>
        </div>
        {showQty && (
          <div className="row">
            <input
              className="field"
              value={qty}
              placeholder={t("list.qtyPlaceholder")}
              onChange={(e) => setQty(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && onAdd()}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function ItemRow({
  item,
  onToggle,
  onDelete,
}: {
  item: Item;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const checked = item.is_checked && item.checked_by;
  const who = checked ? item.checked_by! : item.added_by;
  const sub = checked
    ? t("list.gotBy", { name: who.display_name })
    : t("list.addedBy", { name: who.display_name });
  return (
    <div className={`item${item.is_checked ? " done" : ""}`}>
      <button
        className="check"
        onClick={onToggle}
        aria-label={item.is_checked ? t("a11y.uncheck") : t("a11y.check")}
      >
        <Check size={18} strokeWidth={3} />
      </button>
      <div className="body">
        <div className="name">
          {item.name}
          {item.quantity && <span className="qty">{item.quantity}</span>}
        </div>
        <div className="sub">
          <span className="avatar" style={{ background: colorFor(who.username) }}>
            {initialsFor(who.display_name)}
          </span>
          {sub}
        </div>
      </div>
      <button
        className="del"
        onClick={onDelete}
        aria-label={t("a11y.removeItem", { name: item.name })}
      >
        <Trash2 size={18} />
      </button>
    </div>
  );
}
