import { setTimeout as sleep } from "node:timers/promises";
import { Router } from "express";
import {
  AddToCartInputSchema,
  CancelOrderInputSchema,
  PlaceOrderInputSchema,
  SearchRestaurantsInputSchema,
  UpdateCartItemInputSchema,
} from "@twiggy/shared";
import type { DbClient } from "../db/index.js";
import { createRequireAuth } from "../middleware/auth.js";
import {
  addToCart,
  clearCart,
  removeFromCart,
  updateCartItem,
  viewCart,
} from "../commerce/cart.js";
import {
  cancelOrder,
  listOrders,
  placeOrder,
  trackOrder,
} from "../commerce/orders.js";
import { previewOrder } from "../commerce/preview.js";
import { getRestaurantMenu, searchRestaurants } from "../commerce/restaurants.js";
import type { CommerceConfig } from "../commerce/rules.js";

function parseOptionalNumber(val: unknown): number | undefined {
  if (typeof val !== "string" || val.trim() === "") return undefined;
  const num = Number(val);
  return Number.isFinite(num) ? num : NaN;
}

function parseOptionalBoolean(val: unknown): boolean | undefined {
  if (typeof val !== "string" || val.trim() === "") return undefined;
  if (val === "true" || val === "1") return true;
  if (val === "false" || val === "0") return false;
  return undefined;
}

export function createCommerceRouter(
  db: DbClient,
  config: CommerceConfig
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db);

  router.get("/restaurants", requireAuth, async (req, res, next) => {
    try {
      const q = req.query;
      const raw = {
        city: typeof q.city === "string" && q.city.trim() ? q.city.trim() : undefined,
        cuisine:
          typeof q.cuisine === "string" && q.cuisine.trim()
            ? q.cuisine.trim()
            : undefined,
        query:
          typeof q.query === "string" && q.query.trim()
            ? q.query.trim()
            : undefined,
        veg_only: parseOptionalBoolean(q.veg_only),
        diet: typeof q.diet === "string" && q.diet.trim() ? q.diet.trim() : undefined,
        max_price: parseOptionalNumber(q.max_price),
        min_rating: parseOptionalNumber(q.min_rating),
        max_eta_minutes: parseOptionalNumber(q.max_eta_minutes),
        spice_min: parseOptionalNumber(q.spice_min),
        spice_max: parseOptionalNumber(q.spice_max),
        include_closed: parseOptionalBoolean(q.include_closed),
        limit: parseOptionalNumber(q.limit),
      };

      const parsed = SearchRestaurantsInputSchema.safeParse(raw);
      if (!parsed.success) {
        res.status(400).json({
          error: "VALIDATION_ERROR",
          message: "Invalid restaurant search parameters.",
          issues: parsed.error.issues,
        });
        return;
      }

      const result = await searchRestaurants(db, req.auth!, parsed.data, config);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get("/restaurants/:id/menu", requireAuth, async (req, res, next) => {
    try {
      const restaurantId = String(req.params.id ?? "");
      const result = await getRestaurantMenu(
        db,
        req.auth!,
        restaurantId,
        {},
        config
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // --- Cart Routes ---

  router.get("/cart", requireAuth, async (req, res, next) => {
    try {
      const cart = await viewCart(db, req.auth!, config);
      res.status(200).json(cart);
    } catch (err) {
      next(err);
    }
  });

  router.post("/cart/items", requireAuth, async (req, res, next) => {
    try {
      const parsed = AddToCartInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "INVALID_QUANTITY",
          message: parsed.error.issues[0]?.message ?? "Invalid cart item payload.",
          issues: parsed.error.issues,
        });
        return;
      }
      const cart = await addToCart(db, req.auth!, parsed.data, config);
      res.status(200).json(cart);
    } catch (err) {
      next(err);
    }
  });

  router.patch("/cart/items/:dishId", requireAuth, async (req, res, next) => {
    try {
      const parsed = UpdateCartItemInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "INVALID_QUANTITY",
          message: parsed.error.issues[0]?.message ?? "Invalid quantity.",
          issues: parsed.error.issues,
        });
        return;
      }
      const cart = await updateCartItem(
        db,
        req.auth!,
        String(req.params.dishId ?? ""),
        parsed.data,
        config
      );
      res.status(200).json(cart);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/cart/items/:dishId", requireAuth, async (req, res, next) => {
    try {
      const cart = await removeFromCart(
        db,
        req.auth!,
        String(req.params.dishId ?? ""),
        config
      );
      res.status(200).json(cart);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/cart", requireAuth, async (req, res, next) => {
    try {
      const cart = await clearCart(db, req.auth!, config);
      res.status(200).json(cart);
    } catch (err) {
      next(err);
    }
  });

  // --- Order Preview Route ---

  router.post("/orders/preview", requireAuth, async (req, res, next) => {
    try {
      const preview = await previewOrder(db, req.auth!, config);
      res.status(200).json(preview);
    } catch (err) {
      next(err);
    }
  });

  // --- Place Order Route ---

  router.post("/orders", requireAuth, async (req, res, next) => {
    try {
      const parsed = PlaceOrderInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "CONFIRMATION_INVALID",
          message:
            parsed.error.issues[0]?.message ??
            "A valid confirmation_id is required.",
          issues: parsed.error.issues,
        });
        return;
      }
      const result = await placeOrder(
        db,
        req.auth!,
        parsed.data.confirmation_id,
        config
      );
      res.status(result.placed ? 201 : 202).json(result);
    } catch (err) {
      next(err);
    }
  });

  // --- Order Tracking & Cancellation Routes ---

  router.get("/orders", requireAuth, async (req, res, next) => {
    try {
      const orders = await listOrders(db, req.auth!, config);
      res.status(200).json({ orders });
    } catch (err) {
      next(err);
    }
  });

  router.get("/orders/:id", requireAuth, async (req, res, next) => {
    try {
      const order = await trackOrder(
        db,
        req.auth!,
        String(req.params.id ?? ""),
        config
      );
      res.status(200).json(order);
    } catch (err) {
      next(err);
    }
  });

  /**
   * Pushes an order's status to the browser as it changes. It sleeps until the next stage
   * is due, so an open page does not keep asking the database.
   */
  router.get("/orders/:id/stream", requireAuth, async (req, res, next) => {
    const orderId = String(req.params.id ?? "");
    const closed = new AbortController();
    res.on("close", () => closed.abort());
    try {
      let order = await trackOrder(db, req.auth!, orderId, config);
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      });
      const heartbeat = setInterval(() => res.write(": still here\n\n"), 25_000);
      closed.signal.addEventListener("abort", () => clearInterval(heartbeat));

      while (!closed.signal.aborted) {
        res.write(`event: order\ndata: ${JSON.stringify(order)}\n\n`);
        if (!order.next_stage_at) break;
        const wait = Math.max(250, new Date(order.next_stage_at).getTime() - Date.now() + 250);
        await sleep(wait, undefined, { signal: closed.signal });
        order = await trackOrder(db, req.auth!, orderId, config);
      }
      res.end();
    } catch (err) {
      if (closed.signal.aborted) return;
      if (res.headersSent) res.end();
      else next(err);
    }
  });

  router.post("/orders/:id/cancel", requireAuth, async (req, res, next) => {
    try {
      const parsed = CancelOrderInputSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: "VALIDATION_ERROR",
          message: "Invalid cancellation payload.",
          issues: parsed.error.issues,
        });
        return;
      }
      const order = await cancelOrder(
        db,
        req.auth!,
        {
          order_id: String(req.params.id ?? ""),
          reason: parsed.data.reason,
        },
        config
      );
      res.status(200).json(order);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
