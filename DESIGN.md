---
version: 1.0
name: ShifaCare-Minimal
description: A quiet, editorial, near-monochrome interface for a clinic booking assistant. Warm off-white canvas, ink-black actions, Poppins throughout, large confident headings, hairline structure, and almost no decoration. Doctor identity is the only color.

colors:
  canvas: "#FAFAF8"
  surface: "#FFFFFF"
  surface-muted: "#F4F4F1"
  surface-inverse: "#0E0E0E"
  ink: "#0E0E0E"
  body: "#3F3F46"
  muted: "#71717A"
  faint: "#A1A1AA"
  hairline: "#E7E5E0"
  hairline-strong: "#D4D2CB"
  on-inverse: "#FFFFFF"
  on-inverse-muted: "#A1A1AA"
  primary: "#0E0E0E"
  primary-hover: "#262626"
  primary-disabled: "#E7E5E0"
  focus: "#2563EB"
  success: "#0F8A5F"
  success-bg: "#E8F5EF"
  warning: "#B45309"
  warning-bg: "#FEF3E2"
  danger: "#C62828"
  danger-bg: "#FDECEC"
  doctor-nadia: "#0F9D8A"
  doctor-kashif: "#6D4AFF"
  doctor-amna: "#E07B00"

typography:
  font-family: "Poppins, system-ui, -apple-system, 'Segoe UI', sans-serif"
  urdu-family: "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', serif"
  weights: [400, 500, 600]
  display: { size: "clamp(40px, 6vw, 72px)", weight: 600, line-height: 1.04, tracking: "-0.04em" }
  h1: { size: "clamp(28px, 3.4vw, 40px)", weight: 600, line-height: 1.1, tracking: "-0.03em" }
  h2: { size: "22px", weight: 600, line-height: 1.25, tracking: "-0.02em" }
  h3: { size: "17px", weight: 600, line-height: 1.35, tracking: "-0.01em" }
  body: { size: "15px", weight: 400, line-height: 1.6, tracking: "0" }
  small: { size: "13px", weight: 400, line-height: 1.5, tracking: "0" }
  label: { size: "11px", weight: 500, line-height: 1.2, tracking: "0.12em", transform: uppercase }
  numeric: { weight: 600, features: "tabular-nums" }

spacing: { 1: 4px, 2: 8px, 3: 12px, 4: 16px, 5: 24px, 6: 32px, 7: 48px, 8: 72px, 9: 112px }
radius: { sm: 8px, md: 12px, lg: 16px, xl: 24px, pill: 9999px }
shadow:
  none: none
  raised: "0 1px 2px rgba(14,14,14,0.04), 0 8px 24px rgba(14,14,14,0.06)"
  overlay: "0 24px 64px rgba(14,14,14,0.16)"
motion:
  ease: "cubic-bezier(0.22, 1, 0.36, 1)"
  fast: 140ms
  base: 240ms
  slow: 420ms
---

# ShifaCare Minimal: Design System

## 1. Principles

1. **Quiet by default.** Canvas and hairlines carry the structure. Color appears only to identify a doctor or report a status.
2. **Type does the work.** Large, tightly tracked Poppins headings replace icons, boxes and decoration.
3. **One action per moment.** Each view has a single black primary button. Everything else is secondary or text.
4. **Space is the divider.** Prefer 48–112px between sections over rules and nested boxes. Use a hairline only when space is not enough.
5. **Trust through clarity.** Every state change is visible: progress text, a confirmation card showing old and new, and a clear success message. Nothing looks saved until it is.
6. **Calm motion.** Short fades and slight lifts only. No bounce, no parallax, no autoplay.

## 2. Color use

