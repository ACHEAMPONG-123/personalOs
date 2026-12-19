import Link from "next/link";
import { LogoutButton } from "@/components/ui/LogoutButton";

interface AppShellProps {
  activePath: "/" | "/today" | "/goals" | "/constitution" | "/domains" | "/decisions";
  displayName: string;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ href: AppShellProps["activePath"]; label: string }> = [
  { href: "/", label: "Overview" },
  { href: "/today", label: "Today" },
  { href: "/goals", label: "Goals" },
  { href: "/constitution", label: "Constitution" },
  { href: "/domains", label: "Domains" },
  { href: "/decisions", label: "Decisions" },
];

export function AppShell({ activePath, displayName, children }: AppShellProps) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-page)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <div className="flex items-baseline gap-6">
            <Link href="/" className="type-h3 text-[var(--text-primary)] whitespace-nowrap">
              Personal OS<span className="text-[var(--accent-primary)]">.</span>
            </Link>
            <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-1 sm:gap-2">
              {NAV_ITEMS.map((item) => {
                const isActive = item.href === activePath;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={`rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
                      isActive
                        ? "bg-[var(--bg-surface)] text-[var(--accent-primary)] border border-[var(--border-subtle)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <span className="type-caption hidden text-[var(--text-secondary)] md:inline">
              {displayName}
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-8 px-5 py-8 sm:px-8 sm:py-10">{children}</main>
    </div>
  );
}
