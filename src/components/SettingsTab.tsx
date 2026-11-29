import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  mtprotoConnectSession,
  mtprotoDisconnect,
  mtprotoFetchDialogs,
  mtprotoSendCode,
  mtprotoSignIn,
  verifyTelegramBot,
  type LiveRelayConfig,
} from '../telegram/client';
import type {
  MtprotoUser,
  RelayHealthStatus,
  TelegramThread,
} from '../types/telepilot';

interface SettingsTabProps {
  relayUrl: string;
  botToken: string;
  connectionMode: 'demo' | 'live';
  liveTransport: 'mtproto' | 'bot';
  mtprotoUser: MtprotoUser | null;
  botUsername: string | null;
  relayHealth: RelayHealthStatus | null;
  useSampleInbox: boolean;
  onChangeRelayUrl: (url: string) => void;
  onChangeBotToken: (token: string) => void;
  onRefreshHealth: () => Promise<void>;
  onMtprotoConnected: (user: MtprotoUser, threads: TelegramThread[], sessionString?: string) => void;
  onMtprotoDisconnected: () => void;
  onBotConnected: (botUsername: string) => Promise<void>;
  onBotPoll: (cfg: LiveRelayConfig) => Promise<void>;
  onBotDisconnected: () => void;
  onToggleSampleInbox: (enabled: boolean) => void;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  relayUrl,
  botToken,
  connectionMode,
  liveTransport,
  mtprotoUser,
  botUsername,
  relayHealth,
  useSampleInbox,
  onChangeRelayUrl,
  onChangeBotToken,
  onRefreshHealth,
  onMtprotoConnected,
  onMtprotoDisconnected,
  onBotConnected,
  onBotPoll,
  onBotDisconnected,
  onToggleSampleInbox,
}) => {
  const [authTab, setAuthTab] = useState<'mtproto' | 'bot'>(liveTransport);
  const [apiId, setApiId] = useState('');
  const [apiHash, setApiHash] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [authId, setAuthId] = useState<string | null>(null);
  const [loginCode, setLoginCode] = useState('');
  const [cloudPassword, setCloudPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [showSavedSession, setShowSavedSession] = useState(false);
  const [sessionInput, setSessionInput] = useState('');
  const [savedSessionOut, setSavedSessionOut] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error' | 'info'; text: string } | null>(
    null,
  );

  const handleSendMtprotoCode = async () => {
    setBusy(true);
    setFeedback(null);
    const res = await mtprotoSendCode(relayUrl, {
      apiId: Number(apiId),
      apiHash: apiHash.trim(),
      phoneNumber: phoneNumber.trim(),
    });
    setBusy(false);
    if (!res.ok || !res.authId) {
      setFeedback({ kind: 'error', text: res.error || 'Could not request login code.' });
      return;
    }
    setAuthId(res.authId);
    setFeedback({
      kind: 'ok',
      text: res.isCodeViaApp
        ? 'Login code sent to your Telegram app.'
        : 'Login code requested via Telegram.',
    });
  };

  const handleMtprotoSignIn = async () => {
    if (!authId) return;
    setBusy(true);
    setFeedback(null);
    const res = await mtprotoSignIn(relayUrl, {
      authId,
      code: loginCode.trim(),
      password: cloudPassword || undefined,
    });
    if (!res.ok) {
      setBusy(false);
      if (res.requiresPassword) {
        setNeedsPassword(true);
      }
      setFeedback({ kind: 'error', text: res.error || 'Sign-in failed.' });
      return;
    }

    const dialogsRes = await mtprotoFetchDialogs(relayUrl, 20);
    setBusy(false);
    if (res.sessionString) setSavedSessionOut(res.sessionString);
    setAuthId(null);
    setLoginCode('');
    setCloudPassword('');
    setNeedsPassword(false);

    if (res.user) {
      onMtprotoConnected(res.user, dialogsRes.threads, res.sessionString);
      setFeedback({
        kind: 'ok',
        text: `Connected as ${res.user.username ? `@${res.user.username}` : res.user.firstName} · ${dialogsRes.threads.length} chats synced.`,
      });
    }
  };

  const handleMtprotoReconnect = async () => {
    setBusy(true);
    setFeedback(null);
    const res = await mtprotoConnectSession(relayUrl, {
      apiId: Number(apiId),
      apiHash: apiHash.trim(),
      sessionString: sessionInput.trim(),
    });
    if (!res.ok || !res.user) {
      setBusy(false);
      setFeedback({ kind: 'error', text: res.error || 'Could not reconnect session.' });
      return;
    }
    const dialogsRes = await mtprotoFetchDialogs(relayUrl, 20);
    setBusy(false);
    onMtprotoConnected(res.user, dialogsRes.threads);
    setFeedback({
      kind: 'ok',
      text: `Reconnected · ${dialogsRes.threads.length} chats synced.`,
    });
  };

  const handleSyncMtprotoDialogs = async () => {
    setBusy(true);
    setFeedback(null);
    const dialogsRes = await mtprotoFetchDialogs(relayUrl, 20);
    setBusy(false);
    if (!dialogsRes.ok) {
      setFeedback({ kind: 'error', text: dialogsRes.error || 'Failed to sync dialogs.' });
      return;
    }
    if (mtprotoUser) {
      onMtprotoConnected(mtprotoUser, dialogsRes.threads);
    }
    setFeedback({ kind: 'ok', text: `Synced ${dialogsRes.threads.length} recent chats.` });
  };

  const handleDisconnectMtproto = async () => {
    setBusy(true);
    await mtprotoDisconnect(relayUrl);
    setBusy(false);
    setSavedSessionOut(null);
    onMtprotoDisconnected();
    setFeedback({ kind: 'info', text: 'Personal Telegram disconnected.' });
  };

  const handleConnectBot = async () => {
    setBusy(true);
    setFeedback(null);
    const cfg: LiveRelayConfig = { relayUrl, botToken: botToken.trim() };
    const verified = await verifyTelegramBot(cfg);
    if (!verified.ok || !verified.botUsername) {
      setBusy(false);
      setFeedback({ kind: 'error', text: verified.error || 'Bot verification failed.' });
      return;
    }
    await onBotConnected(verified.botUsername);
    setBusy(false);
    setFeedback({ kind: 'ok', text: `Connected to @${verified.botUsername}.` });
  };

  const handlePollBot = async () => {
    setBusy(true);
    setFeedback(null);
    await onBotPoll({ relayUrl, botToken: botToken.trim() });
    setBusy(false);
    setFeedback({ kind: 'ok', text: 'Polled latest bot updates.' });
  };

  const sttDisplay = !relayHealth?.ok
    ? 'Browser Speech'
    : relayHealth.sttEngine === 'groq'
      ? 'Groq Whisper'
      : relayHealth.sttEngine === 'openai'
        ? 'OpenAI Whisper'
        : 'Local / Browser';

  const llmDisplay = !relayHealth?.ok
    ? 'On-Device Rules'
    : relayHealth.llmEngine === 'openrouter'
      ? 'OpenRouter'
      : relayHealth.llmEngine === 'openai'
        ? 'OpenAI GPT-4o'
        : 'On-Device Rules';

  return (
    <div className="screen-scroll">
      <div className="screen-stack">
        {/* Telegram Connection */}
        <div className="section-label">
          <span>Telegram Account</span>
          <span>{connectionMode === 'live' ? 'Live' : 'Disconnected'}</span>
        </div>

        <section className="settings-group">
          <div className="form-stack">
            <div className="segmented-control" role="tablist" aria-label="Telegram transport">
              <button
                type="button"
                role="tab"
                aria-selected={authTab === 'mtproto'}
                className={`segment-btn ${authTab === 'mtproto' ? 'is-active' : ''}`}
                onClick={() => {
                  setAuthTab('mtproto');
                  setFeedback(null);
                }}
              >
                Personal (MTProto)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authTab === 'bot'}
                className={`segment-btn ${authTab === 'bot' ? 'is-active' : ''}`}
                onClick={() => {
                  setAuthTab('bot');
                  setFeedback(null);
                }}
              >
                Bot API
              </button>
            </div>

            {authTab === 'mtproto' ? (
              mtprotoUser ? (
                <div className="connected-account-card">
                  <div className="connected-account-head">
                    <div className="settings-row-text">
                      <span className="settings-row-title">
                        {[mtprotoUser.firstName, mtprotoUser.lastName].filter(Boolean).join(' ') ||
                          mtprotoUser.username}
                      </span>
                      <span className="settings-row-sub">
                        {mtprotoUser.username ? `@${mtprotoUser.username}` : mtprotoUser.phone} · MTProto
                      </span>
                    </div>
                    <span className="status-dot" />
                  </div>

                  {savedSessionOut && (
                    <div className="field-group">
                      <span className="field-label">Session String (copy for fast reconnect)</span>
                      <input
                        type="text"
                        readOnly
                        className="field-input"
                        value={savedSessionOut}
                        onFocus={(e) => e.currentTarget.select()}
                      />
                    </div>
                  )}

                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={busy}
                      onClick={handleSyncMtprotoDialogs}
                    >
                      <RefreshCw size={13} />
                      <span>Sync Chats</span>
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={busy}
                      onClick={handleDisconnectMtproto}
                    >
                      Disconnect
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="field-row-2">
                    <label className="field-group">
                      <span className="field-label">API ID</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        className="field-input"
                        placeholder="1234567"
                        value={apiId}
                        onChange={(e) => setApiId(e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span className="field-label">Phone Number</span>
                      <input
                        type="tel"
                        className="field-input"
                        placeholder="+1 415 555 0199"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                      />
                    </label>
                  </div>

                  <label className="field-group">
                    <span className="field-label">API Hash (from my.telegram.org)</span>
                    <input
                      type="password"
                      className="field-input"
                      placeholder="32-character API hash"
                      value={apiHash}
                      onChange={(e) => setApiHash(e.target.value)}
                    />
                  </label>

                  {!authId ? (
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={busy || !apiId.trim() || !apiHash.trim() || !phoneNumber.trim()}
                      onClick={handleSendMtprotoCode}
                    >
                      {busy ? 'Requesting code...' : 'Send Login Code'}
                    </button>
                  ) : (
                    <>
                      <label className="field-group">
                        <span className="field-label">Telegram Login Code</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          className="field-input"
                          placeholder="5-digit code"
                          value={loginCode}
                          onChange={(e) => setLoginCode(e.target.value)}
                        />
                      </label>

                      {needsPassword && (
                        <label className="field-group">
                          <span className="field-label">2FA Cloud Password</span>
                          <input
                            type="password"
                            className="field-input"
                            placeholder="Two-step password"
                            value={cloudPassword}
                            onChange={(e) => setCloudPassword(e.target.value)}
                          />
                        </label>
                      )}

                      <button
                        type="button"
                        className="btn-primary"
                        disabled={busy || !loginCode.trim()}
                        onClick={handleMtprotoSignIn}
                      >
                        {busy ? 'Signing in...' : 'Sign In & Sync Inbox'}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    className="subtle-link-btn"
                    onClick={() => setShowSavedSession((prev) => !prev)}
                  >
                    {showSavedSession ? 'Hide saved session' : 'Reconnect with StringSession'}
                  </button>

                  {showSavedSession && (
                    <>
                      <label className="field-group">
                        <span className="field-label">Saved StringSession</span>
                        <input
                          type="password"
                          className="field-input"
                          placeholder="1BVtsOH..."
                          value={sessionInput}
                          onChange={(e) => setSessionInput(e.target.value)}
                        />
                      </label>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={busy || !apiId.trim() || !apiHash.trim() || !sessionInput.trim()}
                        onClick={handleMtprotoReconnect}
                      >
                        Connect Saved Session
                      </button>
                    </>
                  )}
                </>
              )
            ) : botUsername ? (
              <div className="connected-account-card">
                <div className="connected-account-head">
                  <div className="settings-row-text">
                    <span className="settings-row-title">@{botUsername}</span>
                    <span className="settings-row-sub">Telegram Bot API · Active</span>
                  </div>
                  <span className="status-dot" />
                </div>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={busy}
                    onClick={handlePollBot}
                  >
                    <RefreshCw size={13} />
                    <span>Poll Now</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={busy}
                    onClick={() => {
                      onBotDisconnected();
                      setFeedback({ kind: 'info', text: 'Bot disconnected.' });
                    }}
                  >
                    Disconnect
                  </button>
                </div>
              </div>
            ) : (
              <>
                <label className="field-group">
                  <span className="field-label">BotFather Token</span>
                  <input
                    type="password"
                    className="field-input"
                    placeholder="123456789:AAH..."
                    value={botToken}
                    onChange={(e) => onChangeBotToken(e.target.value)}
                  />
                </label>

                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy || !botToken.trim()}
                  onClick={handleConnectBot}
                >
                  {busy ? 'Verifying bot...' : 'Connect & Sync'}
                </button>
              </>
            )}

            {feedback && (
              <div
                className={`inline-feedback ${
                  feedback.kind === 'error'
                    ? 'is-error'
                    : feedback.kind === 'ok'
                      ? 'is-ok'
                      : ''
                }`}
              >
                {feedback.text}
              </div>
            )}
          </div>
        </section>

        {/* Relay & Voice AI */}
        <div className="section-label">
          <span>Voice &amp; AI Relay</span>
        </div>

        <section className="settings-group">
          <div className="form-stack" style={{ borderBottom: '1px solid var(--border-soft)' }}>
            <label className="field-group">
              <span className="field-label">Relay Endpoint</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="url"
                  className="field-input"
                  value={relayUrl}
                  onChange={(e) => onChangeRelayUrl(e.target.value)}
                  placeholder="http://127.0.0.1:8787"
                />
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ flexShrink: 0 }}
                  onClick={() => void onRefreshHealth()}
                >
                  Check
                </button>
              </div>
            </label>
          </div>

          <div className="settings-row">
            <span className="settings-row-title">Relay Server</span>
            <span className={`settings-row-value ${relayHealth?.ok ? 'is-good' : ''}`}>
              {relayHealth?.ok ? 'Online' : 'Offline'}
            </span>
          </div>

          <div className="settings-row">
            <span className="settings-row-title">Whisper STT</span>
            <span className={`settings-row-value ${relayHealth?.ok ? 'is-good' : ''}`}>
              {sttDisplay}
            </span>
          </div>

          <div className="settings-row">
            <span className="settings-row-title">Smart Reply AI</span>
            <span className="settings-row-value">{llmDisplay}</span>
          </div>
        </section>

        {/* Sample Inbox Preference */}
        <div className="section-label">
          <span>Preferences</span>
        </div>

        <section className="settings-group">
          <div className="settings-row">
            <div className="settings-row-text">
              <span className="settings-row-title">Sample Inbox</span>
              <span className="settings-row-sub">
                Show sample threads when Telegram is disconnected
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={useSampleInbox}
              aria-label="Use sample threads when disconnected"
              className="ios-switch"
              onClick={() => onToggleSampleInbox(!useSampleInbox)}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
