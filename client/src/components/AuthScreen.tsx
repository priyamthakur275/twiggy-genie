import React, { useState } from "react";
import { Check, Eye, EyeOff } from "lucide-react";
import { api, ApiError, type AuthResponse } from "../api";
import { ProfileFields, type FoodProfile } from "./ProfileFields";
import { field, Notice, primaryButton, VegMark } from "./ui";

const DEMO = { email: "demo@twiggy.app", password: "TwiggyDemo!2026" };
const NEW_PROFILE: FoodProfile = { city: "Bengaluru", address: "", diet: "veg", allergens: [], budget: "500" };

/** A real request from the contest brief, with real dishes and prices from the dataset. */
function Example() {
  return (
    <div className="max-w-md">
      <p className="ml-auto w-fit max-w-[19rem] rounded-xl rounded-br-none bg-white px-4 py-2.5 text-lg leading-snug text-ink">
        Something spicy under ₹300 in 30 minutes. No peanuts, I'm vegetarian.
      </p>
      <div className="slip mt-5 -rotate-1 px-5 pt-4 text-ink">
        <p className="sign text-xl">Sweet Corner 85</p>
        <p className="slip-rule mt-3 flex items-center gap-2.5 pt-3 text-lg">
          <VegMark type="veg" />
          <span className="flex-1 font-semibold">1 × Mysore Masala Dosa</span>
          <strong className="num">₹272</strong>
        </p>
        <ul className="slip-rule mt-3 grid grid-cols-2 gap-x-4 gap-y-1 pt-3">
          {["Vegetarian", "No listed peanut", "Under ₹300", "About 19 min"].map((text) => (
            <li key={text} className="flex items-center gap-1.5">
              <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-veg" strokeWidth={3} />
              {text}
            </li>
          ))}
        </ul>
        <p className="slip-rule mt-3 pt-3 font-bold">Shall I place this order?</p>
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
      onClick={() => void run("demo", () => api.login(DEMO.email, DEMO.password))}
      className="min-h-13 w-full rounded-lg bg-turmeric px-5 text-lg font-bold text-ink hover:brightness-95 disabled:opacity-50"
    >
      {busy === "demo" ? "Opening…" : "Try the demo"}
    </button>
  );

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.15fr_1fr]">
      <section className={`${joiningGroup ? "hidden lg:flex" : "flex"} flex-col justify-between gap-10 bg-leaf px-5 py-8 text-white sm:px-10 lg:px-16 lg:py-12`}>
        <p className="sign text-2xl text-turmeric">Twiggy Genie</p>
        <div>
          <h1 className="sign max-w-[13ch] text-[clamp(2.6rem,6.2vw,5rem)]">Say what you feel like eating.</h1>
          <p className="mt-4 max-w-[46ch] text-lg text-white/85 sm:text-xl">
            Genie finds dishes that fit your diet, allergies and budget. It orders only after you say yes.
          </p>
          {/* On a phone the form is far below, so the quickest way in comes first. */}
          <div className="mt-6 max-w-sm lg:hidden">{demoButton}</div>
        </div>
        <Example />
      </section>

      <section className="flex flex-col justify-center bg-white px-5 py-10 sm:px-10 lg:px-16">
        <div className="mx-auto w-full max-w-md">
          {note && !error && (
            <div className="mb-5">
              <Notice tone="info">{note}</Notice>
            </div>
          )}
          {joiningGroup && (
            <p className="mb-5 rounded-lg bg-turmeric px-4 py-3 font-semibold text-ink">
              You are joining a group order. Log in or sign up to add your dishes.
            </p>
          )}
          <h2 className="sign text-3xl">{signingUp ? "Create your account" : "Log in"}</h2>
          <p className="mt-1.5 text-soft">
            {signingUp ? "Already have one?" : "New here?"}{" "}
            <button
              type="button"
              onClick={() => {
                setMode(signingUp ? "login" : "signup");
                setError(null);
              }}
              className="min-h-10 font-semibold text-leaf underline underline-offset-4"
            >
              {signingUp ? "Log in" : "Create an account"}
            </button>
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            {signingUp && (
              <label className="block">
                <span className="mb-1 block font-semibold">Name</span>
                <input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={field} />
              </label>
            )}
            <label className="block">
              <span className="mb-1 block font-semibold">Email</span>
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
              <label htmlFor="password" className="mb-1 block font-semibold">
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
              {signingUp && <p className="mt-1 text-[0.95rem] text-soft">At least 8 characters</p>}
            </div>
            {signingUp && <ProfileFields value={food} onChange={setFood} />}
            {error && <Notice tone="error">{error}</Notice>}
            <button type="submit" disabled={busy !== null} className={`${primaryButton} min-h-12 w-full text-lg`}>
              {busy === "form" ? "One moment…" : signingUp ? "Create account" : "Log in"}
            </button>
          </form>

          {!signingUp && (
            <div className="mt-8 border-t border-line pt-6">
              <p>Just looking? Use the shared demo account, with no sign-up.</p>
              <div className="mt-3">{demoButton}</div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
