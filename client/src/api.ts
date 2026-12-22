import type {
  Allergen,
  City,
  Diet,
  OrderStatus,
  PublicProfile,
  PublicUser,
  SafetyReceipt,
} from "@twiggy/shared";

const TOKEN_KEY = "twiggy_genie_token";

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const authToken = token ?? getStoredToken();
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};

  if (!res.ok) {
    throw new ApiError(
      res.status,
      data.error ?? "REQUEST_FAILED",
      data.message ?? `Request failed (${res.status}).`
    );
  }
  return data as T;
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
  profile: PublicProfile;
}

export interface CartItem {
  dish_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: Allergen[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
  rating: number;
}

export interface CartData {
  cart_id: string | null;
  version: number;
  restaurant: {
    restaurant_id: string;
    name: string;
    city: City;
    cuisine: string;
    rating: number;
    open_hours: string;
    is_open: boolean;
  } | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  tax_amount: number;
  total_amount: number;
  budget_limit: number;
  over_budget: boolean;
  requires_high_value_approval: boolean;
  requires_second_confirmation: boolean;
  eta_minutes: number | null;
  travel_minutes: number | null;
  eta_estimated: boolean;
  delivery_address: string;
  delivery_city: City;
  warnings: string[];
  safety_receipt: SafetyReceipt;
}

export interface PreviewData {
  confirmation_id: string;
  stage: "primary";
  expires_at: string;
  restaurant: {
    restaurant_id: string;
    name: string;
    city: City;
    cuisine: string;
  };
  items: CartItem[];
  item_count: number;
  total_amount: number;
  budget_limit: number;
  over_budget: boolean;
  high_value_threshold: number;
  requires_high_value_approval: boolean;
  requires_second_confirmation: boolean;
  eta_minutes: number;
  delivery_address: string;
  delivery_city: City;
  warnings: string[];
  message: string;
  safety_receipt: SafetyReceipt;
}

export interface OrderData {
  order_id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: City;
  status: OrderStatus;
  cancellable: boolean;
  total_amount: number;
  eta_minutes: number;
  eta_estimated: boolean;
  delivery_address: string;
  delivery_city: City;
  placed_at: string;
  cancelled_at: string | null;
  cancel_reason: string | null;
  high_value_confirmed: boolean;
  items: Array<{
    dish_id: string;
    name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }>;
}

export type PlaceOrderResponse =
  | {
      placed: false;
      requires_second_confirmation: true;
      confirmation_id: string;
      stage: "secondary";
      expires_at: string;
      total_amount: number;
      budget_limit: number;
      over_budget: boolean;
      high_value_threshold: number;
      requires_high_value_approval: boolean;
      delivery_address: string;
      warnings: string[];
      message: string;
    }
  | {
      placed: true;
      order_id: string;
      order: OrderData;
      message: string;
    };

export interface ToolTraceItem {
  id: string;
  name: string;
  args: unknown;
  is_error?: boolean;
  data?: unknown;
}

export interface ChatSessionSummary {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  tool_trace?: ToolTraceItem[] | null;
  created_at: string;
}

export const api = {
  signup: (payload: {
    name: string;
    email: string;
    password: string;
    city: City;
    diet: Diet;
    allergens: Allergen[];
    default_budget: number;
    address?: string;
  }) =>
    apiFetch<AuthResponse>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (email: string, password: string) =>
    apiFetch<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  logout: () => apiFetch<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  getMe: () => apiFetch<{ user: PublicUser; profile: PublicProfile }>("/api/auth/me"),

  updateProfile: (payload: {
    name?: string;
    address?: string;
    city?: City;
    diet?: Diet;
    allergens?: Allergen[];
    default_budget?: number;
  }) =>
    apiFetch<{ user: PublicUser; profile: PublicProfile }>("/api/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  createMcpToken: (label = "External MCP client") =>
    apiFetch<{ token: string; token_prefix: string; expires_at: string }>(
      "/api/auth/tokens",
      { method: "POST", body: JSON.stringify({ label }) }
    ),

  getCart: () => apiFetch<CartData>("/api/cart"),

  updateCartItem: (dishId: string, quantity: number) =>
    apiFetch<CartData>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: "PATCH",
      body: JSON.stringify({ quantity }),
    }),

  removeCartItem: (dishId: string) =>
    apiFetch<CartData>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: "DELETE",
    }),

  clearCart: () => apiFetch<CartData>("/api/cart", { method: "DELETE" }),

  previewOrder: () =>
    apiFetch<PreviewData>("/api/orders/preview", { method: "POST" }),

  placeOrder: (confirmation_id: string) =>
    apiFetch<PlaceOrderResponse>("/api/orders", {
      method: "POST",
      body: JSON.stringify({ confirmation_id }),
    }),

  listOrders: () => apiFetch<{ orders: OrderData[] }>("/api/orders"),

  trackOrder: (orderId: string) =>
    apiFetch<OrderData>(`/api/orders/${encodeURIComponent(orderId)}`),

  cancelOrder: (orderId: string, reason?: string) =>
    apiFetch<OrderData>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: "POST",
      body: JSON.stringify(reason ? { reason } : {}),
    }),

  listSessions: () =>
    apiFetch<{ sessions: ChatSessionSummary[] }>("/api/chat/sessions"),

  getSession: (id: string) =>
    apiFetch<ChatSessionSummary & { messages: ChatMessageItem[] }>(
      `/api/chat/sessions/${encodeURIComponent(id)}`
    ),
};

export interface StreamHandlers {
  onSession: (sessionId: string) => void;
  onText: (delta: string) => void;
  onToolCall: (call: { id: string; name: string; args: unknown }) => void;
  onToolResult: (result: {
    id: string;
    name: string;
    is_error: boolean;
    data: unknown;
  }) => void;
  onDone: (done: { message: string; tool_calls: number; latency_ms: number }) => void;
  onError: (err: { code: string; message: string }) => void;
}

export async function streamChat(
  message: string,
  sessionId: string | null,
  handlers: StreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(
      sessionId ? { message, session_id: sessionId } : { message }
    ),
    signal,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    handlers.onError({
      code: body.error ?? "HTTP_ERROR",
      message: body.message ?? `Chat request failed (${res.status}).`,
    });
    return;
  }

  const reader = res.body?.getReader();
  if (!reader) {
    handlers.onError({
      code: "STREAM_UNAVAILABLE",
      message: "Streaming response body was unavailable.",
    });
    return;
  }

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";

    for (const block of blocks) {
      let event = "";
      let dataRaw = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) dataRaw += line.slice(5).trim();
      }
      if (!event || !dataRaw) continue;
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(dataRaw);
      } catch {
        continue;
      }
      if (event === "session") handlers.onSession(String(data.session_id));
      else if (event === "text") handlers.onText(String(data.delta ?? ""));
      else if (event === "tool_call")
        handlers.onToolCall({
          id: String(data.id),
          name: String(data.name),
          args: data.args,
        });
      else if (event === "tool_result")
        handlers.onToolResult({
          id: String(data.id),
          name: String(data.name),
          is_error: Boolean(data.is_error),
          data: data.data,
        });
      else if (event === "done")
        handlers.onDone({
          message: String(data.message ?? ""),
          tool_calls: Number(data.tool_calls ?? 0),
          latency_ms: Number(data.latency_ms ?? 0),
        });
      else if (event === "error")
        handlers.onError({
          code: String(data.code ?? "MODEL_ERROR"),
          message: String(data.message ?? "Genie could not reply."),
        });
    }
  }
}
