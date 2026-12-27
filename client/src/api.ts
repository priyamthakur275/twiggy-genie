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

const EXPIRED = "twiggy-login-expired";

/** Calls back when the server no longer accepts the saved login. Returns a function that stops this. */
export function onLoginExpired(callback: () => void): () => void {
  window.addEventListener(EXPIRED, callback);
  return () => window.removeEventListener(EXPIRED, callback);
}

/** A 401 without a saved token is a wrong password, and that form shows its own message. */
function noteStatus(status: number): void {
  if (status === 401 && getStoredToken()) window.dispatchEvent(new Event(EXPIRED));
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
  noteStatus(res.status);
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
  status_updated_at: string;
  /** When the simulator moves the order on. Null once it is delivered or cancelled. */
  next_stage_at: string | null;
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

/** A token for an assistant. The secret itself is shown only once, when it is made. */
export interface McpToken {
  id: string;
  label: string;
  created_at: string;
  last_used_at: string | null;
  expires_at: string | null;
}

export interface McpVerifyResult {
  ok: boolean;
  status: number;
  latency_ms: number;
  tools: string[];
  error?: string;
}

export interface ToolTraceItem {
  id: string;
  name: string;
  args: unknown;
  is_error?: boolean;
  data?: unknown;
  /** How long the step took, measured on this page. Past chats do not have it. */
  ms?: number;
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

export interface DishData {
  dish_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: Allergen[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
}

export interface RestaurantData {
  restaurant_id: string;
  name: string;
  city: City;
  cuisine: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  distance_km: number;
  eta_minutes: number;
  safe_dish_count: number;
  min_dish_price: number;
  matching_dishes: DishData[];
}

export interface SearchData {
  restaurants: RestaurantData[];
  total: number;
  empty_reason: string | null;
}

export interface MenuData {
  restaurant: Omit<RestaurantData, "eta_minutes" | "safe_dish_count" | "min_dish_price" | "matching_dishes">;
  dishes: DishData[];
  filtered_out_count: number;
  empty_reason: string | null;
}

export interface GroupData {
  code: string;
  is_host: boolean;
  can_finish: boolean;
  host_name: string;
  restaurant: { restaurant_id: string; name: string };
  status: "open" | "closed";
  closes_at: string;
  people: Array<{
    name: string;
    is_me: boolean;
    items: Array<{ dish_id: string; name: string; quantity: number; line_total: number }>;
  }>;
  total_amount: number;
}

export interface Weather {
  temperature_c: number;
  raining: boolean;
  source: { name: string; url: string };
}

const groupPath = (code: string) => `/api/groups/${encodeURIComponent(code)}`;

export const api = {
  /** Puts a past order back in the cart. It does not place it. */
  reorder: (orderId: string) =>
    apiFetch<{ cart: CartData; left_out: string[] }>(`/api/orders/${encodeURIComponent(orderId)}/reorder`, { method: "POST" }),

  /** Null when the weather service does not answer. */
  getWeather: () => apiFetch<{ weather: Weather | null }>("/api/weather"),

  getFavourites: () => apiFetch<{ restaurant_ids: string[] }>("/api/favourites"),

  setFavourite: (restaurantId: string, saved: boolean) =>
    apiFetch<{ restaurant_ids: string[] }>(`/api/favourites/${encodeURIComponent(restaurantId)}`, { method: saved ? "PUT" : "DELETE" }),

  startGroup: (restaurantId: string) =>
    apiFetch<GroupData>("/api/groups", { method: "POST", body: JSON.stringify({ restaurant_id: restaurantId }) }),

  getGroupMenu: (code: string) =>
    apiFetch<Pick<MenuData, "dishes" | "filtered_out_count">>(`${groupPath(code)}/menu`),

  setGroupItem: (code: string, dishId: string, quantity: number) =>
    apiFetch<GroupData>(`${groupPath(code)}/items`, {
      method: "POST",
      body: JSON.stringify({ dish_id: dishId, quantity }),
    }),

  closeGroup: (code: string) =>
    apiFetch<{ cart: CartData; left_out: string[] }>(`${groupPath(code)}/close`, { method: "POST" }),

  search: (filters: Record<string, string>) =>
    apiFetch<SearchData>(`/api/restaurants?${new URLSearchParams(filters)}`),

  getMenu: (restaurantId: string) =>
    apiFetch<MenuData>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`),

  addToCart: (dishId: string, replaceCart = false, quantity = 1) =>
    apiFetch<CartData>("/api/cart/items", {
      method: "POST",
      body: JSON.stringify({ dish_id: dishId, quantity, replace_cart: replaceCart }),
    }),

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

  startDemo: () =>
    apiFetch<AuthResponse>("/api/auth/demo", {
      method: "POST",
    }),

  logout: () => apiFetch<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  changePassword: (current_password: string, new_password: string) =>
    apiFetch<{ ok: boolean; revoked_other_tokens: number }>("/api/auth/password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    }),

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

  createMcpToken: (label = "External MCP client", expiresInDays = 7) =>
    apiFetch<{ token: string; token_prefix: string; expires_at: string }>(
      "/api/auth/tokens",
      { method: "POST", body: JSON.stringify({ label, expires_in_days: expiresInDays }) }
    ),

  listMcpTokens: () => apiFetch<{ tokens: McpToken[] }>("/api/auth/tokens"),

  cancelMcpToken: (id: string) => apiFetch<{ tokens: McpToken[] }>(`/api/auth/tokens/${encodeURIComponent(id)}`, { method: "DELETE" }),

  verifyMcp: async (): Promise<McpVerifyResult> => {
    const started = performance.now();
    const token = getStoredToken();
    const res = await fetch("/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });
    const latency_ms = Math.round(performance.now() - started);
    noteStatus(res.status);
    const raw = await res.text();
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        latency_ms,
        tools: [],
        error: `Endpoint returned HTTP ${res.status}.`,
      };
    }
    let payload: { result?: { tools?: Array<{ name?: string }> }; error?: { message?: string } } = {};
    const dataLine = raw.split(/\r?\n/).find((line) => line.startsWith("data:"));
    const jsonText = dataLine ? dataLine.slice(5).trim() : raw;
    try {
      payload = jsonText ? JSON.parse(jsonText) : {};
    } catch {
      return { ok: false, status: res.status, latency_ms, tools: [], error: "Invalid MCP response format." };
    }
    if (payload.error) {
      return {
        ok: false,
        status: res.status,
        latency_ms,
        tools: [],
        error: payload.error.message ?? "MCP server returned an error.",
      };
    }
    const tools = (payload.result?.tools ?? [])
      .map((t) => t.name)
      .filter((n): n is string => typeof n === "string");
    return { ok: true, status: res.status, latency_ms, tools };
  },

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

  deleteSession: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/chat/sessions/${encodeURIComponent(id)}`, { method: "DELETE" }),

  getSession: (id: string) =>
    apiFetch<ChatSessionSummary & { messages: ChatMessageItem[] }>(
      `/api/chat/sessions/${encodeURIComponent(id)}`
    ),

  transcribeVoice: async (audio: Blob, lang: "en-IN" | "hi-IN"): Promise<{ text: string }> => {
    const token = getStoredToken();
    const mime = (audio.type || "audio/webm").split(";")[0]!.trim().toLowerCase();
    const res = await fetch(`/api/voice/transcribe?lang=${encodeURIComponent(lang)}`, {
      method: "POST",
      headers: {
        "Content-Type": mime || "audio/webm",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: audio,
    });
    noteStatus(res.status);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(
        res.status,
        String(data.error ?? "TRANSCRIBE_FAILED"),
        String(data.message ?? `Could not transcribe audio (${res.status}).`)
      );
    }
    return { text: String(data.text ?? "") };
  },

  speakVoice: async (
    text: string,
    lang: "en-IN" | "hi-IN",
    signal?: AbortSignal
  ): Promise<Blob> => {
    const token = getStoredToken();
    const res = await fetch("/api/voice/speak", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ text, lang }),
      signal,
    });
    noteStatus(res.status);
    if (!res.ok) {
      throw new ApiError(res.status, "TTS_UNAVAILABLE", "Neural voice is temporarily unavailable.");
    }
    return res.blob();
  },
};

