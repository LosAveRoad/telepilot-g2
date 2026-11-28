# TelePilot G2 — One-Glance Read & Write Telegram Copilot for Even Realities G2

> **Heads Up: Even Realities Hackathon by TVM Ventures & Daos Hub**
> - **Live Interactive Demo:** https://losaveroad.github.io/telepilot-g2/ · **GitHub Repo:** https://github.com/LosAveRoad/telepilot-g2
> - **Primary Track:** Messaging & News
> - **Special Prize Eligibility:** Best Telegram Integration ($1,000)
> - **Secondary Track:** AI Assistants & Work
> - **Freshness Disclosure:** 100% of this repository, source code, tests, relay server, and `.ehpk` package were authored fresh from scratch on **November 29, 2026** specifically for this hackathon.

![TelePilot G2 Live Optical Waveguide Showcase](docs/telepilot-g2-showcase.png)

**TelePilot G2** eliminates constant phone-checking for Telegram power users (founders, on-call engineers, dealmakers, and ops leads). Instead of drowning you in 40 unread group chats, TelePilot G2 distills noisy Telegram threads into **ONE glanceable priority card at a time** on the Even Realities G2 **576×288 4-bit monochrome green optical waveguide**, then lets you **ACT in seconds** via **Even R1 Ring**, **G2 Temple taps**, or **G2 Glasses Voice** — protected by a **3-Second Tap-to-Undo Safety Guard** and **Eyes-Only Privacy Mask** before dispatching real Telegram `sendMessage` writes.

---

## System Architecture

```mermaid
flowchart LR
    TG["Telegram Bot API\n(getUpdates / sendMessage / getMe)"]
    RELAY["Zero-Dep Node.js ESM Relay\nserver/telegram-relay.mjs\n(:8787 · CORS · In-Memory Token)"]
    CLIENT["TelePilot G2 WebView App\n(React + TypeScript + Vite)"]
    PRETEXT["@evenrealities/pretext 0.1.4\ngetTextWidth · measureTextWrap · pxTruncate\n576×288 · 27px LVGL Line Budget"]
    SDK["@evenrealities/even_hub_sdk 0.0.16\nwaitForEvenAppBridge · createStartUpPageContainer\ntextContainerUpgrade · rebuildPageContainer\naudioControl · onEvenHubEvent"]
    G2["Even Realities G2 + R1 Ring\n576×288 Monochrome Green HUD\n(textColor 0..4 · Glasses MIC · Touch)"]

    TG <-->|HTTPS JSON| RELAY
    RELAY <-->|CORS HTTP JSON / Demo Mode| CLIENT
    CLIENT --> PRETEXT
    PRETEXT --> SDK
    SDK <-->|flutter_inappwebview / Simulator| G2
```

---

## Sponsor SDK & Protocol Code Pointers

Every official Even Realities SDK requirement and Telegram protocol surface is implemented cleanly with zero mocked SDK shims:

