"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Mic2, Trophy, User, X, Music, Upload, HelpCircle, Users } from "lucide-react";
import { useAuth } from "./AuthProvider";

const NAV_ITEMS = [
  { href: "/", label: "Главная", icon: Mic2 },
  { href: "/catalog", label: "Каталог", icon: Music },
  { href: "/party", label: "Пати (1–8)", icon: Users },
  { href: "/upload", label: "Загрузить", icon: Upload },
  { href: "/profile", label: "Мои треки", icon: User },
  { href: "/leaderboard", label: "Рейтинг", icon: Trophy },
  { href: "/#how-it-works", label: "Как работает", icon: HelpCircle },
];

export default function Navbar() {
  const pathname = usePathname();
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#09090F]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 shrink-0 whitespace-nowrap text-white transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] rounded-lg px-1"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#8B5CF6] via-[#A855F7] to-[#EC4899] shadow-lg shadow-[#8B5CF6]/30">
            <Mic2 className="h-5 w-5 text-white" />
          </span>
          <span className="font-display text-base sm:text-lg font-bold tracking-tight whitespace-nowrap">
            sloper<span className="text-[#A855F7]">KAraoke</span>
          </span>
        </Link>

        <nav className="hidden xl:flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href.split("#")[0]) && item.href !== "/#how-it-works";
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-200 cursor-pointer ${
                  active
                    ? "bg-[#8B5CF6]/15 text-white border border-[#8B5CF6]/30"
                    : "text-[#A1A1AA] hover:text-white hover:bg-white/5"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            href="/profile"
            className="hidden sm:inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-white/10 bg-[#171724] px-3.5 py-2 text-sm font-medium text-white transition-all duration-200 hover:border-[#8B5CF6]/60 hover:bg-[#1E1E30] cursor-pointer"
          >
            <User className="h-4 w-4 text-[#38BDF8] shrink-0" />
            <span>{user ? user.username : "Профиль"}</span>
          </Link>

          <Link
            href="/player/demo-neon-pulse"
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-[#8B5CF6]/25 transition-transform duration-200 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer"
          >
            <Mic2 className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Начать петь</span>
            <span className="sm:hidden">Петь</span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label={mobileOpen ? "Закрыть меню" : "Открыть меню"}
            className="inline-flex xl:hidden items-center justify-center rounded-xl border border-white/10 bg-[#171724] p-2 text-[#A1A1AA] hover:text-white cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="xl:hidden border-t border-white/10 bg-[#11111B] px-4 py-4 space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#A1A1AA] hover:bg-white/5 hover:text-white"
              >
                <Icon className="h-4 w-4 text-[#8B5CF6]" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      )}
    </header>
  );
}
