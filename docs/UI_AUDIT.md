# UI audit, December 2026

What was generic about the interface of v2.0.0 (`1c3242a`), why it failed this product,
and what happened to it. The new direction is in [DESIGN.md](DESIGN.md).

## Baseline

Measured on 25 December 2026, on the commit above, before any change.

| Check | Result |
|---|---|
| Build, ESLint, `tsc` | Pass |
| Unit tests | 397 of 397. `lib/auth.test.ts` fails when `ALLOW_INSECURE_AUTH_COOKIE` is set in the shell; that is the environment, not a defect |
| End-to-end tests | 81 of 81, including axe on every route |
| Console errors, sideways scrolling | None on 19 routes at 390, 768 and 1440 px |

| Route | LCP phone | CLS phone | LCP desktop | CLS desktop |
|---|---|---|---|---|
| `/` | 432 ms | 0.000 | 140 ms | 0.000 |
| `/login` | 300 ms | 0.000 | 80 ms | 0.000 |
| `/admin` | 348 ms | 0.000 | 116 ms | 0.000 |
| `/admin/services` | 384 ms | 0.000 | 120 ms | 0.000 |
| `/admin/analytics` | 368 ms | 0.000 | 132 ms | 0.006 |

Phone: 390 px, processor four times slower, 1.6 Mbit/s, 150 ms delay. Median of three.
Local server, so only the comparison means something.

## Findings

"Replace" means that something else does its job now. "Delete" means that nothing did a
job. The last column is filled in as the work proceeds.

### Public site

| # | Pattern | Where | Why it fails here | Decision | Resolved |
|---|---|---|---|---|---|
| 1 | Three drifting glow blobs in violet and cyan | `AmbientBackground.tsx`, `.ambient-orb`, `--orb` | The strongest colour on the page says nothing. Any AI product could wear it | Delete | |
| 2 | Gradient on the main buttons, with a coloured glow under them | `.btn-accent` in `globals.css`; hero, chat input | Purple to teal is the default look of generated pages. The button is loud where the question should be | Replace: solid ink | |
| 3 | Pointer glow, cards that tilt, buttons that pull | `PointerEffects.tsx`, `data-pointer-effect` | Decoration for mouse users that hides nothing and explains nothing | Delete | |
| 4 | Hero with two buttons and a highlight card | `app/page.tsx` `Hero` | The one thing a visitor should do is ask. The hero only links to the place where they can | Replace: the question field is the hero | |
| 5 | The chat is a framed widget, third thing on the page | `ChatWindow.tsx` in a card in a card in a card | The product is presented as an add-on of a portfolio template | Replace: the chat is half of the page | |
| 6 | Bubbles with 24 px corners, bouncing dots | `ChatBubble.tsx` | Looks like every messenger. Long answers with prices are hard to read in a bubble | Replace: question as heading, answer as text | |
| 7 | Services as a three-column grid of cards with an icon in a tinted square | `ServiceGrid.tsx` | Prices and weeks are what clients compare, and the grid makes comparing impossible. The icons are chosen by position, so a retainer gets a painter's palette | Replace: one list on a common price scale | |
| 8 | Projects in the same cards, with a sparkle and "Unggulan" on three of four | `PortfolioShowcase.tsx` | When three of four are special, none is. The facts are pills without labels: "IDR 180Jt" of what? | Replace: facts with names, size shows rank | |
| 9 | Coloured line above every heading ("Asisten AI", "Layanan", "Portofolio") | `Section.tsx` `eyebrow` | Repeats the navigation and the heading | Delete | |
| 10 | Vague headings: "Yang bisa saya bantu", "Tanya apa saja lewat chat" | `messages/*/site.json` | They could stand on any site. Clients have concrete questions | Replace: the questions themselves | |
| 11 | Everything slides up while scrolling | `.reveal`, `@keyframes rise` | Six sections do the same trick. It delays reading and shows no relation | Delete | |
| 12 | Every container rounded by 16 to 24 px with one soft shadow | 45 places in 20 files | No hierarchy: a price, a form and a page weigh the same | Replace: rules instead of boxes | |
| 13 | Pills for every fact | `Tags.tsx` | A duration is not a tag that can be clicked | Delete | |
| 14 | Arrow after "Lihat proyek" | `PortfolioShowcase.tsx` | Says nothing that the link does not say. Four identical links differ only for screen readers | Replace: the link shows the address | |
| 15 | Footer repeats navigation and contact | `SiteFooter.tsx` | Both stand directly above it | Delete, keep the credit | |
| 16 | "Kontak" and a button "Hubungi" side by side | `SiteHeader.tsx` | Two controls, one target | Delete the button | |
| 17 | Skills are never shown | `app/page.tsx` | The owner maintains them, the assistant uses them, the visitor cannot see them | Add | |
| 18 | Inter and Plus Jakarta Sans | `app/layout.tsx` | The default pair of generated pages | Replace | |

