# TelePilot G2 — One-Glance Read & Write Telegram Copilot for Even Realities G2

> **Heads Up: Even Realities Hackathon by TVM Ventures & Daos Hub**
> - **Live Companion Demo:** https://losaveroad.github.io/telepilot-g2/
> - **1080p Official Simulator Demo Video:** https://github.com/LosAveRoad/telepilot-g2/releases/download/v1.0.0/telepilot-g2-demo-1080p.mp4
> - **Stamped Even Hub `.ehpk` Package:** https://github.com/LosAveRoad/telepilot-g2/releases/download/v1.0.0/telepilot-g2.ehpk
> - **GitHub Repo:** https://github.com/LosAveRoad/telepilot-g2
> - **Primary Track:** Messaging & News · **Special Prize Eligibility:** Best Telegram Integration ($1,000) · **Secondary Track:** AI Assistants & Work
> - **Freshness Disclosure:** 100% of this repository, source code, tests, relay server, and `.ehpk` package were authored fresh from scratch on **November 29, 2026** specifically for this hackathon.

![TelePilot G2 — Even Realities G2 576x288 Optical HUD and Companion App](docs/telepilot-g2-showcase.png)

**TelePilot G2** eliminates constant phone-checking for Telegram power users (founders, on-call engineers, dealmakers, and ops leads). Instead of drowning in 40 unread group chats, TelePilot G2 ranks your inbox (`P1 -> P2 -> P3`), renders **one glanceable priority thread at a time** on the Even Realities G2 **576×288 4-bit monochrome green optical waveguide**, and lets you **reply hands-free in under 3 seconds** via **Even R1 Ring**, **G2 Temple taps**, or **G2 Glasses 16kHz PCM Mic + Whisper STT** — safeguarded by a **3-Second Tap-to-Undo Guard** and **Eyes-Only Privacy Mask**.

---

## System Architecture

```mermaid
flowchart LR
    TG_MT["Personal Telegram Account\n(MTProto via GramJS)"]
    TG_BOT["Telegram Bot API\n(getMe / getUpdates / sendMessage)"]
    STT["Whisper STT + LLM Draft\n(Groq / OpenAI / OpenRouter / Local)"]
    RELAY["Node.js ESM Relay\nserver/telegram-relay.mjs\n(:8787 · MTProto · Bot API · Whisper)"]
    APP["TelePilot G2 Companion App\n(React + TypeScript + Vite\n3-Tab iOS Companion Shell)"]
    PRETEXT["@evenrealities/pretext 0.1.4\ngetTextWidth · measureTextWrap · pxTruncate\n576×288 LVGL Line Budget"]
    SDK["@evenrealities/even_hub_sdk 0.0.16\nwaitForEvenAppBridge · createStartUpPageContainer\ntextContainerUpgrade · rebuildPageContainer\naudioControl · onEvenHubEvent"]
    G2["Even Realities G2 + R1 Ring\n(Verified on evenhub-simulator@0.9.5\n576×288 LVGL · 16kHz PCM Mic · Touch)"]

    TG_MT <-->|MTProto StringSession| RELAY
    TG_BOT <-->|HTTPS JSON| RELAY
    STT <-->|WAV Audio / JSON| RELAY
    RELAY <-->|CORS HTTP JSON| APP
    APP --> PRETEXT
    PRETEXT --> SDK
    SDK <-->|flutter_inappwebview| G2
```

---

## Sponsor SDK & Protocol Code Pointers

Every official Even Realities SDK requirement, Telegram transport, and audio pipeline is implemented cleanly with zero mocked core SDK calls:

