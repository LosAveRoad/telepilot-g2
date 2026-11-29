import { describe, expect, it } from 'vitest';
import { EventSourceType, OsEventTypeList } from '@evenrealities/even_hub_sdk';
import {
  SAFETY_GUARD_SECONDS,
  createInitialState,
  getActiveThread,
  telepilotReducer,
} from './telepilotMachine';
import { G2_MENU_ITEM_IDS } from '../even/layout';
import { createInitialDemoThreads } from '../telegram/demoData';

describe('TelePilot G2 State Machine & Official Hardware Gestures', () => {
  it('scrolls smart actions with R1 Ring and arms 3-second Tap-to-Undo Guard on click', () => {
    let state = createInitialState(createInitialDemoThreads());
    expect(state.selectedActionIndex).toBe(0);

    state = telepilotReducer(state, {
      type: 'HARDWARE_GESTURE',
      eventType: OsEventTypeList.SCROLL_BOTTOM_EVENT,
      eventSource: EventSourceType.TOUCH_EVENT_FROM_RING,
    });
    expect(state.selectedActionIndex).toBe(1);

    state = telepilotReducer(state, {
      type: 'HARDWARE_GESTURE',
      eventType: OsEventTypeList.CLICK_EVENT,
      eventSource: EventSourceType.TOUCH_EVENT_FROM_RING,
    });

    expect(state.mode).toBe('armed_send');
    expect(state.armedSend?.secondsRemaining).toBe(SAFETY_GUARD_SECONDS);
    expect(state.armedSend?.via).toBe('g2_ring');
    expect(state.armedSend?.replyText).toContain('3:30');
  });

  it('aborts an armed outbound send mid-countdown on DOUBLE_CLICK_EVENT and preserves draft', () => {
    let state = createInitialState(createInitialDemoThreads());
    state = telepilotReducer(state, {
      type: 'ARM_REPLY',
      replyText: 'Confirmed — approving now.',
      via: 'g2_ring',
    });

    state = telepilotReducer(state, { type: 'TICK_ARMED_SEND' });
    expect(state.armedSend?.secondsRemaining).toBe(2);

    state = telepilotReducer(state, {
      type: 'HARDWARE_GESTURE',
      eventType: OsEventTypeList.DOUBLE_CLICK_EVENT,
      eventSource: EventSourceType.TOUCH_EVENT_FROM_RING,
    });

    expect(state.mode).toBe('triage');
    expect(state.armedSend).toBeNull();
    expect(state.lastAbortedDraft).toBe('Confirmed — approving now.');
  });

  it('respects 3s Tap-to-Undo Guard toggle when disabled', () => {
    let state = createInitialState(createInitialDemoThreads());
    state = telepilotReducer(state, { type: 'TOGGLE_UNDO_GUARD', enabled: false });
    state = telepilotReducer(state, {
      type: 'ARM_REPLY',
      replyText: 'Sending immediately',
      via: 'companion',
    });
    expect(state.mode).toBe('armed_send');
    expect(state.armedSend?.secondsRemaining).toBe(0);
  });

  it('completes Telegram send, marks thread replied, appends outbound message, and advances queue', () => {
    let state = createInitialState(createInitialDemoThreads());
    const firstId = state.threads[0].id;

    state = telepilotReducer(state, {
      type: 'COMPLETE_SEND',
      threadId: firstId,
      replyText: 'Confirmed — approving now.',
      telegramMessageId: 90123,
      via: 'g2_voice',
      mode: 'demo',
    });

    expect(state.mode).toBe('sent_confirm');
    expect(state.sentConfirm?.telegramMessageId).toBe(90123);
    expect(state.threads[0].status).toBe('replied');
    expect(state.threads[0].messages.at(-1)?.direction).toBe('outbound');

    state = telepilotReducer(state, {
      type: 'DISMISS_SENT_CONFIRM',
      advanceQueue: true,
    });
    expect(state.mode).toBe('triage');
    expect(state.activeThreadId).toBe(state.threads[1].id);
  });

  it('handles Left Temple next-card tap, Long-Press + Long-Press-Release voice capture, and privacy toggle', () => {
    let state = createInitialState(createInitialDemoThreads());
    const initialThreadId = getActiveThread(state)?.id;

    state = telepilotReducer(state, {
      type: 'HARDWARE_GESTURE',
      eventType: OsEventTypeList.CLICK_EVENT,
      eventSource: EventSourceType.TOUCH_EVENT_FROM_GLASSES_L,
    });
    expect(getActiveThread(state)?.id).not.toBe(initialThreadId);

    // Contextual menu toggles Eyes-Only privacy mask
    expect(state.privacyMasked).toBe(true);
    state = telepilotReducer(state, {
      type: 'HARDWARE_GESTURE',
      eventType: OsEventTypeList.CLICK_EVENT,
      eventSource: EventSourceType.TOUCH_EVENT_FROM_RING,
      menuItemId: G2_MENU_ITEM_IDS.TOGGLE_PRIVACY,
    });
    expect(state.privacyMasked).toBe(false);

    // Long press starts voice capture, long press release transitions to transcribing
    state = telepilotReducer(state, {
      type: 'HARDWARE_GESTURE',
      eventType: OsEventTypeList.LONG_PRESS_EVENT,
      eventSource: EventSourceType.TOUCH_EVENT_FROM_GLASSES_R,
    });
    expect(state.mode).toBe('voice_capture');
    expect(state.voice.status).toBe('listening');

    state = telepilotReducer(state, {
      type: 'HARDWARE_GESTURE',
      eventType: OsEventTypeList.LONG_PRESS_RELEASE_EVENT,
      eventSource: EventSourceType.TOUCH_EVENT_FROM_GLASSES_R,
    });
    expect(state.voice.status).toBe('transcribing');
  });
});
