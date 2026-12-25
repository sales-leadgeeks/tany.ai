# tany.ai Design Document

This document captures the UI/UX design decisions, component architecture, and visual patterns implemented in the tany.ai frontend.

---

## 1. Design Philosophy

tany.ai's interface serves two audiences with different goals:

- **Visitors (public homepage):** Should feel premium, engaging, and trustworthy — like talking to a sophisticated professional. Heavy use of motion, ambient effects, and polish.
- **Admins (dashboard):** Should feel efficient, familiar, and reliable — like a well-organized content management tool. Minimal decoration, clear feedback, functional density.

### Principles

1. **Clarity over cleverness** — interfaces are immediately understandable.
2. **Feedback on every action** — optimistic updates, status messages, loading skeletons.
3. **Consistency** — all admin pages use the same Component Library patterns.
4. **Performance** — animations never compromise page load or responsiveness.
5. **Accessibility** — respect `prefers-reduced-motion`, provide ARIA labels, support keyboard navigation.

---

## 2. Visual Identity

### Typography

Two Google Fonts loaded via Next.js font optimization in [`app/layout.tsx`](../frontend/app/layout.tsx):

| Purpose | Font | CSS Variable |
|---|---|---|
| Headings / Display | Plus Jakarta Sans | `--font-display` |
| Body / UI | Inter | `--font-body` |

### Color system

HSL tokens in [`globals.css`](../frontend/app/globals.css), mapped to Tailwind
utilities with `@theme inline`. That file holds the values for both themes; these
are the roles:

| Token | Use |
|---|---|
| `--background`, `--foreground` | Page and primary text |
| `--card`, `--popover`, `--muted` | Raised, floating and subdued surfaces |
| `--muted-foreground` | Secondary text; at least 4.5:1 on every surface above |
| `--primary` | Filled buttons and the active menu item |
| `--link` | Indigo text; `--primary` is too light for text in dark mode |
| `--destructive` | Error text and delete icons |
| `--border`, `--input` | Dividers; control outlines (at least 3:1) |
| `--chart-1` … `--chart-3` | Chart series, checked for color-vision deficiencies |

Success, warning and error messages use the pairs in
[`status-message.tsx`](../frontend/components/admin/ui/status-message.tsx).

### Theming

- Light, dark and system mode with `next-themes`, for the public site and the
  admin panel alike. `useThemeMode()` in
  [`theme-provider.tsx`](../frontend/components/theme-provider.tsx) reads and sets it.
- The choice is also stored in the `ta_theme` cookie, so the server knows it.

### Iconography

- **Lucide React** (`lucide-react`) for all icons — clean, consistent line icons.
- No custom icon sprites or SVG icon systems.

---

## 3. Public Experience

### Homepage (`/`)

A Server Component that loads the knowledge base. Only the chat, the contact form,
the theme button and the pointer effects ship JavaScript. Sections without data
are left out.

1. **Header** — name, links to the sections, language switch, theme button and a contact button.
2. **Hero** — name, title, bio, location and the first featured project.
3. **Chat** ([`ChatWindow`](../frontend/components/chat/ChatWindow.tsx)):
   - greeting and example questions built from the knowledge base;
   - answers stream in as a safe Markdown subset ([`Markdown`](../frontend/components/chat/Markdown.tsx)), with a typing indicator, a copy button and a retry after a failure;
   - quick commands with `/` (`/harga`, `/konsultasi`, `/durasi`);
   - a history of the visitor's own conversations, in a dialog on small screens.
4. **Services** and **portfolio** — cards with duration, price and technology.
5. **Contact** — a form that creates a lead, plus email and WhatsApp buttons.
6. **Footer** — the same links and contact details.

### Languages

Indonesian at `/`, English at `/en`, with a switch in the header. The login page
and the admin panel remember the choice in a cookie. What the owner writes is
shown as written. See [ADR-017](ADR/017-internationalization.md).

- English text is often a third shorter or longer. Never fix a width to one language.
- Do not build a sentence from parts; use one message with placeholders.

### Visual effects

All decoration lives at the end of `globals.css` and is optional. Without
JavaScript, with reduced motion, or in a browser without scroll-driven
animations, the content is simply visible.

| Effect | How | Runs when |
|---|---|---|
| Entrance on scroll (`.reveal`) | CSS `animation-timeline: view()` | No reduced motion, browser support |
| Drifting background (`.ambient-orb`) | CSS keyframes | Mouse, no reduced motion |
| Pointer glow, card tilt, button pull | [`PointerEffects`](../frontend/components/ui/PointerEffects.tsx) sets `--px`/`--py`; CSS does the rest | Mouse, no reduced motion |

---

## 4. Admin Panel Experience

### Layout

- **Desktop:** Persistent left sidebar (`w-64`) with active state indicator + top header.
- **Mobile/Tablet:** Top header bar with hamburger menu opening a slide-over drawer.
- Skip-to-content link for accessibility.

### Admin pages

Labels, descriptions and page titles come from
[`admin-nav.ts`](../frontend/lib/admin-nav.ts). The header shows the title once;
pages do not repeat it.

