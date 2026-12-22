import React, { useId, useState } from "react";
import { Eye, EyeOff, ShieldCheck, Sparkles } from "lucide-react";
import {
  ALLERGENS,
  CITIES,
  DIETS,
  type Allergen,
  type City,
  type Diet,
} from "@twiggy/shared";
import { api, ApiError, type AuthResponse } from "../api";

interface AuthScreenProps {
  onAuthenticated: (res: AuthResponse) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [city, setCity] = useState<City>("Bengaluru");
  const [diet, setDiet] = useState<Diet>("veg");
  const [allergens, setAllergens] = useState<Allergen[]>([]);
  const [budget, setBudget] = useState("500");
  const [address, setAddress] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errorId = useId();

  function toggleAllergen(item: Allergen) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  }

  function fillDemo() {
    setMode("login");
    setEmail("demo@twiggy.app");
    setPassword("TwiggyDemo!2026");
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "login") {
        const res = await api.login(email.trim(), password);
        onAuthenticated(res);
      } else {
        const parsedBudget = Math.max(50, Number(budget) || 500);
        const res = await api.signup({
          name: name.trim(),
          email: email.trim(),
          password,
          city,
          diet,
          allergens,
          default_budget: parsedBudget,
          ...(address.trim().length >= 3 ? { address: address.trim() } : {}),
        });
        onAuthenticated(res);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not connect to the server. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col items-center justify-center px-4 py-10 lg:flex-row lg:gap-14">
      <section className="mb-8 max-w-md text-center lg:mb-0 lg:text-left">
        <div className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-medium text-stone-700 shadow-xs">
          <Sparkles className="h-3.5 w-3.5 text-[#c84b31]" aria-hidden="true" />
          <span>India AI Open 2026 · Built on MCP</span>
        </div>
        <h1 className="font-display mt-4 text-4xl font-semibold tracking-tight text-stone-900 sm:text-5xl">
          Twiggy Genie
        </h1>
        <p className="mt-4 text-base leading-relaxed text-stone-600">
          Order food naturally across six Indian cities — with every diet,
          allergen, budget, and confirmation enforced in backend code, not just
          a prompt.
        </p>
        <ul className="mt-6 space-y-2.5 text-sm text-stone-700">
          <li className="flex items-center justify-center gap-2 lg:justify-start">
            <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Hard diet &amp; allergen guards on every tool call</span>
          </li>
          <li className="flex items-center justify-center gap-2 lg:justify-start">
            <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Single-use confirmations &amp; second approval above ₹2,000</span>
          </li>
          <li className="flex items-center justify-center gap-2 lg:justify-start">
            <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Works in Genie or any MCP assistant at /mcp</span>
          </li>
        </ul>
      </section>

      <section className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-7">
        <div
          className="mb-5 grid grid-cols-2 rounded-xl bg-stone-100 p-1"
          role="tablist"
          aria-label="Authentication mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`min-h-11 rounded-lg text-sm font-medium transition ${
              mode === "login"
                ? "bg-white text-stone-900 shadow-xs"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            Log in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            onClick={() => {
              setMode("signup");
              setError(null);
            }}
            className={`min-h-11 rounded-lg text-sm font-medium transition ${
              mode === "signup"
                ? "bg-white text-stone-900 shadow-xs"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate={false}>
          {mode === "signup" && (
            <div>
              <label
                htmlFor="auth-name"
                className="mb-1 block text-sm font-medium text-stone-800"
              >
                Full name
              </label>
              <input
                id="auth-name"
                name="name"
                type="text"
                autoComplete="name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-stone-900"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1 block text-sm font-medium text-stone-800"
            >
              Email
            </label>
            <input
              id="auth-email"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-stone-900"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1 block text-sm font-medium text-stone-800"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="auth-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                minLength={mode === "signup" ? 8 : 1}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3.5 pr-12 text-stone-900"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-pressed={showPassword}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute top-1/2 right-2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {mode === "signup" && (
              <p className="mt-1 text-xs text-stone-500">At least 8 characters.</p>
            )}
          </div>

          {mode === "signup" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="auth-city"
                    className="mb-1 block text-sm font-medium text-stone-800"
                  >
                    City
                  </label>
                  <select
                    id="auth-city"
                    name="city"
                    value={city}
                    onChange={(e) => setCity(e.target.value as City)}
                    className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3 text-stone-900"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="auth-budget"
                    className="mb-1 block text-sm font-medium text-stone-800"
                  >
                    Budget (₹)
                  </label>
                  <input
                    id="auth-budget"
                    name="default_budget"
                    type="number"
                    min={50}
                    max={50000}
                    inputMode="numeric"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3 text-stone-900"
                  />
                </div>
              </div>

              <fieldset>
                <legend className="mb-1.5 text-sm font-medium text-stone-800">
                  Diet
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  {DIETS.map((d) => (
                    <label
                      key={d}
                      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-stone-200 px-3 text-sm text-stone-800 hover:bg-stone-50"
                    >
                      <input
                        type="radio"
                        name="diet"
                        value={d}
                        checked={diet === d}
                        onChange={() => setDiet(d)}
                        className="accent-[#c84b31]"
                      />
                      <span className="capitalize">{d}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-1.5 text-sm font-medium text-stone-800">
                  Allergens to block
                </legend>
                <div className="flex flex-wrap gap-2">
                  {ALLERGENS.map((a) => (
                    <label
                      key={a}
                      className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-stone-200 px-3 text-xs font-medium text-stone-700 hover:bg-stone-50"
                    >
                      <input
                        type="checkbox"
                        checked={allergens.includes(a)}
                        onChange={() => toggleAllergen(a)}
                        className="accent-[#c84b31]"
                      />
                      <span>{a.replace("_", " ")}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div>
                <label
                  htmlFor="auth-address"
                  className="mb-1 block text-sm font-medium text-stone-800"
                >
                  Delivery address (optional)
                </label>
                <input
                  id="auth-address"
                  name="address"
                  type="text"
                  autoComplete="street-address"
                  placeholder="Uses city center if left blank"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-stone-900"
                />
              </div>
            </>
          )}

          {error && (
            <div
              id={errorId}
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="min-h-12 w-full rounded-xl bg-[#c84b31] px-4 text-sm font-semibold text-white transition hover:bg-[#b03f27] disabled:opacity-60"
          >
            {submitting
              ? "Please wait…"
              : mode === "login"
                ? "Log in to Genie"
                : "Create account"}
          </button>

          {mode === "login" && (
            <button
              type="button"
              onClick={fillDemo}
              className="min-h-11 w-full rounded-xl border border-stone-300 bg-stone-50 px-4 text-xs font-medium text-stone-700 hover:bg-stone-100"
            >
              Fill demo account (demo@twiggy.app)
            </button>
          )}
        </form>
      </section>
    </main>
  );
}
