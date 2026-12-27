import React, { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, KeyRound, LogOut, Plug, X } from "lucide-react";
import { isGuestEmail, type PublicProfile, type PublicUser } from "@twiggy/shared";
import { api, ApiError } from "../api";
import { ProfileFields, toFoodProfile } from "./ProfileFields";
import { TwiggyMark } from "./TwiggyLogo";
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

/** Fix #6: Pinned header + scrollable body + pinned footer so Connect & Log out never clip at 1440×900 or smaller. */
export function ProfileDialog({ open, user, profile, onClose, onSaved, onConnect, onLogout }: ProfileDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(user.name);
  const [food, setFood] = useState(toFoodProfile(profile));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pwOpen, setPwOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  const canChangePassword =
    user.email !== "demo@twiggy.app" && !isGuestEmail(user.email) && !user.is_eval_user;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setName(user.name);
      setFood(toFoodProfile(profile));
      setError(null);
      setPwOpen(false);
      setCurrentPassword("");
      setNewPassword("");
      setShowPasswords(false);
      setPwError(null);
      setPwSuccess(null);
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

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);
    if (newPassword.length < 8) {
      setPwError("New password must be at least 8 characters.");
      return;
    }
    setPwSaving(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setPwSuccess("Password changed. All other logins and connected apps were disconnected.");
    } catch (err) {
      setPwError(err instanceof ApiError ? err.message : "Your password was not changed. Try again.");
    } finally {
      setPwSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="profile-dialog-title"
      onClose={onClose}
      className="m-auto max-h-[85dvh] w-[min(94vw,38rem)] flex-col overflow-hidden rounded-2xl border border-line bg-white p-0 text-ink open:flex"
    >
      {/* Frosted Pinned Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-line bg-white/95 px-5 py-3.5 backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-2.5">
          <TwiggyMark className="h-7 w-7" />
          <h2 id="profile-dialog-title" className="sign text-xl sm:text-2xl">
            Your food profile
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-transparent text-soft hover:border-line hover:bg-steel hover:text-ink"
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>

      {/* Scrollable Middle Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3.5 sm:px-6 sm:py-4">
        <form id="profile-form" onSubmit={handleSave} className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-sm font-semibold">Name</span>
            <input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={field} />
          </label>
          <ProfileFields value={food} onChange={setFood} addressRequired />
          {error && <Notice tone="error">{error}</Notice>}
        </form>

        <div className="mt-4 border-t border-line pt-3">
          {canChangePassword ? (
            <>
              <button
                type="button"
                aria-expanded={pwOpen}
                aria-controls="change-password-panel"
                onClick={() => {
                  setPwOpen(!pwOpen);
                  setPwError(null);
                  setPwSuccess(null);
                }}
                className={quietButton}
              >
                <KeyRound aria-hidden="true" className="h-4 w-4" />
                Change password
              </button>
              {pwOpen && (
                <form id="change-password-panel" onSubmit={handlePasswordSubmit} className="mt-4 space-y-4">
                  <Notice tone="info">
                    Changing your password logs out all other devices and disconnects every connected app. This login stays signed in.
                  </Notice>
                  <label className="block">
                    <span className="mb-1 block text-sm font-semibold">Current password</span>
                    <input
                      type={showPasswords ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className={field}
                    />
                  </label>
                  <div>
                    <label htmlFor="new-password" className="mb-1 block text-sm font-semibold">
                      New password
                    </label>
                    <div className="relative">
                      <input
                        id="new-password"
                        type={showPasswords ? "text" : "password"}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className={`${field} pr-12`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPasswords(!showPasswords)}
                        aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
                        className="absolute top-0.5 right-0.5 flex h-11 w-11 items-center justify-center rounded-lg text-soft hover:text-ink"
                      >
                        {showPasswords ? <EyeOff aria-hidden="true" className="h-5 w-5" /> : <Eye aria-hidden="true" className="h-5 w-5" />}
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-soft">At least 8 characters</p>
                  </div>
                  {pwError && <Notice tone="error">{pwError}</Notice>}
                  {pwSuccess && <Notice tone="info">{pwSuccess}</Notice>}
                  <div className="flex justify-end">
                    <button type="submit" disabled={pwSaving} className={primaryButton}>
                      {pwSaving ? "Updating…" : "Change password"}
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : (
            <p className="text-xs leading-relaxed text-soft sm:text-sm">
              {isGuestEmail(user.email)
                ? "This is a guest account. It ends after 24 hours, or when you log out. Its orders and chats do not move to a new account."
                : "Password changes are turned off for demo and test accounts."}
            </p>
          )}
        </div>
      </div>

      {/* Pinned Footer — Connect an assistant, Log out, Cancel, Save changes always visible */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line bg-ivory px-5 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onConnect} className={`${quietButton} min-h-10 px-3 text-sm`}>
            <Plug aria-hidden="true" className="h-4 w-4" />
            Connect an assistant
          </button>
          <button type="button" onClick={onLogout} className={`${quietButton} min-h-10 px-3 text-sm`}>
            <LogOut aria-hidden="true" className="h-4 w-4" />
            Log out
          </button>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" onClick={onClose} className={`${quietButton} min-h-10 px-3.5 text-sm`}>
            Cancel
          </button>
          <button type="submit" form="profile-form" disabled={saving} className={`${primaryButton} min-h-10 px-4 text-sm`}>
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
