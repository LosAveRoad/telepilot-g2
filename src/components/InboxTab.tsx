import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Glasses,
  Mic,
  Shield,
  Square,
} from 'lucide-react';
import { redactSensitiveText } from '../even/privacy';
import type { TelegramThread, VoiceSessionState } from '../types/telepilot';

interface InboxTabProps {
  threads: TelegramThread[];
  activeG2Thread: TelegramThread | null;
  openThreadId: string | null;
  privacyMasked: boolean;
  voice: VoiceSessionState;
  connectionMode: 'demo' | 'live';
  onOpenThread: (threadId: string | null) => void;
  onPinToG2: (threadId: string) => void;
  onNextG2Thread: () => void;
  onTogglePrivacy: () => void;
  onSendReply: (threadId: string, text: string) => void;
  onToggleMic: () => void;
  onOpenSettings: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const InboxTab: React.FC<InboxTabProps> = ({
  threads,
  activeG2Thread,
  openThreadId,
  privacyMasked,
  voice,
  connectionMode,
  onOpenThread,
  onPinToG2,
  onNextG2Thread,
  onTogglePrivacy,
  onSendReply,
  onToggleMic,
  onOpenSettings,
}) => {
  const [draft, setDraft] = useState('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const openedThread = openThreadId
    ? threads.find((t) => t.id === openThreadId) ?? null
    : null;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [openedThread?.id, openedThread?.messages.length]);

  const handleSubmitDraft = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || !openedThread) return;
    onSendReply(openedThread.id, cleaned);
    setDraft('');
  };

  if (openedThread) {
    const isPinnedOnG2 = activeG2Thread?.id === openedThread.id;
    const quickChips = openedThread.actions.filter(
      (a) => (a.kind === 'quick_reply' || a.kind === 'ack_readonly') && a.replyText,
    );

    return (
      <div className="chat-view">
        <div className="chat-header-bar">
          <button
            type="button"
            className="chat-back-btn"
            onClick={() => onOpenThread(null)}
            aria-label="Back to Inbox"
          >
            <ChevronLeft size={18} />
            <span>Inbox</span>
          </button>

          <div className="chat-contact">
            <div
              className="avatar-circle avatar-sm"
              style={
                openedThread.avatarTint
                  ? { borderColor: `${openedThread.avatarTint}44` }
                  : undefined
              }
            >
              {getInitials(openedThread.senderName)}
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="chat-contact-name">{openedThread.senderName}</div>
              <div className="chat-contact-handle">{openedThread.senderHandle}</div>
            </div>
          </div>

          <button
            type="button"
            className={`pin-g2-btn ${isPinnedOnG2 ? 'is-active' : ''}`}
            onClick={() => onPinToG2(openedThread.id)}
          >
            <Glasses size={13} />
            <span>{isPinnedOnG2 ? 'On G2' : 'Pin to G2'}</span>
          </button>
        </div>

        <div className="chat-messages">
          {openedThread.messages.map((msg) => {
            const renderedText =
              msg.direction === 'inbound'
                ? redactSensitiveText(msg.text, privacyMasked).text
                : msg.text;
            return (
              <div key={msg.id} className={`bubble-row ${msg.direction}`}>
                <div className="bubble">{renderedText}</div>
                <div className="bubble-meta tabular">
                  <span>{msg.timestamp}</span>
                  {msg.direction === 'outbound' && <CheckCheck size={13} />}
                </div>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>

        {quickChips.length > 0 && (
          <div className="quick-replies-bar">
            {quickChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                className="quick-chip"
                onClick={() => onSendReply(openedThread.id, chip.replyText)}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}

        <form className="composer-bar" onSubmit={handleSubmitDraft}>
          <button
            type="button"
            className={`composer-btn ${voice.active ? 'is-recording' : ''}`}
            onClick={onToggleMic}
            aria-label={voice.active ? 'Stop voice capture' : 'Record voice reply'}
            title={voice.active ? 'Stop recording' : 'Voice reply'}
          >
            {voice.active ? <Square size={14} /> : <Mic size={16} />}
          </button>

          <input
            type="text"
            className="composer-input"
            placeholder={
              voice.active
                ? voice.interimTranscript || 'Listening...'
                : `Message ${openedThread.senderName.split(' ')[0]}...`
            }
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />

          <button
            type="submit"
            className="composer-btn is-send"
            disabled={!draft.trim()}
            aria-label="Send message"
          >
            <ArrowUp size={17} strokeWidth={2.4} />
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="screen-scroll">
      <div className="screen-stack">
        {activeG2Thread && (
          <section className="g2-live-pill" aria-label="Active thread on G2 display">
            <div className="g2-live-meta">
              <div className="g2-live-kicker">
                <span className="status-dot" />
                <span>On G2 Display</span>
                {privacyMasked && <Shield size={11} />}
              </div>
              <div className="g2-live-subject">
                <span>{activeG2Thread.senderName}</span>
                <span className={`priority-tag ${activeG2Thread.priority.toLowerCase()}`}>
                  {activeG2Thread.priority}
                </span>
              </div>
            </div>

            <div className="icon-btn-group">
              <button
                type="button"
                className={`icon-btn ${privacyMasked ? 'is-active' : ''}`}
                onClick={onTogglePrivacy}
                title={privacyMasked ? 'Reveal sensitive figures' : 'Enable Eyes-Only mask'}
                aria-label={privacyMasked ? 'Reveal sensitive figures' : 'Enable Eyes-Only mask'}
              >
                {privacyMasked ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={onNextG2Thread}
                title="Next thread on G2"
                aria-label="Next thread on G2"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </section>
        )}

        <div className="section-label">
          <span>{connectionMode === 'live' ? 'Telegram' : 'Priority Inbox'}</span>
          <span className="tabular">{threads.length} chats</span>
        </div>

        {threads.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-title">No conversations synced</div>
            <div className="empty-state-sub">
              Connect your personal Telegram account or Bot API in Settings to mirror messages on Even G2.
            </div>
            <button
              type="button"
              className="btn-secondary"
              style={{ marginTop: 6 }}
              onClick={onOpenSettings}
            >
              Open Settings
            </button>
          </div>
        ) : (
          <div className="thread-list" role="list">
            {threads.map((thread) => {
              const isPinned = activeG2Thread?.id === thread.id;
              const latest = thread.messages[thread.messages.length - 1];
              const rawPreview = latest ? latest.text : thread.summary;
              const previewText =
                latest?.direction === 'outbound'
                  ? `You: ${rawPreview}`
                  : redactSensitiveText(rawPreview, privacyMasked).text;

              return (
                <button
                  key={thread.id}
                  type="button"
                  role="listitem"
                  className={`thread-row ${isPinned ? 'is-pinned' : ''}`}
                  onClick={() => onOpenThread(thread.id)}
                >
                  <div
                    className="avatar-circle"
                    style={
                      thread.avatarTint
                        ? { borderColor: `${thread.avatarTint}44` }
                        : undefined
                    }
                  >
                    {getInitials(thread.senderName)}
                    {isPinned && <span className="avatar-g2-badge" title="Pinned on Even G2" />}
                  </div>

                  <div className="thread-content">
                    <div className="thread-top">
                      <span className="thread-sender">{thread.senderName}</span>
                      <span className="thread-time tabular">{thread.receivedAt}</span>
                    </div>
                    <div className="thread-bottom">
                      <span className="thread-preview">{previewText}</span>
                      {thread.status === 'replied' ? (
                        <span className="replied-icon" title="Replied">
                          <CheckCheck size={15} />
                        </span>
                      ) : thread.unreadCount > 0 ? (
                        <span className="unread-badge tabular">{thread.unreadCount}</span>
                      ) : null}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
