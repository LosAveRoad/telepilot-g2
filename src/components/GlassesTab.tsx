import React from 'react';
import { ChevronLeft, ChevronRight, Mic, Square } from 'lucide-react';
import type { G2LayoutBuildResult } from '../even/layout';
import type { DeviceTelemetry, VoiceSessionState } from '../types/telepilot';

interface GlassesTabProps {
  device: DeviceTelemetry;
  layout: G2LayoutBuildResult;
  voice: VoiceSessionState;
  waveformLevels: number[];
  recordingSeconds: number;
  privacyMasked: boolean;
  undoGuardEnabled: boolean;
  brightness: 0 | 1 | 2 | 3 | 4;
  sttEngineLabel: string;
  onPrevThread: () => void;
  onNextThread: () => void;
  onTriggerOpticalAction: (index: number) => void;
  onToggleMic: () => void;
  onTogglePrivacy: () => void;
  onToggleUndoGuard: () => void;
  onSetBrightness: (level: 0 | 1 | 2 | 3 | 4) => void;
}

export const GlassesTab: React.FC<GlassesTabProps> = ({
  device,
  layout,
  voice,
  waveformLevels,
  recordingSeconds,
  privacyMasked,
  undoGuardEnabled,
  brightness,
  sttEngineLabel,
  onPrevThread,
  onNextThread,
  onTriggerOpticalAction,
  onToggleMic,
  onTogglePrivacy,
  onToggleUndoGuard,
  onSetBrightness,
}) => {
  const bodyLines = layout.boxes[1]?.lines ?? [];
  const actionBox = layout.boxes[2];
  const actions = actionBox?.lines ?? [];
  const selectedAction = actionBox?.selectedIndex ?? 0;
  const footerLine = layout.boxes[3]?.lines[0] ?? '';

  const mins = Math.floor(recordingSeconds / 60);
  const secs = String(recordingSeconds % 60).padStart(2, '0');

  return (
    <div className="screen-scroll">
      <div className="screen-stack">
        {/* Matte Even G2 Hardware Card */}
        <section className="card hardware-hero" aria-label="Even G2 hardware status">
          <svg
            className="g2-silhouette"
            viewBox="0 0 260 80"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Left temple arm */}
            <path
              d="M14 26L34 22"
              stroke="#52525B"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Right temple arm */}
            <path
              d="M226 22L246 26"
              stroke="#52525B"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Left lens frame */}
            <rect
              x="32"
              y="16"
              width="84"
              height="48"
              rx="18"
              stroke="#D4D4D8"
              strokeWidth="2.2"
              fill="#0E0E11"
            />
            {/* Right lens frame */}
            <rect
              x="144"
              y="16"
              width="84"
              height="48"
              rx="18"
              stroke="#D4D4D8"
              strokeWidth="2.2"
              fill="#0E0E11"
            />
            {/* Bridge */}
            <path
              d="M116 32C122 26 138 26 144 32"
              stroke="#D4D4D8"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Subtle optical waveguide reflection in lenses */}
            <rect
              x="54"
              y="32"
              width="40"
              height="16"
              rx="4"
              fill="rgba(16, 185, 129, 0.12)"
              stroke="rgba(16, 185, 129, 0.35)"
              strokeWidth="1"
            />
            <rect
              x="166"
              y="32"
              width="40"
              height="16"
              rx="4"
              fill="rgba(16, 185, 129, 0.12)"
              stroke="rgba(16, 185, 129, 0.35)"
              strokeWidth="1"
            />
            <line x1="60" y1="38" x2="86" y2="38" stroke="#10B981" strokeWidth="1.2" strokeOpacity="0.6" />
            <line x1="60" y1="43" x2="78" y2="43" stroke="#10B981" strokeWidth="1.2" strokeOpacity="0.35" />
            <line x1="172" y1="38" x2="198" y2="38" stroke="#10B981" strokeWidth="1.2" strokeOpacity="0.6" />
            <line x1="172" y1="43" x2="190" y2="43" stroke="#10B981" strokeWidth="1.2" strokeOpacity="0.35" />
          </svg>

          <div className="hardware-title-row">
            <span className="hardware-name">Even G2</span>
            <span className="hardware-badge">
              <span className="status-dot" />
              {device.runtimeMode === 'native_webview' ? 'Connected' : 'Ready'}
            </span>
          </div>

          <div className="hardware-stats">
            <div className="stat-cell">
              <span className="stat-value tabular">{device.batteryLevel}%</span>
              <span className="stat-label">Battery</span>
            </div>
            <div className="stat-cell">
              <span className="stat-value">Paired</span>
              <span className="stat-label">R1 Ring</span>
            </div>
            <div className="stat-cell">
              <span className="stat-value tabular">576×288</span>
              <span className="stat-label">Optics</span>
            </div>
          </div>
        </section>

        {/* Optical Feed Preview */}
        <section className="optical-card" aria-label="Optical feed preview">
          <div className="optical-header">
            <div className="optical-kicker">
              <span className="status-dot" />
              <span>Optical Feed</span>
            </div>
            <div className="icon-btn-group">
              <button
                type="button"
                className="icon-btn"
                onClick={onPrevThread}
                aria-label="Previous thread"
              >
                <ChevronLeft size={15} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={onNextThread}
                aria-label="Next thread"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>

          <div className="optical-lens-surface">
            <div className="optical-meta-row">
              <span>{layout.headerLeft}</span>
              <span className="tabular">{layout.headerRight}</span>
            </div>

            <div className="optical-hero-body">
              {bodyLines.map((line, idx) => (
                <div key={`${idx}-${line}`}>{line}</div>
              ))}
            </div>

            {actions.length > 0 && (
              <div className="optical-actions-preview">
                {actions.slice(0, 3).map((label, idx) => (
                  <button
                    key={`${idx}-${label}`}
                    type="button"
                    className={`optical-action-item ${idx === selectedAction ? 'is-selected' : ''}`}
                    onClick={() => onTriggerOpticalAction(idx)}
                  >
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            )}

            {footerLine && <div className="optical-whisper-footer">{footerLine}</div>}
          </div>
        </section>

        {/* Real 16kHz PCM Mic Capture */}
        <section className="card mic-card" aria-label="Live microphone capture">
          <div className="section-label" style={{ padding: 0 }}>
            <span>Voice Capture</span>
            <span className="tabular">
              {voice.active ? `${mins}:${secs}` : sttEngineLabel}
            </span>
          </div>

          <div className="mic-row">
            <button
              type="button"
              className={`mic-trigger-btn ${voice.active ? 'is-live' : ''}`}
              onClick={onToggleMic}
            >
              {voice.active ? <Square size={13} /> : <Mic size={15} />}
              <span>
                {voice.status === 'transcribing'
                  ? 'Transcribing...'
                  : voice.active
                    ? 'Stop & Draft'
                    : 'Record Reply'}
              </span>
            </button>

            <div className="waveform-strip" aria-hidden="true">
              {waveformLevels.map((lvl, idx) => {
                const h = Math.max(4, Math.min(26, Math.round(4 + lvl * 22)));
                return (
                  <span
                    key={idx}
                    className={`waveform-bar ${voice.active ? 'is-live' : ''}`}
                    style={{ height: `${h}px` }}
                  />
                );
              })}
            </div>
          </div>

          {(voice.interimTranscript || voice.finalTranscript || voice.errorMessage) && (
            <div className="mic-transcript-note">
              {voice.errorMessage
                ? voice.errorMessage
                : voice.finalTranscript || voice.interimTranscript}
            </div>
          )}
        </section>

        {/* Quick Hardware Controls */}
        <section className="settings-group" aria-label="Quick controls">
          <div className="settings-row">
            <div className="settings-row-text">
              <span className="settings-row-title">Eyes-Only Privacy Mask</span>
              <span className="settings-row-sub">
                Redact amounts, tokens, and codes on glasses
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={privacyMasked}
              aria-label="Eyes-Only Privacy Mask"
              className="ios-switch"
              onClick={onTogglePrivacy}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          <div className="settings-row">
            <div className="settings-row-text">
              <span className="settings-row-title">3s Tap-to-Undo Guard</span>
              <span className="settings-row-sub">
                Hold outbound replies 3s with double-tap cancel
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={undoGuardEnabled}
              aria-label="3s Tap-to-Undo Guard"
              className="ios-switch"
              onClick={onToggleUndoGuard}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          <div className="slider-row">
            <div className="slider-head">
              <span className="settings-row-title">Display Brightness</span>
              <span className="settings-row-value tabular">{brightness} / 4</span>
            </div>
            <input
              type="range"
              min={0}
              max={4}
              step={1}
              value={brightness}
              aria-label="Display Brightness"
              className="minimal-slider"
              onChange={(e) =>
                onSetBrightness(Number(e.target.value) as 0 | 1 | 2 | 3 | 4)
              }
            />
          </div>
        </section>
      </div>
    </div>
  );
};
