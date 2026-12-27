import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Minus, Plus, Share2, Users } from "lucide-react";
import { api, ApiError, followGroup, type CartData, type DishData, type GroupData, type MenuData } from "../api";
import { useDebouncedValue } from "../lib/useDebouncedValue";
import { DishRow } from "./DishRow";
import { field, Notice, primaryButton, quietButton, rupees } from "./ui";

interface GroupPanelProps {
  code: string;
  cartHasItems: boolean;
  onFinished: (cart: CartData) => void;
}

const problem = (err: unknown) => (err instanceof ApiError ? err.message : "Could not connect right now. Try again.");

export function GroupPanel({ code, cartHasItems, onFinished }: GroupPanelProps) {
  const [group, setGroup] = useState<GroupData | null>(null);
  const [menu, setMenu] = useState<Pick<MenuData, "dishes" | "filtered_out_count"> | null>(null);
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 120);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leftOut, setLeftOut] = useState<{ names: string[]; cart: CartData } | null>(null);

  useEffect(() => {
    const stop = new AbortController();
    followGroup(code, setGroup, stop.signal).catch((err) => {
      if (!stop.signal.aborted) setError(problem(err));
    });
    api.getGroupMenu(code).then(setMenu, () => {});
    return () => {
      stop.abort();
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, [code]);

  const change = useCallback(
    async (dishId: string, quantity: number) => {
      setBusy(true);
      setError(null);
      try {
        setGroup(await api.setGroupItem(code, dishId, quantity));
      } catch (err) {
        setError(problem(err));
      } finally {
        setBusy(false);
      }
    },
    [code]
  );

  const handleDishChange = useCallback(
    (dish: DishData, quantity: number) => {
      void change(dish.dish_id, quantity);
    },
    [change]
  );

  const dishes = useMemo(
    () => menu?.dishes.filter((d) => d.name.toLowerCase().includes(debouncedQuery.trim().toLowerCase())) ?? [],
    [menu?.dishes, debouncedQuery]
  );

  if (!group) {
    return (
      <section aria-label="Group order" className="space-y-4">
        {error ? (
          <Notice tone="error">{error}</Notice>
        ) : (
          <div role="status" className="working space-y-4">
            <span className="sr-only">Opening the group order…</span>
            <div className="shimmer h-9 w-64 max-w-full rounded-xl" />
            <div className="shimmer h-4 w-80 max-w-full rounded-lg" />
            <div className="shimmer h-32 rounded-2xl" />
            <div className="shimmer h-48 rounded-2xl" />
          </div>
        )}
      </section>
    );
  }

  const link = `${window.location.origin}/#group=${code}`;
  const open = group.status === "open";
  const mine = group.people.find((p) => p.is_me)?.items ?? [];
  const quantityOf = (dishId: string) => mine.find((i) => i.dish_id === dishId)?.quantity ?? 0;
  const closes = new Date(group.closes_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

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
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2500);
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

      {/* Obsidian #161412 Host Share Card with live emerald pulse dot */}
      {group.is_host && open && (
        <div className="obsidian-surface mt-5 overflow-hidden rounded-2xl p-5 text-white">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-bold tracking-wide text-orange-300 uppercase">
              <Users aria-hidden="true" className="h-3.5 w-3.5" />
              Host share link
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[0.68rem] font-semibold text-emerald-300">
              <span aria-hidden="true" className="pulse-live h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {group.people.length === 0 ? "Live" : `Live, ${group.people.length} ${group.people.length === 1 ? "person" : "people"}`}
            </span>
          </div>
          <label htmlFor="group-link" className="mt-3 block text-sm font-bold text-white sm:text-base">
            Send this link to your friends
          </label>
          <div className="mt-2.5 flex flex-wrap gap-2 sm:flex-nowrap">
            <input
              id="group-link"
              readOnly
              value={link}
              onFocus={(e) => e.target.select()}
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-white/[0.08] px-3.5 font-mono text-sm text-stone-100 !outline-none focus:border-orange-400/70"
            />
            <button
              type="button"
              onClick={() => void copy()}
              className={`${
                copied
                  ? "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-rating px-4 font-semibold text-white shadow-sm"
                  : primaryButton
              } shrink-0`}
            >
              {copied ? <Check aria-hidden="true" className="h-4 w-4" strokeWidth={2.75} /> : <Copy aria-hidden="true" className="h-4 w-4" />}
              {copied ? "Copied" : "Copy invite link"}
            </button>
            {"share" in navigator && (
              <button
                type="button"
                onClick={() => void share()}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.08] px-4 font-semibold text-white hover:bg-white/15"
              >
                <Share2 aria-hidden="true" className="h-4 w-4" />
                Share
              </button>
            )}
          </div>
          <p role="status" className="mt-2 text-xs text-stone-300">
            {copied
              ? "Link copied. Paste it into WhatsApp or chat so friends can add their dishes."
              : "Friends sign in first and see only first names and dishes. Your diet and allergy rules apply to every dish without exposing your address, diet, or allergies."}
          </p>
        </div>
      )}

      {/* Clean participant cart cards */}
      <div className="mt-6 space-y-4" aria-live="polite">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="sign text-lg sm:text-xl">Who wants what</h3>
          <p className="num text-sm font-semibold text-ink">
            Total <strong className="sign ml-1 text-xl">{rupees(group.total_amount)}</strong>
          </p>
        </div>

        {group.people.length === 0 ? (
          <div className="mnc-shadow-sm rounded-2xl border border-line bg-white p-5 text-sm text-soft">
            Nobody has added a dish yet.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {group.people.map((person, i) => (
              <div key={i} className="mnc-card flex flex-col rounded-2xl border border-line bg-white p-4 sm:p-5">
                <p className="flex items-center gap-2.5 text-sm font-bold text-ink">
                  <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-obsidian text-xs font-bold text-white uppercase">
                    {person.name[0]}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{person.is_me ? "You" : person.name}</span>
                  <span className="rounded-full bg-jain-bg px-2 py-0.5 text-[0.68rem] font-bold text-jain">
                    {person.items.length} {person.items.length === 1 ? "item" : "items"}
                  </span>
                </p>
                <ul className="mt-3 flex-1 divide-y divide-dashed divide-line border-t border-line">
                  {person.items.map((item) => (
                    <li key={item.dish_id} className="num flex min-h-10 items-center gap-2 py-2 text-sm">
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
                <p className="num mt-2 flex items-baseline justify-between border-t border-line pt-2.5 text-sm">
                  <span className="text-soft">Subtotal</span>
                  <strong className="font-extrabold text-ink">{rupees(person.items.reduce((sum, x) => sum + x.line_total, 0))}</strong>
                </p>
              </div>
            ))}
          </div>
        )}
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
        <div className="mt-5">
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
        <div className="mnc-card mt-8 rounded-2xl border border-line bg-white p-4 sm:p-6">
          <h3 className="sign text-xl">Add your dishes</h3>
          {menu.filtered_out_count > 0 && (
            <p className="mt-1 text-xs text-soft">{menu.filtered_out_count} dishes are hidden because they do not fit your food rules or the host&apos;s.</p>
          )}
          <input type="search" aria-label="Search this menu" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search this menu" className={`${field} mt-3`} />
          <ul className="mt-3 divide-y divide-line border-t border-line">
            {dishes.map((d) => (
              <DishRow key={d.dish_id} photo dish={d} restaurant={group?.restaurant.name} inCart={quantityOf(d.dish_id)} busy={busy} listName="the group" onChange={handleDishChange} />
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
