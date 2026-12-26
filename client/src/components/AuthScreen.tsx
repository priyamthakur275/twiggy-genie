import React, { useState } from "react";
import { ArrowRight, Check, Eye, EyeOff, Mic, Plug, ShieldCheck } from "lucide-react";
import { api, ApiError, type AuthResponse } from "../api";
import { DishPic } from "./DishPic";
import { ProfileFields, type FoodProfile } from "./ProfileFields";
import { TwiggyLogo } from "./TwiggyLogo";
import { field, Notice, primaryButton, VegMark } from "./ui";

const NEW_PROFILE: FoodProfile = { city: "Bengaluru", address: "", diet: "veg", allergens: [], budget: "500" };

const STATS = [
  ["6", "Indian cities"],
  ["120", "Restaurants"],
  ["3,000", "Dishes"],
] as const;

/** A real request from the contest brief, with real dishes and prices from the dataset. */
function Example() {
  return (
    <div className="max-w-md space-y-4">
      <p className="ml-auto w-fit max-w-[19rem] rounded-2xl rounded-br-sm border border-white/10 bg-white/[0.12] px-4 py-2.5 text-sm leading-snug text-white">
        Something spicy under ₹300 in 30 minutes. No peanuts, I&apos;m vegetarian.
      </p>
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-white text-ink shadow-[0_18px_50px_rgba(0,0,0,0.45)]">
        <div className="flex items-center justify-between border-b border-dashed border-line bg-jain-bg px-4 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-jain uppercase">
            <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
            Checks passed
          </span>
          <span className="num text-xs font-semibold text-soft">About 19 min</span>
        </div>
        <div className="p-4">
          <p className="sign text-lg">Sweet Corner 85</p>
          <p className="mt-2.5 flex items-center gap-2.5 border-t border-dashed border-line pt-2.5 text-sm">
            <VegMark type="veg" />
            <span className="flex-1 font-semibold">1 × Mysore Masala Dosa</span>
            <strong className="num font-extrabold">₹272</strong>
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-xl bg-ivory p-2.5 text-xs font-semibold text-jain">
            {["Vegetarian", "No listed peanut", "Under ₹300", "Open now"].map((text) => (
              <li key={text} className="flex items-center gap-1.5">
                <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0" strokeWidth={3} />
                {text}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs font-bold text-ink">Shall I place this order?</p>
        </div>
      </div>
    </div>
  );
}

interface AuthScreenProps {
  onAuthenticated: (res: AuthResponse) => void;
  joiningGroup: boolean;
  /** Why this screen is showing, when a login ran out. */
  note: string;
}

export function AuthScreen({ onAuthenticated, joiningGroup, note }: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [food, setFood] = useState(NEW_PROFILE);
  const [busy, setBusy] = useState<"form" | "demo" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const signingUp = mode === "signup";

  async function run(kind: "form" | "demo", request: () => Promise<AuthResponse>) {
    setError(null);
    setBusy(kind);
    try {
      onAuthenticated(await request());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the server. Check your connection and try again.");
      setBusy(null);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const { budget, address, ...rest } = food;
    void run("form", () =>
      signingUp
        ? api.signup({
            ...rest,
            name: name.trim(),
            email: email.trim(),
            password,
            default_budget: Number(budget),
            ...(address.trim() ? { address: address.trim() } : {}),
          })
        : api.login(email.trim(), password)
    );
  }

  const demoButton = (
    <button
      type="button"
      disabled={busy !== null}
      onClick={() => void run("demo", () => api.startDemo())}
      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-leaf px-5 text-base font-bold text-white shadow-sm hover:bg-leaf-dark disabled:opacity-50"
    >
      {busy === "demo" ? "Opening…" : (
        <>
          <span>Try the demo</span>
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </>
      )}
    </button>
  );

  return (
    <main className="grid min-h-dvh bg-ivory lg:grid-cols-[1.15fr_1fr]">
      {/* Dark Obsidian Editorial Culinary Left Panel with atmospheric glow & food photography */}
      <section className={`${joiningGroup ? "hidden lg:flex" : "flex"} obsidian-glow relative flex-col justify-between gap-4 overflow-hidden bg-obsidian px-5 py-4 text-white sm:px-10 lg:gap-10 lg:px-16 lg:py-12`}>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <DishPic name="Paneer Biryani" big now className="h-full w-full opacity-[0.18]" />
          <div className="absolute inset-0 bg-linear-to-t from-obsidian via-obsidian/80 to-obsidian/65" />
          <div className="absolute inset-0 bg-linear-to-r from-obsidian/85 via-obsidian/60 to-transparent" />
        </div>
        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <TwiggyLogo tone="dark" />
          <span className="glass-pill micro-label rounded-full px-3 py-1 text-stone-200">
            India AI Open 2026
          </span>
        </div>
        <div className="relative">
          <h1 className="sign max-w-[16ch] text-[1.6rem] leading-tight text-white lg:max-w-[13ch] lg:text-[clamp(2.5rem,4.5vw,4.25rem)]">
            Say what you feel like eating.
          </h1>
          <dl className="mt-6 hidden flex-wrap gap-3 lg:flex">
            {STATS.map(([num, label]) => (
              <div key={label} className="rounded-xl border border-white/10 bg-white/[0.06] px-4 py-2.5">
                <dt className="micro-label text-stone-300">{label}</dt>
                <dd className="sign num mt-0.5 text-xl text-white">{num}</dd>
              </div>
            ))}
          </dl>
          <ul className="mt-5 hidden flex-wrap gap-2 text-xs font-semibold text-stone-100 lg:flex">
            <li className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5">
              <Plug aria-hidden="true" className="h-3.5 w-3.5 text-orange-300" />
              8 MCP tools
            </li>
            <li className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5">
              <Mic aria-hidden="true" className="h-3.5 w-3.5 text-emerald-400" />
              Voice ordering
            </li>
            <li className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5">
              <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 text-emerald-400" />
              Code-enforced guardrails
            </li>
          </ul>
          <div className="mt-3 max-w-sm lg:hidden">{demoButton}</div>
        </div>
        <div className="relative hidden lg:block">
          <Example />
        </div>
      </section>

      {/* Pure-White Right Login & Demo Spotlight */}
      <section className="flex flex-col justify-center bg-white px-5 py-5 sm:px-10 lg:px-16 lg:py-10">
        <div className="mx-auto w-full max-w-md">
          {note && !error && (
            <div className="mb-5">
              <Notice tone="info">{note}</Notice>
            </div>
          )}
          {joiningGroup && (
            <p className="mb-5 rounded-xl border border-orange-200 bg-leaf-pale px-4 py-3 text-sm font-semibold text-ink">
              You are joining a group order. Log in or sign up to add your dishes.
            </p>
          )}
          <p className="micro-label text-leaf">{signingUp ? "Get started" : "Welcome back"}</p>
          <h2 className="sign mt-1 text-2xl sm:text-3xl">{signingUp ? "Create your account" : "Log in"}</h2>
          <p className="mt-1.5 text-sm text-soft">
            {signingUp ? "Already have one?" : "New here?"}{" "}
            <button
              type="button"
              onClick={() => {
                setMode(signingUp ? "login" : "signup");
                setError(null);
              }}
              className="min-h-9 font-semibold text-leaf underline underline-offset-4 hover:text-leaf-dark"
            >
              {signingUp ? "Log in" : "Create an account"}
            </button>
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {signingUp && (
              <label className="block">
                <span className="mb-1 block text-sm font-semibold">Name</span>
                <input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={field} />
              </label>
            )}
            <label className="block">
              <span className="mb-1 block text-sm font-semibold">Email</span>
              <input
                type="email"
                required
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={field}
              />
            </label>
            <div>
              <label htmlFor="password" className="mb-1 block text-sm font-semibold">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete={signingUp ? "new-password" : "current-password"}
                  minLength={signingUp ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${field} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute top-0.5 right-0.5 flex h-11 w-11 items-center justify-center rounded-lg text-soft hover:text-ink"
                >
                  {showPassword ? <EyeOff aria-hidden="true" className="h-5 w-5" /> : <Eye aria-hidden="true" className="h-5 w-5" />}
                </button>
              </div>
              {signingUp && <p className="mt-1 text-xs text-soft">At least 8 characters</p>}
            </div>
            {signingUp && <ProfileFields value={food} onChange={setFood} />}
            {error && <Notice tone="error">{error}</Notice>}
            <button type="submit" disabled={busy !== null} className={`${primaryButton} min-h-12 w-full text-base`}>
              {busy === "form" ? "One moment…" : signingUp ? "Create account" : "Log in"}
            </button>
          </form>

          {!signingUp && (
            <div className="mt-7">
              <div className="mb-5 flex items-center gap-3">
                <span aria-hidden="true" className="h-px flex-1 bg-line" />
                <span className="micro-label text-muted">Or explore instantly</span>
                <span aria-hidden="true" className="h-px flex-1 bg-line" />
              </div>
              <div className="mnc-shadow-sm rounded-2xl border border-line bg-ivory p-5">
                <p className="micro-label text-ink">Instant Preview</p>
                <p className="mt-1 text-sm font-medium text-soft">No sign-up · Private 24-hour guest session</p>
                <div className="mt-3">{demoButton}</div>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