| Page | Component | Key interactions |
|---|---|---|
| Dasbor (`/admin`) | `AdminDashboardPage` | Counts, latest leads, top services and projects |
| Profil | `ProfileForm` | Sticky save bar, unsaved-changes guard, avatar upload |
| Keahlian, Layanan, Proyek | `SkillsManager`, `ServicesManager`, `ProjectsManager` | Search and filter, inline editor, drag or arrow reorder, switches |
| Lead | `LeadsList` | Search, pages, CSV export, delete |
| Percakapan | `ConversationsList` | Search, pages, CSV export, read and delete a conversation |
| Integrasi | `ExternalIntegrationView` | Sync with progress, search, filter, visibility switches |
| Pengaturan AI | `AISettingsForm` | Providers, models, backups, test with the settings on the page. Installation admin only |
| Personalisasi | `PersonalizationPanel` | Weight slider, reindex, reset |
| Analitik | `AnalyticsDashboard`, `UsageSection` | Date, provider and source filters, charts, AI costs, event log |
| Situs | `SitesManager` | Owners and their domains; deleting asks for the name. Only with `MULTI_TENANT` |
| Pengaturan | `SettingsSecurity`, `SettingsTheme` | Password, sessions, theme, language |

While a page loads, a `loading.tsx` skeleton shaped like it is shown. `error.tsx`
keeps the menu usable when one page fails.

---

## 5. Component Library

`components/admin/ui/` holds the controls for both the admin panel and the public
site.

| Component | Notes |
|---|---|
| `Button`, `ButtonLink`, `buttonClass()` | `variant`: primary, secondary, ghost, danger. `size`: sm, md. At least 44 px high on small screens. |
| `Field` | Connects a label, hint and error to the control inside it. |
| `Input`, `Textarea`, `Select`, `Switch`, `SearchInput` | Read their id and error state from the surrounding `Field`. |
| `Card`, `Badge`, `EmptyState`, `Pagination`, `Skeleton` | Layout pieces. |
| `StatusMessage` | Result of the last action, in a live region that stays mounted. |

Larger building blocks in `components/admin/`: `OrderedTable` (sortable table that
becomes cards on phones), `SaveBar`, `ListToolbar` (search and CSV export) and
`ImageUploader` (progress, drag and drop, preview, manual URL).

---

## 6. Interaction Patterns

### Reordering

[`useOrderedList`](../frontend/components/admin/useOrderedList.ts) moves the row at
once, saves the new order, and restores the old one with an error message when
saving fails. Reordering is off while a filter hides rows.

### Forms

Server Actions run through [`runValidatedAction`](../frontend/lib/server-action.ts):
validate with Zod, call the API, translate its messages, and refresh the affected
pages and the cached knowledge base. They return:

```typescript
type ActionResult<T> =
  | { success: true; data: T; message?: string }
  | { success: false; error: string; fieldErrors?: Record<string, string> };
```

Use [`Form`](../frontend/components/ui/Form.tsx) instead of `<form>`. It locks the
fields until the submit handler works, so nothing typed early gets lost or ends up
in the address.

Field errors appear next to their field, general errors in a `StatusMessage`. Long
forms ask before unsaved changes are lost
([`useUnsavedChanges`](../frontend/components/admin/useUnsavedChanges.ts)).

### Background Job Status

Long-running operations (reindex, sync) return a `jobId`. The UI polls `GET /api/admin/jobs/:id` and shows status (running, then succeeded or failed).

---

## 7. Responsive Design Strategy

- **Mobile-first Tailwind** — breakpoints: `sm:`, `md:`, `lg:`, `xl:`.
- **Grid adaptation:** `sm:grid-cols-2`, `lg:grid-cols-3`, `xl:grid-cols-4`.
- **Admin sidebar:** Collapses into a drawer on `< lg` screens.
- **Chat widget:** Adapts fluidly from full-width mobile to constrained desktop panel.
- **Touch targets:** buttons and fields are at least 44 px high on small screens.

---

## 8. Accessibility

The Playwright suite runs axe on every route in four variants (desktop and phone,
light and dark), and in English in two of them. It fails on any serious or critical problem.
Another test walks through every page with Tab. Everything has to be reachable, in view,
and look different while it has the focus.

| Area | Implementation |
|---|---|
| Skip link | First element on the public page and in the admin layout |
| Announcements | Live regions stay mounted; a chat answer is announced once, when complete |
| Dialogs | Focus stays inside, Escape closes, focus returns to the trigger |
| Reordering | Arrow buttons as well as drag and drop, both with a keyboard |
| Motion | See the visual effects above |

---

## 9. CSS Architecture

Tailwind CSS v4 utilities plus the tokens in `globals.css`; `clsx` for conditional
classes. Element defaults belong in `@layer base`: a rule outside a layer
overrides every utility.

- `.bg-app` — page background gradient.
- `.btn-accent` — call-to-action gradient, dark enough for white text. It is in
  `@layer components`, or its shadow would hide the focus ring.

---

## 10. Data Visualization

The analytics page uses Recharts. Each chart has one measure, one axis and one
color, and a table below holds the exact numbers.

| Chart | Purpose |
|---|---|
| Bars | Chats per day |
| Line | Share of chats answered by the AI provider, per day |
| Stacked bars | Estimated cost per provider and day |
| Bars | Leads per day |
| Table with bars | Chats, success and response time per provider |

Formatting utilities in `analytics/utils.ts` handle latency display (ms → s), percentage formatting, and date formatting.

Auto-refresh interval: 5 minutes.
