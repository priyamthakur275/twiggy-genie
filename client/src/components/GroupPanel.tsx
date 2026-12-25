import { useEffect, useState } from "react";
import { Check, Copy, Minus, Plus, Share2 } from "lucide-react";
import { api, ApiError, followGroup, type CartData, type GroupData, type MenuData } from "../api";
import { DishRow } from "./DishRow";
import { field, Notice, primaryButton, quietButton, rupees } from "./ui";

interface GroupPanelProps {
  code: string;
  cartHasItems: boolean;
  onFinished: (cart: CartData) => void;
}

const problem = (err: unknown) => (err instanceof ApiError ? err.message : "Could not reach the server. Try again.");

export function GroupPanel({ code, cartHasItems, onFinished }: GroupPanelProps) {
  const [group, setGroup] = useState<GroupData | null>(null);
  const [menu, setMenu] = useState<Pick<MenuData, "dishes" | "filtered_out_count"> | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leftOut, setLeftOut] = useState<{ names: string[]; cart: CartData } | null>(null);

  useEffect(() => {
    const stop = new AbortController();
    followGroup(code, setGroup, stop.signal).catch((err) => {
      if (!stop.signal.aborted) setError(problem(err));
    });
    api.getGroupMenu(code).then(setMenu, () => {});
    return () => stop.abort();
  }, [code]);

  if (!group) {
    return (
      <section aria-label="Group order">
        {error ? <Notice tone="error">{error}</Notice> : <p className="working text-soft">Opening the group order…</p>}
      </section>
    );
  }

  const link = `${window.location.origin}/#group=${code}`;
  const open = group.status === "open";
  const mine = group.people.find((p) => p.is_me)?.items ?? [];
  const quantityOf = (dishId: string) => mine.find((i) => i.dish_id === dishId)?.quantity ?? 0;
  const dishes = menu?.dishes.filter((d) => d.name.toLowerCase().includes(query.trim().toLowerCase())) ?? [];
  const closes = new Date(group.closes_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

  async function change(dishId: string, quantity: number) {
    setBusy(true);
    setError(null);
    try {
      setGroup(await api.setGroupItem(code, dishId, quantity));
    } catch (err) {
      setError(problem(err));
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    setBusy(true);
    setError(null);
    try {
      const done = await api.closeGroup(code);
      if (done.left_out.length > 0) setLeftOut({ names: done.left_out, cart: done.cart });
      else onFinished(done.cart);
    } catch (err) {
      setError(problem(err));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError("Copying was blocked. Select the link and copy it yourself.");
    }
  }

  async function share() {
    try {
      await navigator.share({ title: `Order with me from ${group!.restaurant.name}`, url: link });
    } catch {
      // Closed without sharing.
    }
  }

  return (
    <section aria-labelledby="group-title">
      <h2 id="group-title" className="sign text-2xl sm:text-[2.2rem]">
        {group.is_host ? "Your group order" : `${group.host_name}'s group order`}
      </h2>
      <p className="mt-1.5 text-soft">
        From <strong className="text-ink">{group.restaurant.name}</strong>.{" "}
        {open ? `Add your dishes before ${closes}.` : "This group order is closed, so no more dishes can be added."}
      </p>
      {!group.is_host && (
        <p className="mt-1 text-sm text-soft">
          Group policy: each item must fit both your own food rules and the host&apos;s food rules, because the final order is placed on the host&apos;s account. Private diets and allergies are never shared.
        </p>
      )}

      {group.is_host && open && (
        <div className="mnc-shadow-sm mt-5 rounded-2xl border border-line bg-white p-4 sm:p-5">
          <label htmlFor="group-link" className="text-base font-bold text-ink">
            Send this link to your friends
          </label>
          <div className="mt-2 flex flex-wrap gap-2 sm:flex-nowrap">
            <input id="group-link" readOnly value={link} onFocus={(e) => e.target.select()} className={`${field} !w-auto min-w-40 flex-1`} />
            <button type="button" onClick={() => void copy()} className={`${primaryButton} shrink-0`}>
              {copied ? <Check aria-hidden="true" className="h-4 w-4" /> : <Copy aria-hidden="true" className="h-4 w-4" />}
              {copied ? "Copied" : "Copy"}
            </button>
            {"share" in navigator && (
              <button type="button" onClick={() => void share()} className={`${quietButton} shrink-0`}>
                <Share2 aria-hidden="true" className="h-4 w-4" />
                Share
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-soft">
            Friends sign in first and see only first names and dishes. Your diet and allergy rules apply to every dish in this group, without exposing your address, diet, or allergies.
          </p>
        </div>
      )}

      <div className="slip mt-6 px-5 pt-5" aria-live="polite">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="sign text-lg">Who wants what</h3>
          {group.people.length > 0 && (
            <p className="num text-xs font-semibold text-soft">
              {group.people.length} {group.people.length === 1 ? "person" : "people"}
            </p>
          )}
        </div>
        {group.people.length === 0 && <p className="mt-2 text-sm text-soft">Nobody has added a dish yet.</p>}
        {group.people.map((person, i) => (
          <div key={i} className="mt-3 border-t border-line pt-3">
            <p className="flex items-center gap-2.5 text-sm font-bold">
              <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-xs text-white uppercase">
                {person.name[0]}
              </span>
              <span className="min-w-0 flex-1 truncate">{person.is_me ? "You" : person.name}</span>
              {person.items.length > 1 && <span className="num font-semibold">{rupees(person.items.reduce((sum, x) => sum + x.line_total, 0))}</span>}
            </p>
            <ul className="mt-1.5 space-y-1">
              {person.items.map((item) => (
                <li key={item.dish_id} className="num flex min-h-9 items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1">
                    {item.quantity} × {item.name}
                  </span>
                  {person.is_me && open && (
                    <>
                      <button type="button" disabled={busy} aria-label={`One less ${item.name}`} onClick={() => void change(item.dish_id, item.quantity - 1)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-white hover:bg-steel disabled:opacity-50">
                        <Minus aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" disabled={busy} aria-label={`One more ${item.name}`} onClick={() => void change(item.dish_id, item.quantity + 1)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-white hover:bg-steel disabled:opacity-50">
                        <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  <span className="font-bold">{rupees(item.line_total)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <p className="num mt-3 flex items-baseline justify-between border-t border-line pt-3">
          <span className="text-sm font-semibold">Total</span>
          <strong className="sign text-2xl">{rupees(group.total_amount)}</strong>
        </p>
      </div>

      {error && (
        <div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      {leftOut && (
        <div className="mt-4 space-y-3">
          <Notice tone="info">These dishes no longer fit your food profile, so they were left out: {leftOut.names.join(", ")}.</Notice>
          <button type="button" onClick={() => onFinished(leftOut.cart)} className={primaryButton}>
            Go to my cart
          </button>
        </div>
      )}
      {group.can_finish && (
        <div className="mt-4">
          <button type="button" disabled={busy || group.people.length === 0} onClick={() => void finish()} className={`${primaryButton} w-full sm:w-auto`}>
            Close and move to my cart
          </button>
          <p className="mt-2 text-xs text-soft">
            {cartHasItems && "This replaces what is in your cart now. "}Nothing is ordered until you review and confirm it.
          </p>
        </div>
      )}
      {!group.is_host && !open && <p className="mt-4 text-sm font-medium">{group.host_name} reviews and places the order.</p>}

      {open && menu && (
        <div className="mt-8 rounded-2xl border border-line bg-white p-4 shadow-xs sm:p-6">
          <h3 className="sign text-xl">Add your dishes</h3>
          {menu.filtered_out_count > 0 && (
            <p className="mt-1 text-xs text-soft">{menu.filtered_out_count} dishes are hidden because they do not fit your food rules or the host's.</p>
          )}
          <input type="search" aria-label="Search this menu" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search this menu" className={`${field} mt-3`} />
          <ul className="mt-3 divide-y divide-line border-t border-line">
            {dishes.map((d) => (
              <DishRow key={d.dish_id} photo dish={d} restaurant={group?.restaurant.name} inCart={quantityOf(d.dish_id)} busy={busy} listName="the group" onChange={(quantity) => void change(d.dish_id, quantity)} />
            ))}
          </ul>
          {dishes.length === 0 && <p className="py-4 text-sm text-soft">No dish here matches.</p>}
        </div>
      )}
      {!open && (
        <a href="#browse" className={`${quietButton} mt-6`}>
          Browse restaurants
        </a>
      )}
    </section>
  );
}
