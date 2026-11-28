import { EventSourceType, OsEventTypeList } from '@evenrealities/even_hub_sdk';
import { G2_MENU_ITEM_IDS } from '../even/layout';
import type {
  ArmedSendState,
  HudMode,
  SentConfirmState,
  TelegramThread,
  VoiceSessionState,
} from '../types/telepilot';

export const SAFETY_GUARD_SECONDS = 3;

export interface TelePilotState {
  threads: TelegramThread[];
  activeThreadId: string | null;
  selectedActionIndex: number;
  mode: HudMode;
  privacyMasked: boolean;
  brightness: 0 | 1 | 2 | 3 | 4;
  connectionMode: 'demo' | 'live';
  armedSend: ArmedSendState | null;
  sentConfirm: SentConfirmState | null;
  voice: VoiceSessionState;
  statusBanner: string | null;
  lastAbortedDraft: string | null;
  lastGestureLabel: string;
}

export type TelePilotAction =
  | { type: 'SELECT_THREAD'; threadId: string }
  | { type: 'NEXT_THREAD' }
  | { type: 'PREV_THREAD' }
  | { type: 'SCROLL_ACTION'; delta: 1 | -1 }
  | { type: 'SET_ACTION_INDEX'; index: number }
  | {
      type: 'ARM_REPLY';
      replyText: string;
      via: 'g2_ring' | 'g2_voice' | 'g2_temple';
    }
  | { type: 'TICK_ARMED_SEND' }
  | { type: 'ABORT_ARMED_SEND'; reason?: string }
  | {
      type: 'COMPLETE_SEND';
      threadId: string;
      replyText: string;
      telegramMessageId: number;
      via: 'g2_ring' | 'g2_voice' | 'g2_temple';
      mode: 'demo' | 'live';
    }
  | { type: 'DISMISS_SENT_CONFIRM'; advanceQueue?: boolean }
  | { type: 'TOGGLE_PRIVACY'; masked?: boolean }
  | { type: 'SET_BRIGHTNESS'; brightness: 0 | 1 | 2 | 3 | 4 }
  | { type: 'SET_CONNECTION_MODE'; mode: 'demo' | 'live' }
  | { type: 'START_VOICE'; source: VoiceSessionState['source'] }
  | { type: 'VOICE_INTERIM'; transcript: string }
  | { type: 'VOICE_PCM_TICK'; speakerRole?: VoiceSessionState['speakerRole'] }
  | { type: 'VOICE_STOP'; errorMessage?: string }
  | { type: 'INJECT_THREAD'; thread: TelegramThread }
  | { type: 'MERGE_LIVE_THREADS'; threads: TelegramThread[] }
  | { type: 'RESET_DEMO'; threads: TelegramThread[] }
  | {
      type: 'HARDWARE_GESTURE';
      eventType: OsEventTypeList;
      eventSource: EventSourceType;
      listIndex?: number;
      menuItemId?: number;
    };

export function createInitialVoiceState(): VoiceSessionState {
  return {
    active: false,
    source: 'glasses_mic',
    status: 'idle',
    interimTranscript: '',
    finalTranscript: '',
    pcmFramesReceived: 0,
    speakerRole: 'self',
  };
}

export function createInitialState(threads: TelegramThread[]): TelePilotState {
  return {
    threads,
    activeThreadId: threads[0]?.id ?? null,
    selectedActionIndex: 0,
    mode: 'triage',
    privacyMasked: true,
    brightness: 4,
    connectionMode: 'demo',
    armedSend: null,
    sentConfirm: null,
    voice: createInitialVoiceState(),
    statusBanner: null,
    lastAbortedDraft: null,
    lastGestureLabel: 'G2 Waveguide Ready',
  };
}

export function getActiveThread(state: TelePilotState): TelegramThread | null {
  if (!state.threads.length) return null;
  const found = state.threads.find((t) => t.id === state.activeThreadId);
  return found ?? state.threads[0];
}

