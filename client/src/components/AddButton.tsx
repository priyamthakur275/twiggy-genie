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
  if (inCart === 0) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => onChange(1)}
        aria-label={`Add ${dishName} to ${listName}`}
        className="h-10 w-full rounded-lg border-2 border-leaf bg-white font-bold text-leaf hover:bg-leaf hover:text-white disabled:border-line disabled:text-soft disabled:hover:bg-white"
      >
        Add
      </button>
    );
  }
  const step = "flex h-10 w-10 items-center justify-center hover:bg-leaf-dark disabled:opacity-60";
  return (
    <div className="num flex h-10 w-full items-center justify-between overflow-hidden rounded-lg bg-leaf font-bold text-white">
      <button type="button" disabled={busy} aria-label={`One less ${dishName}`} onClick={() => onChange(inCart - 1)} className={step}>
        <Minus aria-hidden="true" className="h-4 w-4" />
      </button>
      <span key={inCart} className="pop inline-block" aria-label={`${inCart} in ${listName}`}>
        {inCart}
      </span>
      <button type="button" disabled={busy} aria-label={`One more ${dishName}`} onClick={() => onChange(inCart + 1)} className={step}>
        <Plus aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}
