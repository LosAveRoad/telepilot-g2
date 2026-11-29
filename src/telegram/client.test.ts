import { describe, expect, it, vi } from 'vitest';
import {
  createAbortedAuditEntry,
  dispatchTelegramReply,
  formatTelegramSendRequest,
  mtprotoFetchDialogs,
  mtprotoSendCode,
  pollTelegramThreads,
} from './client';

describe('Telegram Client Connector (MTProto + Bot API + Sample Mode)', () => {
  it('formats Telegram sendMessage payload with optional reply_to_message_id', () => {
    expect(
      formatTelegramSendRequest({
        chatId: 84219031,
        text: '  Confirmed — approving now.  ',
        replyToMessageId: 4091,
      }),
    ).toEqual({
      chat_id: 84219031,
      text: 'Confirmed — approving now.',
      reply_to_message_id: 4091,
    });
  });

  it('routes MTProto personal sends through /api/mtproto/send and auth through /api/mtproto/*', async () => {
    const fakeFetch = vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.endsWith('/api/mtproto/send-code')) {
        return new Response(JSON.stringify({ ok: true, authId: 'a1', isCodeViaApp: true }), {
          status: 200,
        });
      }
      if (u.includes('/api/mtproto/dialogs')) {
        return new Response(JSON.stringify({ ok: true, threads: [] }), { status: 200 });
      }
      if (u.endsWith('/api/mtproto/send')) {
        return new Response(
          JSON.stringify({ ok: true, messageId: 5511, sentAt: '2026-11-29T10:00:00.000Z' }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: false }), { status: 404 });
    });

    const codeRes = await mtprotoSendCode(
      'http://127.0.0.1:8787',
      { apiId: 12345, apiHash: 'abc', phoneNumber: '+14155550199' },
      fakeFetch as unknown as typeof fetch,
    );
    expect(codeRes.ok).toBe(true);

    const dialogsRes = await mtprotoFetchDialogs(
      'http://127.0.0.1:8787',
      20,
      fakeFetch as unknown as typeof fetch,
    );
    expect(dialogsRes.ok).toBe(true);

    const sendRes = await dispatchTelegramReply(
      {
        mode: 'live',
        transport: 'mtproto',
        chatId: '777',
        text: 'On my way',
        liveConfig: { relayUrl: 'http://127.0.0.1:8787', botToken: '' },
      },
      fakeFetch as unknown as typeof fetch,
    );
    expect(sendRes.ok).toBe(true);
    expect(sendRes.telegramMessageId).toBe(5511);
    expect(sendRes.audit.endpoint).toBe('POST /api/mtproto/send');
  });

  it('dispatches live Bot API requests via /api/telegram/send and polls /api/telegram/poll', async () => {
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
        transport: 'bot',
        chatId: 12345,
        text: 'Ship it!',
        liveConfig: { relayUrl: 'http://127.0.0.1:8787', botToken: 'secret' },
      },
      fakeFetch as unknown as typeof fetch,
    );
    expect(sendRes.ok).toBe(true);
    expect(sendRes.telegramMessageId).toBe(7771);

    const pollRes = await pollTelegramThreads(
      { relayUrl: 'http://127.0.0.1:8787', botToken: 'secret' },
      100,
      fakeFetch as unknown as typeof fetch,
    );
    expect(pollRes.ok).toBe(true);
    expect(pollRes.nextOffset).toBe(102);
  });

  it('records aborted entries cleanly when Tap-to-Undo cancels dispatch', () => {
    const aborted = createAbortedAuditEntry({
      mode: 'demo',
      chatId: 84219031,
      text: 'Accidental tap',
      reason: 'Cancelled by double-tap',
    });

    expect(aborted.status).toBe('aborted');
    expect(aborted.response).toMatchObject({ dispatched: false });
  });
});
