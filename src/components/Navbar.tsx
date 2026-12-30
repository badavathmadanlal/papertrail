"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  FileCheck2,
  LayoutDashboard,
  ListOrdered,
  Search,
} from "lucide-react";

interface NavbarProps {
  todayLabel: string;
}

const NAV_ITEMS = [
  { href: "/", label: "Operations", icon: LayoutDashboard },
  { href: "/triage", label: "Top 10 Queue", icon: ListOrdered },
  { href: "/status", label: "Customer Status", icon: Search },
] as const;

function NavLinks({ activePath }: { activePath: string | null }) {
  return (
    <nav aria-label="Primary navigation" className="flex items-center gap-1">
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const isActive =
          activePath !== null &&
          (href === "/"
            ? activePath === "/" || activePath.startsWith("/orders")
            : activePath.startsWith(href));

        return (
          <Link
            key={href}
            href={href}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              isActive
                ? "bg-slate-900 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function ActiveNavLinks() {
  const pathname = usePathname();
  return <NavLinks activePath={pathname} />;
}

export function Navbar({ todayLabel }: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex items-center gap-2 text-slate-900 transition hover:opacity-80"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white shadow-sm">
              <FileCheck2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-base font-semibold tracking-tight">
              PaperTrail Ops
            </span>
          </Link>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
            <CalendarDays
              className="h-3.5 w-3.5 text-slate-500"
              aria-hidden="true"
            />
            Today: {todayLabel}
          </span>
        </div>

        <Suspense fallback={<NavLinks activePath={null} />}>
          <ActiveNavLinks />
        </Suspense>
      </div>
    </header>
  );
}
