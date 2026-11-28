import type { TelegramThread } from '../types/telepilot';

export type ParsedVoiceIntent =
  | { type: 'cancel_send'; rawTranscript: string }
  | { type: 'next_thread'; rawTranscript: string }
  | { type: 'toggle_privacy'; rawTranscript: string; reveal?: boolean }
  | { type: 'reply_draft'; rawTranscript: string; replyText: string };

export interface VoicePreset {
  id: string;
  label: string;
  transcript: string;
  durationMs: number;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  }
}

export function isWebSpeechSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * Deterministic Voice-to-Action intent parser optimized for Even G2 hands-free Telegram replies.
 */
export function parseVoiceIntent(
  transcript: string,
  activeThread?: TelegramThread | null,
): ParsedVoiceIntent {
  const cleaned = transcript.trim();
  const lower = cleaned.toLowerCase();

  if (
    /^(?:cancel|abort|stop|undo|don'?t send|never\s?mind)\b/.test(lower) ||
    /\b(?:cancel send|abort send|undo send)\b/.test(lower)
  ) {
    return { type: 'cancel_send', rawTranscript: cleaned };
  }

  if (/^(?:next|skip|snooze|next thread|next message|pass)\b/.test(lower)) {
    return { type: 'next_thread', rawTranscript: cleaned };
  }

  if (/^(?:unlock|reveal|show numbers|show amounts|unmask)\b/.test(lower)) {
    return { type: 'toggle_privacy', rawTranscript: cleaned, reveal: true };
  }

  if (/^(?:lock|mask|hide|privacy|eyes only)\b/.test(lower)) {
    return { type: 'toggle_privacy', rawTranscript: cleaned, reveal: false };
  }

  // Quick approval shortcuts map cleanly to the active thread's primary quick reply if present
  if (
    /^(?:approve|approved|confirm|confirmed|looks good|lgtm|ship it|sign off)\.?$/.test(
      lower,
    ) &&
    activeThread
  ) {
    const firstQuick = activeThread.actions.find(
      (a) => a.kind === 'quick_reply' || a.kind === 'ack_readonly',
    );
    if (firstQuick) {
      return {
        type: 'reply_draft',
        rawTranscript: cleaned,
        replyText: firstQuick.replyText,
      };
    }
  }

  // Strip natural spoken lead-in phrases ("Tell Elena ...", "Reply ...", "Say ...")
  let replyText = cleaned
    .replace(/^(?:hey\s+telepilot|telepilot)[,\s]+/i, '')
    .replace(/^(?:reply|respond|send|say|message)\s+(?:to\s+[\w@]+\s+)?(?:that\s+)?/i, '')
    .replace(/^tell\s+(?:him|her|them|[\w@]+)\s+(?:that\s+)?/i, '')
    .trim();

  if (!replyText) {
    replyText = cleaned;
  }

  // Capitalize first letter for crisp Telegram readability
  if (replyText.length > 0) {
    replyText = replyText.charAt(0).toUpperCase() + replyText.slice(1);
  }

  return {
    type: 'reply_draft',
    rawTranscript: cleaned,
    replyText,
  };
}

/**
 * Generates synthetic 16kHz PCM frame bytes for G2 Mic simulation via EvenHub SDK AudioEvent.
 */
export function createSimulatedPcmFrame(seed = 1, byteLength = 320): number[] {
  const bytes = new Array<number>(byteLength);
  for (let i = 0; i < byteLength; i += 1) {
    const wave = Math.sin((i + seed * 17) * 0.24) * 90 + 128;
    bytes[i] = Math.max(0, Math.min(255, Math.round(wave)));
  }
  return bytes;
}

export function getContextualVoicePresets(thread: TelegramThread | null): VoicePreset[] {
  if (!thread) {
    return [
      {
        id: 'preset-default-ok',
        label: 'Quick Ack',
        transcript: 'Reply got it, following up shortly.',
        durationMs: 900,
      },
      {
        id: 'preset-next',
        label: 'Next Thread',
        transcript: 'Next priority message',
        durationMs: 650,
      },
    ];
  }

  switch (thread.category) {
    case 'DEAL':
      return [
        {
          id: 'deal-confirm',
          label: 'Confirm Tranche',
          transcript: 'Tell Elena confirmed, sending the signed memo in 10 minutes.',
          durationMs: 1100,
        },
        {
          id: 'deal-reschedule',
          label: 'Push 30 Min',
          transcript: 'Reply need 30 minutes, let us sync at 15:30 UTC.',
          durationMs: 950,
        },
        {
          id: 'deal-reveal',
          label: 'Reveal Masked $',
          transcript: 'Reveal amounts',
          durationMs: 600,
        },
        {
          id: 'deal-cancel',
          label: 'Voice Cancel',
          transcript: 'Cancel send',
          durationMs: 550,
        },
      ];
    case 'INCIDENT':
      return [
        {
          id: 'inc-rollback',
          label: 'Approve Rollback',
          transcript: 'Reply approved, execute rollback to v2.14.2 and ping me once p99 recovers.',
          durationMs: 1150,
        },
        {
          id: 'inc-hold',
          label: 'Hold 5 Min',
          transcript: 'Reply hold rollback for 5 minutes while I inspect eu-west-2 traces.',
          durationMs: 1000,
        },
        {
          id: 'inc-next',
          label: 'Skip to Next',
          transcript: 'Next message',
          durationMs: 600,
        },
        {
          id: 'inc-cancel',
          label: 'Voice Abort',
          transcript: 'Abort send',
          durationMs: 550,
        },
      ];
    case 'CONTRACT':
      return [
        {
          id: 'con-sign',
          label: 'Approve DocuSign',
          transcript: 'Tell Marcus approved on the 2x cap, send the DocuSign envelope now.',
          durationMs: 1050,
        },
        {
          id: 'con-review',
          label: 'Review Later',
          transcript: 'Reply reviewing section 9 after my walk, will sign by 18:00.',
          durationMs: 950,
        },
        {
          id: 'con-reveal',
          label: 'Unmask ARR',
          transcript: 'Unlock privacy',
          durationMs: 600,
        },
        {
          id: 'con-cancel',
          label: 'Voice Cancel',
          transcript: 'Cancel send',
          durationMs: 550,
        },
      ];
    case 'REVIEW':
      return [
        {
          id: 'rev-merge',
          label: 'LGTM Merge',
          transcript: 'Tell Priya looks great, merge PR 418 for the release cut.',
          durationMs: 1000,
        },
        {
          id: 'rev-hold',
          label: 'Hold Cut',
          transcript: 'Reply hold merge until after the 17:00 simulator smoke test.',
          durationMs: 950,
        },
        {
          id: 'rev-next',
          label: 'Next Card',
          transcript: 'Snooze',
          durationMs: 600,
        },
        {
          id: 'rev-cancel',
          label: 'Abort',
          transcript: 'Cancel send',
          durationMs: 550,
        },
      ];
    default:
      return [
        {
          id: 'mon-ack',
          label: 'Acknowledge Alert',
          transcript: 'Reply acknowledged read-only telemetry update, keep monitoring.',
          durationMs: 1000,
        },
        {
          id: 'mon-next',
          label: 'Next Thread',
          transcript: 'Next priority message',
          durationMs: 600,
        },
        {
          id: 'mon-reveal',
          label: 'Reveal Metrics',
          transcript: 'Reveal amounts',
          durationMs: 600,
        },
        {
          id: 'mon-cancel',
          label: 'Cancel',
          transcript: 'Cancel send',
          durationMs: 550,
        },
      ];
  }
}

export interface LiveSpeechCallbacks {
  onInterim: (transcript: string) => void;
  onFinal: (transcript: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}

/**
 * Starts browser Web Speech API capture if available. Returns a stop() handle.
 */
export function startBrowserSpeechCapture(
  callbacks: LiveSpeechCallbacks,
): (() => void) | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Ctor) return null;

  const recognition = new Ctor();
  recognition.lang = 'en-US';
  recognition.continuous = false;
  recognition.interimResults = true;

  let finalized = false;

  recognition.onresult = (event) => {
    let interim = '';
    let finalText = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      const text = result[0]?.transcript ?? '';
      if (result.isFinal) {
        finalText += text;
      } else {
        interim += text;
      }
    }
    if (interim) callbacks.onInterim(interim.trim());
    if (finalText) {
      finalized = true;
      callbacks.onFinal(finalText.trim());
    }
  };

  recognition.onerror = (event) => {
    callbacks.onError(event.error || 'microphone_unavailable');
  };

  recognition.onend = () => {
    if (!finalized) {
      callbacks.onEnd();
    }
  };

  recognition.start();

  return () => {
    try {
      recognition.stop();
    } catch {
      // Ignore already stopped recognizer
    }
  };
}
