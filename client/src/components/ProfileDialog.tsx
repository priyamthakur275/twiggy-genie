import React, { useEffect, useRef, useState } from "react";
import { LogOut, Plug, X } from "lucide-react";
import type { PublicProfile, PublicUser } from "@twiggy/shared";
import { api, ApiError } from "../api";
import { ProfileFields, toFoodProfile } from "./ProfileFields";
import { field, Notice, primaryButton, quietButton } from "./ui";

interface ProfileDialogProps {
  open: boolean;
  user: PublicUser;
  profile: PublicProfile;
  onClose: () => void;
  onSaved: (user: PublicUser, profile: PublicProfile) => void;
  onConnect: () => void;
  onLogout: () => void;
}

export function ProfileDialog({ open, user, profile, onClose, onSaved, onConnect, onLogout }: ProfileDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(user.name);
  const [food, setFood] = useState(toFoodProfile(profile));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setName(user.name);
      setFood(toFoodProfile(profile));
      setError(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, user, profile]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const { budget, address, ...rest } = food;
      const saved = await api.updateProfile({
        ...rest,
        name: name.trim(),
        address: address.trim(),
        default_budget: Number(budget),
      });
      onSaved(saved.user, saved.profile);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Your changes were not saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="profile-dialog-title"
      onClose={onClose}
      className="m-auto max-h-[92dvh] w-[min(94vw,36rem)] rounded-xl bg-white p-0 text-ink"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-6 py-3">
        <h2 id="profile-dialog-title" className="sign text-2xl">
          Your food profile
        </h2>
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-steel">
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
      <form onSubmit={handleSave} className="space-y-5 px-6 py-5">
        <label className="block">
          <span className="mb-1 block font-semibold">Name</span>
          <input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={field} />
        </label>
        <ProfileFields value={food} onChange={setFood} addressRequired />
        {error && <Notice tone="error">{error}</Notice>}
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className={quietButton}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={primaryButton}>
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
      <div className="flex flex-wrap justify-between gap-2 border-t border-line px-6 py-4">
        <button type="button" onClick={onConnect} className={quietButton}>
          <Plug aria-hidden="true" className="h-4 w-4" />
          Connect an assistant
        </button>
        <button type="button" onClick={onLogout} className={quietButton}>
          <LogOut aria-hidden="true" className="h-4 w-4" />
          Log out
        </button>
      </div>
    </dialog>
  );
}