/** Reads a server-sent event stream and calls `onEvent` for each event. */
async function readEvents(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: string, data: Record<string, unknown>) => void
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      const event = block.match(/^event:\s*(.*)$/m)?.[1];
      const data = block.match(/^data:\s*(.*)$/m)?.[1];
      if (event && data) onEvent(event, JSON.parse(data));
    }
  }
}

/** Follows one order until it is delivered or cancelled. */
export async function followOrder(
  orderId: string,
  onUpdate: (order: OrderData) => void,
  signal: AbortSignal
): Promise<void> {
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/stream`, {
    headers: { Authorization: `Bearer ${getStoredToken()}` },
    signal,
  });
  if (!res.ok || !res.body) throw new ApiError(res.status, "STREAM_FAILED", "Live updates stopped.");
  await readEvents(res.body, (_event, data) => onUpdate(data as unknown as OrderData));
}

/** Follows a group order, so everyone sees each other's dishes appear. */
export async function followGroup(
  code: string,
  onUpdate: (group: GroupData) => void,
  signal: AbortSignal
): Promise<void> {
  const res = await fetch(`${groupPath(code)}/stream`, {
    headers: { Authorization: `Bearer ${getStoredToken()}` },
    signal,
  });
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.error ?? "STREAM_FAILED", body.message ?? "This group order could not be opened.");
  }
  await readEvents(res.body, (_event, data) => onUpdate(data as unknown as GroupData));
}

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
  signal?: AbortSignal,
  confirmationId?: string
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(
      { message, session_id: sessionId ?? undefined, confirmation_id: confirmationId }
    ),
    signal,
  });

  noteStatus(res.status);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    handlers.onError({
      code: body.error ?? "HTTP_ERROR",
      message: body.message ?? `Chat request failed (${res.status}).`,
    });
    return;
  }

  if (!res.body) {
    handlers.onError({ code: "STREAM_UNAVAILABLE", message: "The reply could not be read. Try again." });
    return;
  }

  let finished = false;
  await readEvents(res.body, (event, data) => {
    if (event === "session") handlers.onSession(String(data.session_id));
    else if (event === "text") handlers.onText(String(data.delta ?? ""));
    else if (event === "tool_call")
      handlers.onToolCall({ id: String(data.id), name: String(data.name), args: data.args });
    else if (event === "tool_result")
      handlers.onToolResult({
        id: String(data.id),
        name: String(data.name),
        is_error: Boolean(data.is_error),
        data: data.data,
      });
    else if (event === "done") {
      finished = true;
      handlers.onDone({
        message: String(data.message ?? ""),
        tool_calls: Number(data.tool_calls ?? 0),
        latency_ms: Number(data.latency_ms ?? 0),
      });
    } else if (event === "error") {
      finished = true;
      handlers.onError({
        code: String(data.code ?? "MODEL_ERROR"),
        message: String(data.message ?? "Genie could not reply."),
      });
    }
  });
  if (!finished) {
    handlers.onError({ code: "STREAM_CUT", message: "The reply stopped halfway. Check your orders before you try again." });
  }
}
