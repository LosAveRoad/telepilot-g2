export type PriorityLevel = 'P1' | 'P2' | 'P3';

export type ThreadCategory =
  | 'DEAL'
  | 'INCIDENT'
  | 'CONTRACT'
  | 'REVIEW'
  | 'MONITOR';

export type ThreadStatus = 'pending' | 'replied' | 'snoozed';

export type TelegramTransport = 'demo' | 'mtproto' | 'bot';

export interface SmartAction {
  id: string;
  label: string; // Concise <= 44-byte Even G2 ListContainer label
  replyText: string; // Actual outbound Telegram message text
  kind: 'quick_reply' | 'voice_reply' | 'snooze' | 'ack_readonly';
}

export interface ThreadMessage {
  id: string;
  telegramMessageId: number;
  sender: string;
  direction: 'inbound' | 'outbound';
  text: string;
  timestamp: string;
  via?: 'telegram' | 'g2_ring' | 'g2_voice' | 'g2_temple' | 'companion';
}

export interface TelegramThread {
  id: string;
  chatId: string | number;
  chatTitle: string;
  chatType: 'private' | 'group' | 'bot';
  senderName: string;
  senderHandle: string;
  avatarTint?: string;
  priority: PriorityLevel;
  category: ThreadCategory;
  unreadCount: number;
  receivedAt: string;
  summary: string;
  readOnly?: boolean;
  status: ThreadStatus;
  transport?: TelegramTransport;
  messages: ThreadMessage[];
  actions: SmartAction[];
}

export type HudMode = 'triage' | 'voice_capture' | 'armed_send' | 'sent_confirm';

export interface ArmedSendState {
  threadId: string;
  chatId: string | number;
  recipientLabel: string;
  replyText: string;
  via: 'g2_ring' | 'g2_voice' | 'g2_temple' | 'companion';
  secondsRemaining: number;
  totalSeconds: number;
  replyToMessageId?: number;
  transport: TelegramTransport;
}

export interface SentConfirmState {
  threadId: string;
  recipientLabel: string;
  replyText: string;
  telegramMessageId: number;
  mode: 'demo' | 'live';
}

export interface VoiceSessionState {
  active: boolean;
  source: 'glasses_mic' | 'browser_pcm' | 'browser_speech';
  status: 'idle' | 'listening' | 'transcribing' | 'error';
  interimTranscript: string;
  finalTranscript: string;
  pcmFramesReceived: number;
  speakerRole: 'self' | 'other' | 'unknown';
  engine?: string;
  errorMessage?: string;
}

export type BridgeRuntimeMode = 'native_webview' | 'g2_simulator';

export interface DeviceTelemetry {
  runtimeMode: BridgeRuntimeMode;
  model: 'g2' | 'g1' | 'ring1';
  connected: boolean;
  batteryLevel: number;
  isWearing: boolean;
  launchSource: 'appMenu' | 'glassesMenu';
  micActive: boolean;
  textBrightness: 0 | 1 | 2 | 3 | 4;
}

export interface MtprotoUser {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  phone: string;
}

export interface RelayHealthStatus {
  ok: boolean;
  service?: string;
  version?: string;
  hasEnvToken?: boolean;
  mtprotoConnected?: boolean;
  mtprotoUser?: MtprotoUser | null;
  sttEngine?: 'groq' | 'openai' | 'local_or_browser' | string;
  llmEngine?: 'openrouter' | 'openai' | 'deterministic' | string;
  error?: string;
}

export interface SdkAuditEntry {
  id: string;
  timestamp: string;
  direction: 'APP -> G2' | 'G2 -> APP';
  method: string;
  summary: string;
  validated: boolean;
  payload: Record<string, unknown>;
}

export interface TelegramAuditEntry {
  id: string;
  timestamp: string;
  mode: 'demo' | 'live';
  endpoint: string;
  status: 'ok' | 'aborted' | 'error';
  latencyMs: number;
  request: Record<string, unknown>;
  response: Record<string, unknown>;
}

export interface HudRenderSnapshot {
  mode: HudMode;
  thread: TelegramThread | null;
  queueIndex: number;
  queueTotal: number;
  selectedActionIndex: number;
  privacyMasked: boolean;
  brightness: 0 | 1 | 2 | 3 | 4;
  connectionMode: 'demo' | 'live';
  armedSend: ArmedSendState | null;
  sentConfirm: SentConfirmState | null;
  voice: VoiceSessionState;
  statusBanner: string | null;
  device: DeviceTelemetry;
}
