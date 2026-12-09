import { can, type Action, type Role } from "@astro/server";

const NAV: { href: string; label: string; action: Action }[] = [
  { href: "/", label: "Dashboard", action: "dashboard.view" },
  { href: "/orders", label: "Orders and refunds", action: "orders.view" },
  { href: "/readers", label: "Readers", action: "readers.view" },
  { href: "/earnings", label: "Earnings", action: "earnings.pay" },
  { href: "/reviews", label: "Reviews", action: "reviews.moderate" },
  { href: "/pricing", label: "Pricing", action: "pricing.edit" },
  { href: "/text", label: "Text", action: "text.edit" },
  { href: "/cards", label: "Card library", action: "meanings.view" },
  { href: "/numbers", label: "Numbers", action: "numbers.edit" },
  { href: "/ai", label: "AI settings", action: "ai.edit" },
  { href: "/settings", label: "Site settings", action: "settings.edit" },
  { href: "/users", label: "Users", action: "users.help" },
  { href: "/team", label: "Team and roles", action: "team.invite" },
  { href: "/audit", label: "Audit log", action: "audit.view" }
];

/** The menu for a role: only the screens it may open. */
export const navFor = (role: Role) => NAV.filter((n) => can(role, n.action)).map(({ href, label }) => ({ href, label }));
