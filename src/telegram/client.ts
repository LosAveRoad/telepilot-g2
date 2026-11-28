import type { TelegramAuditEntry, TelegramThread } from '../types/telepilot';

export interface LiveRelayConfig {
  relayUrl: string;
  botToken: string; // Kept strictly in memory; never bundled or saved to localStorage
}

export interface SendMessageParams {
  mode: 'demo' | 'live';
  chatId: string | number;
  text: string;
  replyToMessageId?: number;
  liveConfig?: LiveRelayConfig;
}

export interface SendMessageResult {
  ok: boolean;
  mode: 'demo' | 'live';
  telegramMessageId: number;
  sentAt: string;
  error?: string;
  audit: TelegramAuditEntry;
}

export interface PollThreadsResult {
  ok: boolean;
  threads: TelegramThread[];
  nextOffset?: number;
  error?: string;
  audit: TelegramAuditEntry;
}

let tgAuditSeq = 1;
let demoMsgId = 90001;

function nextAuditId(): string {
  tgAuditSeq += 1;
  return `tg-${Date.now()}-${tgAuditSeq}`;
}

export function formatTelegramSendRequest(params: {
  chatId: string | number;
  text: string;
  replyToMessageId?: number;
}): Record<string, unknown> {
  const req: Record<string, unknown> = {
    chat_id: params.chatId,
    text: params.text.trim(),
  };
  if (params.replyToMessageId !== undefined) {
    req.reply_to_message_id = params.replyToMessageId;
  }
  return req;
}

export function createAbortedAuditEntry(params: {
  mode: 'demo' | 'live';
  chatId: string | number;
  text: string;
  reason: string;
}): TelegramAuditEntry {
  return {
    id: nextAuditId(),
    timestamp: new Date().toISOString(),
    mode: params.mode,
    endpoint: 'POST /bot<token>/sendMessage [ABORTED BY 3s GUARD]',
    status: 'aborted',
    latencyMs: 0,
    request: formatTelegramSendRequest({
      chatId: params.chatId,
      text: params.text,
    }),
    response: {
      dispatched: false,
      reason: params.reason,
    },
  };
}

export async function checkRelayHealth(
  relayUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; service?: string; hasEnvToken?: boolean; error?: string }> {
  try {
    const cleanBase = relayUrl.replace(/\/+$/, '');
    const res = await fetchImpl(`${cleanBase}/api/health`);
    const data = (await res.json()) as {
      ok?: boolean;
      service?: string;
      hasEnvToken?: boolean;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || `HTTP ${res.status}` };
    }
    return {
      ok: true,
      service: data.service,
      hasEnvToken: data.hasEnvToken,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach relay',
    };
  }
}

