import { describe, expect, it } from 'vitest';
import {
  createSimulatedPcmFrame,
  getContextualVoicePresets,
  parseVoiceIntent,
} from './voiceEngine';
import { createInitialDemoThreads } from '../telegram/demoData';

describe('Voice-to-Action Intent Parser & G2 PCM Engine', () => {
  const demoThreads = createInitialDemoThreads();

  it('parses natural spoken reply and strips conversational lead-in phrases', () => {
    const intent = parseVoiceIntent(
      'Tell Elena confirmed, sending the signed memo in 10 minutes.',
      demoThreads[0],
    );
    expect(intent.type).toBe('reply_draft');
    if (intent.type === 'reply_draft') {
      expect(intent.replyText).toBe('Confirmed, sending the signed memo in 10 minutes.');
    }
  });

  it('maps short approval voice commands to the active thread quick reply', () => {
    const intent = parseVoiceIntent('approve', demoThreads[1]);
    expect(intent.type).toBe('reply_draft');
    if (intent.type === 'reply_draft') {
      expect(intent.replyText).toContain('rollback to v2.14.2');
    }
  });

  it('parses cancel/abort, snooze/next, and privacy reveal/mask commands', () => {
    expect(parseVoiceIntent('cancel send').type).toBe('cancel_send');
    expect(parseVoiceIntent('abort').type).toBe('cancel_send');
    expect(parseVoiceIntent('next priority message').type).toBe('next_thread');

    const reveal = parseVoiceIntent('reveal amounts');
    expect(reveal).toMatchObject({ type: 'toggle_privacy', reveal: true });

    const lock = parseVoiceIntent('eyes only');
    expect(lock).toMatchObject({ type: 'toggle_privacy', reveal: false });
  });

  it('generates bounded 0..255 PCM frames and contextual presets', () => {
    const frame = createSimulatedPcmFrame(3, 320);
    expect(frame).toHaveLength(320);
    for (const sample of frame) {
      expect(sample).toBeGreaterThanOrEqual(0);
      expect(sample).toBeLessThanOrEqual(255);
    }

    const presets = getContextualVoicePresets(demoThreads[0]);
    expect(presets.length).toBeGreaterThanOrEqual(3);
  });
});
