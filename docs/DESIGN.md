# Design

How tany.ai looks, moves and speaks, and why. The problems it answers are in the
[UI audit](UI_AUDIT.md). The values live in
[`globals.css`](../frontend/app/globals.css); this page gives their reasons.

**Two looks.** The admin panel, the login and the pages for errors are flat and quiet: they
are for work. The public page has to win somebody over within seconds, so it is made of
glossy, dimensional [materials](#the-public-page). Both share type, words and behaviour.

## 1. The concept

**The page is a conversation that has already begun: its headings are the questions
clients ask, and whatever a visitor asks next is set the same way, right beside them. A
marker then runs over the lines of the page that the answer names, so nobody has to take
an assistant's word for it.**

It fits because of who reads it. A founder or a recruiter comes to a freelancer's site
with three questions: how much, how long, have you done this before. They do not trust
a chatbot with prices. tany.ai answers only from what the owner has written down, and
this layout shows it instead of claiming it. The name helps: *tanya* is Indonesian for
"ask".

### Assumptions

The brief came without a product section, so these are inferred from the repository.

| Question | Assumption |
|---|---|
| Audience | Clients of a freelancer or consultant in Indonesia; the owner in the admin panel |
| The one action | Ask a question. Sending a message comes second |
| Feel, in three words | Direct, open, tidy |
| Brand assets that must stay | The name, written "tany.ai". The gradient "ta" was a placeholder |
| Out of scope | API, behaviour, routes, the owner's own texts |
| Skill `frontend-design` | Not available in this environment |

### Directions that were considered

1. **Question and answer.** Chosen, described here.
2. **The quotation.** The page is a *surat penawaran* in progress: letterhead, numbered
   items, a total that changes with the lines a client picks. Strong and familiar, but it
   needs a configurator that the product does not have, and it makes the price the hero
   instead of the question.
3. **The work calendar.** Services and past projects as bars on a ruler of weeks,
   because time is what a freelancer sells. Durations are free text ("3-6 minggu",
   "Bulanan"), and there is no data on availability, so half the ruler would be made up.

Could a competitor use the chosen one after changing the logo? A chat widget has no price
list next to it, and a portfolio has no answers. Without both, the marker has nothing to do.

## 2. Where the look comes from

The desk on which such deals are made in Indonesia: the pastel cardboard folder that every
proposal arrives in (*stopmap*), a printed price list, and a highlighter. At the login and on
error pages these things are drawn flat ([`Desk.tsx`](../frontend/components/Desk.tsx)); on
the public page the highlighter is an object with light and shadow
([`Marker.tsx`](../frontend/components/home/Marker.tsx)).

- **Pink is the asker's side.** The chat, and in the admin panel the questions of visitors.
- **White is what the owner has written.**
- **The marker points at a line**: one that an answer names, or the one that was just
  saved. Anywhere else it would be decoration.
- **Green means done**: a finished step, a sent message, something that was saved.

## 3. Colour

Neutrals and three colours: pink for what is asked, yellow for the marker, green for done.
Red appears only for errors and deleting. Roles, never names of hues, in the code. Ratios
are for WCAG 2.2: 4.5 for text, 3 for controls and focus.

| Token | Light | Dark | Use | Contrast light / dark |
|---|---|---|---|---|
| `sheet` | `#FFFFFF` | `#1F2124` | Page | |
| `shade` | `#F3F4F3` | `#2A2C30` | Admin menu, hovered rows, code | |
| `ask` | `#F2BFC8` | `#4A2B33` | The asker's side | |
| `ask-field` | `#FFFFFF` | `#2F1B21` | The question field on it | |
| `ink` | `#191A1E` | `#F1EFEA` | Text, buttons, focus, chart bars | on sheet 17.4 / 14.0, on ask 10.8 / 10.9 |
| `ink-2` | `#5A5C63` | `#B2B4BA` | Secondary text on sheet and shade | 6.7 / 7.8 |
| `ask-ink-2` | `#54383F` | `#DCC5CA` | Secondary text on ask | 6.5 / 7.7 |
| `rule` | `#DADBD8` | `#3E4146` | Lines between rows; not needed to understand anything | |
| `ask-rule` | `#8F5561` | `#B58E97` | The same on `ask` | |
| `control` | `#7B7D84` | `#868990` | Outline of fields | 4.1 / 4.6 |
| `mark` | `#FFE14A` | `#7A6710` | Marker behind text | ink on it 13.4 / 4.8 |
| `danger` | `#B3261E` | `#FF9F97` | Errors, deleting | 6.5 / 8.2 |
| `ok` | `#1E6B3A` | `#93D5A5` | Done, saved, running | 6.5 / 9.5 |
| `paper`, `paper-ink`, `paper-line`, `pen`, `folder`, `folder-back` | | | The things on the desk. They carry no information | |

- Red on pink reaches only 4.1. Errors on `ask` therefore sit in a box with `sheet` as
  its ground.
- No gradients, no transparency, no colour without a meaning. A new colour needs a role.
- Colour is never the only sign: a marked name is also a link, and a state has a word.

## 4. Type

**Special Gothic** by Alistair McCready, SIL Open Font License 1.1, from Google Fonts. One
variable file of 71 kB with weight 400–700 and width 75–125 %. The two voices are
two widths of the same family:

| Voice | Width, weight | Use |
|---|---|---|
| Question | 75 %, 700 | Everything that is asked, and names |
| Answer | 100 %, 400 and 600 | Everything else |

It was chosen by setting real lines of this product in nine families. Long Indonesian
questions fit in two lines at a size that carries a page, it reads like a printed price
list rather than an app, and its figures align without gaps around the dots.

| Step | Size | Line height | Where |
|---|---|---|---|
| `q-1` | 44–76 px, fluid | 0.92 | The owner's name |
| `q-2` | 36–58 px, fluid | 0.94 | Questions on the page |
| `q-page` | 30–40 px, fluid | 1.0 | Title of an admin page |
| `q-3` | 30 px | 1.04 | A visitor's question; project |
| `q-4` | 22 px | 1.15 | Suggested questions; service; section of an admin page; figure |
| `lead` | 19 px | 1.4 | What the owner does; skills |
| `text` | 16 px | 1.5 | Answers, fields |
| `small` | 14 px | 1.45 | Descriptions, table rows |
| `fine` | 13 px | 1.4 | Axis, dates, hints. Nothing is smaller |

A name that has a word of more than 12 letters is set in `q-2`, so that it does not break
in the middle. Until the font has loaded, Arial and Arial Narrow stand in with its
measured proportions, and nothing moves when it arrives.

Answers run at most 62 characters wide, forms 40 rem. Figures are tabular. No
capitals for effect, no letter spacing for effect, no italics.

## 5. Space, shape, depth

- **Grid of 4 px.** Rows are separated by 1 px rules, sections by space (96 px on the
  public page, 48 px in the admin panel). A frame is only for something that floats or
  takes input.
- **Radius:** 4 px for controls, 2 px for marks and bars, 0 for areas. Round only where the
  thing is round: switch and radio button. The public page has its own radii, see below.
- **Depth:** one shadow, for menus, dialogs and messages above the page. Nothing else leaves
  the sheet, except on the public page.
- **Density:** the public page breathes. The admin panel is for work: rows of 44 to 56 px
  for one line of text, more with a description.

### The public page

**Your question turns into a clear price that you could almost pick up.** Everything on this
page is made of a material from
[`living-surface.css`](../frontend/app/living-surface.css), which is used as it was given: only
the variables at its top are ours.

| Material | Where | Why there |
|---|---|---|
| `.ls-ground` | Behind everything, a fixed layer as large as the window | Light in the corners of what is seen. Scrolling does not paint it again |
| `.ls-color` | The card with name and chat. There is only one | This is where to ask |
| `.ls-glass` | The conversation, nested in it | Calm enough for text, still part of the card |
| `.ls-card` | Price list, projects, contact form, question field, dialogs. As a pill: every button but the main one | What the owner has written |
| `.ls-well` | Rows of prices, single projects, fields | Data and long text stay calm |
| `.ls-stack` | The projects | A collection |
| `.ls-night` with `.is-lit` | The menu | Focus: the tile lies under the section that is read |
| `.ls-btn` | "Tanya" | The one main action |
| `.ls-icon`, `.ls-tube` | Topics and contacts; price ranges | |
| `.ls-ink` | The price of the first service | The one key number |

- **Colours:** three neighbours around the pink of the brand. `--c1` `#FFBE78` apricot, `--c2`
  `#FF86A1` rose, `--c3` `#EE9BEA` orchid; shadows in dark plum (`--tint`), never black. Yellow
  stays reserved for the marker. The lowest contrast measured on the pixels behind a text is
  4.8.
- **Order of size:** the first service is large, because the owner put it first; the others lie
  in a well below it. The same with projects.
- **Type:** the same two voices, and one word of one sentence in an italic serif (`.accent`, DM
  Serif Display): *Tanya*, "ask". It is `<em>` in the message.
- **Scopes:** `.surface`, `.on-color` and `.on-night` in `globals.css` give the shared controls
  colours that belong to the material they lie on.
- **In the dark** the ground is almost black with the same lights, raised cards are night glass,
  and the colour card stays as it is.
- **Restyling a control** for this page means a variant (`gloss`, `pill`, `well`), not more
  classes: a flat utility such as `bg-sheet` or `rounded-control` would win over the material.
- **Cost:** no `backdrop-filter`, no WebGL, five large shadows at most in one window. Without
  a graphics card it scrolls at 60 frames per second on four cores; on a wide screen that
  takes about half as much processor time again as the flat page did.

## 6. Templates

**Public page, from 1024 px.** The colour card stays in view while the page scrolls. The
highlighter lies over its corner, and the menu floats above everything.

```
╭ colour card, 32 rem ─────⟋⟋─╮              ╭ night ─────────────────────╮
│ John Doe               ⟋⟋   │              │ (Layanan) Portofolio … EN ◐│
│ what, where, bio            │              ╰────────────────────────────╯
│ ╭ glass ──────────────────╮ │  Berapa harganya,
│ │ Tanya langsung soal …   │ │  dan berapa lama?
│ │                         │ │  ╭ card ──────────────────────────────────╮
│ │ ▣ Berapa harga …?       │ │  │ ▣ ▒Website Development▒     3-6 minggu │
│ │ ▣ Berapa lama …?        │ │  │ IDR 5.000.000 – 20.000.000  (Tanya …)  │
│ │ ▣ Apa saja contoh …?    │ │  │ ⊂      ▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰⊃  │
│ │ ╭ card ───────────────╮ │ │  │ ╭ well ──────────────────────────────╮ │
│ │ │ (Tanya harga…)(Tanya)│ │  │ │ Landing Page Sprint   1-2   ⊂▰▰  ⊃ │ │
│ │ ╰─────────────────────╯ │ │  │ │ AI Chatbot …          2-3   ⊂  ▰▰⊃ │ │
│ ╰─────────────────────────╯ │  │ ╰────────────────────────────────────╯ │
╰─────────────────────────────╯  ╰────────────────────────────────────────╯
```

While a conversation runs, what stands below the name makes room for it.

**Public page on a phone.** One column: the menu, the colour card, the lists. The field sticks
to the bottom of the window until it has its place; along the lists a pill in the same place
leads back to it.

**Admin page.** The menu is grouped by what things are, not sorted by age.

```
┌ shade, 15 rem ─┬ sheet ─────────────────────────────────────────────────┐
│ tany.ai        │ Layanan                                     ◐  Keluar  │
│                │ what this page is for                                  │
│ Dasbor         │                                                        │
│ From visitors  │ [Cari layanan      ] [Semua status]   [Tambah layanan] │
│   Percakapan   │ ────────────────────────────────────────────────────── │
│   Lead         │ ⠿ Website Development   IDR 5 – 20 jt   (on)   ↑ ↓ ✎ ⌫ │
│ Answers        │ ⠿ …                                                    │
│ ▌ Layanan      │                                                        │
└────────────────┴────────────────────────────────────────────────────────┘
```

**List with selected rows.** The filters give their place to a dark bar with the number of
selected rows and what can be done with them. It has the same height, so the list below
does not move, and it stays in view while the list scrolls.

```
│ ▐ ☑ 2 dipilih                                      ◉  ⌀  ⌫  │  ✕ ▌        │
│ ☑ ⠿ Website Development   IDR 5 – 20 jt   (on)   ↑ ↓ ✎ ⌫                  │
```

**Admin form.** The groups of a form are steps, from top to bottom. A step whose fields are
filled in gets a green check. Nothing is locked: the steps show what is left, not an order.

```
│ ✓ Kontak               Email      [                         ]             │
│ │                      Telepon    [                         ]             │
│ ○ Tautan               ...                                                │
```

**Conversation in the admin panel.** The same two sides: the question on `ask` to the
left, the answer on `sheet` to the right of it.

**Page that stands alone.** Login has the asker's side on the left and the form on the
right, below it the tidy desk. 403, 404 and errors are the asker's side alone with the untidy
one: one sentence, and what to do.

## 7. The signature

### Ask, then see where the answer stands

It runs once per question.

1. The question leaves the field, or the button that asked it, and becomes a heading in
   the conversation: it is the same sentence, so it travels.
2. The answer arrives as text, at the speed of the network. Nothing is played for effect.
3. As soon as a name from the page is complete in the answer, the marker runs over it. In
   the list it does so when the line is in view, so a visitor who scrolls down later still
   sees it, left to right, in the order of the text. In the tube of a service the marker then
   fills its price.
4. The next question lifts the marks.

An older answer can be marked again: following one of its names makes it the current one.

What stays still: the page, the list, the scroll position. Only on a phone, where the list
stands below the conversation, does the page move, to show the new question. What it needs: names in the
answer that match the page. When there are none, nothing is marked. It states that a line
was *named*, which is true, and not that it was the source, which the browser cannot know.

Everything survives without it. The marked name is a link to its line; without JavaScript
the page is complete; with reduced motion the marks are simply there.

### The opening

On the first visit of a session the page shows once what it does, with its own parts. One of
them leads at a time.

| Moment | What moves | What to notice |
|---|---|---|
| First paint | The colour card and the price list land, 60 ms apart | What there is |
| They have landed | A soft band of light crosses the colour card | This one matters most |
| 1.2 s | A question about the first service types itself into the field, "Tanya" sinks and sends out a ring | This is where to ask |
| | The highlighter flies to that service and pulls the marker across its name | The answer is over there |
| | The price counts up while its tube fills | This is what it costs |
| Last | The highlighter floats back, goes a little too far and settles | The page is as before |

- The cards and the light are plain CSS: they need no script and come on every visit. Nothing
  starts invisible, so the first frame can be read. The rest is once per session.
- On a phone the list is out of sight. The question is typed and sent, and the service is
  marked and counted when the visitor scrolls to it.
- **It is an example and claims nothing.** No question is sent, no answer is written. It ends
  with a clean page, and is hidden from screen readers.
- **It never stands in the way.** The page is complete before, meanwhile and after. The first
  key, click, touch or scroll ends it at once. Everything together takes less than five seconds
  from the first paint, so it needs no button to pause it. The menu does not move.
- It is left out with reduced motion, after the first time in a session, and when a conversation
  is open. A field that is too narrow for the name of the service gets the question about prices.
- [`ask-scene.ts`](../frontend/components/home/ask-scene.ts) says what happens when,
  [`living-ui.js`](../frontend/src/motion/living-ui.js) how things move. Both are loaded after
  the page. The kit has only what the scene needs: `typeIn`, `press`, `glide`,
  `countUp`.

## 8. Motion

An animation has one of five jobs: answer an action, show what changed, keep something in
sight, direct attention once, or play the signature. Without a job it is not built.

| Token | Value | Use |
|---|---|---|
| `--t-press` | 140 ms | Press, hover, anything that leaves |
| `--t-ui` | 220 ms | Menus, dialogs, bars, switches |
| `--t-move` | 400 ms | What travels: rows, a title, the marker, a drawn check |
| `--e` | `cubic-bezier(0.23, 1, 0.32, 1)` | Everything: fast start, long settling |

Scripts read the same tokens from the page (`lib/motion.ts`), so there is one source. The
opening is slower than the interface, because it is watched and not used: 0.6 to 0.8 s for
big moves, with `cubic-bezier(.65, 0, .35, 1)` for what travels or fills.

| Where | What moves | Job | How |
|---|---|---|---|
| Public page | The cards land, the light crosses | Attention, once | `.land`, `.sheen` in CSS |
| Public page, first visit | The opening | Signature | `ask-scene.ts`, Web Animations |
| Public page, menu | The lit tile glides to the section that is read | Continuity | `SectionNav`, transform |
| Public page, under the pointer | The light in the colour card follows, the sheets behind the projects fan out | Feedback | `--mx`, `--my`; CSS |
| Asking | The question travels, names get marked | Signature | Web Animations; marker in CSS |
| Table rows and lists | Rows glide to their new place, a new one fades in | Continuity | `useListMotion`, transform only |
| List to detail | The name travels from its row to the heading, and back | Continuity | `Morph`, a React `ViewTransition` |
| Admin pages | The old content fades, then the new one; the menu stays | Continuity | View Transitions through React |
| Loading | The placeholder fades out over the finished content | Continuity | View Transitions through React |
| Selecting rows | The filters leave upwards, the actions take their place | What changed | `.swap`, transform and opacity |
| Finished step | The circle turns green, the check is drawn, the line runs on | What changed | `StepMark`, `stroke-dashoffset` |
| Saved line | The marker runs over its name | What changed | Marker in CSS |
| Message in a corner | Comes up; a thin line shows the time it has left | What changed | `ToastProvider` |
| Message sent, no leads yet | A small picture plays once | What changed | `Lottie`, see below |
| Dialog, drawer | Comes from its side, leaves faster | Continuity | `@starting-style`, `allow-discrete` |
| Menu icons | One small move under the pointer: the envelope opens, the needle turns | Feedback | transform, only with a real pointer |
| Active menu item | The bar moves to the new item | Continuity | transform |
| Bar above the sheet | Gets an edge when something scrolls below it | What changed | Scroll-driven, colour; without support the edge is always there |
| Buttons, switch | 1 px down while pressed; the knob slides | Feedback | transform |

- **Only transform and opacity**, with small exceptions. A check is drawn along its line, and
  a message opens to the height of its details. The marker inside an answer grows
  its `background-size`, because a name can wrap over two lines and only a background
  follows it; it repaints one line of text. Colours change on hover.
- **Nothing blocks.** Every animation can be interrupted by the next action: a drawer
  turns around where it is, and a click in the menu ends the transition of the last one.
- **Nothing starts hidden.** The largest element of every page is in the HTML and visible.
- **Without support** for View Transitions or `@starting-style` things appear at once.
- **With reduced motion** nothing travels. Marks, rows and pages are at their place at
  once; only colour and opacity still change, within 140 ms. The small pictures show their
  last frame.
- **Keyboard shortcuts and typing** are never animated.

There is no motion library for the interface.

### The two small pictures

`message-sent` (contact form, in the materials of the public page) and `sleeping-envelope` (lead list without leads) are
Lottie files, because their parts move one after the other in a way that is tedious in CSS.

- `npm run lottie` writes them to `assets/lottie/` from
  [`scripts/lottie/build.mjs`](../frontend/scripts/lottie/build.mjs). Change the script, not
  the JSON. Shape layers and gradients only, in the colours of this page, under 15 kB each.
- [`Lottie.tsx`](../frontend/components/ui/Lottie.tsx) loads the player when a picture is
  needed, so no page starts with it. Its space is reserved, and without the player the text
  next to it still says everything.
- There are two, and there should not be more: a third would make none of them special.

## 9. Voice

Plain and specific, in Indonesian first. The page speaks as the owner's desk, not as a
brand.

- Headings on the public page are questions a client would type. "Berapa harganya, dan
  berapa lama?", not "Yang bisa saya bantu".
- A button says what happens: "Tanya", "Kirim pesan", "Simpan layanan", "Unduh CSV".
- An error says what happened and what to do next. No "Oops", no blame.
- An empty state says what will appear and how to make it appear.
- Never: "solusi", "seamless", "unlock", exclamation marks after a success.

## 10. Languages

Indonesian at `/`, English at `/en`; login and the admin panel remember the choice in a
cookie. What the owner writes is shown as written. See
[ADR-017](ADR/017-internationalization.md). English is often a third shorter or longer, so
nothing has a width made for one language, and a sentence is one message with placeholders.

## 11. Building with it

Controls are in `components/admin/ui/` and serve both sides.

| Component | Notes |
|---|---|
| `Button`, `ButtonLink`, `buttonClass()` | `primary` is ink, one per screen; `secondary` has an outline, `quiet` is text, `danger` is red text until it is hovered, `destructive` is red and only in dialogs. `gloss` and `pill` are for the public page. `pending` shows a ring |
| `Field` | Label, hint and error, connected to the control inside it |
| `Section` | A titled group. `layout="side"` puts the title to the left of forms |
| `OrderedTable` | Rows that can be moved, on a phone as blocks |
| `StatusMessage` | Result of the last action, in a live region that stays in place |
| `useToast()` | Result without a place on the page: from a list, or for several rows. Leaves after 6 seconds, waits under the pointer and the focus, stays after a click. Errors stay. On another page both are gone |
| `useConfirm()` | A question before something that cannot be undone. Never a message in a corner. `typed` asks for the name as well |
| `BulkToolbar`, `useBulk()` | Selected rows: the bar, and one request after the other with one report |
| `Steps`, `Step` | Form in steps with checks |
| `Morph` | The same thing in a list and in its detail |
| `EmptyState` | A title, one sentence, one action, if needed a picture |
| `Mark` | A name with the marker over it |

Rules that are easy to break:

- Element defaults go in `@layer base`; a rule outside a layer beats every utility.
- Focus is an outline of 2 px in `ink`, never a shadow, so nothing can hide it.
- Use [`Form`](../frontend/components/ui/Form.tsx) instead of `<form>`: it locks the fields
  until the submit handler works.
- Server Actions run through
  [`runValidatedAction`](../frontend/lib/server-action.ts) and return an `ActionResult`.
- Charts have one measure, one axis, bars or a line in `ink`, and a table with the exact numbers.
  How the cost divides between providers is in the table: a stack of colours could not be
  read at these sizes.
- A control that is busy gets `aria-disabled`, not `disabled`: the keyboard focus would be
  lost. Lists that change use `useListFocus` for the same reason.
- Only the exception stands out. A normal state is a word in `ink-2`, without colour.

## 12. Accessibility

WCAG 2.2 AA. axe runs on every route in four variants, and a test walks through every page
with Tab: everything has to be reachable, in view, and look different with focus. Fields
and buttons are at least 44 px high on small screens. A chat answer is announced once,
when it is complete, and so is the new place of a row. The focus follows the work: into an
editor, back to the row it came from, to the next row after deleting, and into a dialog on
the button that changes nothing.
