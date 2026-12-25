import { MapPin, ShoppingBag } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import type { CartData } from "../api";
import { Genie } from "./Genie";
import { allergenName, DIET_NAMES, page, rupees } from "./ui";

interface HeaderProps {
  name: string;
  profile: PublicProfile;
  cart: CartData | null;
  links: Array<{ id: string; label: string; active: boolean; badge: number }>;
  onGo: (id: string) => void;
  onOpenProfile: () => void;
}

export function Header({ name, profile, cart, links, onGo, onOpenProfile }: HeaderProps) {
  const count = cart?.item_count ?? 0;
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white/92 text-ink backdrop-blur-md">
      <div className={`${page} flex h-16 items-center gap-2 xl:gap-3`}>
        <h1 className="shrink-0">
          <button type="button" onClick={() => onGo("home")} className="flex items-center gap-2 whitespace-nowrap rounded-lg py-1">
            <Genie className="h-8 w-8 shrink-0" />
            <span className="sign text-lg text-ink sm:text-xl">Twiggy Genie</span>
          </button>
        </h1>
        <button
          type="button"
          onClick={onOpenProfile}
          aria-label={`Delivering to ${profile.address}. Change`}
          className="ml-2 hidden min-h-10 max-w-52 min-w-0 items-center gap-1.5 rounded-full border border-line bg-steel/70 px-3 text-left text-sm font-medium text-ink hover:border-ink/25 xl:flex"
        >
          <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-leaf" />
          <span className="truncate">{profile.address}</span>
        </button>
        <nav aria-label="Main" className="ml-auto hidden h-full shrink-0 lg:flex">
          {links.map(({ id, label, active, badge }) => (
            <button
              key={id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => onGo(id)}
              className={`inline-flex shrink-0 items-center whitespace-nowrap border-b-2 px-2.5 pt-0.5 text-[0.95rem] font-semibold xl:px-3.5 ${
                active ? "border-leaf text-leaf" : "border-transparent text-soft hover:text-ink"
              }`}
            >
              {label}
              {badge > 0 && (
                <span key={badge} className="badge-pop num ml-1.5 inline-block rounded-full bg-leaf px-1.5 text-xs leading-5 font-bold text-white">
                  {badge}
                </span>
              )}
            </button>
          ))}
        </nav>
        <button
          type="button"
          onClick={() => onGo("cart")}
          aria-label={count > 0 ? `Cart, ${count} ${count === 1 ? "item" : "items"}, ${rupees(cart!.total_amount)}` : "Cart, empty"}
          className={`num ml-1 hidden min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3 text-sm font-bold lg:inline-flex xl:ml-2 xl:px-3.5 ${
            count > 0
              ? "bg-leaf text-white shadow-sm hover:bg-leaf-dark"
              : "border border-line bg-white text-ink hover:bg-steel"
          }`}
        >
          <ShoppingBag aria-hidden="true" className="h-4 w-4 shrink-0" />
          {count > 0 ? (
            <span key={cart!.version} className="pop inline-block whitespace-nowrap">
              {count} {count === 1 ? "item" : "items"}, {rupees(cart!.total_amount)}
            </span>
          ) : (
            "Cart"
          )}
        </button>
        <button
          type="button"
          onClick={onOpenProfile}
          className="ml-auto flex min-h-11 min-w-0 items-center gap-2 rounded-xl py-1 pr-1 pl-2 text-right leading-tight hover:bg-steel lg:ml-1 lg:shrink-0"
        >
          <span className="sr-only">Change your food profile: </span>
          <span className="min-w-0 max-w-40">
            <span className="block truncate text-sm font-semibold text-ink">{DIET_NAMES[profile.diet]}</span>{" "}
            {profile.allergens.length > 0 && (
              <span className="block truncate text-xs font-medium text-soft">
                No {profile.allergens.map(allergenName).join(", ")}
              </span>
            )}
          </span>
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-bold text-white uppercase">
            {name[0]}
          </span>
        </button>
      </div>
    </header>
  );
}
