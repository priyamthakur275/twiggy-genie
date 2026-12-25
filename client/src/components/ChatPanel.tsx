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
import { Notice, quietButton, RichText, rupees } from "./ui";

interface ChatPanelProps {
  /** Beside another page, in a narrow panel that can be closed. */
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
                className={`flex min-h-8 w-fit max-w-full cursor-pointer list-none items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium shadow-2xs hover:border-leaf hover:text-ink [&::-webkit-details-marker]:hidden sm:text-[0.85rem] ${
                  t.is_error && !noOrdersYet ? "border-chilli/40 bg-red-50 text-red-950" : "border-line bg-white text-soft"
                }`}
              >
                {running ? (
                  <span aria-hidden="true" className="working h-2 w-2 shrink-0 rounded-full bg-leaf ring-2 ring-leaf-pale" />
                ) : t.is_error && !noOrdersYet ? (
                  <X aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-chilli" />
                ) : (
                  <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rating" strokeWidth={2.75} />
                )}
                <span className="min-w-0 truncate">{label}</span>
                {/* The name of the MCP tool, where there is room. It is always in the details below. */}
                <code className="hidden shrink-0 rounded bg-steel px-1.5 py-0.5 text-[0.72rem] text-ink @lg:inline">{t.name}</code>
                {t.ms !== undefined && (
                  <span className="num shrink-0 rounded bg-steel px-1.5 py-0.5 text-[0.72rem] font-semibold text-soft">
                    {t.ms < 100 ? "under 0.1" : (t.ms / 1000).toFixed(1)} s
                  </span>
                )}
                <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 group-open:rotate-180" />
              </summary>
              <div className="my-1.5 rounded-lg border border-line bg-steel p-3">
                <p className="text-sm">
                  MCP tool <code className="font-semibold">{t.name}</code>
                </p>
                <pre className="mt-1.5 max-h-52 overflow-auto text-xs leading-relaxed">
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

/** The best dish of each restaurant in Genie's last search, as rows with an Add button. */
function foundDishes(trace: ToolTraceItem[]): Array<DishData & { restaurantName: string }> {
  if (trace.some((t) => t.name === "add_to_cart" || t.name === "preview_order")) return [];
  const search = lastResult(trace, "search_restaurants");
  const restaurants = (search?.restaurants?.length ? search.restaurants : (search?.alternatives ?? [])) as Array<{
    name: string;
    dishes: DishData[];
  }>;
  return restaurants.slice(0, 4).flatMap((r) => r.dishes.slice(0, 1).map((d) => ({ ...d, restaurantName: r.name })));
}

/** What people usually say next, from what Genie has just done. */
function nextSteps(trace: ToolTraceItem[]): string[] {
  const last = trace.filter((t) => !t.is_error && t.data).at(-1);
  const data = (last?.data ?? {}) as Result;
  if (last?.name === "search_restaurants" && data.total > 0) return ["Something cheaper", "Less spicy", "What arrives fastest?"];
  if (last?.name === "add_to_cart" && data.item_count > 0) return ["Show my order summary", "Make it two", "Add a dessert from the same place"];
  if (last?.name === "view_cart" && data.item_count > 0) return ["Show my order summary", "Make it cheaper"];
  if (last?.name === "place_order" && data.placed) return ["Where is my order?"];
  return [];
}

/** When the structured OrderSummary card is shown right below, keep the bubble concise instead of repeating the itemized bill. Raw API text stays untouched in state and history. */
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
  /** The words and cards of this chat. They grow after a reply too, for example when an order appears. */
  const written = useRef<HTMLDivElement>(null);
  /** On while the reader is at the end. Off once they scroll up or open a step. */
  const follow = useRef(true);
  const lastScroll = useRef({ top: 0, height: 0 });
  const box = useRef<HTMLTextAreaElement>(null);

  const voice = useVoice((text, isFinal) => {
    setInput(text);
    if (isFinal) void sendMessage(text, true);
  });

  // Cleared before sending, so the same message is never sent twice.
  const pending = useRef<string | null>(null);
  useEffect(() => {
    pending.current = props.ask;
    if (!props.ask) return;
    const timer = setTimeout(() => {
      const message = pending.current;
      pending.current = null;
      props.onAsked();
      // While Genie is still replying, keep the message in the box.
      if (message && sending) setInput(message);
      else if (message) void sendMessage(message);
    });
    return () => clearTimeout(timer);
  }, [props.ask]);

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

