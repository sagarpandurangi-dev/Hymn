# Hymn design guide

Owner approved the direction on 21 Nov 2026 ("much, much better"; the old look "looked like an obituary").
Mock-ups: the "Hymn Redesign" artifact (Today, Money, Life, My week, now vs new). The app gets this look from
Emergent prompt **0. Design pass**, run before N–S.

## Feel

Calm, warm, alive. Your day first, never a menu. One thing leads on every screen. It speaks like a friend who
is good with money and time, never like accounting software, and never like an obituary.

## Type

- **Outfit** for headings (closest to the ॥ logo Gemini drew); **Figtree** for everything else.
- Six sizes only: **34** display (one per screen at most), **26** title, **20** heading, **16** body, **14** small,
  **12** caption. Nothing below 12. Body text is 16.
- Section labels: 12, uppercase, letter-spacing 1, soft colour.
- Screen titles are left-aligned, no full stop ("Today", never "Today.").

## Colour

| Token | Hex | Use |
|---|---|---|
| Paper | `#FAF7F1` | background |
| Card | `#FFFFFF` | the few things that stand apart |
| Ink | `#1F2340` | text, the + button, primary buttons |
| Soft | `#6B7180` | secondary text |
| Faint | `#A3A7B0` | done items, hints |
| Line | `#ECE6DB` | dividers |
| Saffron | `#E0812A` | the ॥ and at most one highlight per screen |
| Saffron soft | `#FBEBDB` | the highlight card (a birthday, a payment due) |
| Sage | `#5E7B63` / soft `#E4ECE3` | done, good, money coming in |
| Warning | `#C9822B` · Error `#B5483B` | only for real problems |

## Layout

- The most important thing on each screen leads and is the biggest.
- **Cards only for what stands apart** (a birthday, free money, free time). Lists are plain rows with hairline
  dividers on paper, not a grey box per section.
- Spacing scale 4, 8, 12, 16, 24, 32; 20 at the sides. Card radius 18, buttons 14, pills fully round.
- Empty is an invitation ("Add your first bill"), never a table of zeros. Hide rows whose value is zero.

## Words and numbers

- Money: **₹12,450**, **₹1.84 L**, **₹2.5 Cr**; no ".00"; no "INR" before rupee amounts; other currencies keep
  their code ("USD 1,250"). Incoming money "+ ₹1.1 L" in sage.
- Days: **Today, Tomorrow, Yesterday**, a weekday within the coming week ("Tuesday"), else "24 Nov" (year only
  when it isn't this year). Never 2026-11-24.
- Durations: "45 min", "3h", "3h 20m".
- Plain words: "Left to spend" (not "available unreserved"), "Ready to use / Takes a few days / Long-term" (not
  liquid / semi-liquid / illiquid), "Comes in / goes out every month" (not recurring income / expenses),
  "Check-ins due" (not "Required check-ins").
- The server already words things this way: `backend/display.py` (money, day, duration, greeting), used by the
  screen answers below. The app's `src/lib/format.ts` follows the same rules.

## Screen answers (server, one call per screen)

| Route | What it gives |
|---|---|
| `GET /api/screens/today` | `date_label`, `greeting`; `things` (up to 3: one done today, then overdue first, then due today; each `task_id, title, done, note` e.g. "since Tuesday"), `more_things`; `highlight` (next birthday/occasion within 7 days, else a payment due within 7 days: `kind, title, when, detail, screen`) or null; `free_time` {minutes, label, when: "today" / "this evening"}; `money` {amount, currency, label, basis} — basis "month": left to spend this month, with `of`, `of_label`, `share_left` (0–1) for the bar; basis "balance": free in the bank today (no planned income yet); `needs_you` (what needs you, up to 5, late and soonest first; each `key, kind, area, title, detail, when, days, screen, params, action`; `action` {label, method, path, body} or null — one tap settles it, e.g. "Paid", "Arrived", "Done"; kinds: payment_due, yearly_due, emi_due, income_expected, plan_slipping, person_day, exam_soon, appraisal_soon, leave_expiring, checkup_due), `needs_you_more` (how many more); `review` {open} or null; `setup` {done, of, next {title, screen}} or null when complete |
| `GET /api/screens/life` | `areas`: health, family, learning, work, plans — each `key, title, screen, line, status` (good · attention · setup · quiet) |
| `GET /api/screens/finance` | as before, plus `headline` {currency, net_worth, net_worth_label, left_to_spend, left_to_spend_label, coming_up [{id, title, direction, when, amount_label}], worth_change {amount, currency, since, direction up/down/same, label "↑ ₹14,200 since December"} or null (money book only), free_this_month {left, of, spent, left_label, of_label, share_left, note "After Rent and House savings", currency} or null (no planned income this month)} |
| `GET /api/reports/time` | as before, plus `headline` {lived_on_purpose_hours, work_over_hours, text "You lived 41 hours on purpose this week. Work ran 3 hours over."} and `next_week` {area, text "Leave Thursday at 6 to get family time back."} or null |

Every part is optional: a part with nothing to say is null, never zeros.

## Movement and feedback

Owner, 21 Nov 2026: "things must move upon touch; something must happen". The live demo is in the "Hymn
Redesign" artifact ("How it feels: tap it").

- **Every tap answers.** Anything tappable sinks slightly when pressed (scale 0.97, 120 ms) and springs back.
  Important taps (ticking a task, primary buttons, switches) also give a light haptic buzz; finishing something
  gives a "success" buzz. Errors give a gentle shake of the field plus a line saying how to fix it.
- **Nothing just appears.** New screens slide in from the side; sheets spring up from the bottom; lists and
  cards rise in (fade + 8 px) one after another (40–60 ms apart) on first load only; numbers count up
  (600 ms); bars and meters fill from zero.
- **Waiting is never blank.** First loads show shimmering placeholders in the shape of what's coming (no lone
  spinner, no empty screen). Lists pull down to refresh. A button that saves shows a small spinner and its
  action word ("Adding…", "Saving…") and can't be tapped twice.
- **Finishing feels good.** Ticking a task: the box springs, a tick draws, the line fades and slides out, the next
  one slides in, and a short message says what's left ("Nice. 2 left today."). All three done: "All done for
  today ॥" with a small bounce of the ॥.
- **Messages** slide down from the top and leave by themselves after about 2.5 s; anything you can undo says
  "Undo" ("Deleted · Undo").
- **The + button** turns into × while the add sheet is open.
- **Gentle and quick:** under a third of a second, eased out; springs never wobble more than once. When the
  phone asks for reduced motion, keep fades, drop movement. Haptics can be switched off in Me → Settings.