- Page background `canvas`. Cards `surface` with a 1px `hairline` border and no shadow. `surface-muted` for nested wells (date and time blocks, assistant bubbles).
- Primary buttons, selected chips and user chat bubbles use `ink`. This is the only strong color on screen.
- Doctor colors are used as small 8px dots, a 3px top edge on appointment cards, and avatar tints at 12% opacity. Never as button fills.
- Status uses a tinted pill (see components). Never rely on color alone: always include the word.
- Focus ring: 2px `focus` with 2px offset on every interactive element.
- The only dark surfaces are the selected day chip, the primary button, the user bubble and the floating assistant launcher.

## 3. Typography (Poppins)

- Load Poppins weights 400, 500, 600 only, with `display: swap`. In Next.js use `next/font/google` and expose `--font-sans`.
- Headings use 600 with negative tracking. Body is 400. Buttons and nav are 500–600.
- Labels (DATE, TIME, PATIENT) are 11px, uppercase, 0.12em tracking, `muted`.
- Times and counts use `tabular-nums`.
- Poppins runs wide: keep body lines to about 65 characters and use `line-height: 1.6`.
- Urdu text uses the Urdu stack with `dir="auto"`, line height 2, and slightly larger size (+2px). Mixed Roman Urdu stays in Poppins.

## 4. Layout

- Max content width 1200px, side padding 24px on mobile and 40px on desktop.
- Patient screen: two columns on desktop (booking 7/12, appointments 5/12) with a 40px gap. Single column below 900px, appointments first.
- Reception: stat row, then filters, then a 2-column area (table 8/12, history 4/12). Stacks below 1024px.
- Header is 72px tall, white at 80% with a 12px backdrop blur, 1px bottom hairline, sticky.
- Section rhythm: 72px between major blocks on desktop, 48px on mobile.

## 5. Components

### Buttons
- **Primary:** `primary` fill, white text, 15px/500, height 48px, radius `md`, padding 0 24px. Hover `primary-hover`, active scale 0.98. Disabled `primary-disabled` with `faint` text.
- **Secondary:** transparent, 1px `hairline-strong`, ink text. Hover `surface-muted`.
- **Ghost / text:** no border, ink text, underline on hover.
- **Destructive (Reset demo data, Cancel appointment):** secondary shape with `danger` text and a `danger` border at 30%. Fills in `danger-bg` on hover. Destructive actions ask for an in-page confirmation step.
- Minimum touch target 44px.

### Inputs
- Height 48px, `surface` fill, 1px `hairline-strong` border, radius `md`, 15px text, `faint` placeholder.
- Focus: border `ink` plus focus ring. Error: `danger` border with 13px message below. Labels sit above in `label` style.

### Cards
- `surface`, 1px `hairline`, radius `lg`, padding 24–32px. No shadow at rest. Interactive cards lift 2px and gain the `raised` shadow on hover.
- **Doctor option:** 8px color dot, name (h3), speciality and hours in `muted` small text. Selected state: 1.5px `ink` border and `surface-muted` fill.
- **Appointment card:** 3px top edge in the doctor color, avatar (initials, doctor tint), doctor name, speciality, status pill. Inside, a `surface-muted` well with DATE and TIME labels, full date on the left, large tabular time on the right. Reschedule (secondary) and Cancel (destructive secondary) side by side.
- **Confirmation card (in chat):** `surface` with `raised` shadow. Shows "Current" and "New" as two stacked rows with an arrow between them, doctor, full date (e.g. Friday 18 December 2026), time. Buttons: Confirm (primary, full width) then Cancel (ghost). Keep this card the most prominent object in the chat.

### Day and time chips
- Day chip: radius `md`, 72px high, date in 15px/500, availability in 13px `muted`. Closed days at 45% opacity, not clickable, labelled "Closed". Selected: `ink` fill, white text.
- Time chip: pill, 44px high, tabular times. Selected `ink`. Taken slots hidden, not disabled.

### Status pills
- BOOKED: `success` text on `success-bg`. CANCELLED: `muted` text on `surface-muted`. Pending confirmation: `warning` on `warning-bg`. 12px/500, uppercase 0.04em, radius pill, padding 4px 10px.

