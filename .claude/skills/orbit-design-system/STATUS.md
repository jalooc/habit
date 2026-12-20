# Implementation status — Orbit design system in the app

Register of which design-system surfaces are implemented in the app and which remain backlog.
Update this file whenever a DS feature lands or a new gap is identified.

## Implemented (June 2026 port)

- **Foundations** — Bone/Evening themes, coral accent, radii/spacing/typography tokens, Fraunces + Inter
  (native `expo-font`), single card shadow, opacity press/disabled states (`theme.ts`).
- **OrbitRing / OrbitMini** — Views + Reanimated (no SVG); one-notch settle animation, halo pulse, no
  progress arc (`habits/components/OrbitRing`). DS tick marks between dots intentionally dropped.
- **Group detail** — hero card (ring, due-aware "Your turn"/"Up next" kicker, DS `SlideToConfirm`
  slide-to-log replacing the tap CTA, ghost Skip, `HeroStrip` image thumbs, italic "Next turn — …" line
  when idle), `HabitNoteCard` under the hero, habit-count + concise-cadence chips, queue card with slim
  rows (up-next lives in the hero — no NOW row; swipe-right over a coral DS `Swipeable` pane = tick
  out of order, no skip on rows; `QueueMosaic` image strips; ¶ note-presence hint;
  long-press charges with a dim and opens the reader on hold-elapsed), undo toast.
- **Habit reader sheet** — formSheet with markdown note, image strip + viewer; Edit flips the same sheet
  into the editor (`habits/components/HabitEditor`) — no stacked sheets. A collapsible **rotations section**
  (`screens/Habit/HabitReader/RotationsSection`) lists every rotation the habit lives in: "In _Core_ rotation" (single)
  or "In _2_ rotations" (multi, count in coral), each row an `OrbitMini` slot badge (the habit's standing
  lit) + `cadence · place` ("up next of 6" with "up next" coral / "3rd of 4"). Tapping a row opens that Group (a `card`
  push from within the sheet — sanctioned, not a stacked sheet): if the Group is already below in the stack
  it pops the sheet down onto it, otherwise it dismisses the sheet then pushes the Group on the next frame
  (forward nav straight out of a formSheet doesn't animate on Android, and inserting the Group beneath the
  live sheet to dismiss-and-reveal crashes Fabric). This is the path to the Group detail for rotations
  surfaced in Home's Carried over / Up next sections (their list card is gone). The entry below the list — "Add to another rotation"
  (plus) while in a single rotation, "Manage rotations" (pencil) once in several — grows the sheet in place
  into a Manage view (− to leave a rotation; + to join available ones), hidden only when in a single
  rotation with nowhere else to add (its last membership can't be removed here — deletion lives in the Edit
  sheet). Never a stacked sheet; the − removes immediately (no confirm — re-adding is one tap), while the
  Edit sheet's "Delete habit" confirms, removes the habit from every rotation and can be undone from the toast.
  Reanimated layout + fade animations smooth the expand/manage switches and the `fitToContents` sheet grows
  to follow.
- **Past completions** (`screens/Habit`: `LastDoneCapsule`, `AddPastCompletion`, `ChangeLastCompletion`,
  `CompletionForm/`) — the sheet's top-left "Last done" capsule (date · time ›, hairline border, no fill) with a
  **+** beside it. Both flip the same sheet into a bottom-pinned form: Today / Yesterday / Older… chips (Older… opens
  the native `@expo/ui` picker: inline in the sheet on iOS, date then time dialogs on Android), a 00–24 time slider in
  5-minute steps (hatched after now, active hours outside the window greyed, eligible turns shaded coral-soft), and
  for an added completion a "Counts as a turn of" checklist of the rotations whose current or most recently due turn
  it falls in, unserved (all checked by default; Add stays disabled with none checked, "Tick at least one" in the
  header; a note in place of the rows when there are none; only the list scrolls, with edge fades). Change last done
  adds "Remove this completion" (native alert). Toasts: "Added · Today · 07:15 · 1 rotation ticked" / "Changed · …" /
  "Removed · …".
- **Habit search** (`habits/screens/Search`) — opened only from the round search button left of `DEV` on Home.
  A `slide_from_bottom` stack screen, not a `fullScreenModal`: on iOS a card can't sit above a modal. Pill field
  (accent border while focused), Fuse.js over habit names only (matched letters set in `accentText`), one card per habit with a line per rotation
  ("up next of 6" / "3rd of 4"), Recently opened (5, persisted, dimmed until the query matches them, order
  frozen while Search is open) when the field is empty, plain no-match copy, Reanimated layout animations on
  the list. A result opens the Habit sheet with its rotations expanded; a rotation row then replaces Search
  with the Group (Back goes to Home), which scrolls the habit into view, tints its queue row (not the hero:
  too heavy) and nudges its swipe control or the hero's slider (`useArrivalNudge`). Small text on the page uses the text-only `textSecondaryStrong` / `accentText` shades
  (4.5:1 in light). No paused state: the data model has no pause.
