export interface User {
  id: number;
  username: string;
  display_name: string;
  is_admin: boolean;
  language: string;
  accent: string;
  theme: string;
  must_change_password: boolean;
}

export interface ShoppingList {
  id: number;
  name: string;
  created_by: User;
  created_at: string;
  item_count: number;
  checked_count: number;
}

export interface Item {
  id: number;
  list_id: number;
  name: string;
  quantity: string | null;
  is_checked: boolean;
  added_by: User;
  checked_by: User | null;
  created_at: string;
  updated_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}