  /** A spoken message gets a spoken reply. */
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
          // Refresh right away, so the cart is live while Genie is still replying.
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
    const dishes = foundDishes(trace);
    const placed = lastResult(trace, "place_order");
    const waiting = placed?.placed === false ? placed : placed ? null : lastResult(trace, "preview_order");
    // The second yes comes in its own reply, and the cart still holds what it is about.
    const summary = placed || !waiting?.items ? cart : (waiting as PreviewData);
    const orderId = placed?.placed ? placed.order_id : lastResult(trace, "track_order")?.order_id;
    const order = orders.find((o) => o.order_id === orderId);
    const idle = isLast && !sending && !outdated;
    const showSummary = Boolean(idle && waiting && summary && summary.items?.length > 0);
    const bubbleText = showSummary && m.content ? concisePreviewText(m.content, Boolean(placed)) : m.content;

    return (
      <article key={m.id} aria-label="Genie" className="space-y-3">
        {trace.length > 0 && <Steps items={trace} />}
        {bubbleText ? (
          <div className="max-w-[44rem] rounded-2xl rounded-tl-sm border border-line bg-bubble px-4 py-3 text-base leading-relaxed text-ink">
            <RichText text={bubbleText} />
            {isLast && sending && (
              <span aria-hidden="true" className="working mt-2 flex gap-1">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-2 w-2 rounded-full bg-leaf" />
                ))}
              </span>
            )}
          </div>
        ) : (
          // A running step already says what is happening.
          isLast && sending && !trace.some((t) => t.data === undefined && !t.is_error) && (
            <p className="flex items-center gap-2.5 text-sm font-medium text-soft">
              <Genie mood="thinking" className="float h-8 w-8" />
              Genie is thinking…
            </p>
          )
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
        {order && (
          <section aria-label={`Order ${order.order_id}`} className="mnc-card max-w-2xl rounded-2xl border border-line bg-white p-4 sm:p-5">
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
  const next = !sending && !outdated && !error && lastReply?.role === "assistant" ? nextSteps(lastReply.tool_trace ?? []) : [];
  // While a summary waits for a yes, nothing else should ask for a tap.
  const waitsForYes = ["preview_order", "place_order"].includes((lastReply?.tool_trace ?? []).at(-1)?.name ?? "") && next.length === 0;
  // A question that was already asked in this chat is not offered again.
  const notAsked = pageAsks.filter((ask) => !messages.some((message) => message.role === "user" && message.content === ask));
  const offers = messages.length === 0 || sending || error || waitsForYes ? [] : next.length > 0 ? next : beside ? notAsked.slice(0, 3) : [];

  const iconButton =
    "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-stone-300 hover:bg-white/10 hover:text-white";

  return (
    <section
      aria-label="Chat with Genie"
      className={`flex flex-col overflow-hidden bg-white ${beside ? "h-full" : "mnc-card h-[calc(100dvh-8.75rem)] min-h-[26rem] lg:h-[calc(100dvh-6.5rem)] lg:rounded-2xl lg:border lg:border-line"}`}
    >
      {/* Sleek warm-charcoal (#1C1917) Genie concierge header */}
      <div className="flex items-center gap-3 bg-charcoal px-4 py-3 text-white sm:px-5">
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
          <Genie bare className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-extrabold tracking-tight text-white">Genie</p>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[0.68rem] font-semibold text-stone-200">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Live
            </span>
          </div>
          <select
            aria-label="Your chats"
            value={sessionId ?? ""}
            disabled={sending}
            onChange={(e) => (e.target.value ? void openSession(e.target.value) : startNewChat())}
            className="w-full max-w-xs truncate bg-transparent text-xs font-medium text-stone-300 focus:text-white"
          >
            <option value="" className="bg-white text-ink">New chat</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id} className="bg-white text-ink">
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

      <div
        ref={scroller}
        onScroll={(e) => {
          const { scrollTop: top, scrollHeight: height, clientHeight } = e.currentTarget;
          // A new card also moves the end away. Only a reader moves the text back down.
          if (height - top - clientHeight < 80) follow.current = true;
          else if (top < lastScroll.current.top && height >= lastScroll.current.height) follow.current = false;
          lastScroll.current = { top, height };
        }}
        onClickCapture={(e) => {
          if ((e.target as Element).closest("summary")) follow.current = false;
        }}
        className="flex-1 overflow-y-auto px-4 py-5 sm:px-7"
      >
        {aiConfigured === false && (
          <div className="mb-5">
            <Notice tone="info">Genie has no AI key on this server. You can still browse, fill your cart and order.</Notice>
          </div>
        )}
        {messages.length === 0 ? (
          <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-start py-2 sm:justify-center sm:py-6">
            <Genie className={beside ? "mb-2.5 h-11 w-11" : "mb-2.5 h-10 w-10 sm:mb-3 sm:h-14 sm:w-14"} />
            <h2 className={`sign max-w-[18ch] text-ink ${beside ? "text-2xl" : "text-[clamp(1.6rem,4vw,2.6rem)]"}`}>
              {isGuest ? "What do you feel like eating?" : `${firstName}, what do you feel like eating?`}
            </h2>
            <p className="mt-1.5 max-w-[52ch] text-sm text-soft sm:mt-2 sm:text-base">
              Ask in English, Hindi, or Hinglish. Diet, allergies, and budget are verified in code, and nothing is ordered until you say yes.
            </p>
            <ul className={`grid gap-2 sm:gap-2.5 ${beside ? "mt-4" : "mt-4 sm:mt-6 sm:grid-cols-2"}`}>
              {(beside ? pageAsks : startersFor(orders, new Date().getHours())).map((text) => (
                <li key={text}>
                  <button
                    type="button"
                    onClick={() => void sendMessage(text)}
                    className="flex h-full min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-line bg-ivory px-3.5 py-2.5 text-left text-sm leading-snug font-semibold text-ink hover:border-leaf hover:bg-leaf-pale hover:text-leaf sm:min-h-13 sm:px-4 sm:py-3 sm:text-base"
                  >
                    {text}
                    <ArrowUp aria-hidden="true" className="h-4 w-4 shrink-0 text-leaf" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div ref={written} className="space-y-6">
            {messages.map((m, i) =>
              m.role === "user" ? (
                <p
                  key={m.id}
                  className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-charcoal px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-white sm:text-base"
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

      <div className="space-y-2 border-t border-line px-3 pt-3 pb-3 sm:px-5">
        {error && (
          <Notice tone="error">
            {error}
            {failed && (
              <button type="button" onClick={() => void sendMessage(failed)} className="ml-2 min-h-9 font-semibold underline underline-offset-4">
                Try again
              </button>
            )}
          </Notice>
        )}
        {voice.problem && <Notice tone="error">{voice.problem}</Notice>}
        {offers.length > 0 && (
          <ul aria-label="Say next" className="no-bar relative -mx-3 flex gap-2 overflow-x-auto px-3 sm:-mx-5 sm:px-5">
            {offers.map((text) => (
              <li key={text} className="shrink-0">
                <button type="button" onClick={() => void sendMessage(text)} className="min-h-10 rounded-full border border-leaf/40 bg-white px-3.5 font-medium text-leaf hover:border-leaf hover:bg-leaf-pale">
                  {text}
                </button>
              </li>
            ))}
          </ul>
        )}
        {beside && cart !== null && cart.item_count > 0 && (
          <button type="button" onClick={props.onOpenCart} className="num flex min-h-11 w-full items-center gap-2.5 rounded-xl bg-leaf-pale px-3.5 text-left text-sm font-bold text-ink hover:bg-orange-100">
            <ReceiptText aria-hidden="true" className="h-4 w-4 shrink-0 text-leaf" />
            <span key={cart.version} className="pop min-w-0 flex-1 truncate">
              {plural(cart.item_count, "item")}, {rupees(cart.total_amount)}
            </span>
            <span className="text-leaf underline underline-offset-4">Review</span>
          </button>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="flex items-end gap-1 rounded-xl border-2 border-line bg-white p-1 focus-within:border-leaf"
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
                  : "Ask for food, or change your cart"
            }
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e: React.KeyboardEvent) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void sendMessage(input);
              }
            }}
            className="field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-3 py-2.5 !shadow-none !outline-none"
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
                  : "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-soft hover:bg-steel hover:text-ink disabled:opacity-40"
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
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-ink text-white hover:bg-slate-800"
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
          <div className="flex flex-wrap items-center gap-x-4 text-[0.95rem] text-soft">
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
                      // Private windows can refuse storage. The choice still works until the page closes.
                    }
                  }}
                  className="bg-transparent font-medium text-ink"
                >
                  <option value="en-IN">English</option>
                  <option value="hi-IN">हिन्दी</option>
                </select>
              </label>
            )}
            {voice.canSpeak && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <button
                  type="button"
                  aria-pressed={readAloud}
                  onClick={() => {
                    if (readAloud) voice.stopSpeaking();
                    setReadAloud(!readAloud);
                  }}
                  className="inline-flex min-h-8 items-center gap-1.5 hover:text-ink"
                >
                  {readAloud ? <Volume2 aria-hidden="true" className="h-4 w-4 text-leaf" /> : <VolumeX aria-hidden="true" className="h-4 w-4" />}
                  {readAloud ? "Reading replies aloud" : "Read replies aloud"}
                </button>
                {voice.speaking && (
                  <button
                    type="button"
                    onClick={() => voice.stopSpeaking()}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-leaf/40 bg-leaf-pale px-2.5 text-xs font-bold text-leaf hover:bg-leaf hover:text-white"
                  >
                    <Square aria-hidden="true" className="h-3 w-3 fill-current" />
                    Stop speaking
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      <dialog ref={deleteDialog} aria-labelledby="delete-title" className="m-auto w-[min(92vw,26rem)] rounded-2xl bg-white p-6 text-ink">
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