- **Rotations index (Home)** — `◯ ORBIT` status strip + date, list cards with OrbitMini, cadence·count meta,
  due-aware "Up next" line, Literary empty state. The card list is the shared `habits/components/RotationsList`.
- **All-rotations index screen + link** — the DS `RotationsLink` ("All rotations →", coral ring + count,
  arrow) sits below Home's "New rotation" card (`misc/screens/Home/RotationsLink`, hidden when there are no
  rotations) and `card`-pushes a dedicated **All rotations** index (`habits/screens/Groups`, route `Groups`,
  native back) — a flat list of *every* rotation (reusing `RotationsList` + the shared
  `habits/components/AddRotationCard`), distinct from Home's today-triage buckets.
- **Home triage — Carried over / Up next / Other rotations** — Home aggregates rotations into two
  sections above the list (`misc/screens/Home/TodaySections`): **Carried over** (coral-soft card —
  rotations whose last *completed* tick predates the last occurrence by >15 min, oldest-first, tag =
  time since) and **Up next** (surface card — newly created rotations (never completed) and ones due
  within the last 15 min show `NOW` with a halo dot, new ones first; not-yet-due turns scheduled later
  in the active-hours window show their time, e.g. `5P`).
  Remaining rotations fall under an **Other rotations** header (the existing OrbitMini cards). Rows
  reuse the shared `SwipeToLog` (swipe-right = log the up-next habit) and tap-open the Habit sheet;
  logging raises the undo toast. Derivation: `habits/utils/buildHomeSections` (+ `lastCompletedInGroup`,
  `formatElapsedAgo`, `formatSlotTime`, `misc/utils/activeWindow` for the wrapping-window "today").
  `isGroupDue` was **unified** onto the same last-completed-vs-occurrence rule, so the Group hero
  kicker and the Home cards agree on "due" (skip no longer clears a turn — only a completion does).
- **Active hours** — chip on Home + formSheet editor (`misc/screens/ActiveHours`); replaces inline day-boundaries card.
- **Create/edit sheets** — rotation/habit forms with field kickers, cream borderless inputs, schedule editor
  restyled to cadence chips; image add-sheet with Camera/Library/Files/Paste sources.
- **Microcopy** — Literary dictionary: "rotation" terminology, sentence case, calm voice; notification copy
  "{Group} · your turn" / "Up next: {habit}".
- **Pastel palette removed** — DS-pure: surface cards + single coral accent.
- **Icon library** — Lucide (`@react-native-vector-icons/lucide`); sole icon set. Replaces Unicode glyphs in
  SlideToConfirm, SwipeToLog, NumberStepper, Home orbit rings, and ImageSourceChips (2026-06-12).
- **App icon set** (`app-icons/`) — iOS light/dark icons, Android adaptive + monochrome (bone background),
  notification small icon, bone/evening splash screens.

## Backlog (not implemented — by design-system area)

- **TabBar** — app is single-stack; the "due today" aggregation now lives on Home (Carried over /
  Up next — see Implemented). A dedicated Today *tab* is only worth it if more top-level destinations land.
- **Insights / stats** (heatmap, streaks, per-rotation activity strips, ticksPerWeek) — the data is there now:
  the ticks store keeps every habit's whole tick log. Count a habit's ticks towards every rotation it is in; a
  tick's `turns` only record whose turn it took.
- **Settings screen** — only active hours exist today; a full settings surface awaits more settings.
- **Paused rotations** (banner, dimmed list cards, ring-on-hold) — no pause concept in the data model.
- **Onboarding** (3-page intro with ring/cadence/queue illustrations).
- **Whisper / "a note for next time"** (`whisper.jsx`) — per-habit transient note that surfaces on next turn.
- **Edit the time of a tick** (`edit-time.jsx`) — partly shipped as past completions (see Implemented); the
  editable toast, hero label and day-scoped log sheet remain.
- **Notification action buttons** (Mark done / Snooze 1h / Skip on the notification itself).
- **Today swipe-card variant** (`today-list.jsx`) — the right-swipe-to-log row shipped on Home (see
  Implemented); the left-swipe "postpone" was dropped (no postpone concept in the data model).
- **Lock-screen notification preview** — marketing/design artifact, not an app surface.
