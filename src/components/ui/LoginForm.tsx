"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Lock, ArrowRight, ShieldCheck } from "lucide-react";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setError(json.error?.message ?? "Sign in failed. Please check your credentials.");
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("Unable to reach the local server. Confirm Personal OS is running.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <div>
        <label htmlFor="email" className="type-label block mb-2 text-[var(--text-secondary)]">
          Owner email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="owner@personal-os.local"
          className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-4 py-3 text-base text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] transition-colors focus:border-[var(--accent-primary)] focus:outline-none"
        />
      </div>

      <div>
        <label htmlFor="password" className="type-label block mb-2 text-[var(--text-secondary)]">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter your password"
          className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-4 py-3 text-base text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] transition-colors focus:border-[var(--accent-primary)] focus:outline-none"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-[var(--accent-primary)] bg-[#2a1f30] px-4 py-3 text-sm text-[var(--text-primary)]"
        >
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent-solid-bg)] px-5 py-3 text-base font-medium text-[var(--accent-solid-text)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Lock className="h-4 w-4" aria-hidden="true" />
        <span>{submitting ? "Verifying…" : "Sign in to Personal OS"}</span>
        {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
      </button>

      <div className="flex items-center gap-2 pt-2 text-[var(--text-secondary)] type-caption">
        <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
        <span>Private local session · Single-owner access only · No public registration</span>
      </div>
    </form>
  );
}
