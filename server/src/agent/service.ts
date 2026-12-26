import {
  jsonSchema,
  stepCountIs,
  streamText,
  tool,
  type JSONValue,
  type LanguageModel,
  type ModelMessage,
  type ToolSet,
} from "ai";
import { and, asc, desc, eq } from "drizzle-orm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ORDER_PENDING_TEXT } from "@twiggy/shared";
import type { DbClient } from "../db/index.js";
import { chatMessages, chatSessions } from "../db/schema.js";
import type { AuthContext } from "../auth/service.js";
import type { AppEnv } from "../config/env.js";
import { CommerceError } from "../commerce/errors.js";
import { findUsualDishes } from "./habits.js";
import { buildGenieSystemPrompt } from "./prompt.js";
import { cartClaimNotice } from "./cart-claims.js";
import { findUnsupportedClaims, formatGroundingNotice } from "./grounding.js";
import { formatQuickReply, matchQuickRequest } from "./quick.js";
import { cancelledReply, earlierOrderReply, isHindi, isYes, pendingReply, placedReply, plainSearchReply, plainStepFor } from "./without-ai.js";
import { cityWeatherSoon } from "../weather.js";
import { checkOrder, confirmationIdOf, findOrder, type FoundOrder, type PlacedOrder } from "./order-check.js";
import { classifyModelError, emptyReply, resolveLanguageModel } from "./provider.js";

export interface ToolTraceEntry {
  id: string;
  name: string;
  args: unknown;
  is_error: boolean;
  data: unknown;
}

export interface ModelUsage {
  model: string;
  input_tokens: number;
  output_tokens: number;
}

export type ChatSseEvent =
  | { event: "session"; data: { session_id: string } }
  | { event: "text"; data: { delta: string } }
  | { event: "tool_call"; data: { id: string; name: string; args: unknown } }
  | {
      event: "tool_result";
      data: { id: string; name: string; is_error: boolean; data: unknown };
    }
  | {
      event: "done";
      data: { message: string; tool_calls: number; latency_ms: number; usage: ModelUsage[] };
    }
  | { event: "error"; data: { code: string; message: string } };

export interface RunGenieTurnOptions {
  db: DbClient;
  appEnv: AppEnv;
  auth: AuthContext;
  rawToken: string;
  mcpUrl: string;
  message: string;
  sessionId?: string;
  /** Set when the user pressed the button under an order summary. */
  confirmationId?: string;
  modelOverride?: LanguageModel;
  maxSteps?: number;
  emit: (event: ChatSseEvent) => void;
  /** Aborted when the user stops the reply. No tool runs after that. */
  signal?: AbortSignal;
}

const DEFAULT_MAX_STEPS = 10;
const MODEL_TIMEOUT_MS = 90_000;

function extractJsonToolResult(raw: unknown): {
  isError: boolean;
  data: unknown;
} {
  const r = raw as {
    isError?: boolean;
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: Record<string, unknown>;
  };
  const isError = Boolean(r.isError);
  if (!isError && r.structuredContent) {
    return { isError: false, data: r.structuredContent };
  }
  const text = (r.content ?? []).map((c) => c.text ?? "").join("\n").trim();
  if (!text) return { isError, data: null };
  try {
    return { isError, data: JSON.parse(text) };
  } catch {
    return { isError, data: { message: text } };
  }
}

/** Tool results are replayed for this many recent replies. Older ones keep only their text. */
const REPLIES_WITH_TOOL_RESULTS = 4;

/**
 * Turns saved chat rows into model messages, with earlier tool calls as real tool messages.
 * The model needs them to know dish ids and confirmation ids from previous replies. They must
 * not be pasted into the assistant's text, because models copy that format and invent results.
 */
