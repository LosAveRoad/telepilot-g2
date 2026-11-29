import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSendMessagePayload,
  classifyPriority,
  createRelayServer,
  encodePcm16ToWavBuffer,
  normalizeMtprotoDialogs,
  normalizeTelegramUpdates,
  parseVoiceIntentDeterministic,
} from './telegram-relay.mjs';

describe('TelePilot G2 Relay Server (MTProto + Bot API + Whisper STT + LLM Draft)', () => {
  let activeServer = null;

  afterEach(async () => {
    if (activeServer) {
      await new Promise((resolve) => activeServer.close(resolve));
      activeServer = null;
    }
  });

  it('normalizes Telegram getUpdates and MTProto dialogs with P1/P2/P3 triage', () => {
    expect(classifyPriority('URGENT P1 incident rollback needed', 'group')).toEqual({
      priority: 'P1',
      category: 'INCIDENT',
    });
    expect(classifyPriority('Please review PR #418 merge', 'group')).toEqual({
      priority: 'P2',
      category: 'REVIEW',
    });

    const botNorm = normalizeTelegramUpdates([
      {
        update_id: 500,
        message: {
          message_id: 12,
          date: 1732800000,
          text: 'URGENT wire deadline for $48,000 invoice',
          chat: { id: 9988, type: 'private' },
          from: { first_name: 'Elena', last_name: 'Vance', username: 'elena_v' },
        },
      },
    ]);
    expect(botNorm.nextOffset).toBe(501);
    expect(botNorm.threads[0].priority).toBe('P1');

    const mtNorm = normalizeMtprotoDialogs([
      {
        id: 10022,
        title: 'Noah Chen',
        isGroup: false,
        unreadCount: 0,
        entity: { id: 10022, username: 'noah_c' },
        message: { id: 44, date: 1732800100, message: 'Coffee at 5:30?', out: false },
      },
      {
        id: -100555,
        title: 'Infra Alerts',
        isGroup: true,
        unreadCount: 3,
        entity: { id: -100555 },
        message: { id: 99, date: 1732800200, message: 'ALERT p99 latency spike rollback needed', out: false },
      },
    ]);
    expect(mtNorm).toHaveLength(2);
    expect(mtNorm[0].priority).toBe('P1');
    expect(mtNorm[0].transport).toBe('mtproto');
    expect(mtNorm[0].chatId).toBe('-100555');
  });

  it('encodes valid 44-byte RIFF/WAVE headers for 16kHz 16-bit mono PCM', () => {
    const pcm = Buffer.alloc(3200, 0x11);
    const wav = encodePcm16ToWavBuffer(pcm, 16000, 1);
    expect(wav.length).toBe(44 + 3200);
    expect(wav.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(wav.subarray(8, 12).toString('ascii')).toBe('WAVE');
    expect(wav.readUInt32LE(24)).toBe(16000);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.readUInt32LE(40)).toBe(3200);
  });

  it('supports full Personal Telegram MTProto flow (send-code -> sign-in -> dialogs -> send)', async () => {
    const mockClient = {
      connect: vi.fn(async () => {}),
      disconnect: vi.fn(async () => {}),
      sendCode: vi.fn(async () => ({ phoneCodeHash: 'hash_abc', isCodeViaApp: true })),
      invoke: vi.fn(async () => ({ user: { id: 42 } })),
      getMe: vi.fn(async () => ({
        id: 42,
        firstName: 'Alex',
        lastName: 'Chen',
        username: 'alex_g2',
        phone: '+14155550199',
      })),
      session: { save: () => '1BVtsOH_SESSION_STRING' },
      getDialogs: vi.fn(async () => [
        {
          id: 777,
          title: 'Elena Vance',
          isGroup: false,
          unreadCount: 1,
          entity: { id: 777, username: 'elena_v' },
          message: { id: 301, date: 1732800500, message: 'Urgent invoice deadline today', out: false },
        },
      ]),
      sendMessage: vi.fn(async () => ({ id: 8080, date: 1732800600 })),
    };

    activeServer = createRelayServer({
      createMtprotoClient: async () => mockClient,
      env: {},
    });
    await new Promise((resolve) => activeServer.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${activeServer.address().port}`;

    // Validation guard
    const badCodeRes = await fetch(`${base}/api/mtproto/send-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiId: 'abc' }),
    });
    expect(badCodeRes.status).toBe(400);

    // 1. send-code
    const sendCodeRes = await fetch(`${base}/api/mtproto/send-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiId: 123456, apiHash: 'deadbeef', phoneNumber: '+14155550199' }),
    });
    const sendCodeJson = await sendCodeRes.json();
    expect(sendCodeRes.status).toBe(200);
    expect(sendCodeJson.ok).toBe(true);
    expect(sendCodeJson.authId).toBeTruthy();

    // 2. sign-in
    const signInRes = await fetch(`${base}/api/mtproto/sign-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ authId: sendCodeJson.authId, code: '12345' }),
    });
    const signInJson = await signInRes.json();
    expect(signInRes.status).toBe(200);
    expect(signInJson.ok).toBe(true);
    expect(signInJson.user.username).toBe('alex_g2');
    expect(signInJson.sessionString).toBe('1BVtsOH_SESSION_STRING');

    // 3. dialogs
    const dialogsRes = await fetch(`${base}/api/mtproto/dialogs?limit=10`);
    const dialogsJson = await dialogsRes.json();
    expect(dialogsRes.status).toBe(200);
    expect(dialogsJson.threads).toHaveLength(1);
    expect(dialogsJson.threads[0].priority).toBe('P1');

    // 4. send message as user
    const sendRes = await fetch(`${base}/api/mtproto/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ peerId: '777', text: 'Confirmed, approving now.' }),
    });
    const sendJson = await sendRes.json();
    expect(sendRes.status).toBe(200);
    expect(sendJson.ok).toBe(true);
    expect(sendJson.messageId).toBe(8080);
    expect(mockClient.sendMessage).toHaveBeenCalledWith('777', {
      message: 'Confirmed, approving now.',
    });

    // 5. reconnect via saved StringSession
    const reconnectRes = await fetch(`${base}/api/mtproto/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apiId: 123456,
        apiHash: 'deadbeef',
        sessionString: '1BVtsOH_SESSION_STRING',
      }),
    });
    expect(reconnectRes.status).toBe(200);
  });

  it('serves Bot API relay, Groq Whisper /api/voice/transcribe, and OpenRouter /api/voice/draft', async () => {
    const mockFetch = vi.fn(async (url, init) => {
      const u = String(url);
      if (u.includes('/getMe')) {
        return {
          ok: true,
          json: async () => ({ ok: true, result: { id: 1, username: 'telepilot_bot', first_name: 'TelePilot' } }),
        };
      }
      if (u.includes('/getUpdates')) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            result: [
              {
                update_id: 701,
                message: {
                  message_id: 88,
                  date: 1732801111,
                  text: 'ALERT p99 latency spike in prod',
                  chat: { id: -10077, type: 'supergroup', title: 'Infra Alerts' },
                  from: { first_name: 'Daniel', username: 'dpark_sre' },
                },
              },
            ],
          }),
        };
      }
      if (u.includes('/sendMessage')) {
        const sentBody = JSON.parse(init.body);
        return {
          ok: true,
          json: async () => ({
            ok: true,
            result: { message_id: 905, date: 1732801200, chat: { id: sentBody.chat_id } },
          }),
        };
      }
      if (u.includes('api.groq.com/openai/v1/audio/transcriptions')) {
        return {
          ok: true,
          json: async () => ({ text: 'Tell Elena confirmed, approving the invoice now.' }),
        };
      }
      if (u.includes('openrouter.ai/api/v1/chat/completions')) {
        return {
          ok: true,
          json: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    intent: 'send',
                    replyDraft: 'Confirmed — approving the invoice now.',
                    suggestions: ['Confirmed — approving now.'],
                  }),
                },
              },
            ],
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({ ok: false }) };
    });

    activeServer = createRelayServer({
      fetchImpl: mockFetch,
      env: {
        GROQ_API_KEY: 'gsk_test_key',
        OPENROUTER_API_KEY: 'sk-or-test-key',
      },
    });
    await new Promise((resolve) => activeServer.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${activeServer.address().port}`;

    // Health reflects configured engines without exposing secrets
    const healthRes = await fetch(`${base}/api/health`);
    const healthJson = await healthRes.json();
    expect(healthJson.ok).toBe(true);
    expect(healthJson.sttEngine).toBe('groq');
    expect(healthJson.llmEngine).toBe('openrouter');
    expect(JSON.stringify(healthJson)).not.toContain('gsk_test_key');

    // Bot verify + poll + send
    const verifyRes = await fetch(`${base}/api/telegram/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Token': 'bot-tok' },
      body: JSON.stringify({}),
    });
    expect((await verifyRes.json()).bot.username).toBe('telepilot_bot');

    const pollRes = await fetch(`${base}/api/telegram/poll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Token': 'bot-tok' },
      body: JSON.stringify({ limit: 10 }),
    });
    expect((await pollRes.json()).threads).toHaveLength(1);

    const sendRes = await fetch(`${base}/api/telegram/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Token': 'bot-tok' },
      body: JSON.stringify({ chatId: -10077, text: 'Approved rollback', replyToMessageId: 88 }),
    });
    expect((await sendRes.json()).messageId).toBe(905);

    // Whisper STT via raw PCM base64
    const pcmBase64 = Buffer.alloc(3200, 0x05).toString('base64');
    const sttRes = await fetch(`${base}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pcmBase64, sampleRate: 16000 }),
    });
    const sttJson = await sttRes.json();
    expect(sttRes.status).toBe(200);
    expect(sttJson.ok).toBe(true);
    expect(sttJson.engine).toBe('groq-whisper-large-v3-turbo');
    expect(sttJson.transcript).toContain('Elena');

    // LLM Draft route
    const draftRes = await fetch(`${base}/api/voice/draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: 'Tell Elena confirmed, approving the invoice now.',
        senderName: 'Elena Vance',
      }),
    });
    const draftJson = await draftRes.json();
    expect(draftRes.status).toBe(200);
    expect(draftJson.engine).toBe('openrouter');
    expect(draftJson.intent).toBe('send');
    expect(draftJson.replyDraft.length).toBeLessThanOrEqual(60);
  });

  it('formats Telegram sendMessage payloads and deterministic voice fallback cleanly', () => {
    expect(
      buildSendMessagePayload({ chatId: 42, text: '  Yes  ', replyToMessageId: 7 }),
    ).toEqual({ chat_id: 42, text: 'Yes', reply_to_message_id: 7 });

    expect(parseVoiceIntentDeterministic('cancel send')).toMatchObject({ intent: 'cancel' });
    expect(parseVoiceIntentDeterministic('reveal amounts')).toMatchObject({ intent: 'reveal' });
  });
});
