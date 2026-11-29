import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { Api, TelegramClient, password as gramPassword, sessions as gramSessions } from 'telegram';

const execFileAsync = promisify(execFile);
const { StringSession } = gramSessions;

const TELEGRAM_API_BASE = 'https://api.telegram.org';
const GROQ_TRANSCRIBE_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const OPENAI_TRANSCRIBE_URL = 'https://api.openai.com/v1/audio/transcriptions';
const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENAI_CHAT_URL = 'https://api.openai.com/v1/chat/completions';

const DEFAULT_PORT = Number(process.env.PORT || 8787);
const DEFAULT_HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY_BYTES = 12 * 1024 * 1024; // 12MB for audio uploads

export function buildCorsHeaders(origin) {
  const allowedOrigin =
    origin &&
    /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$|^capacitor:\/\/|^evenhub:\/\//i.test(origin)
      ? origin
      : '*';

  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Telegram-Bot-Token, X-Groq-Api-Key, X-OpenAI-Api-Key, X-OpenRouter-Api-Key',
    'Content-Type': 'application/json; charset=utf-8',
  };
}

export function classifyPriority(text = '', chatType = 'private') {
  const lower = String(text).toLowerCase();
  if (
    /\b(p0|p1|urgent|incident|outage|rollback|alert|asap|emergency|wire|tranche|deadline|invoice|p99|latency)\b/.test(
      lower,
    )
  ) {
    return {
      priority: 'P1',
      category: /\b(incident|outage|rollback|alert|latency|p99|server|deploy|api)\b/.test(lower)
        ? 'INCIDENT'
        : 'DEAL',
    };
  }
  if (/\b(contract|msa|docusign|sign|legal|pr\s*#?\d+|merge|review|approve|build|ci)\b/.test(lower)) {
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

export function buildDefaultActions(chatId, category) {
  if (category === 'INCIDENT') {
    return [
      {
        id: `act-${chatId}-1`,
        label: 'Approve rollback now',
        replyText: 'Approved — go ahead with the rollback and update me once p99 recovers.',
        kind: 'quick_reply',
      },
      {
        id: `act-${chatId}-2`,
        label: 'Hold 5m — checking',
        replyText: 'Hold for 5 minutes while I check the traces.',
        kind: 'quick_reply',
      },
      {
        id: `act-${chatId}-voice`,
        label: 'Dictate reply (G2 Mic)',
        replyText: '',
        kind: 'voice_reply',
      },
      {
        id: `act-${chatId}-snooze`,
        label: 'Next thread',
        replyText: '',
        kind: 'snooze',
      },
    ];
  }
  if (category === 'REVIEW') {
    return [
      {
        id: `act-${chatId}-1`,
        label: 'LGTM — merge now',
        replyText: 'LGTM — go ahead and merge to main.',
        kind: 'quick_reply',
      },
      {
        id: `act-${chatId}-2`,
        label: 'Hold until later',
        replyText: 'Looks good — let us hold the merge until our check-in.',
        kind: 'quick_reply',
      },
      {
        id: `act-${chatId}-voice`,
        label: 'Dictate reply (G2 Mic)',
        replyText: '',
        kind: 'voice_reply',
      },
      {
        id: `act-${chatId}-snooze`,
        label: 'Next thread',
        replyText: '',
        kind: 'snooze',
      },
    ];
  }
  return [
    {
      id: `act-${chatId}-1`,
      label: 'Confirmed — on it',
      replyText: 'Confirmed — on it now, will follow up shortly.',
      kind: 'quick_reply',
    },
    {
      id: `act-${chatId}-2`,
      label: 'Need 15m — stepping out',
      replyText: 'Saw this on my glasses — give me 15 minutes and I will reply in full.',
      kind: 'quick_reply',
    },
    {
      id: `act-${chatId}-voice`,
      label: 'Dictate reply (G2 Mic)',
      replyText: '',
      kind: 'voice_reply',
    },
    {
      id: `act-${chatId}-snooze`,
      label: 'Next thread',
      replyText: '',
      kind: 'snooze',
    },
  ];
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
 * Encodes raw 16kHz signed 16-bit little-endian mono PCM bytes into a standard 44-byte RIFF/WAVE Buffer.
 */
export function encodePcm16ToWavBuffer(pcmBuffer, sampleRate = 16000, numChannels = 1) {
  const pcm = Buffer.isBuffer(pcmBuffer) ? pcmBuffer : Buffer.from(pcmBuffer);
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);

  header.write('RIFF', 0, 4, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 4, 'ascii');
  header.write('fmt ', 12, 4, 'ascii');
  header.writeUInt32LE(16, 16); // PCM subchunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 4, 'ascii');
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

/**
 * Deterministic voice intent & concise G2 reply drafter (used offline or as fallback).
 */
export function parseVoiceIntentDeterministic(transcript = '', context = {}) {
  const cleaned = String(transcript || '').trim();
  const lower = cleaned.toLowerCase();

  if (/^(?:cancel|abort|stop|undo|don'?t send|never\s?mind)\b/.test(lower) || /\b(?:cancel send|abort send|undo send)\b/.test(lower)) {
    return { intent: 'cancel', replyDraft: '', suggestions: [] };
  }
  if (/^(?:next|skip|snooze|next thread|next message|pass)\b/.test(lower)) {
    return { intent: 'next', replyDraft: '', suggestions: [] };
  }
  if (/^(?:unlock|reveal|show numbers|show amounts|unmask)\b/.test(lower)) {
    return { intent: 'reveal', replyDraft: '', suggestions: [] };
  }
  if (/^(?:lock|mask|hide|privacy|eyes only)\b/.test(lower)) {
    return { intent: 'hide', replyDraft: '', suggestions: [] };
  }

  let draft = cleaned
    .replace(/^(?:hey\s+telepilot|telepilot)[,\s]+/i, '')
    .replace(/^(?:reply|respond|send|say|message)\s+(?:to\s+[\w@]+\s+)?(?:that\s+)?/i, '')
    .replace(/^tell\s+(?:him|her|them|[\w@]+)\s+(?:that\s+)?/i, '')
    .trim();

  if (!draft) draft = cleaned;
  if (draft.length > 0) {
    draft = draft.charAt(0).toUpperCase() + draft.slice(1);
  }
  if (draft.length > 60 && context.compactForG2) {
    draft = `${draft.slice(0, 57).trimEnd()}...`;
  }

  return {
    intent: 'send',
    replyDraft: draft,
    suggestions: draft ? [draft] : [],
  };
}

/**
 * Normalizes Telegram Bot API `getUpdates` responses into TelePilot G2 threads.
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
      id: `tg-bot-${msg.message_id}`,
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
        id: `bot-chat-${chatId}`,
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
        transport: 'bot',
        messages: [normalizedMsg],
        actions: buildDefaultActions(chatId, category),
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

/**
 * Normalizes GramJS `client.getDialogs()` items into TelePilot G2 threads with P1/P2/P3 triage.
 */
export function normalizeMtprotoDialogs(dialogs = []) {
  const threads = [];

  for (const dialog of dialogs) {
    const message = dialog?.message;
    const text = String(message?.message || message?.text || '').trim();
    if (!text) continue;

    const entity = dialog.entity || {};
    const rawId = dialog.id ?? entity.id;
    if (rawId === undefined || rawId === null) continue;
    const peerId = String(rawId);

    const isGroup = Boolean(dialog.isGroup || dialog.isChannel);
    const chatType = dialog.isChannel && !dialog.isGroup ? 'bot' : isGroup ? 'group' : 'private';

    const title =
      dialog.title ||
      dialog.name ||
      [entity.firstName, entity.lastName].filter(Boolean).join(' ') ||
      `Chat ${peerId}`;
    const username = entity.username ? `@${entity.username}` : `id:${peerId}`;

    const { priority, category } = classifyPriority(text, chatType);
    const tsSec = typeof message?.date === 'number' ? message.date : Math.floor(Date.now() / 1000);
    const date = new Date(tsSec * 1000);
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    const msgId = Number(message?.id || 1);
    const direction = message?.out ? 'outbound' : 'inbound';

    threads.push({
      id: `mtproto-${peerId}`,
      chatId: peerId,
      chatTitle: title,
      chatType,
      senderName: title,
      senderHandle: username,
      priority,
      category,
      unreadCount: Number(dialog.unreadCount || (direction === 'inbound' ? 1 : 0)),
      receivedAt: `${hh}:${mm}`,
      summary: text.slice(0, 72),
      status: direction === 'outbound' ? 'replied' : 'pending',
      transport: 'mtproto',
      messages: [
        {
          id: `mt-${peerId}-${msgId}`,
          telegramMessageId: msgId,
          sender: direction === 'outbound' ? 'You' : title,
          direction,
          text,
          timestamp: `${hh}:${mm}`,
          via: 'telegram',
        },
      ],
      actions: buildDefaultActions(peerId, category),
    });
  }

  const priorityRank = { P1: 0, P2: 1, P3: 2 };
  threads.sort((a, b) => (priorityRank[a.priority] ?? 9) - (priorityRank[b.priority] ?? 9));
  return threads;
}

function serializeGramUser(me) {
  if (!me) return null;
  return {
    id: String(me.id ?? ''),
    firstName: me.firstName || '',
    lastName: me.lastName || '',
    username: me.username || '',
    phone: me.phone || '',
  };
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Payload too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJsonBody(req) {
  const buf = await readRawBody(req);
  const raw = buf.toString('utf8');
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('Invalid JSON body');
  }
}

function resolveBotToken(req, body) {
  const headerToken = req.headers['x-telegram-bot-token'];
  return (
    (typeof headerToken === 'string' && headerToken.trim()) ||
    (typeof body?.botToken === 'string' && body.botToken.trim()) ||
    (process.env.TELEGRAM_BOT_TOKEN || '').trim()
  );
}

function sendJson(res, req, statusCode, payload) {
  res.writeHead(statusCode, buildCorsHeaders(req.headers.origin));
  res.end(JSON.stringify(payload));
}

async function defaultCreateMtprotoClient({ apiId, apiHash, sessionString = '' }) {
  const client = new TelegramClient(
    new StringSession(sessionString),
    Number(apiId),
    String(apiHash),
    { connectionRetries: 3 },
  );
  client.setLogLevel('none');
  return client;
}

async function tryLocalWhisperCli(wavBuffer) {
  const candidates = ['whisper-cli', 'whisper'];
  let foundBin = null;
  for (const bin of candidates) {
    try {
      await execFileAsync('which', [bin]);
      foundBin = bin;
      break;
    } catch {
      // keep checking
    }
  }
  if (!foundBin) return null;

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'telepilot-stt-'));
  const wavPath = path.join(tmpDir, 'input.wav');
  try {
    await fs.writeFile(wavPath, wavBuffer);
    if (foundBin === 'whisper-cli') {
      const { stdout } = await execFileAsync('whisper-cli', ['-f', wavPath, '--no-timestamps'], {
        timeout: 25000,
      });
      return String(stdout || '').trim();
    }
    await execFileAsync('whisper', [wavPath, '--model', 'tiny', '--output_format', 'txt', '--output_dir', tmpDir], {
      timeout: 30000,
    });
    const txtPath = path.join(tmpDir, 'input.txt');
    const txt = await fs.readFile(txtPath, 'utf8').catch(() => '');
    return txt.trim();
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

export function createRelayServer({
  fetchImpl = globalThis.fetch,
  createMtprotoClient = defaultCreateMtprotoClient,
  localWhisperRunner = tryLocalWhisperCli,
  env = process.env,
} = {}) {
  const startedAt = Date.now();
  const pendingAuth = new Map(); // authId -> { client, apiId, apiHash, phoneNumber, phoneCodeHash, createdAt }
  let activeMtproto = null; // { client, user, sessionString, apiId }

  const getSttEngineName = () => {
    if (env.GROQ_API_KEY) return 'groq';
    if (env.OPENAI_API_KEY) return 'openai';
    return 'local_or_browser';
  };

  const getLlmEngineName = () => {
    if (env.OPENROUTER_API_KEY) return 'openrouter';
    if (env.OPENAI_API_KEY) return 'openai';
    return 'deterministic';
  };

  return http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, buildCorsHeaders(req.headers.origin));
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://127.0.0.1');

    // ---------------- HEALTH ----------------
    if (req.method === 'GET' && url.pathname === '/api/health') {
      sendJson(res, req, 200, {
        ok: true,
        service: 'telepilot-g2-relay',
        version: '2.0.0',
        uptimeSec: Math.round((Date.now() - startedAt) / 1000),
        hasEnvToken: Boolean(env.TELEGRAM_BOT_TOKEN),
        mtprotoConnected: Boolean(activeMtproto?.client),
        mtprotoUser: activeMtproto?.user ?? null,
        sttEngine: getSttEngineName(),
        llmEngine: getLlmEngineName(),
        timestamp: new Date().toISOString(),
      });
      return;
    }

    // ---------------- MTPROTO PERSONAL ACCOUNT ----------------
    if (req.method === 'POST' && url.pathname === '/api/mtproto/send-code') {
      try {
        const body = await readJsonBody(req);
        const apiId = Number(body.apiId);
        const apiHash = String(body.apiHash || '').trim();
        const phoneNumber = String(body.phoneNumber || '').trim();

        if (!Number.isFinite(apiId) || apiId <= 0 || !apiHash || !phoneNumber) {
          sendJson(res, req, 400, {
            ok: false,
            error: 'apiId (number), apiHash, and phoneNumber are required.',
          });
          return;
        }

        const client = await createMtprotoClient({ apiId, apiHash, sessionString: '' });
        await client.connect();
        const sent = await client.sendCode({ apiId, apiHash }, phoneNumber);

        const authId = crypto.randomUUID();
        pendingAuth.set(authId, {
          client,
          apiId,
          apiHash,
          phoneNumber,
          phoneCodeHash: sent.phoneCodeHash,
          createdAt: Date.now(),
        });

        sendJson(res, req, 200, {
          ok: true,
          authId,
          phoneCodeHash: sent.phoneCodeHash,
          isCodeViaApp: Boolean(sent.isCodeViaApp),
        });
      } catch (err) {
        sendJson(res, req, 502, {
          ok: false,
          error: err instanceof Error ? err.message : 'MTProto send-code failed',
        });
      }
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/mtproto/sign-in') {
      try {
        const body = await readJsonBody(req);
        const authId = String(body.authId || '').trim();
        const code = String(body.code || '').trim();
        const cloudPassword = typeof body.password === 'string' ? body.password : '';

        const entry = pendingAuth.get(authId);
        if (!entry) {
          sendJson(res, req, 404, {
            ok: false,
            error: 'Auth session not found or expired. Request a new code.',
          });
          return;
        }
        if (!code) {
          sendJson(res, req, 400, {
            ok: false,
            error: 'Verification code is required.',
          });
          return;
        }

        const { client, phoneNumber, phoneCodeHash, apiId } = entry;
        try {
          await client.invoke(
            new Api.auth.SignIn({
              phoneNumber,
              phoneCodeHash,
              phoneCode: code,
            }),
          );
        } catch (signInErr) {
          const msg = String(signInErr?.errorMessage || signInErr?.message || '');
          if (msg.includes('SESSION_PASSWORD_NEEDED')) {
            if (!cloudPassword) {
              sendJson(res, req, 401, {
                ok: false,
                requiresPassword: true,
                error: 'Two-step verification password required.',
              });
              return;
            }
            const passwordSrpResult = await client.invoke(new Api.account.GetPassword());
            const srpCheck = await gramPassword.computeCheck(passwordSrpResult, cloudPassword);
            await client.invoke(new Api.auth.CheckPassword({ password: srpCheck }));
          } else {
            throw signInErr;
          }
        }

        const me = await client.getMe();
        const sessionString = String(client.session.save() || '');
        const user = serializeGramUser(me);

        if (activeMtproto?.client && activeMtproto.client !== client) {
          await activeMtproto.client.disconnect().catch(() => {});
        }
        activeMtproto = { client, user, sessionString, apiId };
        pendingAuth.delete(authId);

        sendJson(res, req, 200, {
          ok: true,
          user,
          sessionString,
        });
      } catch (err) {
        sendJson(res, req, 502, {
          ok: false,
          error: err instanceof Error ? err.message : 'MTProto sign-in failed',
        });
      }
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/mtproto/connect') {
      try {
        const body = await readJsonBody(req);
        const apiId = Number(body.apiId);
        const apiHash = String(body.apiHash || '').trim();
        const sessionString = String(body.sessionString || '').trim();

        if (!Number.isFinite(apiId) || apiId <= 0 || !apiHash || !sessionString) {
          sendJson(res, req, 400, {
            ok: false,
            error: 'apiId, apiHash, and sessionString are required.',
          });
          return;
        }

        const client = await createMtprotoClient({ apiId, apiHash, sessionString });
        await client.connect();
        const me = await client.getMe();
        const user = serializeGramUser(me);

        if (activeMtproto?.client && activeMtproto.client !== client) {
          await activeMtproto.client.disconnect().catch(() => {});
        }
        activeMtproto = { client, user, sessionString, apiId };

        sendJson(res, req, 200, {
          ok: true,
          user,
        });
      } catch (err) {
        sendJson(res, req, 502, {
          ok: false,
          error: err instanceof Error ? err.message : 'MTProto reconnect failed',
        });
      }
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/mtproto/dialogs') {
      try {
        if (!activeMtproto?.client) {
          sendJson(res, req, 401, {
            ok: false,
            error: 'No active MTProto session. Sign in or connect a StringSession first.',
          });
          return;
        }
        const limit = Math.min(30, Math.max(1, Number(url.searchParams.get('limit') || 20)));
        const dialogs = await activeMtproto.client.getDialogs({ limit });
        const threads = normalizeMtprotoDialogs(dialogs || []);

        sendJson(res, req, 200, {
          ok: true,
          user: activeMtproto.user,
          threads,
        });
      } catch (err) {
        sendJson(res, req, 502, {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to fetch MTProto dialogs',
        });
      }
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/mtproto/send') {
      try {
        if (!activeMtproto?.client) {
          sendJson(res, req, 401, {
            ok: false,
            error: 'No active MTProto session.',
          });
          return;
        }
        const body = await readJsonBody(req);
        const peerId = body.peerId;
        const text = String(body.text || '').trim();
        if (peerId === undefined || peerId === null || !String(peerId).trim() || !text) {
          sendJson(res, req, 400, {
            ok: false,
            error: 'Both peerId and non-empty text are required.',
          });
          return;
        }

        const sendOpts = { message: text };
        if (body.replyToMessageId !== undefined && body.replyToMessageId !== null) {
          sendOpts.replyTo = Number(body.replyToMessageId);
        }

        const sent = await activeMtproto.client.sendMessage(peerId, sendOpts);
        sendJson(res, req, 200, {
          ok: true,
          messageId: Number(sent?.id ?? Date.now()),
          peerId: String(peerId),
          sentAt: new Date(
            (typeof sent?.date === 'number' ? sent.date : Date.now() / 1000) * 1000,
          ).toISOString(),
          transport: 'mtproto',
        });
      } catch (err) {
        sendJson(res, req, 502, {
          ok: false,
          error: err instanceof Error ? err.message : 'MTProto sendMessage failed',
        });
      }
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/mtproto/disconnect') {
      if (activeMtproto?.client) {
        await activeMtproto.client.disconnect().catch(() => {});
        activeMtproto = null;
      }
      sendJson(res, req, 200, { ok: true });
      return;
    }

    // ---------------- BOT API RELAY ----------------
    if (req.method === 'POST' && url.pathname === '/api/telegram/verify') {
      try {
        const body = await readJsonBody(req);
        const token = resolveBotToken(req, body);
        if (!token) {
          sendJson(res, req, 400, {
            ok: false,
            error: 'Missing Telegram Bot Token. Pass X-Telegram-Bot-Token header or set TELEGRAM_BOT_TOKEN.',
          });
          return;
        }

        const tgRes = await fetchImpl(`${TELEGRAM_API_BASE}/bot${token}/getMe`);
        const tgData = await tgRes.json();
        if (!tgRes.ok || !tgData?.ok) {
          sendJson(res, req, 502, {
            ok: false,
            error: tgData?.description || 'Telegram getMe failed',
          });
          return;
        }

        sendJson(res, req, 200, {
          ok: true,
          bot: {
            id: tgData.result.id,
            username: tgData.result.username,
            firstName: tgData.result.first_name,
          },
        });
      } catch (err) {
        sendJson(res, req, 500, {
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
          sendJson(res, req, 400, {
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
          sendJson(res, req, 502, {
            ok: false,
            error: tgData?.description || 'Telegram getUpdates failed',
          });
          return;
        }

        const normalized = normalizeTelegramUpdates(tgData.result || []);
        sendJson(res, req, 200, {
          ok: true,
          ...normalized,
          telegramEndpoint: '/bot<redacted>/getUpdates',
        });
      } catch (err) {
        sendJson(res, req, 500, {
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
          sendJson(res, req, 400, {
            ok: false,
            error: 'Missing Telegram Bot Token for sendMessage.',
          });
          return;
        }
        if (body.chatId === undefined || !String(body.text || '').trim()) {
          sendJson(res, req, 400, {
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
          sendJson(res, req, 502, {
            ok: false,
            error: tgData?.description || 'Telegram sendMessage failed',
          });
          return;
        }

        sendJson(res, req, 200, {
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
        sendJson(res, req, 500, {
          ok: false,
          error: err instanceof Error ? err.message : 'Relay sendMessage error',
        });
      }
      return;
    }

    // ---------------- VOICE WHISPER STT ----------------
    if (req.method === 'POST' && url.pathname === '/api/voice/transcribe') {
      const started = Date.now();
      try {
        const contentType = String(req.headers['content-type'] || '').toLowerCase();
        let wavBuffer = null;

        if (contentType.includes('audio/wav') || contentType.includes('application/octet-stream')) {
          const raw = await readRawBody(req);
          if (!raw.length) {
            sendJson(res, req, 400, { ok: false, error: 'Empty audio payload.' });
            return;
          }
          wavBuffer = raw.subarray(0, 4).toString('ascii') === 'RIFF'
            ? raw
            : encodePcm16ToWavBuffer(raw, 16000, 1);
        } else {
          const body = await readJsonBody(req);
          if (typeof body.wavBase64 === 'string' && body.wavBase64.trim()) {
            wavBuffer = Buffer.from(body.wavBase64, 'base64');
          } else if (typeof body.pcmBase64 === 'string' && body.pcmBase64.trim()) {
            const pcmBuf = Buffer.from(body.pcmBase64, 'base64');
            wavBuffer = encodePcm16ToWavBuffer(pcmBuf, Number(body.sampleRate || 16000), 1);
          } else {
            sendJson(res, req, 400, {
              ok: false,
              error: 'Provide audio/wav body or JSON { wavBase64 | pcmBase64 }.',
            });
            return;
          }
        }

        const groqKey =
          (typeof req.headers['x-groq-api-key'] === 'string' && req.headers['x-groq-api-key'].trim()) ||
          (env.GROQ_API_KEY || '').trim();
        const openaiKey =
          (typeof req.headers['x-openai-api-key'] === 'string' && req.headers['x-openai-api-key'].trim()) ||
          (env.OPENAI_API_KEY || '').trim();

        if (groqKey || openaiKey) {
          const isGroq = Boolean(groqKey);
          const endpoint = isGroq ? GROQ_TRANSCRIBE_URL : OPENAI_TRANSCRIBE_URL;
          const model = isGroq ? 'whisper-large-v3-turbo' : 'whisper-1';
          const apiKey = isGroq ? groqKey : openaiKey;

          const form = new FormData();
          form.append('file', new Blob([wavBuffer], { type: 'audio/wav' }), 'g2-mic.wav');
          form.append('model', model);
          form.append('language', 'en');

          const sttRes = await fetchImpl(endpoint, {
            method: 'POST',
            headers: { Authorization: `Bearer ${apiKey}` },
            body: form,
          });
          const sttData = await sttRes.json();
          if (!sttRes.ok) {
            sendJson(res, req, 502, {
              ok: false,
              engine: isGroq ? 'groq-whisper' : 'openai-whisper',
              error: sttData?.error?.message || `Whisper API HTTP ${sttRes.status}`,
              durationMs: Date.now() - started,
            });
            return;
          }

          sendJson(res, req, 200, {
            ok: true,
            transcript: String(sttData?.text || '').trim(),
            engine: isGroq ? 'groq-whisper-large-v3-turbo' : 'openai-whisper-1',
            durationMs: Date.now() - started,
          });
          return;
        }

        const localTranscript = await localWhisperRunner(wavBuffer);
        if (localTranscript !== null) {
          sendJson(res, req, 200, {
            ok: true,
            transcript: localTranscript,
            engine: 'local-whisper',
            durationMs: Date.now() - started,
          });
          return;
        }

        sendJson(res, req, 503, {
          ok: false,
          transcript: '',
          engine: 'unconfigured',
          error:
            'No Whisper STT engine configured. Set GROQ_API_KEY or OPENAI_API_KEY on relay, or install local whisper CLI.',
          durationMs: Date.now() - started,
        });
      } catch (err) {
        sendJson(res, req, 500, {
          ok: false,
          error: err instanceof Error ? err.message : 'Transcription error',
          durationMs: Date.now() - started,
        });
      }
      return;
    }

    // ---------------- VOICE LLM REPLY DRAFTING ----------------
    if (req.method === 'POST' && url.pathname === '/api/voice/draft') {
      try {
        const body = await readJsonBody(req);
        const transcript = String(body.transcript || '').trim();
        if (!transcript) {
          sendJson(res, req, 400, { ok: false, error: 'Non-empty transcript is required.' });
          return;
        }

        const openRouterKey =
          (typeof req.headers['x-openrouter-api-key'] === 'string' &&
            req.headers['x-openrouter-api-key'].trim()) ||
          (env.OPENROUTER_API_KEY || '').trim();
        const openaiKey =
          (typeof req.headers['x-openai-api-key'] === 'string' &&
            req.headers['x-openai-api-key'].trim()) ||
          (env.OPENAI_API_KEY || '').trim();

        if (openRouterKey || openaiKey) {
          const isOpenRouter = Boolean(openRouterKey);
          const endpoint = isOpenRouter ? OPENROUTER_CHAT_URL : OPENAI_CHAT_URL;
          const model = isOpenRouter ? 'openai/gpt-4o-mini' : 'gpt-4o-mini';
          const apiKey = isOpenRouter ? openRouterKey : openaiKey;

          const systemPrompt =
            'You classify a spoken voice command from smart glasses into strict JSON: {"intent":"send"|"cancel"|"reveal"|"hide"|"next","replyDraft":"<=60 char crisp Telegram reply","suggestions":["short reply 1","short reply 2"]}. Never add markdown fences.';
          const userPrompt = JSON.stringify({
            spoken: transcript,
            senderName: body.senderName || '',
            latestMessage: body.latestMessage || '',
          });

          const llmRes = await fetchImpl(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model,
              temperature: 0.2,
              max_tokens: 140,
              response_format: { type: 'json_object' },
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt },
              ],
            }),
          });

          if (llmRes.ok) {
            const llmData = await llmRes.json();
            const content = llmData?.choices?.[0]?.message?.content || '{}';
            try {
              const parsed = JSON.parse(content);
              const intent = ['send', 'cancel', 'reveal', 'hide', 'next'].includes(parsed.intent)
                ? parsed.intent
                : 'send';
              const replyDraft = String(parsed.replyDraft || '').trim().slice(0, 60);
              const suggestions = Array.isArray(parsed.suggestions)
                ? parsed.suggestions.map((s) => String(s).trim().slice(0, 60)).filter(Boolean).slice(0, 3)
                : replyDraft
                  ? [replyDraft]
                  : [];

              sendJson(res, req, 200, {
                ok: true,
                intent,
                replyDraft,
                suggestions,
                engine: isOpenRouter ? 'openrouter' : 'openai',
              });
              return;
            } catch {
              // Fall through to deterministic parser
            }
          }
        }

        const det = parseVoiceIntentDeterministic(transcript, { compactForG2: true });
        sendJson(res, req, 200, {
          ok: true,
          ...det,
          engine: 'deterministic',
        });
      } catch (err) {
        sendJson(res, req, 500, {
          ok: false,
          error: err instanceof Error ? err.message : 'Voice draft error',
        });
      }
      return;
    }

    sendJson(res, req, 404, {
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
      `[TelePilot G2 Relay v2] Listening on http://${DEFAULT_HOST}:${DEFAULT_PORT} (MTProto + Bot API + Whisper STT + LLM Draft)`,
    );
  });
}
