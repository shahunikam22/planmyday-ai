import React, { useState } from "react";
import { X, LogIn, UserPlus, KeyRound, CheckCircle2, AlertCircle } from "lucide-react";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";

export function AuthModal() {
  const { authModalOpen, authModalMode, closeAuthModal, login, signup, openAuthModal } = useAuth();
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [devResetToken, setDevResetToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!authModalOpen) return null;

  const resetForm = () => {
    setError(null);
    setInfo(null);
    setDevResetToken(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (authModalMode === "login") {
        await login(email, password);
      } else if (authModalMode === "signup") {
        await signup(email, fullName, password);
      } else if (authModalMode === "reset") {
        if (!resetToken) {
          const res = await api.requestPasswordReset(email);
          setInfo(res.message + (res.note ? ` ${res.note}` : ""));
          if (res.dev_reset_token) {
            setDevResetToken(res.dev_reset_token);
            setResetToken(res.dev_reset_token);
          }
        } else {
          const res = await api.confirmPasswordReset(resetToken, password);
          setInfo(res.message);
          setResetToken("");
          setPassword("");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Account Authentication"
    >
      <div className="surface-card rounded-3xl w-full max-w-md p-6 relative animate-in fade-in zoom-in-95 duration-150">
        <button
          type="button"
          onClick={closeAuthModal}
          aria-label="Close authentication modal"
          className="absolute top-4 right-4 p-2 rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)]"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow">
            {authModalMode === "login" ? (
              <LogIn className="w-5 h-5" />
            ) : authModalMode === "signup" ? (
              <UserPlus className="w-5 h-5" />
            ) : (
              <KeyRound className="w-5 h-5" />
            )}
          </div>
          <div>
            <h2 className="text-lg font-bold">
              {authModalMode === "login"
                ? "Welcome back"
                : authModalMode === "signup"
                  ? "Create your account"
                  : "Reset your password"}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">Argon2 password hashing · JWT sessions</p>
          </div>
        </div>

        <div className="flex gap-1 p-1 rounded-xl surface-muted mb-5">
          {(["login", "signup", "reset"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                resetForm();
                openAuthModal(m);
              }}
              className={`flex-1 py-1.5 rounded-lg text-xs font-medium capitalize transition ${
                authModalMode === m
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {m === "reset" ? "Reset" : m === "signup" ? "Sign up" : "Log in"}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-300 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs space-y-1.5">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{info}</span>
            </div>
            {devResetToken && (
              <div className="font-mono text-[11px] bg-black/5 dark:bg-white/10 p-2 rounded-lg break-all">
                Token: {devResetToken}
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {authModalMode === "signup" && (
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)]">Full name</label>
              <input
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Aarav Sharma"
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl surface-muted outline-none text-sm focus:ring-2 focus:ring-[var(--accent)]/40"
              />
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)]">Email address</label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@college.edu"
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl surface-muted outline-none text-sm focus:ring-2 focus:ring-[var(--accent)]/40"
            />
          </div>

          {authModalMode === "reset" && (
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Reset token (leave blank to request one)
              </label>
              <input
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                placeholder="Paste reset token"
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl surface-muted outline-none text-sm font-mono focus:ring-2 focus:ring-[var(--accent)]/40"
              />
            </div>
          )}

          {(authModalMode !== "reset" || !!resetToken) && (
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                {authModalMode === "reset" ? "New password (min 8 chars)" : "Password"}
              </label>
              <input
                required
                type="password"
                minLength={authModalMode === "login" ? 1 : 8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl surface-muted outline-none text-sm focus:ring-2 focus:ring-[var(--accent)]/40"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white font-semibold text-sm shadow-sm hover:opacity-95 disabled:opacity-50 transition"
          >
            {busy
              ? "Please wait..."
              : authModalMode === "login"
                ? "Log in"
                : authModalMode === "signup"
                  ? "Create account"
                  : resetToken
                    ? "Confirm new password"
                    : "Request reset token"}
          </button>
        </form>
      </div>
    </div>
  );
}
