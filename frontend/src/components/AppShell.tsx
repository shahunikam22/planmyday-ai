import React, { useEffect, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Bookmark,
  Compass,
  FlaskConical,
  LayoutDashboard,
  MessageSquare,
  Moon,
  PenSquare,
  Settings,
  Sparkles,
  Sun,
  User as UserIcon,
} from "lucide-react";
import { useTheme } from "../lib/theme";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { StatusBadge } from "./StatusBadge";
import { AuthModal } from "./AuthModal";

const NAV_ITEMS = [
  { to: "/", label: "Home", icon: Sparkles },
  { to: "/planner", label: "Planner", icon: PenSquare },
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/explore", label: "Explore", icon: Compass },
  { to: "/saved", label: "Saved", icon: Bookmark },
  { to: "/genai-lab", label: "GenAI Lab", icon: FlaskConical },
];

const THUMB_SHORTCUTS = [
  { city: "Pune", img: "/images/city-pune.jpg" },
  { city: "Mumbai", img: "/images/city-mumbai.jpg" },
  { city: "Goa", img: "/images/city-goa.jpg" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const { user, openAuthModal } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [aiMode, setAiMode] = useState<"demo" | "live-gemini">("demo");
  const isLanding = location.pathname === "/";

  useEffect(() => {
    api
      .health()
      .then((h) => setAiMode(h.mode === "live-gemini" ? "live-gemini" : "demo"))
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen flex bg-[var(--bg-frame)] text-[var(--text-primary)] md:p-3 lg:p-4">
      {/* Desktop Slim Icon Rail (echoing the serene reference layout) */}
      <aside className="hidden md:flex flex-col items-center justify-between w-[64px] shrink-0 rounded-l-3xl py-4 bg-[var(--bg-rail)] border-r border-[var(--border-subtle)] backdrop-blur-md shadow-sm sticky top-3 lg:top-4 h-[calc(100vh-1.5rem)] lg:h-[calc(100vh-2rem)] z-30">
        <div className="flex flex-col items-center gap-3">
          <NavLink
            to="/"
            title="PlanMyDay AI"
            className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-md shadow-amber-500/25 hover:scale-105 transition mb-2"
          >
            <Compass className="w-5 h-5" />
          </NavLink>

          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              title={label}
              className={({ isActive }) =>
                `w-10 h-10 rounded-xl flex items-center justify-center transition ${
                  isActive
                    ? "bg-[var(--accent-soft)] text-[var(--accent-text)] shadow-sm"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                }`
              }
            >
              <Icon className="w-[18px] h-[18px]" strokeWidth={1.9} />
            </NavLink>
          ))}

          <div className="w-7 h-px bg-[var(--border-subtle)] my-1" />

          {THUMB_SHORTCUTS.map((sc) => (
            <button
              key={sc.city}
              type="button"
              onClick={() => navigate(`/explore?city=${sc.city}`)}
              title={`Explore ${sc.city}`}
              className="w-8 h-8 rounded-lg overflow-hidden border border-[var(--border-strong)] hover:scale-105 transition opacity-90 hover:opacity-100"
            >
              <img src={sc.img} alt={sc.city} className="w-full h-full object-cover" />
            </button>
          ))}
        </div>

        <div className="flex flex-col items-center gap-2.5">
          <NavLink
            to="/chat"
            title="Chat Editor"
            className={({ isActive }) =>
              `w-10 h-10 rounded-xl flex items-center justify-center transition ${
                isActive
                  ? "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
              }`
            }
          >
            <MessageSquare className="w-[18px] h-[18px]" strokeWidth={1.9} />
          </NavLink>

          <NavLink
            to="/settings"
            title="Settings"
            className={({ isActive }) =>
              `w-10 h-10 rounded-xl flex items-center justify-center transition ${
                isActive
                  ? "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
              }`
            }
          >
            <Settings className="w-[18px] h-[18px]" strokeWidth={1.9} />
          </NavLink>

          <button
            type="button"
            onClick={toggleTheme}
            title={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] transition"
          >
            {theme === "light" ? <Moon className="w-[18px] h-[18px]" /> : <Sun className="w-[18px] h-[18px]" />}
          </button>

          <button
            type="button"
            onClick={() => (user ? navigate("/settings") : openAuthModal("login"))}
            title={user ? `${user.full_name} (${user.email})` : "Log in / Sign up"}
            className="w-9 h-9 rounded-full bg-gradient-to-br from-amber-300 via-orange-400 to-rose-400 text-white font-bold text-xs flex items-center justify-center shadow ring-2 ring-[var(--bg-surface)] hover:scale-105 transition"
          >
            {user ? user.full_name.slice(0, 1).toUpperCase() : <UserIcon className="w-4 h-4" />}
          </button>
        </div>
      </aside>

      {/* Main Content Window */}
      <div className="flex-1 min-w-0 flex flex-col bg-[var(--bg-surface)] md:rounded-r-3xl shadow-sm overflow-x-hidden relative pb-20 md:pb-0">
        {/* Floating compact top-right status controls */}
        <div
          className={`${
            isLanding ? "absolute top-4 right-4 z-20" : "sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 backdrop-blur-md px-4 sm:px-6 py-3 flex items-center justify-between gap-2"
          }`}
        >
          {!isLanding && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="md:hidden w-8 h-8 rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shrink-0">
                <Compass className="w-4 h-4" />
              </div>
              <span className="font-bold text-sm tracking-tight truncate">PlanMyDay AI</span>
              <span className="hidden sm:inline-flex">
                <StatusBadge mode="sample" compact />
              </span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <StatusBadge mode={aiMode} compact />
            <button
              type="button"
              onClick={toggleTheme}
              title="Toggle theme"
              className="md:hidden p-2 rounded-full surface-muted"
            >
              {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>
            {!user && (
              <button
                type="button"
                onClick={() => openAuthModal("login")}
                className="px-3 py-1 rounded-full text-xs font-semibold bg-[var(--text-primary)] text-[var(--bg-surface)] hover:opacity-90 transition"
              >
                Log in
              </button>
            )}
          </div>
        </div>

        <main className="flex-1 min-w-0">{children}</main>

        {/* Subtle transparent footer */}
        <footer className="px-6 py-4 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] flex flex-wrap items-center justify-between gap-2">
          <span>
            PlanMyDay AI · B.Tech GenAI Workshop · All activities &amp; INR prices are clearly labelled sample estimates.
          </span>
          <span>Budget &amp; clock arithmetic computed strictly in Python.</span>
        </footer>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--bg-rail)] border-t border-[var(--border-subtle)] backdrop-blur-lg flex items-center justify-around px-1 py-2">
        {[
          { to: "/", label: "Home", icon: Sparkles },
          { to: "/planner", label: "Plan", icon: PenSquare },
          { to: "/chat", label: "Chat", icon: MessageSquare },
          { to: "/explore", label: "Explore", icon: Compass },
          { to: "/genai-lab", label: "Lab", icon: FlaskConical },
          { to: "/settings", label: "Settings", icon: Settings },
        ].map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[10px] font-medium transition ${
                isActive ? "text-[var(--accent-text)] bg-[var(--accent-soft)]" : "text-[var(--text-muted)]"
              }`
            }
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <AuthModal />
    </div>
  );
}