function toModelMessages(rows: Array<typeof chatMessages.$inferSelect>): ModelMessage[] {
  const recent = rows.slice(-24);
  const firstUser = recent.findIndex((row) => row.role === "user");
  const replies = recent.filter((row) => row.role === "assistant");
  const withTools = new Set(replies.slice(-REPLIES_WITH_TOOL_RESULTS));

  return recent.slice(firstUser).flatMap((row): ModelMessage[] => {
    if (row.role === "user") return [{ role: "user", content: row.content }];
    const text: ModelMessage = { role: "assistant", content: row.content };
    const trace = (row.toolTrace ?? []) as unknown as ToolTraceEntry[];
    if (trace.length === 0 || !withTools.has(row)) return [text];
    return [
      {
        role: "assistant",
        content: trace.map((t) => ({
          type: "tool-call",
          toolCallId: t.id,
          toolName: t.name,
          input: t.args ?? {},
        })),
      },
      {
        role: "tool",
        content: trace.map((t) => ({
          type: "tool-result",
          toolCallId: t.id,
          toolName: t.name,
          output: { type: "json", value: (t.data ?? null) as JSONValue },
        })),
      },
      text,
    ];
  });
}

const NO_AI_CODES = new Set(["MODEL_QUOTA_EXCEEDED", "MODEL_BUSY", "MODEL_TIMEOUT", "MODEL_UNAVAILABLE", "MODEL_NETWORK_ERROR", "MODEL_EMPTY"]);

/** An order summary can be used for this long, so a yes is not about anything older. */
const SUMMARY_LIFETIME_MS = 10 * 60 * 1000;

/** True when the last reply showed an order summary that is still waiting for a yes. */
function hasOpenConfirmation(row: typeof chatMessages.$inferSelect | undefined): boolean {
  const trace = (row?.toolTrace ?? []) as unknown as ToolTraceEntry[];
  const last = trace.filter((t) => !t.is_error && (t.name === "preview_order" || t.name === "place_order")).at(-1);
  return Boolean((last?.data as { confirmation_id?: string; placed?: boolean } | null)?.confirmation_id) && (last?.data as { placed?: boolean }).placed !== true;
}

const CANCEL_NEGATION =
  /\b(no|nope|nah|don'?t|do not|never|not|wait|stop|keep|maybe|unsure|nahi|nahin|mat|rehne)\b|नहीं|मत/i;
const CANCEL_YES =
  /^\s*(?:yes|yeah|yep|yup|sure|ok(?:ay)?|confirm(?:ed)?|go ahead|haan?|han|haa|ji|हाँ|हां|जी)(?:[\s,.!]+(?:please|yes|sure|ji|go ahead|do it|cancel(?: (?:it|that|this|the order|my order|order|kar ?do|kardo|ORD-[A-Z0-9-]+))?|रद्द कर ?दो|ऑर्डर रद्द कर ?दो|कर ?दो|kar ?do|kardo|ORD-[A-Z0-9-]+))*[\s.!]*$/i;

/** Returns true only when the message is a clear yes for cancelling `targetOrderId`. */
function isClearCancelYes(message: string, targetOrderId: string): boolean {
  const trimmed = message.trim();
  if (!trimmed || trimmed.includes("?") || CANCEL_NEGATION.test(trimmed)) return false;
  const mentionedOrders = trimmed.match(/\bORD-[A-Z0-9-]+\b/gi) ?? [];
  if (mentionedOrders.some((id) => id.toUpperCase() !== targetOrderId.toUpperCase())) return false;
  return CANCEL_YES.test(trimmed);
}

/** Order ID awaiting user confirmation to cancel from the immediately preceding assistant reply. */
function pendingCancelOrderId(row: typeof chatMessages.$inferSelect | undefined): string | null {
  const trace = (row?.toolTrace ?? []) as unknown as ToolTraceEntry[];
  const last = trace.filter((t) => t.name === "cancel_order").at(-1);
  if (!last || errorOf(last) !== "CANCEL_REQUIRES_USER_CONFIRMATION") return null;
  const orderId = (last.data as { order_id?: string } | null)?.order_id?.trim();
  return orderId || null;
}

function pendingCancelQuestion(trace: ToolTraceEntry[]): { orderId: string; question: string } | null {
  const blocked = trace
    .filter((t) => t.name === "cancel_order" && errorOf(t) === "CANCEL_REQUIRES_USER_CONFIRMATION")
    .at(-1);
  const orderId = (blocked?.data as { order_id?: string } | null)?.order_id?.trim();
  if (!orderId) return null;
  return { orderId, question: `Are you sure you want to cancel ${orderId}?` };
}

const hasCancelQuestion = (text: string, orderId: string) =>
  text.toUpperCase().includes(orderId.toUpperCase()) && /sure.*cancel|cancel.*\?/i.test(text);

/** Set when the answer to place_order was lost, and the database cannot tell yet whether there is an order. */
const STATUS_UNKNOWN = "ORDER_STATUS_UNKNOWN";
const errorOf = (entry: { data: unknown } | undefined) => (entry?.data as { error?: string } | null | undefined)?.error;

/** A place_order call of which nobody knows yet what it did. */
const findLostCall = (trace: ToolTraceEntry[] | null): ToolTraceEntry | null =>
  (trace ?? []).filter((t) => t.name === "place_order" && errorOf(t) === STATUS_UNKNOWN).at(-1) ?? null;

/** False when place_order did not say clearly whether it ordered. A server fault is not a clear answer. */
function isClearAnswer({ isError, data }: ReturnType<typeof extractJsonToolResult>): boolean {
  if (!isError) return typeof (data as { placed?: unknown } | null)?.placed === "boolean";
  return data !== null && errorOf({ data }) !== STATUS_UNKNOWN && errorOf({ data }) !== "INTERNAL_ERROR";
}

/** The placed order in this turn's tool results, if there is one. */
function findPlacedOrder(trace: ToolTraceEntry[]) {
  for (const entry of trace) {
    const data = entry.data as { placed?: boolean; order?: PlacedOrder } | null;
    if (entry.name === "place_order" && data?.placed && data.order) return data.order;
  }
  return null;
}

/**
 * Ensures the target session exists and belongs to `auth.userId`.
 * Returns 404 CommerceError if a foreign or missing session_id is supplied.
 */
async function resolveOrCreateSession(
  db: DbClient,
  userId: string,
  sessionId: string | undefined,
  firstMessage: string
): Promise<{ id: string; isNew: boolean }> {
  if (sessionId) {
    const [existing] = await db
      .select({ id: chatSessions.id })
      .from(chatSessions)
      .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, userId)))
      .limit(1);

    if (!existing) {
      throw new CommerceError("Chat session not found.", 404, "SESSION_NOT_FOUND");
    }
    return { id: existing.id, isNew: false };
  }

  const title =
    firstMessage.trim().slice(0, 60) + (firstMessage.trim().length > 60 ? "…" : "");
  const [created] = await db
    .insert(chatSessions)
    .values({ userId, title: title || "New order chat" })
    .returning({ id: chatSessions.id });

  if (!created) {
    throw new CommerceError("Could not create chat session.", 500, "SESSION_ERROR");
  }
  return { id: created.id, isNew: true };
}

