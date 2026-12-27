import { ALLERGEN_DISCLAIMER, type City, type PublicProfile } from "@twiggy/shared";
import { api, type CartData, type CartItem, type DishData } from "../api";

export interface DishCartMeta {
  dish: DishData;
  restaurant?: {
    restaurant_id: string;
    name: string;
    city?: City;
    cuisine?: string;
    rating?: number;
    open_hours?: string;
    is_open?: boolean;
  };
}

interface PendingMutation {
  quantity: number;
  meta?: DishCartMeta;
  replaceCart: boolean;
  optimistic: boolean;
  onSuccess?: (cart: CartData) => void;
  onError?: (err: unknown) => void;
}

const HIGH_VALUE_THRESHOLD = 2000;

export function canOptimisticallyApply(
  serverCart: CartData | null,
  dishId: string,
  quantity: number,
  meta?: DishCartMeta
): boolean {
  if (serverCart?.items.some((i) => i.dish_id === dishId)) return true;
  if (quantity <= 0 || !meta?.dish) return false;
  if (!serverCart || serverCart.items.length === 0 || !serverCart.restaurant) return true;
  if (meta.restaurant?.restaurant_id) {
    return meta.restaurant.restaurant_id === serverCart.restaurant.restaurant_id;
  }
  return Boolean(meta.restaurant?.name && meta.restaurant.name === serverCart.restaurant.name);
}

function buildItemFromDish(dish: DishData, quantity: number): CartItem {
  return {
    dish_id: dish.dish_id,
    name: dish.name,
    veg_type: dish.veg_type,
    jain_friendly: dish.jain_friendly,
    spice_level: dish.spice_level,
    allergens: dish.allergens,
    unit_price: dish.price,
    quantity,
    line_total: dish.price * quantity,
    prep_minutes: dish.prep_minutes,
    rating: dish.rating,
  };
}

export function applyPendingToCart(
  serverCart: CartData | null,
  pending: Map<string, PendingMutation>,
  profile: PublicProfile | null
): CartData | null {
  let hasOptimistic = false;
  for (const m of pending.values()) {
    if (m.optimistic) {
      hasOptimistic = true;
      break;
    }
  }
  if (!hasOptimistic) return serverCart;

  const base: CartData = serverCart
    ? {
        ...serverCart,
        items: serverCart.items.map((item) => ({ ...item })),
        safety_receipt: { ...serverCart.safety_receipt },
      }
    : {
        cart_id: null,
        version: 0,
        restaurant: null,
        items: [],
        item_count: 0,
        subtotal: 0,
        delivery_fee: 0,
        tax_amount: 0,
        total_amount: 0,
        budget_limit: profile?.default_budget ?? 1500,
        over_budget: false,
        requires_high_value_approval: false,
        requires_second_confirmation: false,
        eta_minutes: null,
        travel_minutes: null,
        eta_estimated: true,
        delivery_address: profile?.address ?? "",
        delivery_city: profile?.city ?? "Bengaluru",
        warnings: [],
        safety_receipt: {
          eligible: false,
          checks: [],
          allergen_disclaimer: ALLERGEN_DISCLAIMER,
          generated_at: new Date().toISOString(),
        },
      };

  let maxDishEta = base.eta_minutes ?? 0;

  for (const [dishId, mutation] of pending.entries()) {
    if (!mutation.optimistic) continue;
    const idx = base.items.findIndex((i) => i.dish_id === dishId);
    if (mutation.quantity <= 0) {
      if (idx !== -1) base.items.splice(idx, 1);
      continue;
    }
    if (idx !== -1) {
      const existing = base.items[idx]!;
      existing.quantity = mutation.quantity;
      existing.line_total = existing.unit_price * mutation.quantity;
    } else if (mutation.meta?.dish) {
      const dish = mutation.meta.dish;
      base.items.push(buildItemFromDish(dish, mutation.quantity));
      if (dish.eta_minutes > maxDishEta) maxDishEta = dish.eta_minutes;
      if (!base.restaurant && mutation.meta.restaurant) {
        const r = mutation.meta.restaurant;
        base.restaurant = {
          restaurant_id: r.restaurant_id,
          name: r.name,
          city: r.city ?? profile?.city ?? base.delivery_city,
          cuisine: r.cuisine ?? "",
          rating: r.rating ?? dish.rating,
          open_hours: r.open_hours ?? "",
          is_open: r.is_open ?? true,
        };
        if (profile && !base.delivery_address) {
          base.delivery_address = profile.address;
          base.delivery_city = profile.city;
        }
        base.safety_receipt = {
          ...base.safety_receipt,
          eligible: r.is_open ?? true,
        };
      }
    }
  }

  if (base.items.length === 0) {
    return {
      ...base,
      restaurant: null,
      item_count: 0,
      subtotal: 0,
      total_amount: 0,
      over_budget: false,
      requires_high_value_approval: false,
      requires_second_confirmation: false,
      eta_minutes: null,
      travel_minutes: null,
      warnings: [],
      safety_receipt: {
        ...base.safety_receipt,
        eligible: false,
      },
    };
  }

  const itemCount = base.items.reduce((sum, i) => sum + i.quantity, 0);
  const subtotal = base.items.reduce((sum, i) => sum + i.line_total, 0);
  const totalAmount = subtotal + base.delivery_fee + base.tax_amount;
  const overBudget = totalAmount > base.budget_limit;
  const requiresHighValue = totalAmount > HIGH_VALUE_THRESHOLD;
  const maxPrep = Math.max(...base.items.map((i) => i.prep_minutes));
  const etaMinutes =
    base.travel_minutes !== null ? maxPrep + base.travel_minutes : maxDishEta > 0 ? maxDishEta : base.eta_minutes;

  return {
    ...base,
    item_count: itemCount,
    subtotal,
    total_amount: totalAmount,
    over_budget: overBudget,
    requires_high_value_approval: requiresHighValue,
    requires_second_confirmation: overBudget || requiresHighValue,
    eta_minutes: etaMinutes,
  };
}

