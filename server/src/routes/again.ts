import { Router } from "express";
import { listFavourites, reorder, setFavourite } from "../commerce/again.js";
import type { CommerceConfig } from "../commerce/rules.js";
import type { DbClient } from "../db/index.js";
import { createRequireAuth } from "../middleware/auth.js";
import { cityWeather } from "../weather.js";

/** What makes the home page personal: saved restaurants, past orders put back in the cart, and the weather. */
export function createAgainRouter(db: DbClient, config: CommerceConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db);

  router.post("/orders/:id/reorder", requireAuth, async (req, res) => {
    res.json(await reorder(db, req.auth!, String(req.params.id), config));
  });
  router.get("/favourites", requireAuth, async (req, res) => {
    res.json({ restaurant_ids: await listFavourites(db, req.auth!) });
  });
  router.put("/favourites/:id", requireAuth, async (req, res) => {
    res.json({ restaurant_ids: await setFavourite(db, req.auth!, String(req.params.id), true) });
  });
  router.delete("/favourites/:id", requireAuth, async (req, res) => {
    res.json({ restaurant_ids: await setFavourite(db, req.auth!, String(req.params.id), false) });
  });
  router.get("/weather", requireAuth, async (req, res) => {
    res.json({ weather: await cityWeather(req.auth!.profile.city) });
  });
  return router;
}
