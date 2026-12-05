"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { MenuIcon } from "./Icons";
import Modal from "./Modal";
import ThemeToggle from "./ThemeToggle";

export interface NavLinkItem {
  href: string;
  label: string;
}

export default function NavbarClient({
  links,
  userLabel,
}: {
  links: NavLinkItem[];
  userLabel: string | null;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header
      className="sticky top-0 z-40"
      style={{
        backgroundColor: "var(--primary)",
        color: "var(--on-primary)",
        borderBottom: "2px solid var(--gold)",
      }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            className="inline-flex items-center gap-2 min-h-[44px] px-1 text-lg font-bold tracking-tight whitespace-nowrap"
            style={{ color: "var(--on-primary)" }}
          >
            <span
              className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
              style={{ backgroundColor: "var(--gold)" }}
              aria-hidden="true"
            />
            <span>Campus Connect</span>
          </Link>
        </div>

        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-1">
          {links.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className="inline-flex items-center min-h-[44px] px-3 py-2 rounded-lg text-sm font-semibold whitespace-nowrap"
                style={{
                  color: "var(--on-primary)",
                  borderBottom: active ? "2px solid var(--gold)" : "2px solid transparent",
                }}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {userLabel ? (
            <Link
              href="/profile"
              className="hidden sm:inline-flex items-center min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium truncate max-w-[160px]"
              style={{
                color: "var(--on-primary)",
                border: "1px solid var(--border)",
              }}
            >
              {userLabel}
            </Link>
          ) : null}

          <ThemeToggle compact />

          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={menuOpen}
            className="lg:hidden inline-flex items-center justify-center rounded-lg min-h-[44px] min-w-[44px] p-2"
            style={{
              color: "var(--on-primary)",
              border: "1px solid var(--gold)",
            }}
          >
            <MenuIcon className="h-5 w-5" />
          </button>
        </div>
      </div>

      <Modal
        open={menuOpen}
        title="Navigation"
        onClose={() => setMenuOpen(false)}
      >
        <nav aria-label="Mobile navigation" className="flex flex-col gap-2">
          {links.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                aria-current={active ? "page" : undefined}
                className="ec-btn justify-start w-full"
                style={{
                  backgroundColor: active ? "var(--primary)" : "var(--bg)",
                  color: active ? "var(--on-primary)" : "var(--text)",
                  border: "1px solid var(--border)",
                }}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </Modal>
    </header>
  );
}
