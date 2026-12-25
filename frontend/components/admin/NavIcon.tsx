import type { ReactNode } from "react";

import type { AdminNavItem } from "@/lib/admin-nav";

/**
 * One drawing per page. The part with a class makes a single small move while the pointer
 * is on the item, and it shows what the page is for. The moves are in globals.css.
 */
const DRAWINGS: Record<AdminNavItem["id"], ReactNode> = {
  // The needle of a gauge.
  dashboard: (
    <>
      <path d="M4 17a8.5 8.5 0 1 1 16 0" />
      <path className="ni-needle" d="M12 15.5V9.5" />
      <circle cx="12" cy="16" r="1" />
    </>
  ),
  // Someone is typing.
  chats: (
    <>
      <path d="M4 5h16v11h-9l-4 4v-4H4z" />
      <path className="ni-dot" d="M8.5 10.5v.01" />
      <path className="ni-dot" d="M12 10.5v.01" />
      <path className="ni-dot" d="M15.5 10.5v.01" />
    </>
  ),
  // The flap opens.
  leads: (
    <>
      <path d="M3.5 8h17v11h-17z" />
      <path className="ni-flap" d="M3.5 8l8.5 6 8.5-6" />
    </>
  ),
  // A nod.
  profile: (
    <>
      <circle className="ni-head" cx="12" cy="8.5" r="3.5" />
      <path d="M5 20c.5-4 3.5-5.5 7-5.5s6.5 1.5 7 5.5" />
    </>
  ),
  // The price tag swings on its string.
  services: (
    <g className="ni-tag">
      <path d="M12 3.5l6 5V20H6V8.5z" />
      <path d="M12 9v.01M9.5 14h5M9.5 17h3" />
    </g>
  ),
  // The folder opens.
  projects: (
    <>
      <path d="M3.5 19V5h6l2 2.5h9V10" />
      <path className="ni-front" d="M3.5 19V10.5h17V19z" />
    </>
  ),
  // The highlighter underlines a word.
  skills: (
    <>
      <path d="M14.5 4.5l4 4L11 16H7v-4z" />
      <path className="ni-line" d="M5 20h14" />
    </>
  ),
  // Plug and socket meet.
  integrations: (
    <>
      <path className="ni-left" d="M2.5 12H6M6 8h3.5v8H6z" />
      <path className="ni-right" d="M21.5 12H18M18 7.5h-3.5v9H18zM14.5 10H12M14.5 14H12" />
    </>
  ),
  // Two sliders are set.
  ai: (
    <>
      <path d="M4 8h16M4 16h16" />
      <circle className="ni-knob" cx="9" cy="8" r="2.25" />
      <circle className="ni-knob" cx="15" cy="16" r="2.25" />
    </>
  ),
  // A voice.
  personalization: (
    <>
      <path className="ni-wave" d="M5 10v4" />
      <path className="ni-wave" d="M9.5 6.5v11" />
      <path className="ni-wave" d="M14.5 9v6" />
      <path className="ni-wave" d="M19 7.5v9" />
    </>
  ),
  // The bars grow.
  analytics: (
    <>
      <path d="M4 20h16" />
      <path className="ni-bar" d="M7 20v-5" />
      <path className="ni-bar" d="M12 20V10" />
      <path className="ni-bar" d="M17 20V6" />
    </>
  ),
  // The globe turns.
  sites: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <ellipse className="ni-globe" cx="12" cy="12" rx="3.5" ry="8.5" />
    </>
  ),
  // The wheel moves on by one tooth.
  settings: (
    <>
      <circle cx="12" cy="12" r="2.5" />
      <path
        className="ni-gear"
        d="M12 3v3.2M12 17.8V21M3 12h3.2M17.8 12H21M5.64 5.64l2.26 2.26M16.1 16.1l2.26 2.26M5.64 18.36l2.26-2.26M16.1 7.9l2.26-2.26"
      />
      <circle cx="12" cy="12" r="5.8" />
    </>
  ),
};

export function NavIcon({ id }: { id: AdminNavItem["id"] }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="nav-icon h-5 w-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {DRAWINGS[id]}
    </svg>
  );
}