export function getActiveThreadIndex(state: TelePilotState): number {
  const active = getActiveThread(state);
  if (!active) return 0;
  return Math.max(0, state.threads.findIndex((t) => t.id === active.id));
}

function pickNextPendingThreadId(
  threads: TelegramThread[],
  currentId: string | null,
): string | null {
  if (!threads.length) return null;
  const currentIdx = Math.max(0, threads.findIndex((t) => t.id === currentId));
  for (let offset = 1; offset <= threads.length; offset += 1) {
    const candidate = threads[(currentIdx + offset) % threads.length];
    if (candidate.status === 'pending') return candidate.id;
  }
  return threads[(currentIdx + 1) % threads.length].id;
}

function getCurrentActionCount(state: TelePilotState): number {
  if (state.mode === 'armed_send' || state.mode === 'voice_capture' || state.mode === 'sent_confirm') {
    return 2;
  }
  return Math.max(1, getActiveThread(state)?.actions.length ?? 1);
}

function confirmSelectedAction(
  state: TelePilotState,
  via: 'g2_ring' | 'g2_voice' | 'g2_temple',
): TelePilotState {
  if (state.mode === 'armed_send' && state.armedSend) {
    if (state.selectedActionIndex === 0) {
      return telepilotReducer(state, {
        type: 'ABORT_ARMED_SEND',
        reason: 'Aborted from G2 safety guard',
      });
    }
    return {
      ...state,
      armedSend: { ...state.armedSend, secondsRemaining: 0 },
      lastGestureLabel: 'Dispatching immediately',
    };
  }

  if (state.mode === 'voice_capture') {
    const draft = (state.voice.finalTranscript || state.voice.interimTranscript).trim();
    if (state.selectedActionIndex === 1 || !draft) {
      return {
        ...state,
        mode: 'triage',
        selectedActionIndex: 0,
        voice: createInitialVoiceState(),
        statusBanner: 'Voice capture cancelled',
        lastGestureLabel: 'Voice cancelled',
      };
    }
    return telepilotReducer(
      { ...state, mode: 'triage', voice: createInitialVoiceState() },
      { type: 'ARM_REPLY', replyText: draft, via: 'g2_voice' },
    );
  }

  if (state.mode === 'sent_confirm') {
    return telepilotReducer(state, {
      type: 'DISMISS_SENT_CONFIRM',
      advanceQueue: state.selectedActionIndex === 0,
    });
  }

  const active = getActiveThread(state);
  if (!active) return state;

  const action = active.actions[state.selectedActionIndex] ?? active.actions[0];
  if (!action) return state;

  if (action.kind === 'voice_reply') {
    return {
      ...state,
      mode: 'voice_capture',
      selectedActionIndex: 0,
      voice: {
        active: true,
        source: 'glasses_mic',
        status: 'listening',
        interimTranscript: '',
        finalTranscript: '',
        pcmFramesReceived: 1,
        speakerRole: 'self',
      },
      statusBanner: 'G2 MIC OPEN — Speak reply or tap a preset',
      lastGestureLabel: 'Voice Reply Activated',
    };
  }

  if (action.kind === 'snooze') {
    const updatedThreads = state.threads.map((t) =>
      t.id === active.id ? { ...t, status: 'snoozed' as const } : t,
    );
    const nextId = pickNextPendingThreadId(updatedThreads, active.id);
    return {
      ...state,
      threads: updatedThreads,
      activeThreadId: nextId,
      selectedActionIndex: 0,
      statusBanner: `Snoozed ${active.senderHandle} -> next priority`,
      lastGestureLabel: 'Snoozed Thread',
    };
  }

  return telepilotReducer(state, {
    type: 'ARM_REPLY',
    replyText: action.replyText,
    via,
  });
}

