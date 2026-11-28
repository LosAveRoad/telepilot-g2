import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSendMessagePayload,
  classifyPriority,
  createRelayServer,
  normalizeTelegramUpdates,
} from './telegram-relay.mjs';

describe('Telegram Bot API Relay Server (server/telegram-relay.mjs)', () => {
  let activeServer = null;

  afterEach(async () => {
    if (activeServer) {
      await new Promise((resolve) => activeServer.close(resolve));
      activeServer = null;
    }
  });

  it('normalizes Telegram getUpdates and classifies urgency priorities accurately', () => {
    expect(classifyPriority('URGENT P1 incident rollback needed', 'group')).toEqual({
      priority: 'P1',
      category: 'INCIDENT',
    });
    expect(classifyPriority('Please review PR #418 merge', 'group')).toEqual({
      priority: 'P2',
      category: 'REVIEW',
    });

    const normalized = normalizeTelegramUpdates([
      {
        update_id: 500,
        message: {
          message_id: 12,
          date: 1732800000,
          text: 'URGENT wire deadline for $450,000 tranche',
          chat: { id: 9988, type: 'private' },
          from: { first_name: 'Elena', last_name: 'Vance', username: 'elena_tvm' },
        },
      },
    ]);

    expect(normalized.nextOffset).toBe(501);
    expect(normalized.threads).toHaveLength(1);
    expect(normalized.threads[0].priority).toBe('P1');
    expect(normalized.threads[0].senderHandle).toBe('@elena_tvm');
  });

  it('formats Telegram sendMessage payloads cleanly', () => {
    const payload = buildSendMessagePayload({
      chatId: 84219031,
      text: '  Confirmed — signing now.  ',
      replyToMessageId: 4091,
    });
    expect(payload).toEqual({
      chat_id: 84219031,
      text: 'Confirmed — signing now.',
      reply_to_message_id: 4091,
    });
  });

  it('serves /api/health, /api/telegram/poll, and /api/telegram/send with CORS and forwards to Telegram API', async () => {
    const mockFetch = vi.fn(async (url, init) => {
      if (String(url).includes('/getUpdates')) {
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
                  chat: { id: -10077, type: 'supergroup', title: '#prod-alerts' },
                  from: { first_name: 'SRE', username: 'sre_bot' },
                },
              },
            ],
          }),
        };
      }
      if (String(url).includes('/sendMessage')) {
        const sentBody = JSON.parse(init.body);
        return {
          ok: true,
          json: async () => ({
            ok: true,
            result: {
              message_id: 905,
              date: 1732801200,
              chat: { id: sentBody.chat_id },
              text: sentBody.text,
            },
          }),
        };
      }
      return { ok: false, json: async () => ({ ok: false, description: 'not mocked' }) };
    });

    activeServer = createRelayServer({ fetchImpl: mockFetch });
    await new Promise((resolve) => activeServer.listen(0, '127.0.0.1', resolve));
    const port = activeServer.address().port;
    const base = `http://127.0.0.1:${port}`;

    // 1. Health check + CORS
    const healthRes = await fetch(`${base}/api/health`);
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get('access-control-allow-origin')).toBe('*');
    const healthJson = await healthRes.json();
    expect(healthJson.ok).toBe(true);

    // 2. Missing token guard returns 400
    const noTokenRes = await fetch(`${base}/api/telegram/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatId: 123, text: 'hello' }),
    });
    expect(noTokenRes.status).toBe(400);

    // 3. Poll incoming messages via /api/telegram/poll
    const pollRes = await fetch(`${base}/api/telegram/poll`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Telegram-Bot-Token': 'test-token-123',
      },
      body: JSON.stringify({ limit: 10 }),
    });
    const pollJson = await pollRes.json();
    expect(pollRes.status).toBe(200);
    expect(pollJson.ok).toBe(true);
    expect(pollJson.threads).toHaveLength(1);
    expect(pollJson.threads[0].priority).toBe('P1');

    // 4. Send reply via /api/telegram/send
    const sendRes = await fetch(`${base}/api/telegram/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Telegram-Bot-Token': 'test-token-123',
      },
      body: JSON.stringify({
        chatId: -10077,
        text: 'Approved rollback v2.14.2',
        replyToMessageId: 88,
      }),
    });
    const sendJson = await sendRes.json();
    expect(sendRes.status).toBe(200);
    expect(sendJson.ok).toBe(true);
    expect(sendJson.messageId).toBe(905);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.telegram.org/bottest-token-123/sendMessage',
      expect.objectContaining({ method: 'POST' }),
    );
  });
});
