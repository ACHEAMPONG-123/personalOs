import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth/sessions";
import { LoginForm } from "@/components/ui/LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const session = await getCurrentSession();
  if (session) {
    redirect("/");
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-5 py-12">
      <div className="w-full max-w-md rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 sm:p-9">
        <header className="mb-8">
          <p className="type-label text-[var(--accent-primary)]">Private Local Host</p>
          <h1 className="type-h1 mt-2 text-[var(--text-primary)]">
            Personal OS<span className="text-[var(--accent-primary)]">.</span>
          </h1>
          <p className="mt-2 text-base text-[var(--text-secondary)]">
            Discipline, consistency, truthful records, and deliberate execution.
          </p>
        </header>

        <LoginForm />
      </div>
    </main>
  );
}
