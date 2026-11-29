# DoraHacks Submission — TelePilot G2

**Hackathon:** Heads Up: Even Realities Hackathon by TVM Ventures & Daos Hub  
**Project Name:** TelePilot G2  
**Tagline:** One-Glance Read & Write Telegram Copilot for Even Realities G2 Smart Glasses  
**Primary Track:** Messaging & News  
**Special Prize Nomination:** Best Telegram Integration ($1,000)  
**Secondary Track:** AI Assistants & Work  
**Live Interactive Companion Demo:** https://losaveroad.github.io/telepilot-g2/  
**1080p Official Simulator Demo Film:** https://github.com/LosAveRoad/telepilot-g2/releases/download/v1.0.0/telepilot-g2-demo-1080p.mp4  
**Public GitHub Repository:** https://github.com/LosAveRoad/telepilot-g2  
**Stamped Even Hub `.ehpk` Package:** https://github.com/LosAveRoad/telepilot-g2/releases/download/v1.0.0/telepilot-g2.ehpk (stamped with `@evenrealities/evenhub-cli@0.2.0`, `min_app_version: 2.2.10`, `min_sdk_version: 0.0.16`)  
**Build Freshness Disclosure:** 100% of code, tests, relay server, and `.ehpk` packaging were built fresh on November 29, 2026 for this hackathon.

---

## 1. The Problem

High-velocity founders, on-call engineers, dealmakers, and community leads live inside Telegram — yet Telegram is structurally hostile to focus. A single unread badge could be noise in a 400-person group or a time-sensitive invoice sign-off / P1 production rollback requiring a 3-second answer. Professionals pull out their phones 60–100 times a day, breaking flow in meetings and transit.

Smart glasses solve passive glanceability, **but notifications without safe Write capability still force you back to your phone.**

---

## 2. Target User

- **Founders & Operators** confirming time-sensitive invoices, scheduling, and deal sign-offs on Telegram while moving between meetings.
- **On-Call SRE & Engineering Leads** approving production rollbacks and PR merges hands-free.
- **Telegram Power Users** who want real personal-account DM triage without pulling out a phone in public.

---

## 3. How TelePilot G2 Works (Read -> Act -> 3s Tap-to-Undo -> Write)

1. **One Priority Card at a Time (30% Usefulness):** TelePilot G2 scores incoming Telegram DMs and priority groups (`P1 -> P2 -> P3`) and renders ONLY the single highest-priority thread on the Even G2 **576×288 4-bit monochrome green optical waveguide**.
2. **Eyes-Only Privacy Mask (10% Safety):** Sensitive currency amounts (`$48,000`, `$125,000`), rollback/API tokens (`rbk_9941x`), account/OTP endings (`acct 8842`), and hex hashes are deterministically masked with calm typographic `••••` dots on the glasses until unlocked.
3. **Sub-3-Second Read & Write via R1 Ring, Temple Tap, or Real G2 16kHz PCM Mic -> Whisper STT (25% Read & Write):**
   - Scroll smart replies natively inside G2's `ListContainer` using **Even R1 Ring** (`up`/`down`), tap (`click`) to arm the reply, or hold (`long_press` / `long_press_release`) to open **Even G2 Glasses Mic** (`audioControl(true, AudioInputSource.Glasses)`), capture real 16kHz signed 16-bit LE PCM frames (3200 bytes / 100ms), encode standard 44-byte RIFF/WAVE audio, transcribe via **Groq / OpenAI / Local Whisper**, and draft a concise G2 reply via **OpenRouter / OpenAI** (with deterministic offline fallback).
4. **3-Second Tap-to-Undo Safety Guard:** Every outbound Telegram write enters a crisp 3-second countdown updated smoothly on the G2 lens via `textContainerUpgrade()` and mirrored in a floating iOS-style pill toast in the companion app. Double-tapping (`double_click`) or saying `"Cancel send"` aborts cleanly with zero message leaked.
5. **Dual Real Telegram Integration (Personal Account MTProto + Bot API):**
   - **Personal Telegram Account (MTProto via GramJS):** Sign in via real Telegram login code (including 2FA SRP password check) or reconnect a saved `StringSession`, fetch live personal DMs & groups (`getDialogs`), and send real Telegram messages **as yourself** (`client.sendMessage`).
   - **Telegram Bot API:** Connect any BotFather token via `getMe`, `getUpdates`, and `sendMessage`.
   - Zero credentials or API keys are ever bundled into the frontend or `.ehpk`.

