# DoraHacks Submission — TelePilot G2

**Hackathon:** Heads Up: Even Realities Hackathon by TVM Ventures & Daos Hub  
**Project Name:** TelePilot G2  
**Tagline:** One-Glance Read & Write Telegram Copilot for Even Realities G2 Smart Glasses  
**Primary Track:** Messaging & News  
**Special Prize Nomination:** Best Telegram Integration ($1,000)  
**Secondary Track:** AI Assistants & Work  
**Live Interactive Demo:** https://losaveroad.github.io/telepilot-g2/  
**Public GitHub Repository:** https://github.com/LosAveRoad/telepilot-g2  
**Even Hub `.ehpk` Package:** `release/telepilot-g2.ehpk` (`172 KB`, stamped with `@evenrealities/evenhub-cli@0.2.0`, `min_app_version: 2.2.10`)  
**Demo Video (1080p, 2m27s):** Ready for YouTube upload (`telepilot-g2-demo-1080p.mp4`)  
**Build Freshness Disclosure:** 100% of code, tests, relay server, and `.ehpk` packaging were built fresh on November 29, 2026 for this hackathon.

---

## 1. The Problem

High-velocity founders, on-call engineers, dealmakers, and community leads live inside Telegram — yet Telegram is structurally hostile to focus. A single unread badge could be meme chatter in a 400-person group or a $450k wire sign-off / P1 production outage requiring a 3-second answer. As a result, professionals pull out their phones 60–100 times a day, breaking flow in meetings, transit, and walking conversations.

Smart glasses solve passive glanceability, **but notifications without safe Write capability still force you back to your phone.**

---

## 2. Target User

- **Startup Founders & Investors** coordinating time-sensitive deals, memos, and intros on Telegram while moving between meetings.
- **On-Call SRE & Engineering Leads** triaging production alerts and PR merge approvals hands-free.
- **Operations & Community Moderators** managing high-signal Telegram DMs and bot channels without pulling out a phone in public.

---

## 3. How TelePilot G2 Works (Read -> Act -> 3s Safety Guard -> Write)

1. **One Priority Card at a Time (30% Usefulness):** TelePilot G2 ranks incoming Telegram DMs, alerts, and group pings (`P1 -> P2 -> P3`) and renders ONLY the single highest-priority card on the Even G2 **576×288 4-bit monochrome green waveguide**.
2. **Eyes-Only Privacy Mask (10% Safety):** Sensitive currency amounts (`$450,000`), rollback/API tokens (`rbk_9941x`), wire/OTP digits (`ending 8842`), and hex addresses are deterministically redacted to `[REDACTED]` on the optical display until a single tap unlocks them.
3. **Sub-3-Second Read & Write via R1 Ring, Temple Tap, or G2 Voice (25% Read & Write):**
   - Scroll smart replies with **Even R1 Ring** (`SCROLL_TOP_EVENT` / `SCROLL_BOTTOM_EVENT`), confirm with a single tap (`CLICK_EVENT`), or hold (`LONG_PRESS_EVENT`) to open **Even G2 Glasses Mic** (`audioControl(true, AudioInputSource.Glasses)`) and speak a natural reply (`"Tell Elena confirmed, sending the signed memo in 10 minutes"`).
4. **3-Second Tap-to-Undo Safety Guard:** Every outbound Telegram write enters a crisp 3-second countdown rendered via fast `textContainerUpgrade()`. A single **Double-Tap (`DOUBLE_CLICK_EVENT` / `Esc`)** or voice `"Cancel send"` aborts dispatch cleanly and preserves the draft.
5. **Real Telegram Bot API Write & Audit Trail:** When the countdown completes, TelePilot G2 dispatches a real Telegram `sendMessage` payload via our zero-dependency Node.js relay (`server/telegram-relay.mjs`, supporting real `getMe`, `getUpdates`, and `sendMessage` without ever shipping keys in the client bundle) — or runs immediately in **Instant Interactive Demo Mode** with zero setup required.

---

## 4. Technical Execution Highlights (20% Technical Execution + 15% 576×288 UX)

- **Genuine `@evenrealities/even_hub_sdk@0.0.16` Integration (`src/even/bridge.ts`):**
  - Auto-detects native Even App WebView (`window.flutter_inappwebview`) and attaches via `waitForEvenAppBridge()`.
  - Calls `createStartUpPageContainer()`, `rebuildPageContainer()`, `textContainerUpgrade()`, `audioControl(true, AudioInputSource.Glasses)`, `onDeviceStatusChanged()`, `onLaunchSource()`, and `onEvenHubEvent()`.
  - Validates every page container via `validateEvenHubPageContainer()` (`zOrderIndex 1..4`, `textColor 0..4`, contextual `MenuContainerProperty` within 32-byte UTF-8 labels).
  - Routes simulator R1 Ring, Left/Right Temple, Menu, and PCM Audio events through the real SDK `evenHubEventFromJson()` parser.
