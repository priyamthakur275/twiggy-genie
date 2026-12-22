import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Plus,
  Send,
  Wrench,
  XCircle,
} from "lucide-react";
import {
  api,
  streamChat,
  type ChatMessageItem,
  type ChatSessionSummary,
  type ToolTraceItem,
} from "../api";

interface ChatPanelProps {
  onCartOrOrdersChanged: () => void;
  aiConfigured: boolean | null;
}

/** Tools that change what the cart and order panels show. */
const CHANGES_CART_OR_ORDERS = new Set(["add_to_cart", "place_order", "cancel_order"]);

const STARTER_PROMPTS = [
  "Something spicy under ₹300 that arrives in 30 minutes",
  "Show me open restaurants near me",
  "Find me a quick lunch under ₹250",
  "Track my latest order",
];

function ToolTraceList({ items }: { items: ToolTraceItem[] }) {
  if (!items || items.length === 0) return null;
  return (
    <div className="mt-2.5 space-y-1.5">
      {items.map((t) => (
        <details
          key={t.id}
          className={`rounded-lg border px-2.5 py-1.5 text-xs ${
            t.is_error
              ? "border-red-200 bg-red-50/70 text-red-900"
              : "border-stone-200 bg-stone-50 text-stone-700"
          }`}
        >
          <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium">
            {t.is_error ? (
              <XCircle className="h-3.5 w-3.5 shrink-0 text-red-600" aria-hidden="true" />
            ) : t.data !== undefined ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
            ) : (
              <Wrench className="h-3.5 w-3.5 shrink-0 text-stone-500" aria-hidden="true" />
            )}
            <code className="text-[11px]">{t.name}</code>
            <span className="ml-auto text-[10px] font-normal text-stone-500">
              {t.is_error ? "blocked" : t.data !== undefined ? "done" : "running…"}
            </span>
          </summary>
          <pre className="mt-2 max-h-40 overflow-auto rounded bg-white p-2 text-[10px] leading-relaxed text-stone-700 ring-1 ring-stone-200">
            {JSON.stringify({ args: t.args, result: t.data }, null, 2)}
          </pre>
        </details>
      ))}
    </div>
  );
}

export function ChatPanel({ onCartOrOrdersChanged, aiConfigured }: ChatPanelProps) {
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api
      .listSessions()
      .then((res) => setSessions(res.sessions))
      .catch(() => {});
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  async function loadSession(id: string) {
    setChatError(null);
    try {
      const s = await api.getSession(id);
      setSessionId(s.id);
      setMessages(s.messages);
    } catch {
      setChatError("Could not load that chat session.");
    }
  }

  function startNewChat() {
    setSessionId(null);
    setMessages([]);
    setChatError(null);
  }

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setChatError(null);
    setInput("");
    setSending(true);

    const userMsg: ChatMessageItem = {
      id: `local-u-${Date.now()}`,
      role: "user",
      content: trimmed,
      created_at: new Date().toISOString(),
    };
    const assistantId = `local-a-${Date.now()}`;
    const assistantMsg: ChatMessageItem = {
      id: assistantId,
      role: "assistant",
      content: "",
      tool_trace: [],
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);

    let activeSession = sessionId;

    await streamChat(trimmed, sessionId, {
      onSession: (id) => {
        activeSession = id;
        setSessionId(id);
      },
      onText: (delta) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: m.content + delta } : m
          )
        );
      },
      onToolCall: (call) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  tool_trace: [...(m.tool_trace ?? []), call],
                }
              : m
          )
        );
      },
      onToolResult: (result) => {
        // Refresh right away, so the cart is live while Genie is still replying.
        if (!result.is_error && CHANGES_CART_OR_ORDERS.has(result.name)) onCartOrOrdersChanged();
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  tool_trace: (m.tool_trace ?? []).map((t) =>
                    t.id === result.id
                      ? { ...t, is_error: result.is_error, data: result.data }
                      : t
                  ),
                }
              : m
          )
        );
      },
      onDone: (done) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId && !m.content.trim()
              ? { ...m, content: done.message }
              : m
          )
        );
        setSending(false);
        onCartOrOrdersChanged();
        if (activeSession) {
          api
            .listSessions()
            .then((res) => setSessions(res.sessions))
            .catch(() => {});
        }
      },
      onError: (err) => {
        setChatError(`${err.message}`);
        setMessages((prev) =>
          prev.filter((m) => !(m.id === assistantId && !m.content && !(m.tool_trace?.length)))
        );
        setSending(false);
      },
    });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void sendMessage(input);
    }
  }

  return (
    <section
      aria-label="Genie conversation"
      className="flex h-[calc(100dvh-10.5rem)] min-h-[440px] flex-col rounded-2xl border border-stone-200 bg-white shadow-xs lg:h-[calc(100dvh-6.5rem)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-stone-200 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Bot className="h-4 w-4 shrink-0 text-[#c84b31]" aria-hidden="true" />
          <h2 className="shrink-0 text-sm font-semibold text-stone-900">
            Genie
          </h2>
          {sessions.length > 0 && (
            <select
              aria-label="Past chat sessions"
              value={sessionId ?? ""}
              onChange={(e) => {
                if (e.target.value) void loadSession(e.target.value);
                else startNewChat();
              }}
              className="ml-2 w-full min-w-0 max-w-[160px] truncate rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-xs text-stone-700"
            >
              <option value="">New chat</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          )}
        </div>
        <button
          type="button"
          onClick={startNewChat}
          className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-stone-200 px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          New
        </button>
      </div>

      {aiConfigured === false && (
        <div
          role="note"
          className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            No AI API key is configured on this server yet. You can still test
            your cart, preview, confirmations, and orders directly, or connect
            an external MCP client to <code>/mcp</code>.
          </span>
        </div>
      )}

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fdf0ec] text-[#c84b31]">
              <Bot className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="font-display mt-3 text-xl font-medium text-stone-900">
              What are you craving today?
            </h3>
            <p className="mt-1 max-w-sm text-xs text-stone-600">
              Genie uses the exact same MCP tools as Claude Desktop and Cursor.
              Every order requires your preview confirmation before placing.
            </p>
            <div className="mt-5 grid w-full max-w-md gap-2 sm:grid-cols-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="min-h-12 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-left text-xs text-stone-700 transition hover:border-[#c84b31]/40 hover:bg-[#fdf0ec]/50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <article
              key={m.id}
              className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                  m.role === "user"
                    ? "bg-stone-900 text-white"
                    : "border border-stone-200 bg-stone-50 text-stone-900"
                }`}
              >
                <p className="whitespace-pre-wrap break-words">
                  {m.content || (sending && m.role === "assistant" ? "Thinking…" : "")}
                </p>
                {m.role === "assistant" && m.tool_trace && (
                  <ToolTraceList items={m.tool_trace} />
                )}
              </div>
            </article>
          ))
        )}
        <div ref={endRef} />
      </div>

      {chatError && (
        <div
          role="alert"
          className="mx-4 mb-2 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{chatError}</span>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        className="flex items-end gap-2 border-t border-stone-200 p-3"
      >
        <label htmlFor="chat-input" className="sr-only">
          Message Genie
        </label>
        <textarea
          id="chat-input"
          rows={1}
          maxLength={2000}
          placeholder="Ask Genie for food, edit your cart, or confirm an order…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={sending}
          className="max-h-28 min-h-12 flex-1 resize-y rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-stone-900 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Send message"
          className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-[#c84b31] px-4 text-white transition hover:bg-[#b03f27] disabled:opacity-50"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
