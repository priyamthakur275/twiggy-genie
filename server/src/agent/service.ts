import {
  jsonSchema,
  stepCountIs,
  streamText,
  tool,
  type LanguageModel,
  type ModelMessage,
  type ToolSet,
} from "ai";
import { and, asc, desc, eq } from "drizzle-orm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { DbClient } from "../db/index.js";
import { chatMessages, chatSessions } from "../db/schema.js";
import type { AuthContext } from "../auth/service.js";
import type { AppEnv } from "../config/env.js";
import { CommerceError } from "../commerce/errors.js";
import { buildGenieSystemPrompt } from "./prompt.js";
import { classifyModelError, resolveLanguageModel } from "./provider.js";

export interface ToolTraceEntry {
  id: string;
  name: string;
  args: unknown;
  is_error: boolean;
  data: unknown;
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
      data: { message: string; tool_calls: number; latency_ms: number };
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
  modelOverride?: LanguageModel;
  maxSteps?: number;
  emit: (event: ChatSseEvent) => void;
}

const DEFAULT_MAX_STEPS = 10;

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

/**
 * Produces a compact summary of tool calls from earlier assistant turns so the
 * LLM retains confirmation_ids, dish_ids, restaurant_ids, and order_ids across turns.
 */
function summarizeToolTrace(trace: Array<Record<string, unknown>> | null): string {
  if (!trace || trace.length === 0) return "";
  const lines: string[] = [];
  for (const t of trace) {
    const name = String(t.name ?? "");
    const data = t.data as Record<string, unknown> | null | undefined;
    if (!data || typeof data !== "object") continue;
    if (t.is_error) {
      lines.push(`${name} -> error: ${String(data.error ?? "")} ${String(data.message ?? "")}`);
      continue;
    }
    if (name === "preview_order" && data.confirmation_id) {
      lines.push(
        `preview_order -> confirmation_id=${String(data.confirmation_id)}, total=₹${String(data.total_amount)}, address=${String(data.delivery_address)}, eta=${String(data.eta_minutes)}m`
      );
    } else if (name === "place_order") {
      if (data.placed === false && data.confirmation_id) {
        lines.push(
          `place_order -> NOT PLACED (second confirmation required), confirmation_id=${String(data.confirmation_id)}, total=₹${String(data.total_amount)}`
        );
      } else if (data.placed === true && data.order_id) {
        lines.push(`place_order -> placed order_id=${String(data.order_id)}`);
      }
    } else if (name === "add_to_cart" || name === "view_cart") {
      const items = Array.isArray(data.items)
        ? (data.items as Array<Record<string, unknown>>)
            .map((i) => `${String(i.dish_id)}:${String(i.name)} x${String(i.quantity)}`)
            .join(", ")
        : "";
      lines.push(`${name} -> [${items || "empty"}], total=₹${String(data.total_amount ?? 0)}`);
    } else if (name === "track_order" && data.order_id) {
      lines.push(`track_order -> order_id=${String(data.order_id)}, status=${String(data.status)}`);
    } else if (name === "cancel_order" && data.order_id) {
      lines.push(`cancel_order -> order_id=${String(data.order_id)}, status=${String(data.status)}`);
    }
  }
  return lines.length > 0 ? `\n\n[Previous tool results: ${lines.join(" | ")}]` : "";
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

  const recentRows = historyRows.slice(-24);
  const modelMessages: ModelMessage[] = recentRows
    .filter((r) => r.role === "user" || r.role === "assistant")
    .map((r) => {
      if (r.role === "assistant") {
        return {
          role: "assistant" as const,
          content: r.content + summarizeToolTrace(r.toolTrace),
        };
      }
      return {
        role: "user" as const,
        content: r.content,
      };
    });

  // Resolve model first so missing API key fails cleanly before spinning up MCP.
  let model: LanguageModel;
  try {
    model = resolveLanguageModel(opts.appEnv, opts.modelOverride);
  } catch (err) {
    const classified = classifyModelError(err);
    opts.emit({ event: "error", data: classified });
    return;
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

  try {
    await mcpClient.connect(transport);
    const { tools: mcpTools } = await mcpClient.listTools();
    const mcpInstructions = mcpClient.getInstructions();
    const systemPrompt = buildGenieSystemPrompt(opts.auth.profile, mcpInstructions);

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
          const callId = execOpts.toolCallId || `call_${++toolCallSeq}`;
          opts.emit({
            event: "tool_call",
            data: { id: callId, name: toolName, args },
          });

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

          const rawResult = await mcpClient.callTool({
            name: toolName,
            arguments: args ?? {},
          });
          const parsed = extractJsonToolResult(rawResult);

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

          toolTrace.push({
            id: callId,
            name: toolName,
            args,
            is_error: parsed.isError,
            data: parsed.data,
          });
          opts.emit({
            event: "tool_result",
            data: {
              id: callId,
              name: toolName,
              is_error: parsed.isError,
              data: parsed.data,
            },
          });
          return parsed.data;
        },
      });
    }

    const result = streamText({
      model,
      system: systemPrompt,
      messages: modelMessages,
      tools: aiTools,
      stopWhen: stepCountIs(maxSteps),
    });

    let fullText = "";
    let streamError: unknown = null;

    for await (const part of result.fullStream) {
      if (part.type === "text-delta") {
        fullText += part.text;
        opts.emit({ event: "text", data: { delta: part.text } });
      } else if (part.type === "error") {
        streamError = part.error;
      }
    }

    if (streamError) {
      const classified = classifyModelError(streamError);
      opts.emit({ event: "error", data: classified });
      return;
    }

    const finalText =
      fullText.trim() ||
      (toolTrace.length > 0
        ? "I completed those steps. Let me know how you'd like to proceed."
        : "");

    await opts.db.insert(chatMessages).values({
      sessionId: session.id,
      role: "assistant",
      content: finalText,
      toolTrace: toolTrace as unknown as Array<Record<string, unknown>>,
    });

    await opts.db
      .update(chatSessions)
      .set({ updatedAt: new Date() })
      .where(eq(chatSessions.id, session.id));

    opts.emit({
      event: "done",
      data: {
        message: finalText,
        tool_calls: toolTrace.length,
        latency_ms: Date.now() - started,
      },
    });
  } catch (err) {
    const classified = classifyModelError(err);
    opts.emit({ event: "error", data: classified });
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
