import { ChevronRight, ShoppingBag } from "lucide-react";
import type { CartData } from "../api";
import { rupees } from "./ui";

interface FloatingCartBarProps {
  cart: CartData;
  onOpenCart: () => void;
}

/** Sleek Swiggy-style floating cart summary bar shown on Home, Browse, and Menu when cart has items. */
export function FloatingCartBar({ cart, onOpenCart }: FloatingCartBarProps) {
  const count = cart.item_count;
  return (
    <div
      role="region"
      aria-label="Cart summary"
      className="rise fixed inset-x-3 bottom-[calc(5.85rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-xl lg:inset-x-auto lg:bottom-6 lg:left-1/2 lg:w-[min(92vw,26rem)] lg:-translate-x-1/2"
    >
      <button
        type="button"
        onClick={onOpenCart}
        className="num flex min-h-14 w-full items-center gap-3 rounded-2xl border border-white/10 bg-obsidian py-2 pr-2.5 pl-4 text-left font-bold text-white shadow-[0_14px_36px_rgba(20,17,15,0.34)] transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-stone-900 active:scale-[0.99]"
      >
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
          <ShoppingBag className="h-4 w-4" />
        </span>
        <span key={`${count}-${cart.total_amount}`} className="pop min-w-0 flex-1 truncate text-sm">
          {count} {count === 1 ? "item" : "items"} · {rupees(cart.total_amount)}
          {cart.restaurant?.name && (
            <span className="block truncate text-xs font-medium text-stone-300">{cart.restaurant.name}</span>
          )}
        </span>
        <span className="inline-flex min-h-9 shrink-0 items-center gap-0.5 rounded-xl bg-leaf py-1.5 pr-2 pl-3 text-sm font-extrabold text-white">
          View cart
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        </span>
      </button>
    </div>
  );
}