- **Pixel-Exact `@evenrealities/pretext@0.1.4` 576×288 Layout (`src/even/layout.ts`):**
  - Measures every header, message body, smart action, and footer line using `getTextWidth()`, `measureTextWrap()` (27px LVGL firmware line height), and `pxTruncate()`, guaranteeing zero horizontal or vertical clipping on G2 optics.
  - Includes a toggleable **Pretext LVGL Bounds Overlay** on the live 576×288 waveguide canvas so judges can inspect exact container coordinates, `zOrderIndex`, `textColor`, and pixel line widths in real time.
- **Verified Even Hub `.ehpk` Build:**
  - Valid `app.json` (`min_app_version: 2.2.10`, `min_sdk_version: 0.0.16`) packed and stamped with `@evenrealities/evenhub-cli@0.2.0` -> `release/telepilot-g2.ehpk`.
- **Automated Verification:**
  - `npm run build`: 0 TypeScript / Vite errors.
  - `npx vitest run`: **27/27 automated tests passing** across 7 test suites (Pretext layout, Privacy redaction, Even Hub SDK bridge validation, R1 Ring state machine & 3s undo abort, Voice intent parser, Telegram client, and live HTTP tests for `server/telegram-relay.mjs`).

---

## 5. Business Potential & Safety Model (10% Business & Safety)

- **Clear Wedge & Expansion:** Starts as a lightweight Telegram triage copilot (Pro subscription for founders/SREs/traders at $9/mo with multi-bot & Slack/Linear webhook bridges), while maintaining a strict **zero-custody, non-financial-execution posture** (DeFi/monitoring alerts are strictly read-only).
- **Deterministic Transparency:** Every SDK container call and every Telegram API request/response/abort is recorded in an inspectable Protocol Audit Trail — zero hidden prompts, zero silent writes.

---

## 6. Five Even Hub SDK (`0.0.16`) & Pretext (`0.1.4`) Feature Requests

Built from hands-on engineering against `@evenrealities/even_hub_sdk@0.0.16` and `@evenrealities/pretext@0.1.4`:

1. **Haptic / Audio Micro-Feedback API (`bridge.triggerFeedback({ pattern: 'arm' | 'confirm' | 'abort' })`):**  
   A 3-second Tap-to-Undo safety guard becomes genuinely eyes-free if the Even R1 Ring can deliver a subtle confirmation pulse on arm/abort instead of relying strictly on visual waveguide text updates.
2. **Native Lightweight Progress / Countdown Primitive (`ProgressContainerProperty`):**  
   Currently, animating a 3-second countdown bar or voice VU meter on G2 requires either repeated `textContainerUpgrade` text ticks or LZ4 `updateImageRawData` grayscale bitmaps over BLE. A tiny 1-byte progress-bar primitive (`0..100`) would cut BLE bandwidth by >95% for timers, uploads, and live mic meters.
3. **Incremental `listContainerUpgrade` Without Full Page Rebuild:**  
   `textContainerUpgrade` makes text deltas fast, but updating smart-reply options in `ListContainerProperty` when advancing Telegram cards currently requires calling `rebuildPageContainer`, which tears down and recreates the page stack. A targeted `listContainerUpgrade({ containerID, itemName, selectedIndex })` would eliminate visual flicker during rapid R1 Ring triage.
4. **Return Wrapped `lines: string[]` Directly from `@evenrealities/pretext`'s `measureTextWrap()`:**  
   `measureTextWrap(text, maxWidth)` already computes firmware-exact LVGL line breaks (including Latin kerning, CJK boundaries, and emoji fallback) to produce `{ lineCount, height, lineWidths }`. Returning the exact `lines: string[]` alongside `lineWidths` would remove duplicated wrapping logic in apps and guarantee 100% line-for-line parity between WebView previews and glasses firmware.
5. **Priority Glance Attention Trigger (`bridge.requestAttentionCard({ title, preview, ttlMs })`):**  
   `onLaunchSource` currently distinguishes `'appMenu'` vs `'glassesMenu'` on foreground open. Allowing whitelisted messaging apps to request a brief, user-permitted glance card when a `P1` DM or SRE incident arrives would unlock true "zero phone-checks" ambient triage without keeping the WebView active continuously.
