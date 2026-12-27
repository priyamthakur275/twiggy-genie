import React, { useEffect, useRef, useState } from "react";
import { ArrowUp, Check, ChevronDown, Maximize2, Mic, ReceiptText, Square, SquarePen, Trash2, Volume2, VolumeX, X } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import {
  api,
  streamChat,
  type CartData,
  type ChatMessageItem,
  type ChatSessionSummary,
  type DishData,
  type OrderData,
  type PreviewData,
  type ToolTraceItem,
} from "../api";
import { useVoice, type VoiceLanguage } from "../useVoice";
import { DishTile } from "./DishRow";
import { Genie } from "./Genie";
import { OrderSummary } from "./OrderSummary";
import { OrderTrack } from "./OrderTrack";
import { Notice, quietButton, RichText, rupees, VoiceEqualizer } from "./ui";

interface ChatPanelProps {
  /** Beside another page, in a narrow floating dock that can be closed. */
  beside: boolean;
  onClose: () => void;
  onFullPage: () => void;
  onOpenCart: () => void;
  /** What the open page is about. These are offered until the chat has its own next steps. */
  pageAsks: string[];

  firstName: string;
  isGuest?: boolean;
  /** A message sent from the home page. */
  ask: string | null;
  onAsked: () => void;
  /** A message pre-filled into the input box without auto-sending. */
  draft?: string | null;
  onDraftApplied?: () => void;
  aiConfigured: boolean | null;
  profile: PublicProfile;
  cart: CartData | null;
  orders: OrderData[];
  addingDish: string | null;
  onDishQuantity: (dishId: string, quantity: number) => void;
  onCartOrOrdersChanged: () => void;
}

/** Tools that change what the cart and order panels show. */
const CHANGES_CART_OR_ORDERS = new Set(["add_to_cart", "place_order", "cancel_order"]);

/** Suggestions for the time of day, plus the user's usual or last order if they have one. */
export function startersFor(orders: OrderData[], hour: number): string[] {
  const meal =
    hour >= 5 && hour < 11
      ? "A light breakfast under ₹200"
      : hour >= 11 && hour < 16
        ? "A filling lunch under ₹250"
        : hour >= 16 && hour < 19
          ? "An evening snack, something crispy"
          : hour >= 19
            ? "Dinner for two, nothing too heavy"
            : "A late-night bite that arrives fast";
  const starters = [meal, "Something spicy under ₹300 that arrives in 30 minutes", "Kuch meetha chahiye, ₹150 ke andar"];
  if (orders.some((o) => o.status !== "CANCELLED")) starters.unshift("Order my usual");
  if (orders.some((o) => o.status !== "CANCELLED" && o.status !== "DELIVERED")) starters.unshift("Where is my order?");
  return starters.slice(0, 4);
}

type Result = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What each tool call did, in plain words. */
const STEPS: Record<string, { doing: string; done: (r: Result) => string }> = {
  search_restaurants: {
    doing: "Searching restaurants",
    done: (r) => (r.total ? `Found ${plural(r.total, "restaurant")} that fit` : "Searched, nothing fits"),
  },
  get_menu: { doing: "Reading the menu", done: (r) => `Read the menu of ${r.restaurant?.name ?? "the restaurant"}` },
  add_to_cart: { doing: "Updating your cart", done: (r) => `Updated your cart, now ${rupees(r.total_amount ?? 0)}` },
  view_cart: { doing: "Checking your cart", done: (r) => `Checked your cart, ${plural(r.item_count ?? 0, "item")}` },
  preview_order: {
    doing: "Preparing your order summary",
    done: (r) => `Checked diet, allergies and total: ${rupees(r.total_amount ?? 0)}`,
  },
  place_order: {
    doing: "Placing your order",
    done: (r) => (r.placed ? `Placed order ${r.order_id}` : "Not placed yet, needs a second yes"),
  },
  track_order: { doing: "Checking your order", done: (r) => `Checked order ${r.order_id ?? ""}` },
  cancel_order: { doing: "Cancelling your order", done: (r) => `Cancelled order ${r.order_id ?? ""}` },
};