export async function verifyTelegramBot(
  liveConfig: LiveRelayConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; botUsername?: string; error?: string }> {
  try {
    const cleanBase = liveConfig.relayUrl.replace(/\/+$/, '');
    const res = await fetchImpl(`${cleanBase}/api/telegram/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(liveConfig.botToken ? { 'X-Telegram-Bot-Token': liveConfig.botToken } : {}),
      },
      body: JSON.stringify({}),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      bot?: { username?: string };
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || `HTTP ${res.status}` };
    }
    return { ok: true, botUsername: data.bot?.username };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Bot verification failed',
    };
  }
}

export async function pollTelegramThreads(
  liveConfig: LiveRelayConfig,
  offset?: number,
  fetchImpl: typeof fetch = fetch,
): Promise<PollThreadsResult> {
  const started = performance.now();
  const cleanBase = liveConfig.relayUrl.replace(/\/+$/, '');
  const reqBody: Record<string, unknown> = { limit: 20, timeout: 0 };
  if (offset !== undefined) reqBody.offset = offset;

  try {
    const res = await fetchImpl(`${cleanBase}/api/telegram/poll`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(liveConfig.botToken ? { 'X-Telegram-Bot-Token': liveConfig.botToken } : {}),
      },
      body: JSON.stringify(reqBody),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      threads?: TelegramThread[];
      nextOffset?: number;
      rawUpdateCount?: number;
      error?: string;
    };
    const latencyMs = Math.max(1, Math.round(performance.now() - started));

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        threads: [],
        error: data.error || `HTTP ${res.status}`,
        audit: {
          id: nextAuditId(),
          timestamp: new Date().toISOString(),
          mode: 'live',
          endpoint: 'POST /api/telegram/poll -> getUpdates',
          status: 'error',
          latencyMs,
          request: reqBody,
          response: { error: data.error || `HTTP ${res.status}` },
        },
      };
    }

    const threads = data.threads ?? [];
    return {
      ok: true,
      threads,
      nextOffset: data.nextOffset,
      audit: {
        id: nextAuditId(),
        timestamp: new Date().toISOString(),
        mode: 'live',
        endpoint: 'POST /api/telegram/poll -> getUpdates',
        status: 'ok',
        latencyMs,
        request: reqBody,
        response: {
          ok: true,
          rawUpdateCount: data.rawUpdateCount ?? threads.length,
          normalizedThreads: threads.length,
          nextOffset: data.nextOffset ?? null,
        },
      },
    };
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    const message = err instanceof Error ? err.message : 'Relay network error';
    return {
      ok: false,
      threads: [],
      error: message,
      audit: {
        id: nextAuditId(),
        timestamp: new Date().toISOString(),
        mode: 'live',
        endpoint: 'POST /api/telegram/poll -> getUpdates',
        status: 'error',
        latencyMs,
        request: reqBody,
        response: { error: message },
      },
    };
  }
}

export async function dispatchTelegramReply(
  params: SendMessageParams,
  fetchImpl: typeof fetch = fetch,
): Promise<SendMessageResult> {
  const started = performance.now();
  const telegramPayload = formatTelegramSendRequest({
    chatId: params.chatId,
    text: params.text,
    replyToMessageId: params.replyToMessageId,
  });

  if (params.mode === 'demo' || !params.liveConfig) {
    demoMsgId += 1;
    const sentAt = new Date().toISOString();
    const latencyMs = Math.max(12, Math.round(performance.now() - started + 28));
    const responsePayload = {
      ok: true,
      result: {
        message_id: demoMsgId,
        chat: { id: params.chatId },
        date: Math.floor(Date.now() / 1000),
        text: params.text.trim(),
      },
    };
    return {
      ok: true,
      mode: 'demo',
      telegramMessageId: demoMsgId,
      sentAt,
      audit: {
        id: nextAuditId(),
        timestamp: sentAt,
        mode: 'demo',
        endpoint: 'POST https://api.telegram.org/bot<demo>/sendMessage',
        status: 'ok',
        latencyMs,
        request: telegramPayload,
        response: responsePayload,
      },
    };
  }

  const cleanBase = params.liveConfig.relayUrl.replace(/\/+$/, '');
  try {
    const res = await fetchImpl(`${cleanBase}/api/telegram/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(params.liveConfig.botToken
          ? { 'X-Telegram-Bot-Token': params.liveConfig.botToken }
          : {}),
      },
      body: JSON.stringify({
        chatId: params.chatId,
        text: params.text.trim(),
        replyToMessageId: params.replyToMessageId,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      messageId?: number;
      sentAt?: string;
      telegramResponse?: Record<string, unknown>;
      error?: string;
    };
    const latencyMs = Math.max(1, Math.round(performance.now() - started));

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        mode: 'live',
        telegramMessageId: 0,
        sentAt: new Date().toISOString(),
        error: data.error || `HTTP ${res.status}`,
        audit: {
          id: nextAuditId(),
          timestamp: new Date().toISOString(),
          mode: 'live',
          endpoint: 'POST /api/telegram/send -> sendMessage',
          status: 'error',
          latencyMs,
          request: telegramPayload,
          response: { ok: false, error: data.error || `HTTP ${res.status}` },
        },
      };
    }

    const sentAt = data.sentAt || new Date().toISOString();
    return {
      ok: true,
      mode: 'live',
      telegramMessageId: data.messageId ?? Date.now(),
      sentAt,
      audit: {
        id: nextAuditId(),
        timestamp: sentAt,
        mode: 'live',
        endpoint: 'POST /api/telegram/send -> sendMessage',
        status: 'ok',
        latencyMs,
        request: telegramPayload,
        response: data.telegramResponse ?? { ok: true, message_id: data.messageId },
      },
    };
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    const message = err instanceof Error ? err.message : 'Relay send error';
    return {
      ok: false,
      mode: 'live',
      telegramMessageId: 0,
      sentAt: new Date().toISOString(),
      error: message,
      audit: {
        id: nextAuditId(),
        timestamp: new Date().toISOString(),
        mode: 'live',
        endpoint: 'POST /api/telegram/send -> sendMessage',
        status: 'error',
        latencyMs,
        request: telegramPayload,
        response: { ok: false, error: message },
      },
    };
  }
}