export function telepilotReducer(
  state: TelePilotState,
  action: TelePilotAction,
): TelePilotState {
  switch (action.type) {
    case 'SELECT_THREAD':
      return {
        ...state,
        activeThreadId: action.threadId,
        selectedActionIndex: 0,
        mode: state.mode === 'armed_send' ? 'triage' : state.mode === 'sent_confirm' ? 'triage' : state.mode,
        armedSend: null,
        sentConfirm: null,
        statusBanner: null,
      };

    case 'NEXT_THREAD': {
      if (!state.threads.length) return state;
      const idx = getActiveThreadIndex(state);
      const next = state.threads[(idx + 1) % state.threads.length];
      return {
        ...state,
        activeThreadId: next.id,
        selectedActionIndex: 0,
        mode: 'triage',
        armedSend: null,
        sentConfirm: null,
        statusBanner: null,
        lastGestureLabel: `Card ${((idx + 1) % state.threads.length) + 1}/${state.threads.length}`,
      };
    }

    case 'PREV_THREAD': {
      if (!state.threads.length) return state;
      const idx = getActiveThreadIndex(state);
      const prevIdx = (idx - 1 + state.threads.length) % state.threads.length;
      const prev = state.threads[prevIdx];
      return {
        ...state,
        activeThreadId: prev.id,
        selectedActionIndex: 0,
        mode: 'triage',
        armedSend: null,
        sentConfirm: null,
        statusBanner: null,
        lastGestureLabel: `Card ${prevIdx + 1}/${state.threads.length}`,
      };
    }

    case 'SCROLL_ACTION': {
      const total = getCurrentActionCount(state);
      const nextIdx = (state.selectedActionIndex + action.delta + total) % total;
      return {
        ...state,
        selectedActionIndex: nextIdx,
        lastGestureLabel: `R1 Scroll -> Option ${nextIdx + 1}/${total}`,
      };
    }

    case 'SET_ACTION_INDEX': {
      const total = getCurrentActionCount(state);
      const clamped = Math.max(0, Math.min(total - 1, action.index));
      return { ...state, selectedActionIndex: clamped };
    }

    case 'ARM_REPLY': {
      const active = getActiveThread(state);
      if (!active || !action.replyText.trim()) return state;
      const lastInbound = [...active.messages]
        .reverse()
        .find((m) => m.direction === 'inbound');
      return {
        ...state,
        mode: 'armed_send',
        selectedActionIndex: 0,
        voice: createInitialVoiceState(),
        armedSend: {
          threadId: active.id,
          chatId: active.chatId,
          recipientLabel: active.senderHandle,
          replyText: action.replyText.trim(),
          via: action.via,
          secondsRemaining: SAFETY_GUARD_SECONDS,
          totalSeconds: SAFETY_GUARD_SECONDS,
          replyToMessageId: lastInbound?.telegramMessageId,
        },
        sentConfirm: null,
        statusBanner: `3s Safety Guard armed for ${active.senderHandle}`,
        lastGestureLabel: 'Armed 3s Tap-to-Undo Guard',
      };
    }

    case 'TICK_ARMED_SEND': {
      if (state.mode !== 'armed_send' || !state.armedSend) return state;
      const nextSeconds = Math.max(0, state.armedSend.secondsRemaining - 1);
      return {
        ...state,
        armedSend: {
          ...state.armedSend,
          secondsRemaining: nextSeconds,
        },
      };
    }

    case 'ABORT_ARMED_SEND': {
      if (!state.armedSend) return state;
      return {
        ...state,
        mode: 'triage',
        selectedActionIndex: 0,
        lastAbortedDraft: state.armedSend.replyText,
        armedSend: null,
        statusBanner: action.reason || 'Send aborted by 3s Guard — draft preserved',
        lastGestureLabel: 'Aborted Send (2x Tap / Esc)',
      };
    }

    case 'COMPLETE_SEND': {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const targetThread = state.threads.find((t) => t.id === action.threadId);
      const recipientLabel = targetThread?.senderHandle ?? 'Telegram';

      const updatedThreads = state.threads.map((t) => {
        if (t.id !== action.threadId) return t;
        return {
          ...t,
          status: 'replied' as const,
          unreadCount: 0,
          messages: [
            ...t.messages,
            {
              id: `out-${Date.now()}-${action.telegramMessageId}`,
              telegramMessageId: action.telegramMessageId,
              sender: 'You (Even G2)',
              direction: 'outbound' as const,
              text: action.replyText,
              timestamp: `${hh}:${mm}`,
              via: action.via,
            },
          ],
        };
      });

      return {
        ...state,
        threads: updatedThreads,
        mode: 'sent_confirm',
        selectedActionIndex: 0,
        armedSend: null,
        sentConfirm: {
          threadId: action.threadId,
          recipientLabel,
          replyText: action.replyText,
          telegramMessageId: action.telegramMessageId,
          mode: action.mode,
        },
        statusBanner: `Sent to ${recipientLabel} (msg #${action.telegramMessageId})`,
        lastGestureLabel: 'Telegram Write Confirmed',
      };
    }

    case 'DISMISS_SENT_CONFIRM': {
      const nextId =
        action.advanceQueue !== false
          ? pickNextPendingThreadId(state.threads, state.activeThreadId)
          : state.activeThreadId;
      return {
        ...state,
        activeThreadId: nextId,
        mode: 'triage',
        selectedActionIndex: 0,
        sentConfirm: null,
        statusBanner: null,
      };
    }

    case 'TOGGLE_PRIVACY': {
      const nextMasked =
        action.masked !== undefined ? action.masked : !state.privacyMasked;
      return {
        ...state,
        privacyMasked: nextMasked,
        statusBanner: nextMasked
          ? 'Eyes-Only Privacy Mask ON — sensitive figures redacted'
          : 'Eyes-Only Privacy Mask UNLOCKED — full details visible',
        lastGestureLabel: nextMasked ? 'Eyes-Only Locked' : 'Eyes-Only Unlocked',
      };
    }

    case 'SET_BRIGHTNESS':
      return {
        ...state,
        brightness: action.brightness,
        statusBanner: `Waveguide textColor set to level ${action.brightness}/4`,
      };

    case 'SET_CONNECTION_MODE':
      return {
        ...state,
        connectionMode: action.mode,
        statusBanner:
          action.mode === 'live'
            ? 'Switched to Live Telegram Bot Relay Mode'
            : 'Switched to Instant Interactive Demo Mode',
      };

    case 'START_VOICE':
      return {
        ...state,
        mode: 'voice_capture',
        selectedActionIndex: 0,
        armedSend: null,
        voice: {
          active: true,
          source: action.source,
          status: 'listening',
          interimTranscript: '',
          finalTranscript: '',
          pcmFramesReceived: 1,
          speakerRole: 'self',
        },
        statusBanner: 'G2 Glasses MIC streaming — speak reply',
        lastGestureLabel: 'Voice Capture Started',
      };

    case 'VOICE_INTERIM':
      return {
        ...state,
        voice: {
          ...state.voice,
          status: 'transcribing',
          interimTranscript: action.transcript,
        },
      };

    case 'VOICE_PCM_TICK':
      return {
        ...state,
        voice: {
          ...state.voice,
          pcmFramesReceived: state.voice.pcmFramesReceived + 1,
          speakerRole: action.speakerRole ?? state.voice.speakerRole,
        },
      };

    case 'VOICE_STOP':
      return {
        ...state,
        mode: state.mode === 'voice_capture' ? 'triage' : state.mode,
        voice: {
          ...createInitialVoiceState(),
          status: action.errorMessage ? 'error' : 'idle',
          errorMessage: action.errorMessage,
        },
        statusBanner: action.errorMessage
          ? `Mic note: ${action.errorMessage} — use G2 Voice Presets below`
          : state.statusBanner,
      };

    case 'INJECT_THREAD':
      return {
        ...state,
        threads: [action.thread, ...state.threads],
        activeThreadId: action.thread.id,
        selectedActionIndex: 0,
        mode: 'triage',
        armedSend: null,
        sentConfirm: null,
        statusBanner: `NEW P1 TELEGRAM DM from ${action.thread.senderHandle}`,
        lastGestureLabel: 'Incoming Priority Push',
      };

    case 'MERGE_LIVE_THREADS': {
      if (!action.threads.length) {
        return {
          ...state,
          statusBanner: 'Polled Telegram Bot API — no new unread messages yet',
        };
      }
      const existingById = new Map(state.threads.map((t) => [t.id, t]));
      const merged: TelegramThread[] = [...action.threads];
      for (const existing of existingById.values()) {
        if (!action.threads.some((t) => t.id === existing.id)) {
          merged.push(existing);
        }
      }
      return {
        ...state,
        threads: merged,
        activeThreadId: action.threads[0].id,
        selectedActionIndex: 0,
        mode: 'triage',
        statusBanner: `Synced ${action.threads.length} live Telegram thread${action.threads.length > 1 ? 's' : ''}`,
      };
    }

    case 'RESET_DEMO':
      return createInitialState(action.threads);

    case 'HARDWARE_GESTURE': {
      if (action.menuItemId !== undefined) {
        if (action.menuItemId === G2_MENU_ITEM_IDS.TOGGLE_PRIVACY) {
          return telepilotReducer(state, { type: 'TOGGLE_PRIVACY' });
        }
        if (action.menuItemId === G2_MENU_ITEM_IDS.START_VOICE) {
          return telepilotReducer(state, { type: 'START_VOICE', source: 'glasses_mic' });
        }
        if (action.menuItemId === G2_MENU_ITEM_IDS.NEXT_THREAD) {
          return telepilotReducer(state, { type: 'NEXT_THREAD' });
        }
        return {
          ...state,
          statusBanner: 'Syncing Telegram via Even G2 contextual menu...',
        };
      }

      const via: 'g2_ring' | 'g2_temple' =
        action.eventSource === EventSourceType.TOUCH_EVENT_FROM_RING
          ? 'g2_ring'
          : 'g2_temple';

      switch (action.eventType) {
        case OsEventTypeList.SCROLL_TOP_EVENT:
          return telepilotReducer(state, { type: 'SCROLL_ACTION', delta: -1 });

        case OsEventTypeList.SCROLL_BOTTOM_EVENT:
          return telepilotReducer(state, { type: 'SCROLL_ACTION', delta: 1 });

        case OsEventTypeList.CLICK_EVENT: {
          // Left Temple single tap jumps smoothly to the next priority thread;
          // R1 Ring click or Right Temple tap confirms the selected action.
          if (
            action.eventSource === EventSourceType.TOUCH_EVENT_FROM_GLASSES_L &&
            state.mode === 'triage'
          ) {
            return telepilotReducer(state, { type: 'NEXT_THREAD' });
          }
          const withIndex =
            action.listIndex !== undefined
              ? { ...state, selectedActionIndex: action.listIndex }
              : state;
          return confirmSelectedAction(withIndex, via);
        }

        case OsEventTypeList.DOUBLE_CLICK_EVENT: {
          if (state.mode === 'armed_send') {
            return telepilotReducer(state, {
              type: 'ABORT_ARMED_SEND',
              reason: 'Aborted by R1/Temple Double-Tap',
            });
          }
          if (state.mode === 'voice_capture') {
            return telepilotReducer(state, { type: 'VOICE_STOP' });
          }
          return telepilotReducer(state, { type: 'TOGGLE_PRIVACY' });
        }

        case OsEventTypeList.LONG_PRESS_EVENT:
          return telepilotReducer(state, {
            type: 'START_VOICE',
            source: 'glasses_mic',
          });

        case OsEventTypeList.LONG_PRESS_RELEASE_EVENT:
          return {
            ...state,
            lastGestureLabel: 'Long-Press Released (Mic Listening)',
          };

        default:
          return state;
      }
    }

    default:
      return state;
  }
}
