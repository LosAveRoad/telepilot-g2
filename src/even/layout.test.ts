import { describe, expect, it } from 'vitest';
import { getTextWidth, measureTextWrap } from '@evenrealities/pretext';
import { validateEvenHubPageContainer } from '@evenrealities/even_hub_sdk';
import {
  G2_DISPLAY_HEIGHT,
  G2_DISPLAY_WIDTH,
  G2_LINE_HEIGHT,
  buildG2Layout,
  clampBrightness,
  wrapTextForG2,
} from './layout';
import { createInitialDemoThreads } from '../telegram/demoData';
import type { HudRenderSnapshot } from '../types/telepilot';

function makeSnapshot(overrides: Partial<HudRenderSnapshot> = {}): HudRenderSnapshot {
  const threads = createInitialDemoThreads();
  return {
    mode: 'triage',
    thread: threads[0],
    queueIndex: 0,
    queueTotal: threads.length,
    selectedActionIndex: 0,
    privacyMasked: true,
    brightness: 4,
    connectionMode: 'demo',
    armedSend: null,
    sentConfirm: null,
    voice: {
      active: false,
      source: 'glasses_mic',
      status: 'idle',
      interimTranscript: '',
      finalTranscript: '',
      pcmFramesReceived: 0,
      speakerRole: 'self',
    },
    statusBanner: null,
    device: {
      runtimeMode: 'g2_simulator',
      model: 'g2',
      connected: true,
      batteryLevel: 86,
      isWearing: true,
      launchSource: 'glassesMenu',
      micActive: false,
      textBrightness: 4,
    },
    ...overrides,
  };
}

describe('Even G2 576x288 Pretext Layout Engine', () => {
  it('wraps long Telegram messages strictly inside pixel budget using @evenrealities/pretext', () => {
    const longMsg =
      'Quick sign-off before partner sync: can we lock the $450,000 seed tranche and wire instructions ending 8842 by 15:00 UTC today so legal can release signatures?';
    const budgetPx = 540;
    const wrapped = wrapTextForG2(longMsg, budgetPx, 4);

    expect(wrapped.lines.length).toBeGreaterThanOrEqual(2);
    expect(wrapped.lines.length).toBeLessThanOrEqual(4);
    for (const line of wrapped.lines) {
      expect(getTextWidth(line)).toBeLessThanOrEqual(budgetPx);
    }

    const verify = measureTextWrap(wrapped.lines.join('\n'), budgetPx);
    expect(wrapped.pretextHeight).toBe(verify.height);
    expect(wrapped.totalHeight).toBe(wrapped.lines.length * G2_LINE_HEIGHT);
  });

  it('truncates cleanly with ellipsis when content exceeds maxLines', () => {
    const overflow = new Array(25).fill('production-latency-alert').join(' ');
    const wrapped = wrapTextForG2(overflow, 320, 3);

    expect(wrapped.truncated).toBe(true);
    expect(wrapped.lines).toHaveLength(3);
    expect(wrapped.lines[2].endsWith('...')).toBe(true);
    expect(getTextWidth(wrapped.lines[2])).toBeLessThanOrEqual(320);
  });

  it('hard-breaks oversized unbroken strings (URLs/tokens) without overflowing 576px display', () => {
    const token = 'https://relay.telepilot.dev/webhooks/' + 'a'.repeat(80);
    const wrapped = wrapTextForG2(token, 260, 4);

    expect(wrapped.lines.length).toBeGreaterThanOrEqual(2);
    for (const line of wrapped.lines) {
      expect(getTextWidth(line)).toBeLessThanOrEqual(260);
    }
  });

  it('produces SDK-validated CreateStartUpPageContainer within exact 576x288 bounds', () => {
    const layout = buildG2Layout(makeSnapshot());
    expect(layout.validation.valid).toBe(true);
    expect(validateEvenHubPageContainer(layout.startupContainer).valid).toBe(true);
    expect(validateEvenHubPageContainer(layout.rebuildContainer).valid).toBe(true);

    for (const box of layout.boxes) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(G2_DISPLAY_WIDTH);
      expect(box.y + box.height).toBeLessThanOrEqual(G2_DISPLAY_HEIGHT);
    }

    // First demo thread contains $450,000 and ending 8842 -> 2 masked fields in Eyes-Only mode
    expect(layout.redactedCount).toBe(2);
    expect(layout.boxes[1].lines.join(' ')).toContain('[REDACTED]');
    expect(layout.boxes[1].lines.join(' ')).not.toContain('$450,000');
  });

  it('builds valid countdown HUD container when 3s Tap-to-Undo guard is armed', () => {
    const layout = buildG2Layout(
      makeSnapshot({
        mode: 'armed_send',
        armedSend: {
          threadId: 'tg-deal-elena',
          chatId: 84219031,
          recipientLabel: '@elena_tvm',
          replyText: 'Confirmed — sending memo now.',
          via: 'g2_ring',
          secondsRemaining: 2,
          totalSeconds: 3,
        },
      }),
    );

    expect(layout.validation.valid).toBe(true);
    expect(layout.boxes[0].lines[0]).toContain('ARMED SEND (2s)');
    expect(layout.bodyUpgrade.content).toContain('Sending via Telegram sendMessage in 2s');
  });

  it('clamps Even G2 textColor strictly inside 0..4 firmware bounds', () => {
    expect(clampBrightness(-3)).toBe(0);
    expect(clampBrightness(2.4)).toBe(2);
    expect(clampBrightness(9)).toBe(4);
  });
});
