import type { AuthResponse, Item, ShoppingList, User } from "../types";
import i18n from "../i18n";

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Lets the auth layer react to a token becoming invalid anywhere in the app.
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void): void {
  onUnauthorized = fn;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  // credentials: "include" sends the httpOnly auth cookie with every request.
  const res = await fetch(path, { ...options, headers, credentials: "include" });

  if (res.status === 401) {
    onUnauthorized?.();
    throw new ApiError(401, i18n.t("errors.sessionExpired"));
  }

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    let code: string | undefined;
    try {
      const data = await res.json();
      const d = data?.detail;
      if (typeof d === "string") {
        detail = d;
      } else if (d && typeof d === "object" && !Array.isArray(d)) {
        if (typeof d.message === "string") detail = d.message;
        if (typeof d.code === "string") code = d.code;
      }
    } catch {
      /* keep default */
    }
    throw new ApiError(res.status, detail, code);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  // ---- auth ----
  async login(username: string, password: string): Promise<AuthResponse> {
    const body = new URLSearchParams({ username, password });
    return request<AuthResponse>("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
  },
  register(payload: {
    username: string;
    display_name: string;
    password: string;
    is_admin?: boolean;
  }): Promise<User> {
    // Admin-only: create a new household member.
    return request<User>("/api/users", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  me() {
    return request<User>("/api/auth/me");
  },
  logout() {
    return request<void>("/api/auth/logout", { method: "POST" });
  },
  changePassword(current_password: string, new_password: string) {
    return request<AuthResponse>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    });
  },
  updateProfile(patch: {
    language?: string;
    accent?: string;
    theme?: string;
  }) {
    return request<User>("/api/auth/me", {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  // ---- users (admin only) ----
  getUsers() {
    return request<User[]>("/api/users");
  },
  deleteUser(id: number) {
    return request<void>(`/api/users/${id}`, { method: "DELETE" });
  },
  resetPassword(id: number, password: string) {
    return request<void>(`/api/users/${id}/reset-password`, {
      method: "POST",
      body: JSON.stringify({ password }),
    });
  },

  // ---- lists ----
  getLists() {
    return request<ShoppingList[]>("/api/lists");
  },
  createList(name: string) {
    return request<ShoppingList>("/api/lists", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
  },
  renameList(id: number, name: string) {
    return request<ShoppingList>(`/api/lists/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    });
  },
  deleteList(id: number) {
    return request<void>(`/api/lists/${id}`, { method: "DELETE" });
  },
  getList(id: number) {
    return request<ShoppingList>(`/api/lists/${id}`);
  },

  // ---- items ----
  getItems(listId: number) {
    return request<Item[]>(`/api/lists/${listId}/items`);
  },
  addItem(listId: number, name: string, quantity?: string | null) {
    return request<Item>(`/api/lists/${listId}/items`, {
      method: "POST",
      body: JSON.stringify({ name, quantity: quantity || null }),
    });
  },
  updateItem(
    itemId: number,
    patch: { name?: string; quantity?: string | null; is_checked?: boolean }
  ) {
    return request<Item>(`/api/items/${itemId}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },
  deleteItem(itemId: number) {
    return request<void>(`/api/items/${itemId}`, { method: "DELETE" });
  },
  clearChecked(listId: number) {
    return request<void>(`/api/lists/${listId}/items/clear-checked`, {
      method: "POST",
    });
  },
};
