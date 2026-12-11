# DEEP SIGNAL — UI Ideal State (LifeOS-guided restructure)

> Written BEFORE the code it governs (Development skill: criteria change
> before the code they govern). Palette is fixed by the principal:
> Egyptian blue `#1034A6`, stone blue `#59788E`, scarlet red `#FF2400`
> (bright text tints `#5A86FF` / `#FF5A3C`). This run restructures
> **layout, hierarchy and information architecture only** — no game logic,
> contract calls, routes, or copy meaning changes.

## Ideal State

### L3 — one sentence

A stranger opening DEEP SIGNAL reads it in one glance as a professional,
confidential naval command game — and can start, deploy, fight, scan and
claim without ever wondering where they are or what to do next.

### L2 — one sentence + four bullets

DEEP SIGNAL looks and reads like a finished product: every screen has one
clear job, one primary action, and a layout built for that job.

- **One hierarchy everywhere:** a single type scale, spacing scale and
  panel system, so a screen is recognisable as DEEP SIGNAL at a glance
  and its most important thing is always the biggest thing.
- **A header that stays out of the way:** one row, logo + nav + one
  status chip + wallet control; on mobile it collapses instead of
  wrapping into orphaned rows.
- **A hero that shows the game:** split layout with a live board visual
  on the right, not an empty gradient; the not-deployed warning appears
  exactly once per page, as a slim banner, never three times.
- **A battle arena that works like a command centre:** both boards
  visible side by side on desktop with a persistent turn/status/sonar
  rail and a docked battle log; on mobile the order is enemy waters →
  attack actions → status → log.

### L1 — full articulation

- **Layout system.** `index.css` defines the system: container widths
  (`max-w-6xl` app shell, `max-w-7xl` arena), a spacing scale
  (section gaps 6/8, panel padding 5/6), a type scale (display `h1`
  clamp 2rem–3rem, page `h2` 1.25rem, eyebrow 0.75rem tracked, body
  0.875–1rem, caption 0.75rem), and three distinct panel treatments
  (standard glass panel, feature panel with Egyptian accent border,
  status/alert panel). No screen invents its own spacing or heading size.
- **Page shells.** Every page opens with the same `PageHeader`:
  eyebrow (where you are), `h1`, one lede sentence, and the page's
  primary action where one exists. Content sits in a header / primary /
  secondary structure, not a flat stack of identical cards.
- **Header.** One sticky row: DS mark (a real mark, not a generic "DS"
  badge), wordmark, primary nav, one status chip, wallet control.
  Mobile: nav collapses behind a menu button; no two-row wrap, no
  orphaned link, header never exceeds ~64px tall on desktop.
- **Home.** Split hero: copy + two CTAs on the left, a live miniature
  5×5 board (ships, a hit, a miss, a sonar sweep) on the right. Join by
  ID lives in its own compact card below the hero, not crammed into it.
  No placeholder stat cards: when contracts are not deployed, a single
  compact status strip states chain, FHE mode and deployment state;
  when deployed, the stat grid shows real values only.
- **Lobby.** Create and Join are the two equal panels; the "no open
  matches" note is a compact info strip, not a third full panel.
  Mode choice is a clear segmented control; one primary action.
- **Fleet deployment.** A three-step indicator (Place → Encrypt &
  verify → Battle) sits above the board; board left, confirm panel
  right; preparation status is a compact two-column status list.
