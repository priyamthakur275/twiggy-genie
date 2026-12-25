import { MapPin, ReceiptText } from "lucide-react";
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
    <header className="sticky top-0 z-20 bg-leaf text-white">
      <div className={`${page} flex h-16 items-center gap-2 xl:gap-3`}>
        <h1 className="sign shrink-0 text-xl text-turmeric sm:text-2xl">
          <button type="button" onClick={() => onGo("home")} className="whitespace-nowrap">
            Twiggy Genie
          </button>
        </h1>
        <button type="button" onClick={onOpenProfile} aria-label={`Delivering to ${profile.address}. Change`} className="ml-3 hidden min-h-11 max-w-52 min-w-0 items-center gap-2 rounded-lg px-2 text-left hover:bg-leaf-dark xl:flex">
          <MapPin aria-hidden="true" className="h-4 w-4 shrink-0 text-turmeric" />
          <span className="truncate">{profile.address}</span>
        </button>
        <nav aria-label="Main" className="ml-auto hidden h-full shrink-0 lg:flex">
          {links.map(({ id, label, active, badge }) => (
            <button
              key={id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => onGo(id)}
              className={`shrink-0 whitespace-nowrap border-b-4 px-2.5 pt-1 text-base font-medium xl:px-3.5 xl:text-lg ${active ? "border-turmeric" : "border-transparent text-white/85 hover:text-white"}`}
            >
              {id === "genie" ? (
                <span className="flex items-center gap-1">
                  <Genie className="-my-1 h-9 w-9 shrink-0" />
                  {label}
                </span>
              ) : (
                label
              )}
              {badge > 0 && (
                <span key={badge} className="badge-pop num ml-2 inline-block rounded-full bg-turmeric px-2 text-sm font-bold text-ink">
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
          className={`num ml-1 hidden min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-sm font-bold lg:inline-flex xl:ml-2 xl:px-4 xl:text-base ${count > 0 ? "bg-turmeric text-ink hover:brightness-95" : "text-white/85 hover:bg-leaf-dark"}`}
        >
          <ReceiptText aria-hidden="true" className="h-5 w-5 shrink-0" />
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
          className="ml-auto flex min-h-11 min-w-0 items-center gap-2.5 lg:shrink-0 rounded-lg py-1 pr-1 pl-2 text-right leading-tight hover:bg-leaf-dark lg:ml-1"
        >
          <span className="sr-only">Change your food profile: </span>
          <span className="min-w-0 max-w-40">
            <span className="block truncate font-semibold">{DIET_NAMES[profile.diet]}</span>
            {" "}
            {profile.allergens.length > 0 && <span className="block truncate text-sm text-white/85">No {profile.allergens.map(allergenName).join(", ")}</span>}
          </span>
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-leaf-pale text-lg font-bold text-leaf uppercase">
            {name[0]}
          </span>
        </button>
      </div>
    </header>
  );
}