---

## 4. Technical Execution & Official EvenHub Simulator Verification (20% Technical + 15% 576×288 UX)

- **Live Verified on Official `@evenrealities/evenhub-simulator@0.9.5`:**
  - Passes every simulator v0.9.5 & firmware rule with **0 console errors**: unique contiguous `zOrderIndex (1..4)` across all containers, `<= 63` UTF-8 bytes per `ListContainer` item, `<= 999` UTF-8 bytes per `TextContainer`, zero unknown JSON property fields, active `isEventCapture: 1` list container, and verified hardware automation input (`down` -> `click` -> armed 3s countdown rendered on the 576×288 glasses framebuffer).
- **Genuine `@evenrealities/even_hub_sdk@0.0.16` & `@evenrealities/pretext@0.1.4`:**
  - `src/even/bridge.ts`: Awaits `waitForEvenAppBridge()` cleanly inside Even App WebView / EvenHub Simulator before initializing `createStartUpPageContainer()`, uses flicker-free `textContainerUpgrade()` for 3s countdown ticks, preserves native LVGL list focus on R1 scroll, and buffers live `audioEvent.audioPcm` frames.
  - `src/even/layout.ts`: Measures and wraps every optical text line with `getTextWidth()`, `measureTextWrap()`, and `pxTruncate()`, guaranteeing crisp negative space and zero clipping on 576×288.
- **Authentic Matte Obsidian Companion App:**
  - Clean 3-tab mobile companion (**Inbox**, **Glasses**, **Settings**) inspired by Even Realities' native iOS design language — pure `#09090B` obsidian surface, refined hairline borders, circular monogram avatars, real chat bubbles with double-check delivery timestamps, minimalist Even G2 hardware silhouette, live RMS PCM waveform meter, and iOS grouped controls.
- **Automated Verification:**
  - `npx vitest run`: **28/28 automated tests passing** across 7 test suites (GramJS MTProto + Bot API + Whisper STT + LLM Draft relay server, simulator v0.9.5 schema audit across all 4 HUD modes, Pretext layout, Eyes-Only privacy redaction, Even Hub SDK bridge, R1 state machine, and 16kHz PCM-to-WAV encoding).
  - `npm run build` & `npm run pack:ehpk`: 0 TypeScript / Vite errors, fresh `release/telepilot-g2.ehpk` packed with `@evenrealities/evenhub-cli@0.2.0`.

---

## 5. Five Even Hub SDK (`0.0.16`) & Pretext (`0.1.4`) Feature Requests

Built from hands-on engineering against `@evenrealities/even_hub_sdk@0.0.16`, `@evenrealities/pretext@0.1.4`, and `@evenrealities/evenhub-simulator@0.9.5`:

1. **Haptic / Audio Micro-Feedback API (`bridge.triggerFeedback({ pattern: 'arm' | 'confirm' | 'abort' })`):**  
   A 3-second Tap-to-Undo safety guard becomes truly eyes-free if the Even R1 Ring can emit a subtle haptic confirmation pulse on arm and abort.
2. **Lightweight Native Countdown / Progress Primitive (`ProgressContainerProperty`):**  
   A 1-byte native progress bar (`0..100`) would cut BLE bandwidth dramatically for 3-second undo timers and live G2 microphone amplitude meters compared to repeated text or image updates.
3. **Incremental `listContainerUpgrade` Without Full Page Rebuild:**  
   Updating smart-reply options when switching Telegram threads currently requires `rebuildPageContainer()`. A targeted `listContainerUpgrade({ containerID, itemName, selectedIndex })` would eliminate visual redraw latency during fast R1 Ring triage.
4. **Return Wrapped `lines: string[]` Directly from `@evenrealities/pretext`'s `measureTextWrap()`:**  
   Exposing the firmware-exact wrapped `lines: string[]` alongside `{ lineCount, height, lineWidths }` guarantees 100% parity between companion previews and glasses LVGL text wrapping.
5. **Priority Attention Glance API (`bridge.requestAttentionCard({ title, preview, ttlMs })`):**  
   Allowing user-approved messaging apps to trigger a brief ambient glance card when a `P1` DM or outage alert arrives would unlock true zero-phone-check triage without keeping the WebView foregrounded.