| Capability | Exact File Pointer | Key APIs Used |
| --- | --- | --- |
| **Even Hub SDK Bridge & Event Pipeline** | [`src/even/bridge.ts`](src/even/bridge.ts) | `waitForEvenAppBridge()`, `createStartUpPageContainer()`, `rebuildPageContainer()`, `textContainerUpgrade()`, `audioControl(true, AudioInputSource.Glasses)`, `onEvenHubEvent()`, `onDeviceStatusChanged()`, `onLaunchSource()`, `validateEvenHubPageContainer()`, `OsEventTypeList`, `EventSourceType` |
| **576×288 Pretext & Simulator v0.9.5 Layout** | [`src/even/layout.ts`](src/even/layout.ts) | `getTextWidth()`, `measureTextWrap()`, `pxTruncate()`, `utf8ByteLength()`; strictly enforces unique `zOrderIndex (1..4)`, `<= 63` byte list items, `<= 999` byte text containers, zero unknown JSON keys, and active `isEventCapture: 1` `ListContainerProperty` + `MenuContainerProperty` |
| **Eyes-Only Privacy Redaction** | [`src/even/privacy.ts`](src/even/privacy.ts) | Deterministic typographic redaction of currency figures (`$48,000`, `$125,000`), rollback/API tokens (`rbk_9941x`), account/OTP endings (`acct 8842`), hex hashes, and phone numbers to `••••` on G2 optics until unlocked |
| **16kHz PCM-to-WAV & Whisper Voice Pipeline** | [`src/voice/pcmWav.ts`](src/voice/pcmWav.ts) & [`src/voice/voiceEngine.ts`](src/voice/voiceEngine.ts) | Captures real 16kHz signed 16-bit LE PCM frames from G2 `audioEvent.audioPcm` (3200B / 100ms) or live browser `AudioContext`, encodes standard 44-byte RIFF/WAVE audio, POSTs to `/api/voice/transcribe` (Groq Whisper / OpenAI Whisper / local Whisper) and `/api/voice/draft` (OpenRouter / OpenAI / deterministic parser) |
| **3-Second Tap-to-Undo State Machine** | [`src/state/telepilotMachine.ts`](src/state/telepilotMachine.ts) | Deterministic reducer for R1 Ring (`SCROLL_TOP/BOTTOM`, `CLICK`, `DOUBLE_CLICK`, `LONG_PRESS`, `LONG_PRESS_RELEASE`), Left/Right Temple gestures, contextual menu actions, 3s safety countdown & abort, and Telegram write receipts |
| **Personal Telegram MTProto + Bot + AI Relay** | [`server/telegram-relay.mjs`](server/telegram-relay.mjs) | Real **GramJS MTProto** (`/api/mtproto/send-code`, `/api/mtproto/sign-in` incl. 2FA SRP, `/api/mtproto/connect`, `/api/mtproto/dialogs`, `/api/mtproto/send`), **Bot API** (`/api/telegram/verify`, `/api/telegram/poll`, `/api/telegram/send`), **Whisper STT** (`/api/voice/transcribe`), and **LLM Drafting** (`/api/voice/draft`). Zero secrets in client bundle |
| **Authentic Even Realities Companion UI** | [`src/App.tsx`](src/App.tsx), [`src/components/InboxTab.tsx`](src/components/InboxTab.tsx), [`src/components/GlassesTab.tsx`](src/components/GlassesTab.tsx), [`src/components/SettingsTab.tsx`](src/components/SettingsTab.tsx), [`src/components/UndoToast.tsx`](src/components/UndoToast.tsx) | Minimalist matte obsidian 3-tab mobile companion (**Inbox**, **Glasses**, **Settings**) with edge-to-edge Even App WebView adaptation, real chat detail composer, live RMS PCM waveform meter, floating 3s Tap-to-Undo pill toast, and iOS grouped hardware controls |
| **Even Hub Manifest & `.ehpk` Package** | [`app.json`](app.json) & [`release/telepilot-g2.ehpk`](release/telepilot-g2.ehpk) | Packed & stamped via `@evenrealities/evenhub-cli@0.2.0` (`min_app_version: 2.2.10`, `min_sdk_version: 0.0.16`) |

---

## Quick Start

### 1. Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. The companion app launches cleanly with optional sample inbox threads so judges can immediately explore **Inbox**, **Glasses**, and **Settings** with zero keys required.

### 2. Start the Real Telegram MTProto + Bot + Whisper Relay

