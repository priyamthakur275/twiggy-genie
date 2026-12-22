import type { DbClient } from "../db/index.js";
import { auditEvents } from "../db/schema.js";
import { CommerceError } from "./errors.js";

export type AuditSource = "rest" | "mcp" | "agent" | "system";

/**
 * Runs an action and records any refusal in audit_events.
 *
 * The row is written after the action's own transaction has rolled back.
 * Written inside that transaction, it would be rolled back too and never saved.
 */
export async function withRefusalAudit<T>(
  db: DbClient,
  event: {
    userId: string;
    eventType: string;
    source?: AuditSource;
    details: Record<string, unknown>;
  },
  action: () => Promise<T>
): Promise<T> {
  try {
    return await action();
  } catch (err) {
    if (err instanceof CommerceError) {
      await db
        .insert(auditEvents)
        .values({
          userId: event.userId,
          eventType: event.eventType,
          severity: "warn",
          source: event.source ?? "rest",
          details: { ...event.details, code: err.auditCode ?? err.code },
        })
        .catch((auditErr: Error) => console.error("Audit write failed:", auditErr.message));
    }
    throw err;
  }
}
