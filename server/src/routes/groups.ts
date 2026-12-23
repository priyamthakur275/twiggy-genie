import { Router } from "express";
import { z } from "zod";
import { createRequireAuth } from "../middleware/auth.js";
import type { DbClient } from "../db/index.js";
import {
  closeGroup,
  findGroupId,
  getGroupMenu,
  groupChanges,
  setGroupItem,
  startGroup,
  viewGroup,
} from "../commerce/groups.js";
import { CommerceError } from "../commerce/errors.js";
import type { CommerceConfig } from "../commerce/rules.js";

const StartInput = z.object({ restaurant_id: z.string().max(20) });
const ItemInput = z.object({ dish_id: z.string().max(20), quantity: z.number() });

function read<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new CommerceError("The request is not valid.", 400, "VALIDATION_ERROR");
  return parsed.data;
}

/** Group orders. Everyone signs in, and the secret code in the link gives access to one group. */
export function createGroupRouter(db: DbClient, config: CommerceConfig): Router {
  const router = Router();
  router.use("/groups", createRequireAuth(db));

  router.post("/groups", async (req, res) => {
    res.status(201).json(await startGroup(db, req.auth!, read(StartInput, req.body).restaurant_id));
  });

  router.get("/groups/:code", async (req, res) => {
    res.json(await viewGroup(db, req.auth!, req.params.code));
  });

  router.get("/groups/:code/menu", async (req, res) => {
    res.json(await getGroupMenu(db, req.auth!, req.params.code, config));
  });

  router.post("/groups/:code/items", async (req, res) => {
    const { dish_id, quantity } = read(ItemInput, req.body);
    res.json(await setGroupItem(db, req.auth!, req.params.code, dish_id, quantity));
  });

  router.post("/groups/:code/close", async (req, res) => {
    res.json(await closeGroup(db, req.auth!, req.params.code, config));
  });

  /** Pushes the group to everyone who has it open, only when somebody changes it. */
  router.get("/groups/:code/stream", async (req, res) => {
    const groupId = await findGroupId(db, req.params.code);
    const send = async () => {
      try {
        const group = await viewGroup(db, req.auth!, req.params.code);
        res.write(`event: group\ndata: ${JSON.stringify(group)}\n\n`);
      } catch {
        res.end();
      }
    };
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    });
    groupChanges.on(groupId, send);
    const heartbeat = setInterval(() => res.write(": still here\n\n"), 25_000);
    res.on("close", () => {
      groupChanges.off(groupId, send);
      clearInterval(heartbeat);
    });
    await send();
  });

  return router;
}