```bash
# Optional environment variables (all keys stay server-side, never bundled in client)
export GROQ_API_KEY="gsk_..."          # Optional: Groq whisper-large-v3-turbo STT
export OPENAI_API_KEY="sk-..."         # Optional: OpenAI whisper-1 STT + gpt-4o-mini drafting
export OPENROUTER_API_KEY="sk-or-..."  # Optional: OpenRouter LLM reply drafting
export TELEGRAM_BOT_TOKEN=""           # Optional: BotFather token

npm run relay
# Listening on http://127.0.0.1:8787
```

Then open the **Settings** tab in TelePilot:
- **Personal Telegram Account (MTProto):** Enter your `API ID`, `API Hash` (from `my.telegram.org`), and phone number -> `Send Login Code` -> enter your Telegram login code (and 2FA cloud password if enabled) -> your real Telegram DMs & priority groups sync immediately, and replies send directly **as you** via MTProto!
- **Telegram Bot API:** Switch the segmented toggle to `Bot API`, enter a BotFather token, click `Connect & Sync`, and poll/reply live.

---

## Official Even Hub Simulator (`v0.9.5`) & `.ehpk` Packaging

Verified live against `@evenrealities/evenhub-simulator@0.9.5` with **0 console errors**:

```bash
# Typecheck, production Vite build, and stamp .ehpk
npm run pack:ehpk

# Preview inside official Even Hub Simulator
npx vite preview --host 127.0.0.1 --port 5179
npx evenhub-simulator http://127.0.0.1:5179 --automation-port 9898 --glow
```

**Hardware & Keyboard Controls:**
- **Even R1 Ring Up / Down** (`↑` / `↓`): Scroll smart replies natively in G2's `ListContainer`
- **Even R1 Click / Right Temple Tap** (`Enter`): Arm selected reply with the **3-Second Tap-to-Undo Guard**
- **Double-Tap** (`Esc`): Cancel armed send mid-countdown (or toggle Eyes-Only Privacy Mask when idle)
- **Long-Press & Release** (`V`): Open G2 Glasses 16kHz PCM Mic (`audioControl(true, AudioInputSource.Glasses)`), capture PCM audio, and transcribe via Whisper on release
- **Left Temple Tap** (`←` / `→`): Switch priority threads
- **Privacy Toggle** (`P`): Toggle Eyes-Only redaction

---

## Automated Tests

```bash
# Run full Vitest suite (28 tests across 7 suites: MTProto/Bot/Whisper/LLM relay endpoints,
# official simulator v0.9.5 schema audit across all 4 HUD modes, Pretext wrapping,
# Eyes-Only privacy redaction, Even Hub SDK bridge, R1 state machine, and PCM-to-WAV encoding)
npx vitest run

# Typecheck + production build
npm run build
```

---

## 3-Minute Demo Flow

- **0:00 — Pain Hook:** Show a cluttered phone with dozens of unread Telegram chats while walking between meetings. Passive notifications on smart glasses still force you to reach for your phone whenever an urgent DM needs a reply.
- **0:30 — Architecture:** Show TelePilot running live inside the official **EvenHub Simulator (`v0.9.5`)** — crisp `576×288` monochrome green G2 LVGL optics side-by-side with the minimalist obsidian Even Realities companion WebView.
- **0:45 — Live Proof:**
  1. Show **Eyes-Only Privacy Mask** hiding `$48,000` and `acct 8842` behind calm typographic `••••` dots on the borderless G2 optical lens; double-tap to reveal.
  2. Scroll with **Even R1 Ring (`down`)** and press **`click`** — watch the G2 optical display transition smoothly into `Sending to Elena Vance in 3s` via `textContainerUpgrade` while the floating Tap-to-Undo toast counts down in the companion app. Trigger **`double_click`** to prove zero accidental sends.
  3. Trigger a real reply (quick action or **G2 16kHz PCM Mic -> Whisper STT**) and let the 3-second guard finish — watch the real outbound Telegram bubble appear with double-check delivery confirmation.
- **2:15 — Stack & Impact:** Show **Settings** with Personal Telegram MTProto (GramJS) + Bot API + Groq/OpenAI Whisper STT + verified `release/telepilot-g2.ehpk` ready for Even App sideloading.