- **Battle Arena.** Desktop: a command bar (turn pill, round progress
  as a segmented bar, both players' hit counts) above two boards side
  by side (enemy waters first in reading order on mobile, own waters
  second), with a rail below: Match status, SONAR, Battle log. Mobile
  order: enemy waters → attack actions → own waters → status → sonar →
  log. Boards are large enough to tap (cells ≥44px on desktop).
- **Rewards / Leaderboard / Profile.** Same `PageHeader`; stats as a
  compact strip; leaderboard is a real table (header row, rank, zebra
  rows, "You" row highlighted); milestones are cards with one status
  each and one claim action; empty states are short and offer the next
  action.
- **States.** Loading, empty and error states are consistent
  (`EmptyState` / `TxStatus`), never bare `<p>` text and never a
  placeholder "—" card pretending to be content.
- **Typography & assets.** Inter / Space Grotesk via `@fontsource`
  (self-hosted) with a system-font fallback; a proper DS mark (SVG
  sonar-ring mark) replaces the generic badge; no legacy `--cyan` /
  `--violet` aliases remain in the preview.
- **Honesty preserved.** "Sepolia — Not deployed" labelling, the local
  simulation labelling (0 XP), and the Rewards XP totals (Win +25 /
  Loss +10 / Draw +13, totals including the +5 completion bonus) are
  unchanged in meaning.

## Ranked defects found (reproduce-first, 2026-12-10)

Source: `artifact.inspect` on `deep-signal-preview` (inspection
`a0b946dc-2bb0-465e-ba75-dcd0a74f7bbe`, post-recolour build
`3cb14200`) + reading `frontend/src` (AppShell, all pages, ui/Board/
Sonar). The preview is technically clean (0 console errors, 0 mobile
overflow, 0 broken images) — the defects are structural, not palette.

| # | Defect | Where | Severity |
|---|--------|-------|----------|
| D1 | Hero is a large blue rectangle, right ~50% empty except a clipped sonar wedge; all copy/CTAs/form crammed left | `Home.tsx` hero | 1 |
| D2 | "Contracts not deployed" appears 3× on Home (header strip + banner + hero-adjacent copy) | `AppShell.tsx` + `Home.tsx` | 1 |
| D3 | Header is three stacked bands; mobile nav wraps to two rows, "Profile" orphaned, landscape header 41% of viewport | `AppShell.tsx` | 1 |
| D4 | Four stat cards below hero, three showing only "—"; placeholder state dominates the first screen | `Home.tsx` stats strip | 1 |
| D5 | Battle arena is a single-column stack of identical panels; no command-centre layout, boards not side by side in captured probes | `Battle.tsx` | 1 |
| D6 | One `.glass` card / one stat / one button scale everywhere; "Choose your waters" and "How it works" are visually identical panels | `ui.tsx` `Panel`, all pages | 2 |
| D7 | No type/spacing scale: h1 2.25–3rem ad hoc, h2 1.125rem, uniform 1–1.5rem gaps; rules are a single run-on line | all pages, `index.css` | 2 |
| D8 | Lobby's "Waiting for an opponent?" is a third full panel holding only an empty state | `Lobby.tsx` | 2 |
| D9 | 0 images; logo is a generic "DS" badge; Google Fonts is the only typography source (2 fetch failures in capture) | `AppShell.tsx`, `index.html` | 2 |
| D10 | Legacy `--cyan`/`--violet` aliases survive in the preview artifact source | preview `index.html` | 3 |
| D11 | Bare `<p>` loading/error text on Deploy/Battle/Profile instead of consistent states | `Deploy.tsx`, `Battle.tsx`, `Profile.tsx` | 3 |
| D12 | Leaderboard rows have no table header, no zebra, rank is a plain number | `Leaderboard.tsx` | 3 |

## Criteria (atomic, each with its probe)

| ID | Criterion | Probe (falsifier) |
|----|-----------|-------------------|
| ISC-01 | Header is one row on desktop (≤64px tall) with logo, nav, one status chip, wallet control; on mobile nav collapses behind a menu button, no wrapped second row | Preview inspection, desktop + ≤480px screenshots |
| ISC-02 | The not-deployed message appears exactly once per page | Grep rendered Home/Lobby/Battle for the string; count = 1 per page |
| ISC-03 | Hero is a split layout; right side shows a live 5×5 board visual; no region >25% of the hero is empty gradient | Preview inspection, desktop + mobile screenshots |
| ISC-04 | No stat card shows a "—" placeholder as its value when undeployed; a single compact status strip replaces the stat grid until deployment | Preview inspection of Home, undeployed state |
| ISC-05 | Every screen has exactly one visually primary action (one gradient/scarlet primary button per screen) | Preview inspection, per-screen count |
| ISC-06 | Three distinct panel treatments exist and are used consistently (standard / feature / status) | Code read of `ui.tsx` + preview inspection |
| ISC-07 | A type scale and spacing scale are defined in `index.css` and every page header uses `PageHeader` | Code read; grep for ad-hoc `text-3xl` page titles = 0 |
| ISC-08 | Battle Arena desktop shows both boards side by side with a command bar (turn + round progress + hits); mobile order is enemy waters → attack → own waters → status → sonar → log | Preview inspection, desktop + mobile |
| ISC-09 | Lobby's open-match note is a compact strip, not a full panel; Deploy shows a 3-step indicator | Preview inspection + code read |
| ISC-10 | Leaderboard renders as a table with a header row, rank column and zebra rows; "You" row is highlighted | Preview inspection |
| ISC-11 | `bun x tsc --noEmit` 0 errors; `bun run build` passes; dev server HTTP 200 | Tool runs in repo |
| ISC-12 | Preview artifact updated to the new structure and inspected: all screens, desktop + mobile, 0 console errors, 0 broken assets, 0px overflow | `artifact.inspect` result |
| ISC-13 | Palette preserved (Egyptian `#1034A6` / stone `#59788E` / scarlet `#FF2400`, bright `#5A86FF` / `#FF5A3C`); no legacy `--cyan`/`--violet` aliases in the preview; scarlet only for hits/danger | Grep preview source + inspection |
| ISC-14 | Independent acceptance: a fresh agent (not the builder) opens the preview as Fawaz would and compares it to the principal's words — verdict pass/fail with captures, or `[DEFERRED-VERIFY]` with the exact gap named | Acceptance agent report |
| ISC-15 | Battlefield frame: both boards sit inside one visibly bordered frame with a "Battlefield" header and the 2D/3D toggle; a fired missile is seen crossing from the attacker's own board to the enemy target cell | Real-browser check by the principal (no Interceptor in VM) |
| ISC-16 | Boards fill their panels: no large dead space below the boards, cells large enough to read and tap (≥48px on mobile), panels hug their content instead of stretching to equal height | Real-browser check by the principal |
| ISC-17 | Long verify is honest: after 60s elapsed the attack progress says it is taking longer than usual and the shot is safe; a "Verify now" retry is always available while a verification is pending; the verified result appears without a page reload | Code read (history polls every 4s) + real-browser check |
| ISC-18 | Turn state is unmistakable: the command bar (turn + round progress + hits) sits above the battlefield on desktop and mobile | Real-browser check by the principal |

## Acceptance round 1 (2026-12-10) — verdict: FAIL, fixes applied in source

Independent acceptance (fresh agent) returned `fail`: the running preview
had not been updated to the restructured UI (see report), and the source
itself broke ISC-02 and ISC-05 plus D9/D11 residuals. Fixed in source in
the same run (new commit after `e00161e`):

- ISC-02: Home no longer renders `DeploymentBanner` — the status strip is
  the single not-deployed message on that page.
- ISC-05: Ranked "Create" on Home is now secondary (one primary: "Play
  now"); milestone "Claim" buttons on Rewards are secondary (claimable
  card + badge carry the emphasis); the Battle "Attack" button hides
  while its confirm dialog is open.
- D9: Google Fonts `<link>`s removed from `frontend/index.html` — fonts
  are self-hosted via `@fontsource` only.
- D11: bare `<p>` loading/error states replaced by the shared
  `LoadingNote` component / `EmptyState` (Deploy, Battle, Leaderboard,
  Rewards, Profile).
- ISC-01: header reduced to one status chip (chain + FHE mode combined).
- ISC-08: Battle round progress is now a 24-segment bar, not a
  continuous gradient.
- ISC-04 residual: Rewards "Season" shows "Not deployed" instead of "—"
  while undeployed.

Still open after these fixes: the preview artifact must be rebuilt from
this source and re-inspected on all screens (desktop + ≤480px) with a
deploy → attack → SONAR click-through, and acceptance re-run on pixel
evidence. No Interceptor/Chrome exists in this VM, so that step is
[DEFERRED-VERIFY] until a real-browser check runs.

## Verification limits (honest, per Verification.md)

- Interceptor is the ONLY sanctioned LifeOS browser verifier and it is
  NOT available in this VM (Doctor: no Chrome/Brave/Chromium). Do NOT
  claim Interceptor verification. Preview-artifact inspection is weaker
  evidence; acceptance is marked `[DEFERRED-VERIFY]` where a real-browser
  check is owed, with the gap named.
- Appearance claims close only on pixel images actually looked at
  (preview inspection screenshots), never on a DOM read or a curl 200.
- Viewport is a member type: every claim is checked at desktop and
  ≤480px, or the claim says "desktop-verified only" out loud.

## Acceptance

Per Development skill P4: this is design work on the principal's own
app, so it is BUILDed, then someone who did not build it opens it as
the principal will and compares it to the approved reference (the
principal's words: "the website ui structure is not mature or
professional"), before any deploy. "Ship it" never skips that check.
Acceptance verdict is recorded in the final report to the main agent.
