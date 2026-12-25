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

/** Add, which turns into a minus and a plus once the dish is in. */
export function AddButton({ dishName, inCart, busy, listName = "cart", onChange }: AddButtonProps) {
  // Not `disabled`: a browser takes the focus away from a disabled button, and a keyboard user is lost.
  const change = (quantity: number) => !busy && onChange(quantity);
  const button = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  const isIn = inCart > 0;

  // Add turns into a minus and a plus, and back. The focus moves along to the new button.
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
        className="h-10 w-full rounded-lg border-2 border-leaf bg-white font-bold transition-colors text-leaf hover:bg-leaf hover:text-white aria-disabled:cursor-default aria-disabled:border-line aria-disabled:text-soft aria-disabled:hover:bg-white"
      >
        Add
      </button>
    );
  }
  const step = "flex h-10 w-10 items-center justify-center hover:bg-leaf-dark aria-disabled:opacity-60";
  return (
    <div className="num flex h-10 w-full items-center justify-between overflow-hidden rounded-lg bg-leaf font-bold text-white">
      <button type="button" aria-disabled={busy} aria-label={`One less ${dishName}`} onClick={() => {
          pressed.current = inCart === 1;
          change(inCart - 1);
        }} className={step}>
        <Minus aria-hidden="true" className="h-4 w-4" />
      </button>
      <span key={inCart} className="pop inline-block" aria-label={`${inCart} in ${listName}`}>
        {inCart}
      </span>
      <button ref={button} type="button" aria-disabled={busy} aria-label={`One more ${dishName}`} onClick={() => change(inCart + 1)} className={step}>
        <Plus aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}