| Capability | Exact File Pointer | Key APIs Used |
| --- | --- | --- |
| **Even Hub SDK Bridge & Event Pipeline** | [`src/even/bridge.ts`](src/even/bridge.ts) | `waitForEvenAppBridge()`, `createStartUpPageContainer()`, `rebuildPageContainer()`, `textContainerUpgrade()`, `audioControl(true, AudioInputSource.Glasses)`, `onEvenHubEvent()`, `onDeviceStatusChanged()`, `onLaunchSource()`, `evenHubEventFromJson()`, `validateEvenHubPageContainer()`, `OsEventTypeList`, `EventSourceType` |
| **576×288 Pretext LVGL Layout Engine** | [`src/even/layout.ts`](src/even/layout.ts) | `getTextWidth()`, `measureTextWrap()`, `pxTruncate()`, `getAdvW()` from `@evenrealities/pretext@0.1.4`; builds SDK-validated 4-container LVGL stack (`zOrderIndex 1..4`, `textColor 0..4`, `MenuContainerProperty`) |
| **576×288 Monochrome Green Waveguide Canvas** | [`src/components/G2WaveguideCanvas.tsx`](src/components/G2WaveguideCanvas.tsx) | Exact `576×288` virtual coordinate renderer with 5-step emerald palette (`#04120a`, `#0e4d29`, `#18984f`, `#22d972`, `#5cff9d`), live 3s countdown bar, voice VU bars, and toggleable LVGL Pretext diagnostic bounds |
| **Eyes-Only Privacy Mask** | [`src/even/privacy.ts`](src/even/privacy.ts) | Deterministic masking of dollar/currency figures, rollback/API tokens, wire/OTP codes, hex addresses, and phone numbers (`[REDACTED]`) until single-tap unlock |
| **Voice-to-Action & G2 Mic PCM Engine** | [`src/voice/voiceEngine.ts`](src/voice/voiceEngine.ts) | Real Web Speech API (`SpeechRecognition`/`webkitSpeechRecognition`) + synthetic G2 Glasses PCM `AudioEvent` frames (`AudioSpeakerRole.Self`) + deterministic intent parser (`parseVoiceIntent`) + one-click presets |
| **3-Second Tap-to-Undo State Machine** | [`src/state/telepilotMachine.ts`](src/state/telepilotMachine.ts) | Pure deterministic reducer for R1 Ring (`SCROLL_TOP/BOTTOM`, `CLICK`, `DOUBLE_CLICK`, `LONG_PRESS`), Left/Right Temple taps, contextual menu actions, 3s safety countdown & abort, and Telegram write receipts |
| **Zero-Dep Telegram Bot API Relay** | [`server/telegram-relay.mjs`](server/telegram-relay.mjs) | Pure Node.js ESM proxy with CORS headers: `GET /api/health`, `POST /api/telegram/verify` (`getMe`), `POST /api/telegram/poll` (`getUpdates` + P1/P2/P3 classifier), `POST /api/telegram/send` (`sendMessage`). Zero secrets in client bundle |
| **Dual-Mode Telegram Client** | [`src/telegram/client.ts`](src/telegram/client.ts) | Instant Interactive Demo Mode (5 realistic priority threads, zero keys needed) + Live Telegram Bot Mode with full verifiable request/response JSON Audit Trail |
| **Even Hub Manifest & `.ehpk` Package** | [`app.json`](app.json) & [`release/telepilot-g2.ehpk`](release/telepilot-g2.ehpk) | Packed & stamped via `@evenrealities/evenhub-cli@0.2.0` (`min_app_version: 2.2.10`, `min_sdk_version: 0.0.16`) |

---

## Quick Start (Zero Keys Required)

