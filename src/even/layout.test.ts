import { describe, expect, it } from 'vitest';
import { getTextWidth, measureTextWrap } from '@evenrealities/pretext';
import { utf8ByteLength, validateEvenHubPageContainer } from '@evenrealities/even_hub_sdk';
import {
  G2_DISPLAY_HEIGHT,
  G2_DISPLAY_WIDTH,
  G2_LINE_HEIGHT,
  G2_MAX_LIST_ITEM_BYTES,
  G2_MAX_TEXT_BYTES,
  alignOpticalRow,
  auditSimulatorContainerSchema,
  buildG2Layout,
  clampBrightness,
  clampUtf8Bytes,
  wrapTextForG2,
} from './layout';
import { REDACTION_GLYPH } from './privacy';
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
      batteryLevel: 88,
      isWearing: true,
      launchSource: 'glassesMenu',
      micActive: false,
      textBrightness: 4,
    },
    ...overrides,
  };
}

describe('Even G2 576x288 Optical Layout & Official Simulator v0.9.5 Schema Compliance', () => {
  it('wraps long Telegram messages strictly inside pixel budget using @evenrealities/pretext', () => {
    const longMsg =
      'Confirm the $48,000 vendor invoice (acct 8842) before 3:00 PM today so accounting can finalize the Q4 schedule?';
    const budgetPx = 528;
    const wrapped = wrapTextForG2(longMsg, budgetPx, 2);

    expect(wrapped.lines.length).toBeGreaterThanOrEqual(1);
    expect(wrapped.lines.length).toBeLessThanOrEqual(2);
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

  it('passes strict EvenHub Simulator v0.9.5 rules with borderless floating typography across all 4 HUD modes', () => {
    const modes: HudRenderSnapshot[] = [
      makeSnapshot({ mode: 'triage' }),
      makeSnapshot({
        mode: 'armed_send',
        armedSend: {
          threadId: 'tg-elena',
          chatId: 84219031,
          recipientLabel: 'Elena Vance',
          replyText: 'Confirmed — approving now.',
          via: 'g2_ring',
          secondsRemaining: 2,
          totalSeconds: 3,
          transport: 'demo',
        },
      }),
      makeSnapshot({
        mode: 'voice_capture',
        voice: {
          active: true,
          source: 'glasses_mic',
          status: 'listening',
          interimTranscript: 'Confirmed approving now',
          finalTranscript: '',
          pcmFramesReceived: 12,
          speakerRole: 'self',
        },
      }),
      makeSnapshot({
        mode: 'sent_confirm',
        sentConfirm: {
          threadId: 'tg-elena',
          recipientLabel: 'Elena Vance',
          replyText: 'Confirmed — approving now.',
          telegramMessageId: 90112,
          mode: 'demo',
        },
      }),
    ];

    for (const snap of modes) {
      const layout = buildG2Layout(snap);
      expect(layout.validation.valid).toBe(true);
      expect(validateEvenHubPageContainer(layout.startupContainer).valid).toBe(true);
      expect(validateEvenHubPageContainer(layout.rebuildContainer).valid).toBe(true);

      const auditStartup = auditSimulatorContainerSchema(layout.startupContainer);
      expect(auditStartup.errors).toEqual([]);
      expect(auditStartup.ok).toBe(true);

      const auditRebuild = auditSimulatorContainerSchema(layout.rebuildContainer);
      expect(auditRebuild.errors).toEqual([]);
      expect(auditRebuild.ok).toBe(true);

      // Zero clunky stacked boxes — open-air floating optical typography
      for (const box of layout.boxes) {
        expect(box.borderWidth).toBe(0);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(G2_DISPLAY_WIDTH);
        expect(box.y + box.height).toBeLessThanOrEqual(G2_DISPLAY_HEIGHT);
      }

      const json = layout.startupContainer.toJson();
      for (const item of json.listObject[0].itemContainer.itemName) {
        expect(utf8ByteLength(item)).toBeLessThanOrEqual(G2_MAX_LIST_ITEM_BYTES);
        expect(item.endsWith('...')).toBe(false);
      }
      for (const txt of json.textObject) {
        expect(utf8ByteLength(txt.content)).toBeLessThanOrEqual(G2_MAX_TEXT_BYTES);
      }
    }
  });

  it('masks sensitive figures with sleek typographic dots and aligns left/right metadata cleanly', () => {
    const layout = buildG2Layout(makeSnapshot({ privacyMasked: true }));
    expect(layout.redactedCount).toBe(2);
    expect(layout.boxes[1].lines.join(' ')).toContain(REDACTION_GLYPH);
    expect(layout.boxes[1].lines.join(' ')).not.toContain('$48,000');

    const row = alignOpticalRow('Elena Vance · 2m', 'Private · 1/5', 528);
    expect(getTextWidth(row)).toBeLessThanOrEqual(528);

    const revealed = buildG2Layout(makeSnapshot({ privacyMasked: false }));
    expect(revealed.redactedCount).toBe(0);
    expect(revealed.boxes[1].lines.join(' ')).toContain('$48,000');
  });

  it('clamps UTF-8 byte length and textColor brightness safely', () => {
    const clamped = clampUtf8Bytes('A'.repeat(120), 48);
    expect(utf8ByteLength(clamped)).toBeLessThanOrEqual(48);
    expect(clampBrightness(-3)).toBe(0);
    expect(clampBrightness(2.4)).toBe(2);
    expect(clampBrightness(9)).toBe(4);
  });
});
