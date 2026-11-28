import { describe, expect, it, vi } from 'vitest';
import {
  createAbortedAuditEntry,
  dispatchTelegramReply,
  formatTelegramSendRequest,
  pollTelegramThreads,
} from './client';

describe('Telegram Client Connector (Demo + Live Relay Mode)', () => {
  it('formats Telegram Bot API sendMessage payload with optional reply_to_message_id', () => {
    expect(
      formatTelegramSendRequest({
        chatId: 84219031,
        text: '  Confirmed — signing now.  ',
        replyToMessageId: 4091,
      }),
    ).toEqual({
      chat_id: 84219031,
      text: 'Confirmed — signing now.',
      reply_to_message_id: 4091,
    });
  });

  it('dispatches verifiable synthetic Telegram receipts in Instant Demo Mode', async () => {
    const res = await dispatchTelegramReply({
      mode: 'demo',
      chatId: 84219031,
      text: 'Confirmed — sending memo in 10m.',
      replyToMessageId: 4091,
    });

    expect(res.ok).toBe(true);
    expect(res.mode).toBe('demo');
    expect(res.telegramMessageId).toBeGreaterThan(90000);
    expect(res.audit.status).toBe('ok');
    expect(res.audit.request).toMatchObject({
      chat_id: 84219031,
      text: 'Confirmed — sending memo in 10m.',
    });
  });

  it('dispatches live relay requests via /api/telegram/send and polls /api/telegram/poll', async () => {
    const fakeFetch = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).endsWith('/api/telegram/send')) {
        return new Response(
          JSON.stringify({
            ok: true,
            messageId: 7771,
            sentAt: '2026-11-29T10:00:00.000Z',
            telegramResponse: { ok: true, message_id: 7771 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          threads: [],
          nextOffset: 102,
          rawUpdateCount: 0,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const sendRes = await dispatchTelegramReply(
      {
        mode: 'live',
        chatId: 12345,
        text: 'Ship it!',
        liveConfig: { relayUrl: 'http://127.0.0.1:8787', botToken: 'secret' },
      },
      fakeFetch as unknown as typeof fetch,
    );
    expect(sendRes.ok).toBe(true);
    expect(sendRes.telegramMessageId).toBe(7771);
    expect(sendRes.audit.mode).toBe('live');

    const pollRes = await pollTelegramThreads(
      { relayUrl: 'http://127.0.0.1:8787', botToken: 'secret' },
      100,
      fakeFetch as unknown as typeof fetch,
    );
    expect(pollRes.ok).toBe(true);
    expect(pollRes.nextOffset).toBe(102);
  });

  it('records explicit ABORTED audit entries when the 3-second Safety Guard cancels dispatch', () => {
    const aborted = createAbortedAuditEntry({
      mode: 'demo',
      chatId: 84219031,
      text: 'Oops accidental tap',
      reason: 'Aborted by R1 double-tap',
    });

    expect(aborted.status).toBe('aborted');
    expect(aborted.response).toMatchObject({ dispatched: false });
  });
});
