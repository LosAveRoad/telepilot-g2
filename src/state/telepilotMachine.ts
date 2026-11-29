import { EventSourceType, OsEventTypeList } from '@evenrealities/even_hub_sdk';
import { G2_MENU_ITEM_IDS } from '../even/layout';
import type {
  ArmedSendState,
  HudMode,
  SentConfirmState,
  TelegramThread,
  TelegramTransport,
  VoiceSessionState,
} from '../types/telepilot';

export const SAFETY_GUARD_SECONDS = 3;

export interface TelePilotState {
  threads: TelegramThread[];
  activeThreadId: string | null;
  selectedActionIndex: number;
  mode: HudMode;
  privacyMasked: boolean;
  undoGuardEnabled: boolean;
  brightness: 0 | 1 | 2 | 3 | 4;
  connectionMode: 'demo' | 'live';
  liveTransport: 'mtproto' | 'bot';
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
      via: 'g2_ring' | 'g2_voice' | 'g2_temple' | 'companion';
      threadId?: string;
    }
  | { type: 'TICK_ARMED_SEND' }
  | { type: 'ABORT_ARMED_SEND'; reason?: string }
  | {
      type: 'COMPLETE_SEND';
      threadId: string;
      replyText: string;
      telegramMessageId: number;
      via: 'g2_ring' | 'g2_voice' | 'g2_temple' | 'companion';
      mode: 'demo' | 'live';
    }
  | { type: 'DISMISS_SENT_CONFIRM'; advanceQueue?: boolean }
  | { type: 'TOGGLE_PRIVACY'; masked?: boolean }
  | { type: 'TOGGLE_UNDO_GUARD'; enabled?: boolean }
  | { type: 'SET_BRIGHTNESS'; brightness: 0 | 1 | 2 | 3 | 4 }
  | { type: 'SET_CONNECTION_MODE'; mode: 'demo' | 'live'; transport?: 'mtproto' | 'bot' }
  | { type: 'START_VOICE'; source: VoiceSessionState['source'] }
  | { type: 'VOICE_TRANSCRIBING' }
  | { type: 'VOICE_INTERIM'; transcript: string; engine?: string }
  | { type: 'VOICE_PCM_TICK'; speakerRole?: VoiceSessionState['speakerRole'] }
  | { type: 'VOICE_STOP'; errorMessage?: string }
  | { type: 'SET_THREADS'; threads: TelegramThread[]; statusBanner?: string | null }
  | { type: 'MERGE_LIVE_THREADS'; threads: TelegramThread[]; replaceDemo?: boolean }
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
    undoGuardEnabled: true,
    brightness: 4,
    connectionMode: 'demo',
    liveTransport: 'mtproto',
    armedSend: null,
    sentConfirm: null,
    voice: createInitialVoiceState(),
    statusBanner: null,
    lastAbortedDraft: null,
    lastGestureLabel: 'G2 Connected',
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

function resolveTransportForThread(state: TelePilotState, thread: TelegramThread): TelegramTransport {
  if (state.connectionMode === 'demo') return 'demo';
  return thread.transport && thread.transport !== 'demo' ? thread.transport : state.liveTransport;
}

