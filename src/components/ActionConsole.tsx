import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  Sparkles,
  Unlock,
  XCircle,
} from 'lucide-react';
import { redactSensitiveText } from '../even/privacy';
import { getContextualVoicePresets, isWebSpeechSupported, type VoicePreset } from '../voice/voiceEngine';
import type {
  ArmedSendState,
  HudMode,
  TelegramThread,
  VoiceSessionState,
} from '../types/telepilot';

interface ActionConsoleProps {
  threads: TelegramThread[];
  activeThread: TelegramThread | null;
  selectedActionIndex: number;
  mode: HudMode;
  privacyMasked: boolean;
  armedSend: ArmedSendState | null;
  voice: VoiceSessionState;
  lastAbortedDraft: string | null;
  onSelectThread: (threadId: string) => void;
  onSelectAndTriggerAction: (index: number) => void;
  onStartLiveVoice: () => void;
  onStopVoice: () => void;
  onRunVoicePreset: (preset: VoicePreset) => void;
  onArmCustomReply: (text: string) => void;
  onAbortArmedSend: () => void;
  onSendArmedNow: () => void;
  onTogglePrivacy: () => void;
}

export const ActionConsole: React.FC<ActionConsoleProps> = ({
  threads,
  activeThread,
  selectedActionIndex,
  mode,
  privacyMasked,
  armedSend,
  voice,
  lastAbortedDraft,
  onSelectThread,
  onSelectAndTriggerAction,
  onStartLiveVoice,
  onStopVoice,
  onRunVoicePreset,
  onArmCustomReply,
  onAbortArmedSend,
  onSendArmedNow,
  onTogglePrivacy,
}) => {
  const [customDraft, setCustomDraft] = useState('');
  const presets = getContextualVoicePresets(activeThread);
  const webSpeechAvailable = isWebSpeechSupported();

  useEffect(() => {
    if (lastAbortedDraft) {
      setCustomDraft(lastAbortedDraft);
    }
  }, [lastAbortedDraft]);

  const handleSubmitDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customDraft.trim()) return;
    onArmCustomReply(customDraft.trim());
    setCustomDraft('');
  };

  return (
    <aside className="action-console" aria-label="Telegram Priority Triage and Voice Action Console">
      {/* Priority Queue Selector */}
      <div className="panel-card">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Priority Queue</h2>
            <p className="panel-subtitle">
              One card on G2 at a time · {threads.filter((t) => t.status === 'pending').length} pending
            </p>
          </div>
          <button
            type="button"
            className={`privacy-toggle-btn ${privacyMasked ? 'is-locked' : 'is-open'}`}
            onClick={onTogglePrivacy}
          >
            {privacyMasked ? <Lock size={13} /> : <Unlock size={13} />}
            {privacyMasked ? 'Eyes-Only ON' : 'Eyes-Only OFF'}
          </button>
        </div>

        <div className="queue-strip" role="tablist" aria-label="Priority Telegram threads">
          {threads.map((thread) => {
            const isActive = activeThread?.id === thread.id;
            return (
              <button
                key={thread.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`queue-pill ${isActive ? 'queue-pill-active' : ''} ${thread.status === 'replied' ? 'queue-pill-done' : ''}`}
                onClick={() => onSelectThread(thread.id)}
              >
                <span className={`prio-tag prio-${thread.priority.toLowerCase()}`}>
                  {thread.priority}
                </span>
                <span className="queue-sender">{thread.senderName}</span>
                {thread.status === 'replied' ? (
                  <CheckCircle2 size={13} className="done-icon" />
                ) : thread.status === 'snoozed' ? (
                  <Clock size={12} className="snooze-icon" />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3-Second Tap-to-Undo Safety Guard Banner */}
      {mode === 'armed_send' && armedSend ? (
        <div className="safety-guard-card" role="alert" aria-live="assertive">
          <div className="safety-guard-head">
            <div className="safety-guard-title">
              <ShieldAlert size={16} />
              <span>3-Second Tap-to-Undo Guard · {armedSend.secondsRemaining}s</span>
            </div>
            <span className="safety-badge">POST /sendMessage ARMED</span>
          </div>
          <p className="safety-draft">
            To <strong>{armedSend.recipientLabel}</strong>: &ldquo;
            {redactSensitiveText(armedSend.replyText, privacyMasked).text}&rdquo;
          </p>
          <div className="safety-bar-track">
            <div
              className="safety-bar-fill"
              style={{
                width: `${(armedSend.secondsRemaining / Math.max(1, armedSend.totalSeconds)) * 100}%`,
              }}
            />
          </div>
          <div className="safety-actions">
            <button
              type="button"
              className="btn-abort"
              onClick={onAbortArmedSend}
            >
              <XCircle size={14} />
              Abort Send (2× Tap / Esc)
            </button>
            <button
              type="button"
              className="btn-dispatch-now"
              onClick={onSendArmedNow}
            >
              <Send size={14} />
              Send Immediately
            </button>
          </div>
        </div>
      ) : null}

      {/* Voice-to-Action & Quick Reply Panel */}
      <div className="panel-card">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Voice-to-Action & Smart Replies</h2>
            <p className="panel-subtitle">
              Writes directly via Telegram <code>sendMessage</code> with 3s Undo protection
            </p>
          </div>
          <button
            type="button"
            className={`mic-trigger-btn ${voice.active ? 'mic-live' : ''}`}
            onClick={voice.active ? onStopVoice : onStartLiveVoice}
          >
            {voice.active ? <MicOff size={14} /> : <Mic size={14} />}
            {voice.active
              ? 'Stop G2 Mic'
              : webSpeechAvailable
                ? 'Live Mic [V]'
                : 'G2 Mic [V]'}
          </button>
        </div>

        {voice.active ? (
          <div className="voice-live-strip">
            <span className="voice-pulse" />
            <div className="voice-live-copy">
              <strong>AudioInputSource.Glasses · PCM {voice.pcmFramesReceived} frames</strong>
              <span>
                {voice.interimTranscript ||
                  'Listening... speak naturally or tap a G2 Voice Simulation preset below.'}
              </span>
            </div>
          </div>
        ) : null}

        {/* One-tap Smart Actions matching the 576x288 G2 List Container */}
        {activeThread ? (
          <div className="smart-actions-grid">
            {activeThread.actions.map((act, idx) => (
              <button
                key={act.id}
                type="button"
                className={`smart-action-btn ${idx === selectedActionIndex && mode === 'triage' ? 'smart-action-selected' : ''}`}
                onClick={() => onSelectAndTriggerAction(idx)}
              >
                <span className="action-idx">{idx + 1}</span>
                <span className="action-text">{act.label}</span>
              </button>
            ))}
          </div>
        ) : null}

        {/* One-click G2 Mic PCM Voice Presets */}
        <div className="preset-block">
          <div className="preset-label">
            <Sparkles size={12} />
            <span>G2 Mic PCM Voice Simulation Presets (zero mic required)</span>
          </div>
          <div className="preset-chips">
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="preset-chip"
                onClick={() => onRunVoicePreset(preset)}
                title={`Simulates G2 glasses mic PCM + transcript: "${preset.transcript}"`}
              >
                &ldquo;{preset.label}&rdquo;
              </button>
            ))}
          </div>
        </div>

        {/* Custom Quick Reply Draft */}
        <form className="custom-reply-form" onSubmit={handleSubmitDraft}>
          <input
            type="text"
            className="custom-reply-input"
            value={customDraft}
            onChange={(e) => setCustomDraft(e.target.value)}
            placeholder={
              lastAbortedDraft
                ? `Aborted draft: "${lastAbortedDraft}"`
                : 'Draft custom Telegram reply (arms 3s Safety Guard)...'
            }
            aria-label="Custom Telegram reply"
          />
          <button
            type="submit"
            className="custom-reply-submit"
            disabled={!customDraft.trim() || !activeThread}
          >
            <Send size={13} />
            Arm Send
          </button>
        </form>
      </div>

      {/* Live Thread Conversation Timeline */}
      {activeThread ? (
        <div className="panel-card thread-card">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">{activeThread.chatTitle}</h2>
              <p className="panel-subtitle">
                {activeThread.senderHandle} · chat_id: <code>{String(activeThread.chatId)}</code>
                {activeThread.readOnly ? ' · READ-ONLY SAFE' : ''}
              </p>
            </div>
            {activeThread.readOnly ? (
              <span className="readonly-badge">
                <AlertTriangle size={12} />
                No Custody
              </span>
            ) : null}
          </div>

          <div className="thread-messages">
            {activeThread.messages.map((msg) => {
              const masked = redactSensitiveText(msg.text, privacyMasked);
              return (
                <div
                  key={msg.id}
                  className={`msg-bubble ${msg.direction === 'outbound' ? 'msg-out' : 'msg-in'}`}
                >
                  <div className="msg-meta">
                    <span>{msg.sender}</span>
                    <span>
                      #{msg.telegramMessageId} · {msg.timestamp}
                      {msg.via && msg.direction === 'outbound' ? ` · ${msg.via.toUpperCase()}` : ''}
                    </span>
                  </div>
                  <p className="msg-body">{masked.text}</p>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </aside>
  );
};