### Chat assistant
- Launcher: floating pill bottom-right, `surface-inverse`, avatar icon, "Ask the clinic assistant" with a one-line subtitle. Collapses to a 56px circle on mobile.
- Panel: on desktop 400px wide docked to the right edge, 16px from the bottom, radius `xl`, `overlay` shadow, max height 80vh. On mobile a full-height sheet.
- Header: assistant name, "Confirm before anything changes" as a small pill, collapse button.
- Bubbles: user `ink` with white text, assistant `surface-muted` with ink text, radius 18px with a 6px corner on the speaker side, max width 85%.
- Progress line while the backend works: spinner of 14px plus text such as "Checking Dr. Nadia on Fri 18 Dec 2026…". Steps shown as a vertical list that gains a check mark as each completes.
- Quick replies: pills with hairline borders (My appointments, Book with buttons, Reschedule).
- Composer: 48px input, send button (primary, circular 44px), mic button (secondary, circular 44px). While recording, the mic pulses softly in `danger`.
- Emergency card: `danger-bg` fill, 1px `danger` border, large "Call 1122" button in `danger` fill with white text.
- Alternative slots appear as time chips inside the assistant message.

### Tables (Reception)
- No outer border. Header row is `label` style. Rows are 64px with a hairline between them. Row hover `surface-muted`. Patient name 500, doctor as a pill with color dot, date as "Wed 16 Dec 2026", time as tabular 600.
- A row changed in the last few seconds gets a 1.2s `success-bg` highlight that fades out.
- Change history is a vertical timeline: 1px line, 10px dot, entry text 14px, timestamp and actor in `muted`.

### Stat cards
- Number at 36px/600 tabular, label below in `muted`, small context line in `faint`. Four across, 16px gap, no icons unless they add meaning.

### Toasts and banners
- Bottom-center toast, `surface-inverse`, 14px white text, 12px radius, auto-dismiss in 4s. Success includes a check. Errors stay until dismissed and say what to do next.
- Offline or AI-failure banner: `warning-bg`, one sentence plus a "Use buttons instead" action.

## 6. Screens

**Login.** Two halves on desktop. Left: the date pill, the display headline "Book your visit in plain words.", one supporting sentence, then three small doctor cards at the bottom. Right: the form on `surface` with generous padding, the Log in button, and the demo accounts as a quiet 2-column grid of one-tap rows (avatar initials, name, role). The password hint stays visible.

**Patient.** Page title "Good day, {first name}" at h1 with the clinic date pill beside it. Left: "Book an appointment" with doctor options, then days, then times. Right: My appointments with the refresh action. The floating assistant sits bottom-right.

**Reception.** Title "Reception", subtitle with last updated time, Reset demo data at top right. Then stats, filters, table and history.

## 7. Motion

- Page load: content fades up 8px over 420ms, staggered 60ms per block.
- Chips and cards: 140ms color and transform transitions with the standard ease.
- Chat messages slide up 6px and fade in over 240ms. The confirmation card scales from 0.98 to 1.
- Success: the check mark draws in over 300ms.
- Honor `prefers-reduced-motion: reduce` by removing transforms and keeping opacity fades under 100ms.

## 8. Accessibility

- Body text contrast at least 4.5:1. `muted` is for non-essential text only.
- Every interactive element is keyboard reachable with a visible focus ring.
- Buttons have text labels or `aria-label`. The mic has an `aria-pressed` state.
- Chat log uses `role="log"` with `aria-live="polite"`. Progress and errors are announced.
- Never convey status by color alone.

## 9. Do and don't

**Do:** keep a single primary action per view, use full dates ("Friday 18 December 2026"), keep copy short and calm, show real data instead of illustrations.

**Don't:** use gradients, glassmorphism on cards, heavy shadows, more than three weights of Poppins, emoji in UI chrome, colored primary buttons, or any text smaller than 11px.