function confirmSelectedAction(
  state: TelePilotState,
  via: 'g2_ring' | 'g2_voice' | 'g2_temple',
): TelePilotState {
  if (state.mode === 'armed_send' && state.armedSend) {
    if (state.selectedActionIndex === 0) {
      return telepilotReducer(state, {
        type: 'ABORT_ARMED_SEND',
        reason: 'Cancelled send',
      });
    }
    return {
      ...state,
      armedSend: { ...state.armedSend, secondsRemaining: 0 },
      lastGestureLabel: 'Sending now',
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
        statusBanner: null,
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
        pcmFramesReceived: 0,
        speakerRole: 'self',
      },
      statusBanner: 'Listening on G2 microphone',
      lastGestureLabel: 'G2 Mic Active',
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
      statusBanner: null,
      lastGestureLabel: 'Next thread',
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
        mode: state.mode === 'armed_send' || state.mode === 'sent_confirm' ? 'triage' : state.mode,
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
        lastGestureLabel: `Thread ${((idx + 1) % state.threads.length) + 1}/${state.threads.length}`,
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
        lastGestureLabel: `Thread ${prevIdx + 1}/${state.threads.length}`,
      };
    }

    case 'SCROLL_ACTION': {
      const total = getCurrentActionCount(state);
      const nextIdx = (state.selectedActionIndex + action.delta + total) % total;
      return {
        ...state,
        selectedActionIndex: nextIdx,
        lastGestureLabel: `Action ${nextIdx + 1}/${total}`,
      };
    }

    case 'SET_ACTION_INDEX': {
      const total = getCurrentActionCount(state);
      const clamped = Math.max(0, Math.min(total - 1, action.index));
      return { ...state, selectedActionIndex: clamped };
    }

    case 'ARM_REPLY': {
      const target =
        (action.threadId ? state.threads.find((t) => t.id === action.threadId) : null) ??
        getActiveThread(state);
      if (!target || !action.replyText.trim()) return state;
      const lastInbound = [...target.messages]
        .reverse()
        .find((m) => m.direction === 'inbound');
      const delaySec = state.undoGuardEnabled ? SAFETY_GUARD_SECONDS : 0;

      return {
        ...state,
        activeThreadId: target.id,
        mode: 'armed_send',
        selectedActionIndex: 0,
        voice: createInitialVoiceState(),
        armedSend: {
          threadId: target.id,
          chatId: target.chatId,
          recipientLabel: target.senderName,
          replyText: action.replyText.trim(),
          via: action.via,
          secondsRemaining: delaySec,
          totalSeconds: Math.max(1, delaySec),
          replyToMessageId: lastInbound?.telegramMessageId,
          transport: resolveTransportForThread(state, target),
        },
        sentConfirm: null,
        statusBanner: delaySec > 0 ? `Sending in ${delaySec}s` : 'Sending reply',
        lastGestureLabel: delaySec > 0 ? '3s Undo Armed' : 'Sending',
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
        statusBanner: action.reason || 'Send cancelled',
        lastGestureLabel: 'Send Cancelled',
      };
    }

    case 'COMPLETE_SEND': {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const targetThread = state.threads.find((t) => t.id === action.threadId);
      const recipientLabel = targetThread?.senderName ?? 'Telegram';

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
              sender: 'You',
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
        statusBanner: `Sent to ${recipientLabel}`,
        lastGestureLabel: 'Reply Sent',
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
        statusBanner: nextMasked ? 'Eyes-Only mask enabled' : 'Sensitive fields visible',
        lastGestureLabel: nextMasked ? 'Eyes-Only On' : 'Eyes-Only Off',
      };
    }

    case 'TOGGLE_UNDO_GUARD': {
      const nextEnabled =
        action.enabled !== undefined ? action.enabled : !state.undoGuardEnabled;
      return {
        ...state,
        undoGuardEnabled: nextEnabled,
      };
    }

    case 'SET_BRIGHTNESS':
      return {
        ...state,
        brightness: action.brightness,
      };

    case 'SET_CONNECTION_MODE':
      return {
        ...state,
        connectionMode: action.mode,
        liveTransport: action.transport ?? state.liveTransport,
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
          pcmFramesReceived: 0,
          speakerRole: 'self',
        },
        statusBanner: 'Listening on microphone',
        lastGestureLabel: 'Mic Listening',
      };

    case 'VOICE_TRANSCRIBING':
      return {
        ...state,
        voice: {
          ...state.voice,
          status: 'transcribing',
        },
        statusBanner: 'Transcribing with Whisper...',
      };

    case 'VOICE_INTERIM':
      return {
        ...state,
        voice: {
          ...state.voice,
          status: 'transcribing',
          interimTranscript: action.transcript,
          engine: action.engine ?? state.voice.engine,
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
        statusBanner: action.errorMessage || null,
      };

    case 'SET_THREADS':
      return {
        ...state,
        threads: action.threads,
        activeThreadId: action.threads[0]?.id ?? null,
        selectedActionIndex: 0,
        mode: 'triage',
        armedSend: null,
        sentConfirm: null,
        statusBanner: action.statusBanner ?? null,
      };

    case 'MERGE_LIVE_THREADS': {
      if (!action.threads.length) {
        return {
          ...state,
          statusBanner: 'No new Telegram messages',
        };
      }
      if (action.replaceDemo) {
        return {
          ...state,
          threads: action.threads,
          activeThreadId: action.threads[0].id,
          selectedActionIndex: 0,
          mode: 'triage',
          statusBanner: null,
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
        statusBanner: null,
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
          statusBanner: 'Syncing Telegram',
        };
      }

      const via: 'g2_ring' | 'g2_temple' =
        action.eventSource === EventSourceType.TOUCH_EVENT_FROM_RING
          ? 'g2_ring'
          : 'g2_temple';

      switch (action.eventType) {
        case OsEventTypeList.SCROLL_TOP_EVENT:
          if (action.listIndex !== undefined) {
            return telepilotReducer(state, { type: 'SET_ACTION_INDEX', index: action.listIndex });
          }
          return telepilotReducer(state, { type: 'SCROLL_ACTION', delta: -1 });

        case OsEventTypeList.SCROLL_BOTTOM_EVENT:
          if (action.listIndex !== undefined) {
            return telepilotReducer(state, { type: 'SET_ACTION_INDEX', index: action.listIndex });
          }
          return telepilotReducer(state, { type: 'SCROLL_ACTION', delta: 1 });

        case OsEventTypeList.CLICK_EVENT: {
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
              reason: 'Cancelled via double-tap',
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
          if (state.mode === 'voice_capture') {
            return telepilotReducer(state, { type: 'VOICE_TRANSCRIBING' });
          }
          return state;

        default:
          return state;
      }
    }

    default:
      return state;
  }
}