/**
 * Runs one Genie turn over the app's own `/mcp` Streamable HTTP endpoint.
 *
 * Key invariants enforced in code (not just the prompt):
 * - Zero direct imports of commerce operations; every action goes through `/mcp`
 *   with the authenticated user's bearer token.
 * - Confirmation gate (H-10 / D-13): any `confirmation_id` issued during the current
 *   user message (by `preview_order` or by a step-1 `place_order` returning `placed: false`)
 *   is tracked in `issuedInCurrentTurn` and CANNOT be passed to `place_order` until the
 *   user replies in a subsequent message.
 * - Tool steps capped at `maxSteps` (default 10).
 */
export async function runGenieTurn(opts: RunGenieTurnOptions): Promise<void> {
  const started = Date.now();
  const maxSteps = opts.maxSteps ?? DEFAULT_MAX_STEPS;

  // Validate session ownership BEFORE opening MCP or invoking any model.
  const session = await resolveOrCreateSession(
    opts.db,
    opts.auth.userId,
    opts.sessionId,
    opts.message
  );
  opts.emit({ event: "session", data: { session_id: session.id } });

  // Persist user message immediately so turn history stays truthful even on model error.
  await opts.db.insert(chatMessages).values({
    sessionId: session.id,
    role: "user",
    content: opts.message,
  });

  // Load conversation history (oldest to newest, capped at last 24 messages).
  const historyRows = await opts.db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.sessionId, session.id))
    .orderBy(asc(chatMessages.createdAt));

  const modelMessages = toModelMessages(historyRows);
  const lastReply = historyRows.filter((row) => row.role === "assistant").at(-1);
  const pendingCancelOrder = pendingCancelOrderId(lastReply);

  // Whole-message shortcuts (cart, order status, order summary) need no AI key.
  const quick = opts.confirmationId ? null : matchQuickRequest(opts.message);

  // Resolve model first so missing API key fails cleanly before spinning up MCP.
  let model: LanguageModel | null = null;
  if (!opts.confirmationId && !quick) {
    try {
      model = resolveLanguageModel(opts.appEnv, opts.modelOverride);
    } catch (err) {
      const classified = classifyModelError(err);
      opts.emit({ event: "error", data: classified });
      return;
    }
  }

  // Connect to THIS app's own `/mcp` Streamable HTTP endpoint using the user's token.
  const mcpClient = new Client({
    name: "twiggy-genie-agent",
    version: "1.0.0",
  });
  const transport = new StreamableHTTPClientTransport(new URL(opts.mcpUrl), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${opts.rawToken}`,
      },
    },
  });

  const toolTrace: ToolTraceEntry[] = [];
  // Code-enforced same-turn confirmation gate (H-10 / D-13).
  const issuedInCurrentTurn = new Set<string>();
  let toolCallSeq = 0;
  let fullText = "";

  async function saveReply(content: string) {
    await opts.db.insert(chatMessages).values({
      sessionId: session.id,
      role: "assistant",
      content,
      toolTrace: toolTrace as unknown as Array<Record<string, unknown>>,
    });
    await opts.db
      .update(chatSessions)
      .set({ updatedAt: new Date() })
      .where(eq(chatSessions.id, session.id));
  }

  function emitDone(message: string, usage: ModelUsage[] = []) {
    opts.emit({
      event: "done",
      data: { message, tool_calls: toolTrace.length, latency_ms: Date.now() - started, usage },
    });
  }

  /** Tool calls that are still working. An order can be placed after the AI has failed or the user has stopped. */
  const working = new Set<Promise<unknown>>();

  /**
   * Calls one MCP tool. If place_order gives no clear answer, the database is asked what it did.
   * It is never sent again: only the user may decide that, after checking the Orders page.
   */
  async function askMcp(name: string, args: Record<string, unknown>): Promise<ReturnType<typeof extractJsonToolResult>> {
    const askedAt = new Date();
    try {
      const answer = extractJsonToolResult(await mcpClient.callTool({ name, arguments: args }));
      if (name !== "place_order" || isClearAnswer(answer)) return answer;
    } catch (err) {
      if (name !== "place_order") throw err;
      console.error(`[Genie] The answer to place_order was lost. ${err instanceof Error ? err.message : err}`);
    }
    const found = await checkOrder(opts.db, opts.auth.userId, confirmationIdOf(args));
    if (found === "unknown") return { isError: true, data: { error: STATUS_UNKNOWN, message: ORDER_PENDING_TEXT } };
    if (found === "none") return { isError: true, data: { error: "ORDER_NOT_PLACED", message: "This call did not place an order. The database was checked." } };
    // An order from before the call does not count: its id has only been used again.
    if (found.placed_at < askedAt) return { isError: true, data: { error: "CONFIRMATION_ALREADY_USED", message: `This order was made earlier as ${found.order_id}.` } };
    const { order_id, total_amount, eta_minutes, delivery_address } = found;
    return { isError: false, data: { placed: true, order_id, order: { order_id, total_amount, eta_minutes, delivery_address } } };
  }

  /** Calls one MCP tool as this user, and records it for the page and the chat history. */
  function callTool(callId: string, name: string, args: Record<string, unknown>) {
    const call = recordTool(callId, name, args);
    working.add(call);
    return call.finally(() => working.delete(call));
  }

  async function recordTool(callId: string, name: string, args: Record<string, unknown>) {
    const parsed = await askMcp(name, args);
    toolTrace.push({ id: callId, name, args, is_error: parsed.isError, data: parsed.data });
    opts.emit({ event: "tool_result", data: { id: callId, name, is_error: parsed.isError, data: parsed.data } });
    return parsed;
  }

  /** Every model is busy: search or track by plain rules, so the user is not left with nothing. */
  async function answerWithoutAi(code: string): Promise<string | null> {
    if (!NO_AI_CODES.has(code) || toolTrace.length > 0 || fullText || opts.signal?.aborted) return null;
    try {
      const summaryWaits = hasOpenConfirmation(lastReply);
      if (summaryWaits || isYes(opts.message)) {
        const since = summaryWaits ? lastReply!.createdAt : new Date(Date.now() - SUMMARY_LIFETIME_MS);
        const order = await findOrder(opts.db, opts.auth.userId, { since });
        if (order) {
          return `${earlierOrderReply(order, isHindi(opts.message))} My AI is busy right now. For another order, press Review order in your cart.`;
        }
        return "Nothing is ordered yet. My AI is busy, so I cannot read your answer. To place the order, press Review order in your cart.";
      }
      const step = await plainStepFor(opts.db, opts.message);
      if (!step) return null;
      const callId = `plain_${Date.now()}`;
      opts.emit({ event: "tool_call", data: { id: callId, name: step.tool, args: step.args } });
      const { isError, data } = await callTool(callId, step.tool, step.args);
      if (isError) return null;
      return step.tool === "track_order" ? "My AI is busy right now, but here is your latest order." : plainSearchReply(opts.message, data ?? {});
    } catch {
      return null;
    }
  }

  /** The order that this reply has placed, if there is one, as it is now. */
  async function orderOfThisReply(): Promise<FoundOrder | null> {
    const placed = findPlacedOrder(toolTrace);
    if (!placed) return null;
    // If the database cannot be read now, the answer from place_order is still true.
    const now = await findOrder(opts.db, opts.auth.userId, { orderId: placed.order_id }).catch(() => null);
    return now ?? { ...placed, status: "PLACED", placed_at: new Date() };
  }

  /** An earlier reply in this chat could not say whether there is an order. This says what is known now. */
  async function earlierLostOrder(): Promise<string | null> {
    const hindi = isHindi(opts.message);
    const replies = historyRows.filter((row) => row.role === "assistant");
    const at = replies.map((row) => Boolean(findLostCall(row.toolTrace as unknown as ToolTraceEntry[] | null))).lastIndexOf(true);
    if (at < 0) return null;
    const lost = findLostCall(replies[at]!.toolTrace as unknown as ToolTraceEntry[])!;
    const found = await checkOrder(opts.db, opts.auth.userId, confirmationIdOf(lost.args));
    if (found === "none") return null;
    if (found === "unknown") return pendingReply(hindi);
    const alreadyTold = replies.slice(at + 1).some((row) => row.content.includes(found.order_id));
    return alreadyTold ? null : earlierOrderReply(found, hindi);
  }

  /** Ends the reply by saying that the order is not certain. It is no error, because an error offers "Try again". */
  async function endAsPending() {
    const notice = pendingReply(isHindi(opts.message));
    opts.emit({ event: "text", data: { delta: fullText ? `\n\n${notice}` : notice } });
    const message = [fullText.trim(), notice].filter(Boolean).join("\n\n");
    // The database may be what has failed, and the user must get the answer all the same.
    await saveReply(message).catch((err: Error) => console.error(`[Genie] The reply was not saved. ${err.message}`));
    emitDone(message);
  }

  /** An order from before this reply, when place_order was refused because its summary was already used. */
  async function orderAlreadyMade(): Promise<FoundOrder | null> {
    const refused = toolTrace.filter((t) => t.name === "place_order" && t.is_error).at(-1);
    return refused ? findOrder(opts.db, opts.auth.userId, { confirmationId: confirmationIdOf(refused.args) }) : null;
  }

  /** Adds the order to a reply that does not mention it, because the AI failed or forgot. */
  function withOrder(text: string, order: FoundOrder): string {
    if (text.includes(order.order_id)) return text;
    const hindi = isHindi(opts.message);
    const notice = order.status === "CANCELLED" ? cancelledReply(order.order_id, hindi) : placedReply({ placed: true, order }, false, hindi);
    opts.emit({ event: "text", data: { delta: text ? `\n\n${notice}` : notice } });
    return [text, notice].filter(Boolean).join("\n\n");
  }

  /**
   * The model can fail after a tool has already changed something. If an order was placed,
   * the user must hear about it, or they will order again.
   */
  async function handleFailure(err: unknown) {
    // The user sees a simple message, so the real reason must be in the server log.
    const reason = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    console.error(
      `[Genie] Reply failed after ${Date.now() - started} ms and ${toolTrace.length} tool calls. ${reason.slice(0, 500)}`
    );
    // Only when every tool has finished is it known whether there is an order.
    await Promise.allSettled(working);
    const order = await orderOfThisReply();
    if (order) {
      const message = withOrder(fullText.trim(), order);
      await saveReply(message);
      emitDone(message);
      return;
    }
    if (findLostCall(toolTrace)) return endAsPending();
    const classified = classifyModelError(err);
    const earlier = await orderAlreadyMade();
    const notice = earlier ? earlierOrderReply(earlier, isHindi(opts.message)) : await earlierLostOrder();
    if (notice) {
      opts.emit({ event: "text", data: { delta: fullText ? `\n\n${notice}` : notice } });
      await saveReply([fullText.trim(), notice].filter(Boolean).join("\n\n"));
      opts.emit({ event: "error", data: classified });
      return;
    }
    const plain = await answerWithoutAi(classified.code);
    if (plain) {
      opts.emit({ event: "text", data: { delta: plain } });
      await saveReply(plain);
      // Still an error: a plain search is not an answer from the AI, and the evals must not count it.
      opts.emit({ event: "error", data: { ...classified, message: "Genie's AI is busy. Try again in a minute, or use the menus and your cart as usual." } });
      return;
    }
    await saveReply(
      [fullText.trim(), opts.signal?.aborted ? "(You stopped this reply. No order was placed.)" : "(The AI model stopped before finishing this reply. No order was placed.)"]
        .filter(Boolean)
        .join("\n\n")
    );
    opts.emit({ event: "error", data: classified });
  }

  try {
    await mcpClient.connect(transport);

    if (quick) {
      // An order that was lost on the way is what the user asks about, not the one before it.
      const lost = quick.tool === "track_order" ? await earlierLostOrder() : null;
      if (lost) {
        opts.emit({ event: "text", data: { delta: lost } });
        await saveReply(lost);
        emitDone(lost);
        return;
      }
      const callId = `quick_${Date.now()}`;
      opts.emit({ event: "tool_call", data: { id: callId, name: quick.tool, args: {} } });
      const { isError, data } = await callTool(callId, quick.tool, {});
      fullText = formatQuickReply(quick, isError, data);
      opts.emit({ event: "text", data: { delta: fullText } });
      await saveReply(fullText);
      emitDone(fullText, []);
      return;
    }

    if (opts.confirmationId || !model) {
      const args = { confirmation_id: opts.confirmationId ?? "" };
      const callId = `button_${Date.now()}`;
      opts.emit({ event: "tool_call", data: { id: callId, name: "place_order", args } });
      const { isError, data } = await callTool(callId, "place_order", args);
      if (findLostCall(toolTrace)) return await endAsPending();
      fullText = placedReply((data ?? {}) as Record<string, unknown>, isError, isHindi(lastReply?.content ?? ""));
      opts.emit({ event: "text", data: { delta: fullText } });
      await saveReply(fullText);
      emitDone(fullText);
      return;
    }

    const [{ tools: mcpTools }, usuals, weather] = await Promise.all([
      mcpClient.listTools(),
      findUsualDishes(opts.db, opts.auth.userId, opts.auth.profile.city),
      cityWeatherSoon(opts.auth.profile.city),
    ]);
    const mcpInstructions = mcpClient.getInstructions();
    const systemPrompt = buildGenieSystemPrompt(
      opts.auth.profile,
      mcpInstructions,
      usuals,
      new Date(),
      weather,
      opts.message
    );

    const aiTools: ToolSet = {};
    for (const mcpTool of mcpTools) {
      const toolName = mcpTool.name;
      aiTools[toolName] = tool({
        description: mcpTool.description ?? toolName,
        inputSchema: jsonSchema<Record<string, unknown>>(
          (mcpTool.inputSchema as Record<string, unknown>) ?? {
            type: "object",
            properties: {},
          }
        ),
        execute: async (args, execOpts) => {
          if (opts.signal?.aborted) throw new Error("Stopped by the user");
          const callId = execOpts.toolCallId || `call_${++toolCallSeq}`;
          opts.emit({
            event: "tool_call",
            data: { id: callId, name: toolName, args },
          });

          // --- CODE-ENFORCED CANCEL CONFIRMATION GATE (web Genie only) ---
          if (toolName === "cancel_order") {
            const targetOrderId =
              typeof args?.order_id === "string" ? args.order_id.trim() : "";
            const confirmedForSameOrder =
              Boolean(targetOrderId) &&
              Boolean(pendingCancelOrder) &&
              pendingCancelOrder!.toUpperCase() === targetOrderId.toUpperCase() &&
              isClearCancelYes(opts.message, targetOrderId);
            if (targetOrderId && !confirmedForSameOrder) {
              const declined = CANCEL_NEGATION.test(opts.message) || opts.message.includes("?");
              const blocked = declined
                ? {
                    error: "CANCEL_DECLINED_BY_USER",
                    order_id: targetOrderId,
                    message: `Blocked: the user did not confirm cancelling ${targetOrderId}. Leave the order as it is and let them know it has not been cancelled.`,
                  }
                : {
                    error: "CANCEL_REQUIRES_USER_CONFIRMATION",
                    order_id: targetOrderId,
                    message: `Blocked: before cancelling ${targetOrderId}, ask the user: "Are you sure you want to cancel ${targetOrderId}?" and wait for their clear yes in their next message.`,
                  };
              toolTrace.push({
                id: callId,
                name: toolName,
                args,
                is_error: true,
                data: blocked,
              });
              opts.emit({
                event: "tool_result",
                data: {
                  id: callId,
                  name: toolName,
                  is_error: true,
                  data: blocked,
                },
              });
              return blocked;
            }
          }

          // --- CODE-ENFORCED CONFIRMATION GATE (H-10 / D-13) ---
          if (toolName === "place_order") {
            const confId =
              typeof args?.confirmation_id === "string"
                ? args.confirmation_id.trim()
                : "";
            if (confId && issuedInCurrentTurn.has(confId)) {
              const blocked = {
                error: "CONFIRMATION_REQUIRES_USER_REPLY",
                message:
                  "Blocked: this confirmation_id was issued while answering the current message. Show the user the full order summary (items, total, address, ETA, and any warnings) and wait for their clear yes in a new message before calling place_order.",
              };
              toolTrace.push({
                id: callId,
                name: toolName,
                args,
                is_error: true,
                data: blocked,
              });
              opts.emit({
                event: "tool_result",
                data: {
                  id: callId,
                  name: toolName,
                  is_error: true,
                  data: blocked,
                },
              });
              return blocked;
            }
          }

          const parsed = await callTool(callId, toolName, args ?? {});

          // Record any confirmation_id issued during this turn so it cannot be
          // redeemed before the user replies in a subsequent message.
          if (!parsed.isError && parsed.data && typeof parsed.data === "object") {
            const obj = parsed.data as Record<string, unknown>;
            if (
              toolName === "preview_order" &&
              typeof obj.confirmation_id === "string"
            ) {
              issuedInCurrentTurn.add(obj.confirmation_id);
            } else if (
              toolName === "place_order" &&
              obj.placed === false &&
              typeof obj.confirmation_id === "string"
            ) {
              issuedInCurrentTurn.add(obj.confirmation_id);
            }
          }

          return parsed.data;
        },
      });
    }

    const result = streamText({
      model,
      system: systemPrompt,
      messages: modelMessages,
      tools: aiTools,
      // After a lost place_order the AI gets no more steps, so it can neither try again nor guess.
      stopWhen: [stepCountIs(maxSteps), () => findLostCall(toolTrace) !== null],
      // withBackup has already tried three times.
      maxRetries: 1,
      abortSignal: AbortSignal.any([AbortSignal.timeout(MODEL_TIMEOUT_MS), ...(opts.signal ? [opts.signal] : [])]),
    });

    let streamError: unknown = null;

    for await (const part of result.fullStream) {
      if (part.type === "text-delta") {
        fullText += part.text;
        opts.emit({ event: "text", data: { delta: part.text } });
      } else if (part.type === "error") {
        streamError = part.error;
      } else if (part.type === "abort") {
        streamError = new Error(opts.signal?.aborted ? "Stopped by the user" : "Model timeout");
      }
    }

    if (streamError) {
      await handleFailure(streamError);
      return;
    }

    const order = await orderOfThisReply();
    if (!order && findLostCall(toolTrace)) {
      await endAsPending();
      return;
    }
    if (!fullText.trim() && toolTrace.length === 0) {
      await handleFailure(emptyReply());
      return;
    }

    const baseText =
      (order ? withOrder(fullText.trim(), order) : fullText.trim()) ||
      (toolTrace.length > 0
        ? "I completed those steps. Let me know how you'd like to proceed."
        : "");

    // Catch unsupported catalogue dishes or ₹ amounts without hiding the reply or touching the cart.
    const allCalls = [...historyRows.flatMap((row) => (row.toolTrace ?? []) as unknown as ToolTraceEntry[]), ...toolTrace];
    const userMessages = historyRows
      .filter((row) => row.role === "user")
      .map((row) => row.content);
    const unsupported = findUnsupportedClaims({
      reply: baseText,
      toolResults: allCalls.map((t) => t.data),
      toolArgs: allCalls.map((t) => t.args),
      userMessages,
      profile: opts.auth.profile,
      usualDishes: usuals,
    });
    let finalText = baseText;
    if (unsupported.dishes.length > 0 || unsupported.prices.length > 0) {
      const notice = formatGroundingNotice(unsupported.dishes, unsupported.prices, opts.message);
      console.warn(
        `[Genie] Grounding warning: ungrounded items in reply for session ${session.id}: ${[...unsupported.dishes, ...unsupported.prices].join(", ")}`
      );
      opts.emit({ event: "text", data: { delta: `\n\n${notice}` } });
      finalText = `${baseText}\n\n${notice}`;
    }
    const cartNotice = cartClaimNotice(baseText, toolTrace);
    if (cartNotice) {
      console.warn(`[Genie] The reply claimed a cart change that no tool made, in session ${session.id}`);
      opts.emit({ event: "text", data: { delta: `\n\n${cartNotice}` } });
      finalText = `${finalText}\n\n${cartNotice}`;
    }
    const cancelPrompt = pendingCancelQuestion(toolTrace);
    if (cancelPrompt && !hasCancelQuestion(finalText, cancelPrompt.orderId)) {
      opts.emit({ event: "text", data: { delta: `\n\n${cancelPrompt.question}` } });
      finalText = `${finalText}\n\n${cancelPrompt.question}`;
    }

    await saveReply(finalText);
    const steps = await result.steps;
    emitDone(
      finalText,
      steps.map((step) => ({
        model: step.response.modelId,
        input_tokens: step.usage.inputTokens ?? 0,
        output_tokens: step.usage.outputTokens ?? 0,
      }))
    );
  } catch (err) {
    await handleFailure(err);
  } finally {
    await transport.close().catch(() => {});
    await mcpClient.close().catch(() => {});
  }
}

export async function listChatSessionsForUser(db: DbClient, userId: string) {
  return db
    .select({
      id: chatSessions.id,
      title: chatSessions.title,
      created_at: chatSessions.createdAt,
      updated_at: chatSessions.updatedAt,
    })
    .from(chatSessions)
    .where(eq(chatSessions.userId, userId))
    .orderBy(desc(chatSessions.updatedAt));
}

export async function getChatSessionForUser(
  db: DbClient,
  userId: string,
  sessionId: string
) {
  const [session] = await db
    .select()
    .from(chatSessions)
    .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, userId)))
    .limit(1);

  if (!session) {
    throw new CommerceError("Chat session not found.", 404, "SESSION_NOT_FOUND");
  }

  const messages = await db
    .select({
      id: chatMessages.id,
      role: chatMessages.role,
      content: chatMessages.content,
      tool_trace: chatMessages.toolTrace,
      created_at: chatMessages.createdAt,
    })
    .from(chatMessages)
    .where(eq(chatMessages.sessionId, session.id))
    .orderBy(asc(chatMessages.createdAt));

  return {
    id: session.id,
    title: session.title,
    created_at: session.createdAt.toISOString(),
    updated_at: session.updatedAt.toISOString(),
    messages: messages.map((m) => ({
      ...m,
      created_at: m.created_at.toISOString(),
    })),
  };
}

export async function deleteChatSessionForUser(
  db: DbClient,
  userId: string,
  sessionId: string
): Promise<void> {
  const deleted = await db
    .delete(chatSessions)
    .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, userId)))
    .returning({ id: chatSessions.id });

  if (deleted.length === 0) {
    throw new CommerceError("Chat session not found.", 404, "SESSION_NOT_FOUND");
  }
}
