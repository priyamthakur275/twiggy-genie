import { useState, type FormEvent } from "react";
import { MapPin, Mic, Search, ShoppingBag } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import type { CartData } from "../api";
import { TwiggyLogo } from "./TwiggyLogo";
import { allergenName, DIET_NAMES, rupees } from "./ui";

interface HeaderProps {
  name: string;
  profile: PublicProfile;
  cart: CartData | null;
  links: Array<{ id: string; label: string; active: boolean; badge: number }>;
  onGo: (id: string) => void;
  onSearch: (query: string) => void;
  onOpenGenie: () => void;
  onOpenProfile: () => void;
}

export function Header({ name, profile, cart, links, onGo, onSearch, onOpenGenie, onOpenProfile }: HeaderProps) {
  const [navQuery, setNavQuery] = useState("");
  const count = cart?.item_count ?? 0;

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const q = navQuery.trim();
    if (!q) return onGo("browse");
    onSearch(q);
    setNavQuery("");
  }

  return (
    <header className="sticky top-0 z-20 bg-white/98 text-ink shadow-[0_15px_40px_-20px_rgba(40,44,63,0.16)] backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-[88rem] items-center gap-2 px-4 sm:px-6 lg:h-16 lg:px-8 xl:gap-3">
        <h1 className="shrink-0">
          <button
            type="button"
            onClick={() => onGo("home")}
            className="flex items-center rounded-lg py-1"
          >
            <TwiggyLogo />
          </button>
        </h1>

        <button
          type="button"
          onClick={onOpenProfile}
          title={profile.address}
          aria-label={`Delivering to ${profile.city}, ${profile.address}. Change`}
          className="ml-1 hidden min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-line bg-steel px-3 text-left text-xs font-semibold text-ink hover:border-ink/25 xl:flex"
        >
          <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-leaf" />
          <span className="whitespace-nowrap">{profile.city}</span>
        </button>

        {/* Center wide non-clipping search input (desktop XL+ so 1024-1100px laptop nav stays crisp) */}
        <form
          role="search"
          onSubmit={handleSearchSubmit}
          className="mx-auto hidden min-w-0 max-w-lg flex-1 items-center gap-1.5 rounded-xl border border-line bg-steel py-0.5 pr-1 pl-3.5 focus-within:border-brand-bright focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-bright/20 xl:flex"
        >
          <Search aria-hidden="true" className="h-4 w-4 shrink-0 text-soft" />
          <input
            id="header-search-input"
            type="search"
            aria-label="Search dishes or restaurants"
            value={navQuery}
            onChange={(e) => setNavQuery(e.target.value)}
            placeholder="Search dishes or restaurants..."
            className="min-h-9 min-w-0 flex-1 bg-transparent text-sm text-ink !shadow-none !outline-none placeholder:text-soft"
          />
          <button
            type="button"
            onClick={onOpenGenie}
            aria-label="Voice search or ask Genie"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-soft hover:bg-white hover:text-leaf"
          >
            <Mic aria-hidden="true" className="h-4 w-4" />
          </button>
        </form>

        <nav aria-label="Main" className="ml-auto hidden h-full shrink-0 lg:flex xl:ml-0">
          {links.map(({ id, label, active, badge }) => (
            <button
              key={id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => onGo(id)}
              className={`inline-flex shrink-0 items-center whitespace-nowrap border-b-[3px] px-2.5 pt-0.5 text-[0.9rem] font-bold ${
                active ? "border-brand-bright text-leaf" : "border-transparent text-ink/80 hover:text-leaf"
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
          className={`num ml-1 hidden min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-sm font-bold lg:inline-flex ${
            count > 0
              ? "bg-leaf text-white shadow-sm hover:bg-leaf-dark"
              : "border border-line bg-white text-ink hover:bg-steel"
          }`}
        >
          <ShoppingBag aria-hidden="true" className="h-4 w-4 shrink-0" />
          {count > 0 ? (
            <span key={`${count}-${cart!.total_amount}`} className="pop inline-block whitespace-nowrap">
              {count} {count === 1 ? "item" : "items"} · {rupees(cart!.total_amount)}
            </span>
          ) : (
            "Cart"
          )}
        </button>

        <button
          type="button"
          onClick={onOpenProfile}
          className="ml-auto flex min-h-11 min-w-0 items-center gap-2 rounded-full py-1 pr-1 pl-2.5 text-right leading-tight hover:bg-steel lg:ml-1 lg:shrink-0"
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
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-obsidian text-sm font-bold text-white uppercase ring-2 ring-line"
          >
            {name[0]}
          </span>
        </button>
      </div>
    </header>
  );
}
