import React, { useEffect, useRef, useState } from "react";
import { Copy, KeyRound, X } from "lucide-react";
import {
  ALLERGENS,
  CITIES,
  DIETS,
  type Allergen,
  type City,
  type Diet,
  type PublicProfile,
  type PublicUser,
} from "@twiggy/shared";
import { api, ApiError } from "../api";

interface ProfileDialogProps {
  open: boolean;
  user: PublicUser;
  profile: PublicProfile;
  onClose: () => void;
  onSaved: (user: PublicUser, profile: PublicProfile) => void;
}

export function ProfileDialog({
  open,
  user,
  profile,
  onClose,
  onSaved,
}: ProfileDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState<City>(profile.city);
  const [address, setAddress] = useState(profile.address);
  const [diet, setDiet] = useState<Diet>(profile.diet);
  const [allergens, setAllergens] = useState<Allergen[]>(profile.allergens);
  const [budget, setBudget] = useState(String(profile.default_budget));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mcpToken, setMcpToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setName(user.name);
      setCity(profile.city);
      setAddress(profile.address);
      setDiet(profile.diet);
      setAllergens(profile.allergens);
      setBudget(String(profile.default_budget));
      setError(null);
      setMcpToken(null);
      setCopied(false);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, user, profile]);

  function toggleAllergen(item: Allergen) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const updated = await api.updateProfile({
        name: name.trim(),
        city,
        address: address.trim(),
        diet,
        allergens,
        default_budget: Math.max(0, Number(budget) || 0),
      });
      onSaved(updated.user, updated.profile);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  }

  async function handleIssueToken() {
    setError(null);
    try {
      const res = await api.createMcpToken("Web app MCP token");
      setMcpToken(res.token);
      setCopied(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create token.");
    }
  }

  async function copyToken() {
    if (!mcpToken) return;
    await navigator.clipboard.writeText(mcpToken).catch(() => {});
    setCopied(true);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="profile-dialog-title"
      onClose={onClose}
      className="m-auto w-[min(94vw,32rem)] rounded-2xl border border-stone-200 bg-white p-0 text-stone-900 shadow-xl"
    >
      <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
        <h1 id="profile-dialog-title" className="text-lg font-semibold">
          Profile &amp; Safety Preferences
        </h1>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close profile dialog"
          className="flex h-10 w-10 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSave} className="space-y-4 px-5 py-5">
        <p className="text-xs text-stone-600">
          Changing your address, diet, allergens, or budget automatically
          invalidates any open order confirmation.
        </p>

        <div>
          <label
            htmlFor="prof-name"
            className="mb-1 block text-sm font-medium text-stone-800"
          >
            Name
          </label>
          <input
            id="prof-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-stone-300 px-3"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="prof-city"
              className="mb-1 block text-sm font-medium text-stone-800"
            >
              City
            </label>
            <select
              id="prof-city"
              value={city}
              onChange={(e) => setCity(e.target.value as City)}
              className="min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3"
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
              htmlFor="prof-budget"
              className="mb-1 block text-sm font-medium text-stone-800"
            >
              Default budget (₹)
            </label>
            <input
              id="prof-budget"
              type="number"
              min={0}
              max={50000}
              inputMode="numeric"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-stone-300 px-3"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="prof-address"
            className="mb-1 block text-sm font-medium text-stone-800"
          >
            Delivery address
          </label>
          <input
            id="prof-address"
            type="text"
            required
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-stone-300 px-3"
          />
        </div>

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-stone-800">
            Diet
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {DIETS.map((d) => (
              <label
                key={d}
                className="flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-stone-200 px-3 text-sm"
              >
                <input
                  type="radio"
                  name="prof-diet"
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
            Blocked allergens
          </legend>
          <div className="flex flex-wrap gap-2">
            {ALLERGENS.map((a) => (
              <label
                key={a}
                className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-stone-200 px-3 text-xs font-medium text-stone-700"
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

        <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-stone-800">
                External MCP token
              </p>
              <p className="text-xs text-stone-600">
                Use in Claude Desktop, Cursor, or MCP Inspector at /mcp
              </p>
            </div>
            <button
              type="button"
              onClick={handleIssueToken}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 text-xs font-medium text-stone-800 hover:bg-stone-100"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Generate
            </button>
          </div>
          {mcpToken && (
            <div className="mt-2.5 flex items-center gap-2">
              <code className="flex-1 truncate rounded-lg bg-white px-2.5 py-2 text-xs text-stone-800 ring-1 ring-stone-200">
                {mcpToken}
              </code>
              <button
                type="button"
                onClick={copyToken}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-stone-900 px-2.5 text-xs font-medium text-white"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-xl border border-stone-300 px-4 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-11 rounded-xl bg-[#c84b31] px-5 text-sm font-semibold text-white hover:bg-[#b03f27] disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
