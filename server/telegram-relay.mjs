import http from 'node:http';
import { pathToFileURL } from 'node:url';

const TELEGRAM_API_BASE = 'https://api.telegram.org';
const DEFAULT_PORT = Number(process.env.PORT || 8787);
const DEFAULT_HOST = process.env.HOST || '127.0.0.1';

export function buildCorsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Telegram-Bot-Token',
    'Content-Type': 'application/json; charset=utf-8',
  };
}

export function classifyPriority(text = '', chatType = 'private') {
  const lower = String(text).toLowerCase();
  if (
    /\b(p0|p1|urgent|incident|outage|rollback|alert|asap|emergency|wire|tranche|deadline)\b/.test(
      lower,
    )
  ) {
    return {
      priority: 'P1',
      category: /\b(incident|outage|rollback|alert|latency|p99|server|deploy)\b/.test(lower)
        ? 'INCIDENT'
        : 'DEAL',
    };
  }
  if (/\b(contract|msa|docusign|sign|legal|invoice|pr\s*#?\d+|merge|review|approve)\b/.test(lower)) {
    return {
      priority: 'P2',
      category: /\b(pr\s*#?\d+|merge|review|ci|build)\b/.test(lower) ? 'REVIEW' : 'CONTRACT',
    };
  }
  if (chatType === 'private') {
    return { priority: 'P2', category: 'DEAL' };
  }
  return { priority: 'P3', category: 'MONITOR' };
}

export function buildSendMessagePayload({ chatId, text, replyToMessageId, parseMode }) {
  const payload = {
    chat_id: chatId,
    text: String(text || '').trim(),
  };
  if (replyToMessageId !== undefined && replyToMessageId !== null) {
    payload.reply_to_message_id = Number(replyToMessageId);
  }
  if (parseMode) {
    payload.parse_mode = parseMode;
  }
  return payload;
}

/**
 * Normalizes Telegram Bot API `getUpdates` responses into glanceable TelePilot G2 threads.
 */
export function normalizeTelegramUpdates(updates = []) {
  const byChat = new Map();
  let highestUpdateId = 0;

  for (const update of updates) {
    if (typeof update?.update_id === 'number' && update.update_id > highestUpdateId) {
      highestUpdateId = update.update_id;
    }
    const msg = update?.message || update?.edited_message || update?.channel_post;
    if (!msg || !msg.chat) continue;
    const text = msg.text || msg.caption || '';
    if (!text.trim()) continue;

    const chatId = msg.chat.id;
    const chatType =
      msg.chat.type === 'private'
        ? 'private'
        : msg.chat.type === 'channel'
          ? 'bot'
          : 'group';

    const senderName =
      [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ') ||
      msg.chat.title ||
      'Telegram User';
    const senderHandle = msg.from?.username
      ? `@${msg.from.username}`
      : msg.chat.username
        ? `@${msg.chat.username}`
        : `chat:${chatId}`;

    const { priority, category } = classifyPriority(text, chatType);
    const date = msg.date ? new Date(msg.date * 1000) : new Date();
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');

    const normalizedMsg = {
      id: `tg-live-${msg.message_id}`,
      telegramMessageId: msg.message_id,
      sender: senderName,
      direction: 'inbound',
      text,
      timestamp: `${hh}:${mm}`,
      via: 'telegram',
    };

    const existing = byChat.get(chatId);
    if (existing) {
      existing.messages.push(normalizedMsg);
      existing.unreadCount += 1;
      existing.summary = text.slice(0, 72);
      if (priority === 'P1') existing.priority = 'P1';
    } else {
      byChat.set(chatId, {
        id: `live-chat-${chatId}`,
        chatId,
        chatTitle: msg.chat.title || senderName,
        chatType,
        senderName,
        senderHandle,
        priority,
        category,
        unreadCount: 1,
        receivedAt: `${hh}:${mm}`,
        summary: text.slice(0, 72),
        status: 'pending',
        messages: [normalizedMsg],
        actions: [
          {
            id: `live-act-1-${chatId}`,
            label: 'Confirmed — on it now',
            replyText: 'Confirmed — on it now, will follow up shortly.',
            kind: 'quick_reply',
          },
          {
            id: `live-act-2-${chatId}`,
            label: 'Need 15m — stepping out',
            replyText: 'Saw this on my glasses — give me 15 minutes and I will reply in full.',
            kind: 'quick_reply',
          },
          {
            id: `live-act-voice-${chatId}`,
            label: 'Voice Reply (G2 Mic)',
            replyText: '',
            kind: 'voice_reply',
          },
          {
            id: `live-act-snooze-${chatId}`,
            label: 'Snooze -> Next Priority',
            replyText: '',
            kind: 'snooze',
          },
        ],
      });
    }
  }

  const priorityRank = { P1: 0, P2: 1, P3: 2 };
  const threads = Array.from(byChat.values()).sort(
    (a, b) => (priorityRank[a.priority] ?? 9) - (priorityRank[b.priority] ?? 9),
  );

  return {
    threads,
    nextOffset: highestUpdateId > 0 ? highestUpdateId + 1 : undefined,
    rawUpdateCount: updates.length,
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function resolveBotToken(req, body) {
  const headerToken = req.headers['x-telegram-bot-token'];
  const token =
    (typeof headerToken === 'string' && headerToken.trim()) ||
    (typeof body?.botToken === 'string' && body.botToken.trim()) ||
    (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  return token;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, buildCorsHeaders());
  res.end(JSON.stringify(payload));
}

export function createRelayServer({ fetchImpl = globalThis.fetch } = {}) {
  const startedAt = Date.now();

  return http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, buildCorsHeaders());
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://127.0.0.1');

    if (req.method === 'GET' && url.pathname === '/api/health') {
      sendJson(res, 200, {
        ok: true,
        service: 'telepilot-g2-telegram-relay',
        version: '1.0.0',
        uptimeSec: Math.round((Date.now() - startedAt) / 1000),
        hasEnvToken: Boolean(process.env.TELEGRAM_BOT_TOKEN),
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/telegram/verify') {
      try {
        const body = await readJsonBody(req);
        const token = resolveBotToken(req, body);
        if (!token) {
          sendJson(res, 400, {
            ok: false,
            error: 'Missing Telegram Bot Token. Pass X-Telegram-Bot-Token header or set TELEGRAM_BOT_TOKEN.',
          });
          return;
        }

        const tgRes = await fetchImpl(`${TELEGRAM_API_BASE}/bot${token}/getMe`);
        const tgData = await tgRes.json();
        if (!tgRes.ok || !tgData?.ok) {
          sendJson(res, 502, {
            ok: false,
            error: tgData?.description || 'Telegram getMe failed',
          });
          return;
        }

        sendJson(res, 200, {
          ok: true,
          bot: {
            id: tgData.result.id,
            username: tgData.result.username,
            firstName: tgData.result.first_name,
          },
        });
      } catch (err) {
        sendJson(res, 500, {
          ok: false,
          error: err instanceof Error ? err.message : 'Relay verify error',
        });
      }
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/telegram/poll') {
      try {
        const body = await readJsonBody(req);
        const token = resolveBotToken(req, body);
        if (!token) {
          sendJson(res, 400, {
            ok: false,
            error: 'Missing Telegram Bot Token for getUpdates.',
          });
          return;
        }

        const query = new URLSearchParams();
        if (body.offset !== undefined) query.set('offset', String(body.offset));
        query.set('limit', String(Math.min(50, Number(body.limit || 20))));
        query.set('timeout', String(Math.min(10, Number(body.timeout || 0))));

        const tgRes = await fetchImpl(
          `${TELEGRAM_API_BASE}/bot${token}/getUpdates?${query.toString()}`,
        );
        const tgData = await tgRes.json();
        if (!tgRes.ok || !tgData?.ok) {
          sendJson(res, 502, {
            ok: false,
            error: tgData?.description || 'Telegram getUpdates failed',
          });
          return;
        }

        const normalized = normalizeTelegramUpdates(tgData.result || []);
        sendJson(res, 200, {
          ok: true,
          ...normalized,
          telegramEndpoint: '/bot<redacted>/getUpdates',
        });
      } catch (err) {
        sendJson(res, 500, {
          ok: false,
          error: err instanceof Error ? err.message : 'Relay poll error',
        });
      }
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/telegram/send') {
      try {
        const body = await readJsonBody(req);
        const token = resolveBotToken(req, body);
        if (!token) {
          sendJson(res, 400, {
            ok: false,
            error: 'Missing Telegram Bot Token for sendMessage.',
          });
          return;
        }
        if (body.chatId === undefined || !String(body.text || '').trim()) {
          sendJson(res, 400, {
            ok: false,
            error: 'Both chatId and non-empty text are required.',
          });
          return;
        }

        const payload = buildSendMessagePayload({
          chatId: body.chatId,
          text: body.text,
          replyToMessageId: body.replyToMessageId,
          parseMode: body.parseMode,
        });

        const tgRes = await fetchImpl(`${TELEGRAM_API_BASE}/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const tgData = await tgRes.json();
        if (!tgRes.ok || !tgData?.ok) {
          sendJson(res, 502, {
            ok: false,
            error: tgData?.description || 'Telegram sendMessage failed',
          });
          return;
        }

        sendJson(res, 200, {
          ok: true,
          messageId: tgData.result.message_id,
          chatId: tgData.result.chat?.id ?? body.chatId,
          sentAt: new Date((tgData.result.date || Date.now() / 1000) * 1000).toISOString(),
          telegramEndpoint: '/bot<redacted>/sendMessage',
          telegramResponse: {
            ok: true,
            message_id: tgData.result.message_id,
            chat_id: tgData.result.chat?.id ?? body.chatId,
          },
        });
      } catch (err) {
        sendJson(res, 500, {
          ok: false,
          error: err instanceof Error ? err.message : 'Relay sendMessage error',
        });
      }
      return;
    }

    sendJson(res, 404, {
      ok: false,
      error: `Route not found: ${req.method} ${url.pathname}`,
    });
  });
}

const isDirectEntry =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectEntry) {
  const server = createRelayServer();
  server.listen(DEFAULT_PORT, DEFAULT_HOST, () => {
    console.log(
      `[TelePilot G2 Relay] Listening on http://${DEFAULT_HOST}:${DEFAULT_PORT} (GET /api/health, POST /api/telegram/poll, POST /api/telegram/send)`,
    );
  });
}