### 1. Run the App Locally (Instant Interactive Demo Mode)

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. Demo Mode boots immediately with 5 realistic priority Telegram threads (Investor Deal DM, On-Call SRE Rollback Alert, MSA Legal Sign-Off, Firmware PR #418 Review, and Read-Only DeFi Monitor) plus an **Inject Urgent DM** simulator button.

**Controls (Hardware Deck or Keyboard):**
- **Even R1 Ring Scroll** (`↑` / `↓`): Cycle through one-tap smart actions on the active 576×288 card
- **Even R1 Click / Right Temple Tap** (`Enter` / `Space`): Confirm selected action -> arms **3-Second Tap-to-Undo Guard**
- **R1 Double-Tap** (`Esc`): Abort an armed outbound Telegram message mid-countdown (or toggle Eyes-Only Privacy Mask)
- **R1 / Temple Long-Press** (`V`): Open Even G2 Glasses Mic (`audioControl(true, AudioInputSource.Glasses)`) for Voice-to-Action reply
- **Left Temple Tap** (`←` / `→`): Jump to previous/next priority thread
- **Eyes-Only Privacy Toggle** (`P`): Mask/reveal sensitive figures (`$450,000`, `ending 8842`, `rbk_9941x`)

---

## Live Telegram Bot Mode Setup

TelePilot G2 never embeds Telegram Bot tokens in the frontend bundle or `.ehpk`. To send and receive real Telegram messages:

1. Create a bot via [@BotFather](https://t.me/BotFather) and send a message to your bot (or add it to a group).
2. Start the zero-dependency Node.js Telegram Relay:

```bash
TELEGRAM_BOT_TOKEN="123456789:AAH_your_bot_token" npm run relay
# Listening on http://127.0.0.1:8787
```

3. In TelePilot G2, click **Demo Mode · Connect Bot**, verify relay health (`GET /api/health`), click **Verify Bot & Poll Live Telegram**, and reply directly from the G2 HUD — your reply dispatches via real `https://api.telegram.org/bot<token>/sendMessage`!

---

## Even Hub Simulator & `.ehpk` Packaging

Build and pack an official Even Hub `.ehpk` bundle verified with `@evenrealities/evenhub-cli@0.2.0`:

```bash
# Typecheck, production Vite build (base: './'), and stamp .ehpk
npm run pack:ehpk

# Output verified in both:
#   ./dist/telepilot-g2.ehpk
#   ./release/telepilot-g2.ehpk

# Generate QR code to preview inside Even App / Even Hub Simulator:
npx --yes @evenrealities/evenhub-cli@0.2.0 qr --url http://<your-lan-ip>:5173
```

---

## Automated Testing & Verification

```bash
# Run full Vitest suite (27 tests across 7 suites: Pretext 576x288 layout, Privacy redaction,
# Even Hub SDK bridge validation, R1 Ring state machine, Voice intent parser, Telegram client,
# and live HTTP integration tests for server/telegram-relay.mjs)
npx vitest run

# Typecheck + production build
npm run build
```

---

## 3-Minute Winning Demo Script

- **0:00 — Pain Hook:** Show a cluttered phone with 38 unread Telegram chats while walking between meetings. Explain the core problem: one critical investor sign-off or P1 outage alert triggers 60 phone checks a day.
- **0:30 — Architecture:** Open **TelePilot G2** and toggle **Pretext Bounds** on the `576×288` monochrome green G2 waveguide lens. Show how `@evenrealities/pretext@0.1.4` guarantees pixel-exact 27px LVGL wrapping across 4 SDK-validated containers (`createStartUpPageContainer`, `zOrderIndex 1..4`, `textColor 0..4`).
- **0:45 — Live Read & Write Proof:**
  1. Show Card 1 (`P1 DEAL · Elena Vance`) with `$450,000` and `ending 8842` automatically hidden by **Eyes-Only Privacy Mask** (`[REDACTED]`). Press `P` to reveal, `P` to re-lock.
  2. Scroll the **Even R1 Ring** (`↓`) to select an action, tap **Confirm**, and immediately trigger **Double-Tap / Esc** during the **3-Second Tap-to-Undo Safety Guard** — proving accidental taps NEVER leak outbound Telegram messages.
  3. Trigger a **G2 Mic Voice Preset** (`"Tell Elena confirmed, sending the signed memo in 10 minutes"`), watch live `AudioInputSource.Glasses` PCM frames & intent parsing arm the 3s guard, let it hit `0s`, and watch the confirmed Telegram `sendMessage` receipt (`#90002`) append to the thread and advance straight to Card 2 (`P1 INCIDENT · SRE Rollback`).
  4. Click **Inject Urgent DM** to show a real-time P1 push flashing onto the optical waveguide.
- **2:15 — Technical Stack & Impact:** Expand the **Deterministic Protocol Audit Trail** showing every real `@evenrealities/even_hub_sdk` call, Telegram `sendMessage` JSON payload, and our verified `release/telepilot-g2.ehpk` package ready for Even App sideloading and GitHub Pages live preview.
