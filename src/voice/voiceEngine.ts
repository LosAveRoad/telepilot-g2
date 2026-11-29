import type { TelegramThread } from '../types/telepilot';
import { uint8ToBase64 } from './pcmWav';

export type ParsedVoiceIntent =
  | { type: 'cancel_send'; rawTranscript: string }
  | { type: 'next_thread'; rawTranscript: string }
  | { type: 'toggle_privacy'; rawTranscript: string; reveal?: boolean }
  | { type: 'reply_draft'; rawTranscript: string; replyText: string };

export interface TranscribeAudioResult {
  ok: boolean;
  transcript: string;
  engine: string;
  durationMs: number;
  error?: string;
}

export interface DraftReplyResult {
  ok: boolean;
  intent: 'send' | 'cancel' | 'reveal' | 'hide' | 'next';
  replyDraft: string;
  suggestions: string[];
  engine: string;
  error?: string;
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
 * Deterministic Voice-to-Action intent parser for Even G2 hands-free Telegram replies.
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

  let replyText = cleaned
    .replace(/^(?:hey\s+telepilot|telepilot)[,\s]+/i, '')
    .replace(/^(?:reply|respond|send|say|message)\s+(?:to\s+[\w@]+\s+)?(?:that\s+)?/i, '')
    .replace(/^tell\s+(?:him|her|them|[\w@]+)\s+(?:that\s+)?/i, '')
    .trim();

  if (!replyText) {
    replyText = cleaned;
  }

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
 * POSTs encoded 16kHz RIFF/WAVE audio to our relay `/api/voice/transcribe` (Groq Whisper / OpenAI Whisper / Local Whisper).
 */
export async function transcribeWavViaRelay(
  relayUrl: string,
  wavBytes: Uint8Array,
  fetchImpl: typeof fetch = fetch,
): Promise<TranscribeAudioResult> {
  const cleanBase = relayUrl.replace(/\/+$/, '');
  const started = performance.now();
  try {
    const res = await fetchImpl(`${cleanBase}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        wavBase64: uint8ToBase64(wavBytes),
      }),
    });
    const data = (await res.json()) as Partial<TranscribeAudioResult>;
    return {
      ok: Boolean(res.ok && data.ok),
      transcript: String(data.transcript || '').trim(),
      engine: String(data.engine || 'unknown'),
      durationMs: Number(data.durationMs || Math.round(performance.now() - started)),
      error: data.error,
    };
  } catch (err) {
    return {
      ok: false,
      transcript: '',
      engine: 'offline',
      durationMs: Math.round(performance.now() - started),
      error: err instanceof Error ? err.message : 'Unable to reach STT relay',
    };
  }
}

/**
 * Sends a voice transcript to `/api/voice/draft` (OpenRouter / OpenAI LLM with deterministic fallback)
 * to refine a crisp <=60-char G2-ready Telegram reply draft and classify command intent.
 */
export async function refineVoiceDraftViaRelay(
  relayUrl: string,
  params: {
    transcript: string;
    thread?: TelegramThread | null;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<DraftReplyResult> {
  const cleanBase = relayUrl.replace(/\/+$/, '');
  const latestInbound = params.thread
    ? [...params.thread.messages].reverse().find((m) => m.direction === 'inbound')?.text
    : '';

  try {
    const res = await fetchImpl(`${cleanBase}/api/voice/draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: params.transcript,
        senderName: params.thread?.senderName ?? '',
        latestMessage: latestInbound ?? '',
      }),
    });
    const data = (await res.json()) as Partial<DraftReplyResult>;
    if (res.ok && data.ok && data.intent) {
      return {
        ok: true,
        intent: data.intent,
        replyDraft: String(data.replyDraft || '').trim(),
        suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
        engine: String(data.engine || 'deterministic'),
      };
    }
  } catch {
    // Offline fallback below
  }

  const parsed = parseVoiceIntent(params.transcript, params.thread);
  if (parsed.type === 'cancel_send') {
    return { ok: true, intent: 'cancel', replyDraft: '', suggestions: [], engine: 'deterministic' };
  }
  if (parsed.type === 'next_thread') {
    return { ok: true, intent: 'next', replyDraft: '', suggestions: [], engine: 'deterministic' };
  }
  if (parsed.type === 'toggle_privacy') {
    return {
      ok: true,
      intent: parsed.reveal ? 'reveal' : 'hide',
      replyDraft: '',
      suggestions: [],
      engine: 'deterministic',
    };
  }
  return {
    ok: true,
    intent: 'send',
    replyDraft: parsed.replyText,
    suggestions: [parsed.replyText],
    engine: 'deterministic',
  };
}

export interface LiveSpeechCallbacks {
  onInterim: (transcript: string) => void;
  onFinal: (transcript: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}

/**
 * Starts browser Web Speech API capture as secondary real-time companion STT when Whisper relay isn't configured.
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