export class CartMutationQueue {
  private serverCart: CartData | null = null;
  private pending = new Map<string, PendingMutation>();
  private queue: string[] = [];
  private running = false;
  private generation = 0;
  private idleResolvers: Array<() => void> = [];
  private latestProfile: PublicProfile | null = null;
  private readonly onEmit: (cart: CartData | null) => void;

  constructor(onEmit: (cart: CartData | null) => void) {
    this.onEmit = onEmit;
  }

  getServerCart(): CartData | null {
    return this.serverCart;
  }

  syncConfirmed(next: CartData | null, profile: PublicProfile | null): void {
    this.latestProfile = profile;
    if (
      this.running &&
      next &&
      this.serverCart &&
      next.cart_id === this.serverCart.cart_id &&
      next.version < this.serverCart.version
    ) {
      return;
    }
    this.serverCart = next;
    this.emit();
  }

  replaceConfirmed(next: CartData | null): void {
    this.generation += 1;
    this.pending.clear();
    this.queue.length = 0;
    this.running = false;
    this.serverCart = next;
    this.onEmit(next);
    this.flushIdleWaiters();
  }

  enqueue(
    dishId: string,
    quantity: number,
    opts: {
      profile: PublicProfile | null;
      meta?: DishCartMeta;
      replaceCart?: boolean;
      onSuccess?: (cart: CartData) => void;
      onError?: (err: unknown) => void;
    }
  ): boolean {
    this.latestProfile = opts.profile;
    const replaceCart = Boolean(opts.replaceCart);
    const optimistic = !replaceCart && canOptimisticallyApply(this.serverCart, dishId, quantity, opts.meta);
    const prev = this.pending.get(dishId);

    this.pending.set(dishId, {
      quantity,
      meta: opts.meta ?? prev?.meta,
      replaceCart,
      optimistic: optimistic || Boolean(prev?.optimistic && !replaceCart),
      onSuccess: opts.onSuccess,
      onError: opts.onError,
    });

    if (optimistic) {
      this.emit();
    }

    if (!this.queue.includes(dishId)) {
      this.queue.push(dishId);
    }

    if (!this.running) {
      void this.drain();
    }
    return optimistic;
  }

  waitForIdle(): Promise<void> {
    if (!this.running && this.queue.length === 0) return Promise.resolve();
    return new Promise((resolve) => {
      this.idleResolvers.push(resolve);
    });
  }

  private emit(): void {
    this.onEmit(applyPendingToCart(this.serverCart, this.pending, this.latestProfile));
  }

  private flushIdleWaiters(): void {
    if (this.idleResolvers.length === 0) return;
    const waiters = this.idleResolvers.splice(0, this.idleResolvers.length);
    for (const resolve of waiters) resolve();
  }

  private async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;
    const gen = this.generation;

    while (this.queue.length > 0) {
      if (gen !== this.generation) return;
      const dishId = this.queue.shift()!;
      const target = this.pending.get(dishId);
      if (!target) continue;

      const targetQty = target.quantity;
      const existing = this.serverCart?.items.find((i) => i.dish_id === dishId);
      let request: Promise<CartData> | null = null;

      if (target.replaceCart) {
        request = api.addToCart(dishId, true, Math.max(1, targetQty));
      } else if (!existing && targetQty <= 0) {
        request = null;
      } else if (!existing && targetQty > 0) {
        request = api.addToCart(dishId, false, targetQty);
      } else if (existing && targetQty <= 0) {
        request = api.removeCartItem(dishId);
      } else if (existing && existing.quantity === targetQty) {
        request = null;
      } else {
        request = api.updateCartItem(dishId, targetQty);
      }

      if (!request) {
        if (this.pending.get(dishId)?.quantity === targetQty) {
          this.pending.delete(dishId);
        }
        this.emit();
        if (this.serverCart) target.onSuccess?.(this.serverCart);
        continue;
      }

      try {
        const nextCart = await request;
        if (gen !== this.generation) return;
        this.serverCart = nextCart;
        const latest = this.pending.get(dishId);
        if (latest && latest.quantity === targetQty && latest.replaceCart === target.replaceCart) {
          this.pending.delete(dishId);
          this.emit();
          target.onSuccess?.(nextCart);
        } else {
          if (latest && !this.queue.includes(dishId)) {
            this.queue.push(dishId);
          }
          this.emit();
        }
      } catch (err) {
        if (gen !== this.generation) return;
        this.pending.delete(dishId);
        this.emit();
        target.onError?.(err);
      }
    }

    if (gen === this.generation) {
      this.running = false;
      this.flushIdleWaiters();
    }
  }
}