### Admin panel

| # | Pattern | Where | Why it fails here | Decision | Resolved |
|---|---|---|---|---|---|
| 19 | Dashboard of four number cards and four list cards | `app/admin/page.tsx` | "Keahlian: 6" is not news. What visitors asked is, and it is missing | Replace: the latest questions and leads first | |
| 20 | Violet pill as the active menu item, an icon on each of 13 items | `AdminSidebar.tsx`, `admin-nav.ts` | 13 equal items hide that they are of three kinds: what came in, what the assistant knows, how it works | Replace: groups, words without icons | |
| 21 | Every form and table in a rounded card with a shadow | `ui/card.tsx`, all pages | Boxes in boxes; forms use a third of the width | Replace: sections divided by rules | |
| 22 | Logo: "ta" on an indigo, purple and pink gradient, with a coloured shadow | `LogoMark.tsx`, `app/icon.tsx` | The abbreviation means nothing, the gradient is the cliché itself | Replace: a question mark, which is what the name says | |
| 23 | Coloured, permanently dark login page with its own controls | `login/page.tsx`, `LoginForm.tsx` | Ignores the theme and looks like a different product | Replace | |
| 24 | Grey pulsing boxes as loading state | `ui/skeleton.tsx` | They promise cards that no longer exist | Replace: lines where text will be | |
| 25 | Four metric cards in analytics | `AnalyticsDashboard.tsx`, `parts.tsx` | Same weight for "21 chats" and "0 % of the number of chats" | Replace: one line of figures | |
| 26 | Actions of table rows appear equal, delete in red at every row | `OrderedTable.tsx` | A column of red bins is the loudest thing on the page | Replace: quiet until used | |
| 27 | Rows jump when they are moved with the arrows or deleted | `OrderedTable.tsx`, `LeadsList.tsx` | The eye loses the row that it just moved | Replace: rows travel | |
| 28 | Pages replace each other at once | `app/admin/layout.tsx` | The menu stays and everything else blinks | Replace: short cross-fade | |

### Pages that stand alone

| # | Pattern | Where | Why it fails here | Decision | Resolved |
|---|---|---|---|---|---|
| 29 | Centered column with a spaced-out red "403" | `StandalonePage.tsx` | The code is for developers; the reader needs to know what to do | Replace | |
| 30 | Share image with a radial gradient on near-black | `app/card/[locale]/route.tsx` | The first thing people see in WhatsApp looks like any AI tool | Replace | |

### Kept on purpose

| Pattern | Why it stays |
|---|---|
| Lucide icons on small controls (move, edit, delete, copy, theme) | Known signs save space in rows. They are gone where they only decorated |
| Light, dark and system theme | A feature people use; it gets its own palette instead of inverted greys |
| Sticky save bar | Prevents lost work in long forms |
| `recharts` and `dnd-kit` | They do their job. Only their look changes |
