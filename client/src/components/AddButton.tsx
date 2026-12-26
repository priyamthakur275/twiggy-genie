import { useEffect, useRef } from "react";
import { Minus, Plus } from "lucide-react";

interface AddButtonProps {
  dishName: string;
  inCart: number;
  busy: boolean;
  /** Where the dish goes: the cart, or a group order. */
  listName?: string;
  onChange: (quantity: number) => void;
}

/** Iconic Swiggy elevated pure-white ADD / − 1 + pill overlapping the bottom center of dish photos. */
export function AddButton({ dishName, inCart, busy, listName = "cart", onChange }: AddButtonProps) {
  // Not `disabled`: a browser takes the focus away from a disabled button, and a keyboard user is lost.
  const change = (quantity: number) => !busy && onChange(quantity);
  const button = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  const isIn = inCart > 0;

  useEffect(() => {
    if (pressed.current && (document.activeElement === document.body || !document.activeElement)) button.current?.focus({ preventScroll: true });
    pressed.current = false;
  }, [isIn]);

  if (inCart === 0) {
    return (
      <button
        ref={button}
        type="button"
        aria-disabled={busy}
        onClick={() => {
          pressed.current = true;
          change(1);
        }}
        aria-label={`Add ${dishName} to ${listName}`}
        className="h-9 w-full rounded-lg border border-[#d4d5d9] bg-white text-sm font-extrabold tracking-wide text-veg uppercase shadow-[0_3px_8px_rgba(40,44,63,0.12)] hover:border-veg hover:bg-emerald-50 aria-disabled:cursor-default aria-disabled:border-line aria-disabled:text-soft aria-disabled:hover:bg-white"
      >
        Add
      </button>
    );
  }
  const step = "flex h-9 w-8 items-center justify-center text-veg hover:bg-emerald-50 aria-disabled:opacity-50";
  return (
    <div className="num flex h-9 w-full items-center justify-between overflow-hidden rounded-lg border border-[#d4d5d9] bg-white text-sm font-extrabold text-veg shadow-[0_3px_8px_rgba(40,44,63,0.12)]">
      <button
        type="button"
        aria-disabled={busy}
        aria-label={`One less ${dishName}`}
        onClick={() => {
          pressed.current = inCart === 1;
          change(inCart - 1);
        }}
        className={step}
      >
        <Minus aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.75} />
      </button>
      <span key={inCart} className="pop inline-block text-ink" aria-label={`${inCart} in ${listName}`}>
        {inCart}
      </span>
      <button ref={button} type="button" aria-disabled={busy} aria-label={`One more ${dishName}`} onClick={() => change(inCart + 1)} className={step}>
        <Plus aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.75} />
      </button>
    </div>
  );
}