function Steps({ items }: { items: ToolTraceItem[] }) {
  return (
    <ul className="@container flex flex-wrap gap-1.5">
      {items.map((t) => {
        const step = STEPS[t.name];
        const running = t.data === undefined && !t.is_error;
        const noOrdersYet =
          t.is_error &&
          t.name === "track_order" &&
          (t.data as Result | null)?.error === "ORDER_NOT_FOUND" &&
          !((t.args as Result | null)?.order_id);
        const label = running
          ? `${step?.doing ?? t.name}…`
          : noOrdersYet
            ? "No orders yet"
            : t.is_error
              ? (t.data as Result | null)?.error === "ORDER_STATUS_UNKNOWN"
                ? "Order confirmation is pending"
                : `Stopped: ${(t.data as Result | null)?.message ?? "this step was not allowed"}`
              : (step?.done((t.data as Result | null) ?? {}) ?? t.name);
        return (
          <li key={t.id} className="max-w-full has-[details[open]]:w-full">
            <details className="group">
              <summary
                className={`flex min-h-8 w-fit max-w-full cursor-pointer list-none items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium hover:border-white/30 [&::-webkit-details-marker]:hidden ${
                  t.is_error && !noOrdersYet
                    ? "border-red-400/40 bg-red-950/60 text-red-100"
                    : "border-white/15 bg-white/[0.07] text-stone-100"
                }`}
              >
                {running ? (
                  <span aria-hidden="true" className="working h-2 w-2 shrink-0 rounded-full bg-orange-400 ring-2 ring-orange-400/30" />
                ) : t.is_error && !noOrdersYet ? (
                  <X aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-red-300" />
                ) : (
                  <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-emerald-400" strokeWidth={2.75} />
                )}
                <span className="min-w-0 truncate">{label}</span>
                <code className="hidden shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.7rem] text-stone-200 @lg:inline">
                  {t.name}
                </code>
                {t.ms !== undefined && (
                  <span className="num shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.7rem] font-semibold text-stone-200">
                    {t.ms < 100 ? "under 0.1" : (t.ms / 1000).toFixed(1)} s
                  </span>
                )}
                <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-stone-300 group-open:rotate-180" />
              </summary>
              <div className="my-1.5 rounded-xl border border-white/10 bg-terminal p-3 text-stone-100">
                <p className="text-xs text-stone-300">
                  MCP tool <code className="font-mono font-semibold text-emerald-300">{t.name}</code>
                </p>
                <pre className="mt-1.5 max-h-52 overflow-auto font-mono text-xs leading-relaxed text-stone-200">
                  {JSON.stringify({ sent: t.args, received: t.data }, null, 2)}
                </pre>
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

const lastResult = (trace: ToolTraceItem[], name: string): Result | null =>
  (trace.filter((t) => t.name === name && t.data && !t.is_error).at(-1)?.data as Result | undefined) ?? null;

/** The dishes that Genie's reply names, or else the best one of each restaurant in its last search, with an Add button. */
function foundDishes(trace: ToolTraceItem[], reply: string): Array<DishData & { restaurantName: string }> {
  if (trace.some((t) => t.name === "add_to_cart" || t.name === "preview_order")) return [];
  type Found = Array<{ name: string; dishes: DishData[] }>;
  const listed = (search: Result | null | undefined) => (search?.restaurants?.length ? search.restaurants : (search?.alternatives ?? [])) as Found;
  const restaurants = listed(lastResult(trace, "search_restaurants"));
  // Genie can search twice and name dishes of both, so the newest search comes first and the others still count.
  const searches = trace.filter((t) => t.name === "search_restaurants" && t.data && !t.is_error).reverse();
  const all = searches.flatMap((t) => listed(t.data as Result).flatMap((r) => r.dishes.map((d) => ({ ...d, restaurantName: r.name }))));
  // "Schezwan Fried Rice (Special)" also contains "Schezwan Fried Rice", so each line gives its longest match.
  const named = reply.split("\n").flatMap((line) =>
    all.filter((d) => line.includes(d.name) && line.includes(d.restaurantName)).sort((a, b) => b.name.length - a.name.length).slice(0, 1)
  );
  if (named.length > 0) return [...new Map(named.map((d) => [d.dish_id, d])).values()].slice(0, 4);
  return restaurants.slice(0, 4).flatMap((r) => r.dishes.slice(0, 1).map((d) => ({ ...d, restaurantName: r.name })));
}

type CartLine = { dish_id: string; name: string; quantity: number };

/** True while the cart still holds just what this answer of a tool said. The user can change the cart anywhere on the site. */
function isStillTheCart(answer: Result, cart: CartData | null): boolean {
  const lines = answer.items as CartLine[] | undefined;
  return (
    cart !== null &&
    Array.isArray(lines) &&
    lines.length === cart.items.length &&
    answer.total_amount === cart.total_amount &&
    lines.every((line) => cart.items.some((i) => i.dish_id === line.dish_id && i.quantity === line.quantity))
  );
}

/** What people usually say next, from what Genie has just done and what the cart holds now. */
function nextSteps(trace: ToolTraceItem[], cart: CartData | null): string[] {
  const last = trace.filter((t) => !t.is_error && t.data).at(-1);
  const data = (last?.data ?? {}) as Result;
  if (last?.name === "search_restaurants" && data.total > 0) return ["Something cheaper", "Less spicy", "What arrives fastest?"];
  const inCart = cart?.item_count ?? 0;
  if (last?.name === "add_to_cart" && inCart > 0) return ["Show my order summary", ...(inCart === 1 ? ["Make it two"] : []), "Add a dessert from the same place"];
  if (last?.name === "view_cart" && inCart > 0) return ["Show my order summary", "Make it cheaper"];
  if (last?.name === "place_order" && data.placed) return ["Where is my order?"];
  return [];
}

/** When the structured OrderSummary card is shown right below, keep the bubble concise instead of repeating the itemized bill. */
function concisePreviewText(content: string, isSecondYes: boolean): string {
  const trimmed = content.trim();
  const looksDetailed =
    trimmed.length > 100 ||
    trimmed.includes("₹") ||
    trimmed.includes("\n") ||
    /\d+\s*[×x]\s*/i.test(trimmed);
  if (!looksDetailed) return trimmed;
  if (/[\u0900-\u097F]/.test(trimmed)) {
    return isSecondYes
      ? "अभी ऑर्डर नहीं हुआ है। नीचे पूरा विवरण देखकर फिर से पुष्टि करें।"
      : "आपका ऑर्डर सारांश नीचे तैयार है। कृपया देखकर पुष्टि करें।";
  }
  if (/\b(aapka|kar doon|lagbhag|order place|confirm karein|neeche|abhi|rupaye|mein)\b/i.test(trimmed)) {
    return isSecondYes
      ? "Abhi order place nahi hua hai. Neeche details check karke dobara confirm karein."
      : "Aapka order summary neeche taiyaar hai. Check karke confirm karein.";
  }
  return isSecondYes
    ? "No order has been placed yet. Review the details below and confirm once more."
    : "Here is your order summary below. Review it and confirm when ready.";
}

/** Categorized micro-label for empty-state prompt cards. */
function promptTag(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes("where is")) return "Order status";
  if (lower.includes("usual")) return "Reorder";
  if (lower.includes("meetha") || lower.includes("kuch")) return "Hinglish";
  if (lower.includes("spicy")) return "Spicy & fast";
  return "Meal idea";
}

const LANGUAGE_KEY = "twiggy-voice-language";

function savedLanguage(): VoiceLanguage {
  try {
    return localStorage.getItem(LANGUAGE_KEY) === "hi-IN" ? "hi-IN" : "en-IN";
  } catch {
    return "en-IN";
  }
}

export function ChatPanel(props: ChatPanelProps) {
  const { beside, pageAsks, firstName, isGuest, aiConfigured, cart, orders, addingDish, onDishQuantity, onCartOrOrdersChanged } = props;
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [language, setLanguage] = useState<VoiceLanguage>(savedLanguage);
  const [readAloud, setReadAloud] = useState(false);
  /** The last message that got no full reply, so it can be sent again. */
  const [failed, setFailed] = useState<string | null>(null);
  /** The profile changed after the last reply, so its dishes and its summary may not fit any more. */
  const [outdated, setOutdated] = useState(false);
  const lastProfile = useRef(props.profile);
  useEffect(() => {
    if (lastProfile.current !== props.profile) setOutdated(true);
    lastProfile.current = props.profile;
  }, [props.profile]);
  const running = useRef<AbortController | null>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const written = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const lastScroll = useRef({ top: 0, height: 0 });
  const box = useRef<HTMLTextAreaElement>(null);

  const voice = useVoice((text, isFinal) => {
    setInput(text);
    if (isFinal) void sendMessage(text, true);
  });

  const pending = useRef<string | null>(null);
  useEffect(() => {
    pending.current = props.ask;
    if (!props.ask) return;
    const timer = setTimeout(() => {
      const message = pending.current;
      pending.current = null;
      props.onAsked();
      if (message && sending) setInput(message);
      else if (message) void sendMessage(message);
    });
    return () => clearTimeout(timer);
  }, [props.ask]);

  useEffect(() => {
    if (!props.draft) return;
    setInput(props.draft);
    props.onDraftApplied?.();
    setTimeout(() => box.current?.focus());
  }, [props.draft]);

  const refreshSessions = () => api.listSessions().then((r) => setSessions(r.sessions), () => {});

  useEffect(() => {
    void refreshSessions();
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (el && messages.length > 0) el.scrollTop = el.scrollHeight;
  }, [messages, sending, error]);

  const hasMessages = messages.length > 0;
  useEffect(() => {
    const el = scroller.current;
    if (!el || !written.current) return;
    const sizes = new ResizeObserver(() => {
      if (follow.current) el.scrollTop = el.scrollHeight;
    });
    sizes.observe(written.current);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [hasMessages]);

  function startNewChat() {
    setSessionId(null);
    setMessages([]);
    setError(null);
    setFailed(null);
    box.current?.focus();
  }

  async function deleteChat() {
    deleteDialog.current?.close();
    if (!sessionId) return;
    try {
      await api.deleteSession(sessionId);
      startNewChat();
      void refreshSessions();
    } catch {
      setError("That chat was not deleted. Try again.");
    }
  }

  async function openSession(id: string) {
    setError(null);
    try {
      const s = await api.getSession(id);
      setSessionId(s.id);
      setMessages(s.messages);
    } catch {
      setError("That chat could not be opened. Try again.");
    }
  }

  async function sendMessage(text: string, spoken = false, confirmationId?: string) {
    const message = text.trim();
    if (!message || sending) return;
    const now = new Date().toISOString();
    const replyId = `reply-${now}`;
    const update = (change: (m: ChatMessageItem) => ChatMessageItem) =>
      setMessages((all) => all.map((m) => (m.id === replyId ? change(m) : m)));

    setError(null);
    setFailed(null);
    setOutdated(false);
    setInput("");
    const startedAt = new Map<string, number>();
    const stop = new AbortController();
    running.current = stop;
    setSending(true);
    follow.current = true;
    voice.stopSpeaking();
    setMessages((all) => [
      ...all,
      { id: `sent-${now}`, role: "user", content: message, created_at: now },
      { id: replyId, role: "assistant", content: "", tool_trace: [], created_at: now },
    ]);

    try {
      await streamChat(message, sessionId, {
        onSession: setSessionId,
        onText: (delta) => update((m) => ({ ...m, content: m.content + delta })),
        onToolCall: (call) => {
          startedAt.set(call.id, performance.now());
          update((m) => ({ ...m, tool_trace: [...(m.tool_trace ?? []), call] }));
        },
        onToolResult: (result) => {
          if (!result.is_error && CHANGES_CART_OR_ORDERS.has(result.name)) onCartOrOrdersChanged();
          const ms = performance.now() - (startedAt.get(result.id) ?? performance.now());
          update((m) => ({
            ...m,
            tool_trace: (m.tool_trace ?? []).map((t) => (t.id === result.id ? { ...t, ...result, ms } : t)),
          }));
        },
        onDone: (done) => {
          update((m) => (m.content.trim() ? m : { ...m, content: done.message }));
          if (readAloud || spoken) voice.speak(done.message, language);
          void refreshSessions();
        },
        onError: (err) => {
          setError(err.message);
          setFailed(message);
        },
      }, stop.signal, confirmationId);
    } catch {
      if (stop.signal.aborted) {
        update((m) => ({ ...m, content: `${m.content}\n\n(You stopped this reply. Check your cart and orders before you go on.)`.trim() }));
        return;
      }
      setFailed(message);
      setError("The connection dropped. Check your orders before you try again.");
    } finally {
      setMessages((all) => all.filter((m) => m.id !== replyId || m.content || m.tool_trace?.length));
      setSending(false);
      onCartOrOrdersChanged();
    }
  }

  function renderReply(m: ChatMessageItem, isLast: boolean) {
    const trace = m.tool_trace ?? [];
    const dishes = foundDishes(trace, m.content);
    const placed = lastResult(trace, "place_order");
    const waiting = placed?.placed === false ? placed : placed ? null : lastResult(trace, "preview_order");
    const summary = placed || !waiting?.items ? cart : (waiting as PreviewData);
    const orderId = placed?.placed ? placed.order_id : lastResult(trace, "track_order")?.order_id;
    const order = orders.find((o) => o.order_id === orderId);
    const idle = isLast && !sending && !outdated;
    // The server refuses a yes to an old cart, so the card must not go on offering one.
    const fitsCart = !waiting || (waiting.items ? isStillTheCart(waiting, cart) : waiting.total_amount === undefined || waiting.total_amount === cart?.total_amount);
    const showSummary = Boolean(idle && fitsCart && waiting && summary && summary.items?.length > 0);
    const cartMovedOn = Boolean(idle && waiting && cart && !fitsCart);
    const bubbleText = showSummary && m.content ? concisePreviewText(m.content, Boolean(placed)) : m.content;
    const addedCart = !showSummary && !placed?.placed ? lastResult(trace, "add_to_cart") : null;
    // An older reply must not go on showing a cart that has changed since.
    const cartLines = isLast && addedCart && isStillTheCart(addedCart, cart) ? (addedCart.items as CartLine[]) : null;

    return (
      <article key={m.id} aria-label="Genie" className="space-y-3">
        {trace.length > 0 && <Steps items={trace} />}
        {bubbleText ? (
          <div className="max-w-[44rem] rounded-2xl rounded-tl-sm border border-white/10 bg-white/[0.07] px-4 py-3 text-sm leading-relaxed text-stone-100 sm:text-base">
            <RichText text={bubbleText} tone="dark" />
            {isLast && sending && (
              <span aria-hidden="true" className="working mt-2 flex gap-1">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-2 w-2 rounded-full bg-orange-400" />
                ))}
              </span>
            )}
          </div>
        ) : (
          isLast && sending && !trace.some((t) => t.data === undefined && !t.is_error) && (
            <p className="flex items-center gap-2.5 text-sm font-medium text-stone-300">
              <Genie mood="thinking" className="float h-8 w-8 ring-1 ring-white/15" />
              Genie is thinking…
            </p>
          )
        )}
        {cartLines && cart && (
          <p
            data-testid="real-cart-line"
            className="num max-w-[44rem] rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-stone-200"
          >
            <span className="font-semibold text-white">Cart:</span>{" "}
            {cartLines.length > 0 ? cartLines.map((line) => `${line.quantity} × ${line.name}`).join(", ") : "empty"} ·{" "}
            <strong className="font-semibold text-white">{rupees(cart.total_amount)}</strong>
          </p>
        )}
        {idle && dishes.length > 0 && (
          <ul aria-label="Dishes that Genie found" className="no-bar relative -mx-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pt-1 pb-2 sm:-mx-1 sm:px-1">
            {dishes.map((d) => (
              <DishTile
                key={d.dish_id}
                dish={d}
                restaurantName={d.restaurantName}
                inCart={cart?.items.find((i) => i.dish_id === d.dish_id)?.quantity ?? 0}
                busy={addingDish === d.dish_id}
                onChange={(quantity) => onDishQuantity(d.dish_id, quantity)}
              />
            ))}
          </ul>
        )}
        {showSummary && waiting && summary && (
          <OrderSummary
            order={summary}
            expiresAt={waiting.expires_at}
            warnings={placed ? waiting.warnings : undefined}
            onYes={() => void sendMessage("Yes, place this order.", false, waiting.confirmation_id)}
            onChange={() => box.current?.focus()}
          />
        )}
        {cartMovedOn && cart && (
          <div className="flex max-w-[44rem] flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-stone-200">
            <p className="min-w-0 flex-1">
              {cart.item_count > 0 ? "Your cart has changed, so this order summary no longer counts." : "Your cart is empty now, so this order summary no longer counts."}
            </p>
            {cart.item_count > 0 && (
              <button
                type="button"
                onClick={() => void sendMessage("Show my order summary")}
                className="min-h-9 rounded-full border border-white/15 bg-white/[0.07] px-3 text-sm font-semibold text-stone-100 hover:border-orange-300/60 hover:bg-white/[0.14]"
              >
                Show a new summary
              </button>
            )}
          </div>
        )}
        {order && (
          <section aria-label={`Order ${order.order_id}`} className="max-w-2xl rounded-2xl border border-line bg-white p-4 text-ink shadow-[0_12px_36px_rgba(0,0,0,0.4)] sm:p-5">
            <div className="mb-3 flex items-center gap-3">
              {placed?.placed && order.status !== "CANCELLED" && <Genie mood="happy" className="h-10 w-10" />}
              <p className="num text-sm font-medium text-soft">
                <strong className="text-ink">{order.order_id}</strong> · {order.restaurant_name} · {rupees(order.total_amount)}
              </p>
            </div>
            <OrderTrack order={order} />
          </section>
        )}
      </article>
    );
  }

  const lastReply = messages.at(-1);
  const next = !sending && !outdated && !error && lastReply?.role === "assistant" ? nextSteps(lastReply.tool_trace ?? [], cart) : [];
  const waitsForYes = ["preview_order", "place_order"].includes((lastReply?.tool_trace ?? []).at(-1)?.name ?? "") && next.length === 0;
  const notAsked = pageAsks.filter((ask) => !messages.some((message) => message.role === "user" && message.content === ask));
  const offers = messages.length === 0 || sending || error || waitsForYes ? [] : next.length > 0 ? next : beside ? notAsked.slice(0, 3) : [];

  const iconButton =
    "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-stone-300 hover:bg-white/10 hover:text-white";

  return (
    <section
      aria-label="Chat with Genie"
      className={`flex flex-col overflow-hidden bg-dock text-stone-100 ${
        beside
          ? "h-full"
          : "h-[calc(100dvh-10.25rem)] min-h-[26rem] lg:h-[calc(100dvh-6.5rem)] lg:rounded-2xl lg:border lg:border-white/10 lg:shadow-[0_24px_60px_rgba(20,17,15,0.45)]"
      }`}
    >
      {/* Sticky Obsidian Header with Voice equalizer pill */}
      <div className="z-10 flex shrink-0 items-center gap-2.5 border-b border-white/10 bg-obsidian/95 px-3.5 py-2.5 backdrop-blur-md sm:px-4">
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-inset ring-white/15">
          <Genie bare className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-extrabold tracking-tight text-white">Genie</p>
            {voice.canSpeak && (
              <button
                type="button"
                aria-pressed={readAloud}
                onClick={() => {
                  if (readAloud) voice.stopSpeaking();
                  setReadAloud(!readAloud);
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[0.68rem] font-semibold whitespace-nowrap ${
                  voice.speaking || readAloud
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                    : "border-white/15 bg-white/[0.06] text-stone-200 hover:border-white/30"
                }`}
              >
                <VoiceEqualizer active={voice.speaking} compact />
                <span>{voice.speaking ? "Genie speaking" : readAloud ? "Voice on" : "Voice off"}</span>
              </button>
            )}
          </div>
          <select
            aria-label="Your chats"
            value={sessionId ?? ""}
            disabled={sending}
            onChange={(e) => (e.target.value ? void openSession(e.target.value) : startNewChat())}
            className="w-full max-w-[13rem] truncate bg-transparent text-xs font-medium text-stone-300 focus:text-white"
          >
            <option value="" className="bg-obsidian text-white">New chat</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id} className="bg-obsidian text-white">
                {s.title}
              </option>
            ))}
          </select>
        </div>
        {sessionId && (
          <button type="button" disabled={sending} onClick={() => deleteDialog.current?.showModal()} aria-label="Delete this chat" className={iconButton}>
            <Trash2 aria-hidden="true" className="h-4 w-4" />
          </button>
        )}
        <button type="button" disabled={sending} onClick={startNewChat} aria-label="Start a new chat" className={iconButton}>
          <SquarePen aria-hidden="true" className="h-4 w-4" />
        </button>
        {beside && (
          <>
            <button type="button" onClick={props.onFullPage} aria-label="Open this chat as a full page" className={iconButton}>
              <Maximize2 aria-hidden="true" className="h-4 w-4" />
            </button>
            <button type="button" onClick={props.onClose} aria-label="Close Genie" className={iconButton}>
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </>
        )}
      </div>

      {/* Fix #3: Generous pt-4 top padding + scroll-pt-4 so ₹2,000+ "Needs confirmation" badges NEVER clip under sticky header */}
      <div
        ref={scroller}
        onScroll={(e) => {
          const { scrollTop: top, scrollHeight: height, clientHeight } = e.currentTarget;
          if (height - top - clientHeight < 80) follow.current = true;
          else if (top < lastScroll.current.top && height >= lastScroll.current.height) follow.current = false;
          lastScroll.current = { top, height };
        }}
        onClickCapture={(e) => {
          if ((e.target as Element).closest("summary")) follow.current = false;
        }}
        className={`dark-bar flex-1 scroll-pt-4 overflow-y-auto px-4 pt-4 pb-5 sm:px-6 ${!beside && messages.length === 0 ? "obsidian-glow" : ""}`}
      >
        {aiConfigured === false && (
          <div className="mb-4 rounded-xl border border-orange-400/30 bg-orange-950/40 px-3.5 py-2.5 text-sm text-orange-100">
            Genie has no AI key on this server. You can still browse, fill your cart and order.
          </div>
        )}
        {messages.length === 0 ? (
          <div className={`mx-auto flex min-h-full max-w-3xl flex-col justify-start py-2 sm:justify-center sm:py-6 ${!beside ? "sm:items-center sm:text-center" : ""}`}>
            <span aria-hidden="true" className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-inset ring-white/15">
              <Genie bare className="h-6 w-6" />
            </span>
            <h2 className={`sign max-w-[18ch] text-white ${beside ? "text-2xl" : "text-[clamp(1.6rem,4vw,2.6rem)]"}`}>
              {isGuest ? "What do you feel like eating?" : `${firstName}, what do you feel like eating?`}
            </h2>
            <p className="mt-1.5 max-w-[52ch] text-sm text-stone-300 sm:mt-2 sm:text-base">
              Ask in English, Hindi, or Hinglish. Diet, listed allergens, and budget are checked in code, and nothing is ordered until you say yes.
            </p>
            <ul className={`grid w-full gap-2 sm:gap-2.5 ${beside ? "mt-4" : "mt-5 sm:mt-6 sm:grid-cols-2"}`}>
              {(beside ? pageAsks : startersFor(orders, new Date().getHours())).map((text) => (
                <li key={text} className={beside ? "" : "last:odd:sm:col-span-2"}>
                  <button
                    type="button"
                    onClick={() => void sendMessage(text)}
                    className="flex h-full min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-white/12 bg-white/[0.06] px-3.5 py-2.5 text-left text-sm leading-snug font-semibold text-stone-100 hover:border-orange-400/60 hover:bg-white/[0.11] sm:min-h-14 sm:px-4 sm:py-3 sm:text-[0.95rem]"
                  >
                    <span className="min-w-0">
                      {!beside && (
                        <span className="micro-label mb-1 block text-orange-300">{promptTag(text)}</span>
                      )}
                      <span className="block">{text}</span>
                    </span>
                    <ArrowUp aria-hidden="true" className="h-4 w-4 shrink-0 text-orange-300" />
                  </button>
                </li>
              ))}
            </ul>
            {!beside && (
              <p className="mt-5 flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs font-medium text-stone-300">
                <span>Diet &amp; allergies enforced in code</span>
                <span aria-hidden="true" className="text-stone-400">·</span>
                <span>Preview before every order</span>
                <span aria-hidden="true" className="text-stone-400">·</span>
                <span>Voice replies</span>
              </p>
            )}
          </div>
        ) : (
          <div ref={written} className="space-y-5">
            {messages.map((m, i) =>
              m.role === "user" ? (
                <p
                  key={m.id}
                  className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm border border-white/10 bg-white/[0.14] px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-white sm:text-base"
                >
                  {m.content}
                </p>
              ) : (
                renderReply(m, i === messages.length - 1)
              )
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 space-y-2 border-t border-white/10 bg-obsidian/90 px-3 pt-2.5 pb-3 backdrop-blur-md sm:px-4">
        {error && (
          <div role="alert" className="rounded-xl border border-red-400/40 bg-red-950/70 px-3.5 py-2.5 text-sm text-red-100">
            {error}
            {failed && (
              <button type="button" onClick={() => void sendMessage(failed)} className="ml-2 min-h-9 font-semibold text-white underline underline-offset-4">
                Try again
              </button>
            )}
          </div>
        )}
        {voice.problem && (
          <div role="alert" className="rounded-xl border border-red-400/40 bg-red-950/70 px-3.5 py-2.5 text-sm text-red-100">
            {voice.problem}
          </div>
        )}
        {/* Active-speaking obsidian glass voice bar with glowing equalizer */}
        {voice.speaking && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-400/35 bg-emerald-950/45 px-3.5 py-2 text-xs font-semibold text-emerald-100">
            <span className="inline-flex items-center gap-2.5">
              <VoiceEqualizer active />
              <span>Genie speaking</span>
            </span>
            <button
              type="button"
              onClick={() => voice.stopSpeaking()}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 text-xs font-bold text-white hover:bg-white/20"
            >
              <Square aria-hidden="true" className="h-3 w-3 fill-current" />
              Stop speaking
            </button>
          </div>
        )}
        {offers.length > 0 && (
          <ul aria-label="Say next" className="no-bar relative -mx-3 flex gap-2 overflow-x-auto px-3 sm:-mx-4 sm:px-4">
            {offers.map((text) => (
              <li key={text} className="shrink-0">
                <button
                  type="button"
                  onClick={() => void sendMessage(text)}
                  className="min-h-9 rounded-full border border-white/15 bg-white/[0.07] px-3 text-xs font-semibold text-stone-100 hover:border-orange-300/60 hover:bg-white/[0.14] sm:text-sm"
                >
                  {text}
                </button>
              </li>
            ))}
          </ul>
        )}
        {beside && cart !== null && cart.item_count > 0 && (
          <button
            type="button"
            onClick={props.onOpenCart}
            className="num flex min-h-10 w-full items-center gap-2.5 rounded-xl border border-orange-400/30 bg-leaf/20 px-3.5 text-left text-sm font-bold text-white hover:bg-leaf/30"
          >
            <ReceiptText aria-hidden="true" className="h-4 w-4 shrink-0 text-orange-300" />
            <span key={cart.version} className="pop min-w-0 flex-1 truncate">
              {plural(cart.item_count, "item")}, {rupees(cart.total_amount)}
            </span>
            <span className="text-orange-300 underline underline-offset-4">Review</span>
          </button>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="flex items-end gap-1 rounded-xl border border-white/15 bg-white/[0.08] p-1 focus-within:border-orange-400/80"
        >
          <label htmlFor="chat-input" className="sr-only">
            Message Genie
          </label>
          <textarea
            id="chat-input"
            ref={box}
            rows={1}
            maxLength={2000}
            placeholder={
              voice.transcribing
                ? "Transcribing…"
                : voice.listening
                  ? "Listening… Tap to stop"
                  : "Tell Genie what you want"
            }
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e: React.KeyboardEvent) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void sendMessage(input);
              }
            }}
            className="field-sizing-content max-h-32 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-3 py-2 text-white !shadow-none !outline-none placeholder:text-stone-400"
          />
          {voice.canListen && (
            <button
              type="button"
              disabled={sending || voice.transcribing}
              aria-pressed={voice.listening}
              aria-label={voice.transcribing ? "Transcribing voice" : voice.listening ? "Stop listening" : "Speak your order"}
              onClick={() => (voice.listening ? voice.stopListening() : voice.listen(language))}
              className={
                voice.listening
                  ? "working inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-leaf text-white"
                  : "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-stone-300 hover:bg-white/10 hover:text-white disabled:opacity-40"
              }
            >
              <Mic aria-hidden="true" className="h-5 w-5" />
            </button>
          )}
          {sending ? (
            <button
              type="button"
              onClick={() => running.current?.abort()}
              aria-label="Stop this reply"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-obsidian hover:bg-stone-200"
            >
              <Square aria-hidden="true" className="h-4 w-4 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Send"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-leaf text-white hover:bg-leaf-dark disabled:opacity-40"
            >
              <ArrowUp aria-hidden="true" className="h-5 w-5" strokeWidth={2.5} />
            </button>
          )}
        </form>
        {(voice.canListen || voice.canSpeak) && (
          <div className="flex flex-wrap items-center gap-x-4 text-xs text-stone-300 sm:text-sm">
            {voice.canListen && (
              <label className="inline-flex min-h-8 items-center gap-1.5">
                Speak in
                <select
                  value={language}
                  onChange={(e) => {
                    const next = e.target.value as VoiceLanguage;
                    setLanguage(next);
                    try {
                      localStorage.setItem(LANGUAGE_KEY, next);
                    } catch {
                      // Private windows can refuse storage.
                    }
                  }}
                  className="bg-transparent font-semibold text-white"
                >
                  <option value="en-IN" className="bg-obsidian text-white">English</option>
                  <option value="hi-IN" className="bg-obsidian text-white">हिन्दी</option>
                </select>
              </label>
            )}
            {voice.canSpeak && (
              <button
                type="button"
                aria-pressed={readAloud}
                onClick={() => {
                  if (readAloud) voice.stopSpeaking();
                  setReadAloud(!readAloud);
                }}
                className="inline-flex min-h-8 items-center gap-1.5 hover:text-white"
              >
                {readAloud ? <Volume2 aria-hidden="true" className="h-4 w-4 text-emerald-400" /> : <VolumeX aria-hidden="true" className="h-4 w-4" />}
                {readAloud ? "Reading replies aloud" : "Read replies aloud"}
              </button>
            )}
          </div>
        )}
      </div>
      <dialog ref={deleteDialog} aria-labelledby="delete-title" className="m-auto w-[min(92vw,26rem)] rounded-2xl border border-line bg-white p-6 text-ink">
        <h2 id="delete-title" className="sign text-2xl">
          Delete this chat?
        </h2>
        <p className="mt-2 text-soft">The messages are gone for good. Your cart and orders stay as they are.</p>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" autoFocus onClick={() => deleteDialog.current?.close()} className={quietButton}>
            Keep it
          </button>
          <button type="button" onClick={() => void deleteChat()} className="min-h-11 rounded-lg bg-chilli px-4 font-semibold text-white hover:brightness-90">
            Delete
          </button>
        </div>
      </dialog>
    </section>
  );
}
