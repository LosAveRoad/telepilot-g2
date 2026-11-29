/**
 * Real 16kHz signed 16-bit little-endian PCM -> RIFF/WAVE encoder and live browser PCM microphone recorder.
 * Matches Even Realities G2 / EvenHub Simulator audioEvent specification (16000 Hz, 16-bit LE PCM, mono).
 */

export const G2_PCM_SAMPLE_RATE = 16000;
export const G2_PCM_CHANNELS = 1;
export const G2_PCM_FRAME_BYTES = 3200; // 100ms @ 16kHz * 2 bytes

export function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function encodePcm16ToWav(
  pcmBytes: Uint8Array,
  sampleRate = G2_PCM_SAMPLE_RATE,
  channels = G2_PCM_CHANNELS,
): Uint8Array {
  const bitsPerSample = 16;
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const buffer = new ArrayBuffer(44 + pcmBytes.length);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.length, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM subchunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, pcmBytes.length, true);

  new Uint8Array(buffer, 44).set(pcmBytes);
  return new Uint8Array(buffer);
}

export function float32ToInt16Pcm(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate = G2_PCM_SAMPLE_RATE,
): Uint8Array {
  if (!input.length) return new Uint8Array(0);
  const ratio = inputSampleRate / targetSampleRate;
  const targetLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Uint8Array(targetLen * 2);
  const view = new DataView(out.buffer);

  for (let i = 0; i < targetLen; i += 1) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const nextIdx = Math.min(input.length - 1, idx + 1);
    const frac = srcPos - idx;
    const sample = input[idx] * (1 - frac) + input[nextIdx] * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    const int16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    view.setInt16(i * 2, int16, true);
  }
  return out;
}

export function computePcmRmsLevel(pcmBytes: Uint8Array): number {
  const sampleCount = Math.floor(pcmBytes.length / 2);
  if (sampleCount === 0) return 0;
  const view = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, pcmBytes.byteLength);
  let sumSq = 0;
  for (let i = 0; i < sampleCount; i += 1) {
    const s = view.getInt16(i * 2, true) / 32768;
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / sampleCount);
  // Boost gently so normal speech reads ~0.25..0.95
  return Math.min(1, Math.max(0, rms * 3.8));
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export interface BrowserMicCaptureHandle {
  stop: () => Promise<Uint8Array>;
}

/**
 * Starts real browser microphone capture via MediaDevices + AudioContext,
 * emitting 16kHz 16-bit LE PCM frames + normalized RMS audio levels.
 */
export async function startBrowserPcmRecorder(callbacks: {
  onPcmChunk: (pcmBytes: Uint8Array, rmsLevel: number) => void;
}): Promise<BrowserMicCaptureHandle> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    throw new Error('Browser microphone capture unavailable in this environment');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
    },
  });

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const source = audioCtx.createMediaStreamSource(stream);
  const processor = audioCtx.createScriptProcessor(4096, 1, 1);
  const chunks: Uint8Array[] = [];

  processor.onaudioprocess = (event) => {
    const inputData = event.inputBuffer.getChannelData(0);
    const pcm = float32ToInt16Pcm(inputData, audioCtx.sampleRate, G2_PCM_SAMPLE_RATE);
    if (pcm.length > 0) {
      chunks.push(pcm);
      callbacks.onPcmChunk(pcm, computePcmRmsLevel(pcm));
    }
  };

  source.connect(processor);
  processor.connect(audioCtx.destination);

  let stopped = false;

  return {
    stop: async () => {
      if (stopped) return encodePcm16ToWav(concatUint8Arrays(chunks));
      stopped = true;
      processor.disconnect();
      source.disconnect();
      for (const track of stream.getTracks()) {
        track.stop();
      }
      await audioCtx.close().catch(() => {});
      return encodePcm16ToWav(concatUint8Arrays(chunks));
    },
  };
}
