import React, { useState } from 'react';
import { CheckCircle2, Radio, RefreshCw, ShieldCheck, Terminal, X } from 'lucide-react';
import {
  checkRelayHealth,
  verifyTelegramBot,
  type LiveRelayConfig,
} from '../telegram/client';

interface LiveTelegramModalProps {
  open: boolean;
  connectionMode: 'demo' | 'live';
  liveConfig: LiveRelayConfig;
  onClose: () => void;
  onUpdateConfig: (cfg: LiveRelayConfig) => void;
  onSwitchMode: (mode: 'demo' | 'live') => void;
  onPollNow: (cfg: LiveRelayConfig) => Promise<void>;
}

export const LiveTelegramModal: React.FC<LiveTelegramModalProps> = ({
  open,
  connectionMode,
  liveConfig,
  onClose,
  onUpdateConfig,
  onSwitchMode,
  onPollNow,
}) => {
  const [relayUrl, setRelayUrl] = useState(liveConfig.relayUrl);
  const [botToken, setBotToken] = useState(liveConfig.botToken);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusOk, setStatusOk] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const commitConfig = (): LiveRelayConfig => {
    const next = { relayUrl: relayUrl.trim() || 'http://127.0.0.1:8787', botToken: botToken.trim() };
    onUpdateConfig(next);
    return next;
  };

  const handleHealth = async () => {
    setBusy(true);
    setStatusMsg(null);
    const cfg = commitConfig();
    const res = await checkRelayHealth(cfg.relayUrl);
    setBusy(false);
    setStatusOk(res.ok);
    setStatusMsg(
      res.ok
        ? `Relay online (${res.service})${res.hasEnvToken ? ' · Server TELEGRAM_BOT_TOKEN detected' : ''}`
        : `Relay unreachable: ${res.error}. Run "npm run relay" locally.`,
    );
  };

  const handleVerifyAndConnect = async () => {
    setBusy(true);
    setStatusMsg(null);
    const cfg = commitConfig();
    const res = await verifyTelegramBot(cfg);
    if (!res.ok) {
      setBusy(false);
      setStatusOk(false);
      setStatusMsg(`Bot verify failed: ${res.error}`);
      return;
    }
    onSwitchMode('live');
    await onPollNow(cfg);
    setBusy(false);
    setStatusOk(true);
    setStatusMsg(`Connected live as @${res.botUsername} — Telegram getUpdates & sendMessage active.`);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="live-tg-title">
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <h2 id="live-tg-title" className="modal-title">
              <Radio size={16} />
              Telegram Bot API Connector
            </h2>
            <p className="modal-subtitle">
              Zero keys needed for Demo Mode — or connect your own Telegram Bot via the zero-dep Node relay.
            </p>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close modal">
            <X size={16} />
          </button>
        </div>

        <div className="mode-switch-row">
          <button
            type="button"
            className={`mode-pill ${connectionMode === 'demo' ? 'mode-pill-active' : ''}`}
            onClick={() => onSwitchMode('demo')}
          >
            Instant Interactive Demo
          </button>
          <button
            type="button"
            className={`mode-pill ${connectionMode === 'live' ? 'mode-pill-active' : ''}`}
            onClick={() => onSwitchMode('live')}
          >
            Live Telegram Bot Relay
          </button>
        </div>

        <div className="relay-hint-box">
          <Terminal size={14} />
          <div>
            <strong>Start local zero-dependency Telegram Relay:</strong>
            <code>TELEGRAM_BOT_TOKEN=123456:ABC... npm run relay</code>
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="relay-url-input">Relay Server URL (local or HTTPS)</label>
          <input
            id="relay-url-input"
            type="url"
            value={relayUrl}
            onChange={(e) => setRelayUrl(e.target.value)}
            placeholder="http://127.0.0.1:8787"
          />
        </div>

        <div className="form-field">
          <label htmlFor="bot-token-input">
            Optional Telegram Bot Token (in-memory only — leave empty if set in relay env)
          </label>
          <input
            id="bot-token-input"
            type="password"
            value={botToken}
            onChange={(e) => setBotToken(e.target.value)}
            placeholder="123456789:AAH... (never persisted or bundled)"
            autoComplete="off"
          />
        </div>

        <div className="security-note">
          <ShieldCheck size={14} />
          <span>
            Credentials stay strictly in volatile memory or your local relay process. Zero keys ship in the client bundle or <code>.ehpk</code>.
          </span>
        </div>

        {statusMsg ? (
          <div className={`relay-status ${statusOk ? 'relay-status-ok' : 'relay-status-err'}`}>
            {statusOk ? <CheckCircle2 size={14} /> : null}
            <span>{statusMsg}</span>
          </div>
        ) : null}

        <div className="modal-actions">
          <button type="button" className="btn-secondary" disabled={busy} onClick={handleHealth}>
            Check Relay Health
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={handleVerifyAndConnect}
          >
            <RefreshCw size={14} className={busy ? 'spin' : ''} />
            Verify Bot & Poll Live Telegram
          </button>
        </div>
      </div>
    </div>
  );
};
