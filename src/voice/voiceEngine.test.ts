import { describe, expect, it, vi } from 'vitest';
import {
  computePcmRmsLevel,
  encodePcm16ToWav,
  float32ToInt16Pcm,
} from './pcmWav';
import {
  parseVoiceIntent,
  refineVoiceDraftViaRelay,
  transcribeWavViaRelay,
} from './voiceEngine';
import { createInitialDemoThreads } from '../telegram/demoData';

describe('Real 16kHz PCM-to-WAV Encoder, Whisper STT & Voice Intent Engine', () => {
  const demoThreads = createInitialDemoThreads();

  it('encodes 16kHz signed 16-bit LE PCM frames into a valid 44-byte RIFF/WAVE payload', () => {
    const floatSamples = new Float32Array(4800);
    for (let i = 0; i < floatSamples.length; i += 1) {
      floatSamples[i] = Math.sin(i * 0.1) * 0.5;
    }

    const pcm = float32ToInt16Pcm(floatSamples, 48000, 16000);
    expect(pcm.length).toBe(3200); // 1600 samples * 2 bytes = 100ms @ 16kHz

    const rms = computePcmRmsLevel(pcm);
    expect(rms).toBeGreaterThan(0.2);
    expect(rms).toBeLessThanOrEqual(1);

    const wav = encodePcm16ToWav(pcm, 16000, 1);
    expect(wav.length).toBe(44 + 3200);
    const header = String.fromCharCode(...wav.slice(0, 4));
    const waveTag = String.fromCharCode(...wav.slice(8, 12));
    expect(header).toBe('RIFF');
    expect(waveTag).toBe('WAVE');
  });

  it('posts WAV audio to /api/voice/transcribe and refines reply via /api/voice/draft', async () => {
    const fakeFetch = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).endsWith('/api/voice/transcribe')) {
        return new Response(
          JSON.stringify({
            ok: true,
            transcript: 'Tell Elena confirmed, approving the invoice now.',
            engine: 'groq-whisper-large-v3-turbo',
            durationMs: 210,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          intent: 'send',
          replyDraft: 'Confirmed — approving the invoice now.',
          suggestions: ['Confirmed — approving now.'],
          engine: 'openrouter',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const wav = encodePcm16ToWav(new Uint8Array(3200), 16000, 1);
    const stt = await transcribeWavViaRelay(
      'http://127.0.0.1:8787',
      wav,
      fakeFetch as unknown as typeof fetch,
    );
    expect(stt.ok).toBe(true);
    expect(stt.engine).toBe('groq-whisper-large-v3-turbo');

    const draft = await refineVoiceDraftViaRelay(
      'http://127.0.0.1:8787',
      { transcript: stt.transcript, thread: demoThreads[0] },
      fakeFetch as unknown as typeof fetch,
    );
    expect(draft.ok).toBe(true);
    expect(draft.intent).toBe('send');
    expect(draft.replyDraft).toBe('Confirmed — approving the invoice now.');
  });

  it('parses spoken lead-ins, quick approvals, cancel, next, and privacy intents deterministically', () => {
    const intent = parseVoiceIntent(
      'Tell Elena confirmed, approving the invoice now.',
      demoThreads[0],
    );
    expect(intent).toEqual({
      type: 'reply_draft',
      rawTranscript: 'Tell Elena confirmed, approving the invoice now.',
      replyText: 'Confirmed, approving the invoice now.',
    });

    const approve = parseVoiceIntent('approve', demoThreads[1]);
    expect(approve.type).toBe('reply_draft');
    if (approve.type === 'reply_draft') {
      expect(approve.replyText).toContain('v2.14.2');
    }

    expect(parseVoiceIntent('cancel send').type).toBe('cancel_send');
    expect(parseVoiceIntent('next message').type).toBe('next_thread');
    expect(parseVoiceIntent('reveal amounts')).toMatchObject({
      type: 'toggle_privacy',
      reveal: true,
    });
    expect(parseVoiceIntent('eyes only')).toMatchObject({
      type: 'toggle_privacy',
      reveal: false,
    });
  });
});
