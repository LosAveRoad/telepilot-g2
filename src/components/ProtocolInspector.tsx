import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Cpu, Layers, Send, TerminalSquare } from 'lucide-react';
import type { G2LayoutBuildResult } from '../even/layout';
import type { SdkAuditEntry, TelegramAuditEntry } from '../types/telepilot';

interface ProtocolInspectorProps {
  open: boolean;
  onToggle: () => void;
  sdkLogs: SdkAuditEntry[];
  telegramLogs: TelegramAuditEntry[];
  layout: G2LayoutBuildResult;
}

type InspectorTab = 'sdk' | 'telegram' | 'pretext';

export const ProtocolInspector: React.FC<ProtocolInspectorProps> = ({
  open,
  onToggle,
  sdkLogs,
  telegramLogs,
  layout,
}) => {
  const [tab, setTab] = useState<InspectorTab>('sdk');

  return (
    <section className="inspector-drawer" aria-label="Deterministic SDK and Telegram Protocol Inspector">
      <button
        type="button"
        className="inspector-toggle-bar"
        onClick={onToggle}
        aria-expanded={open}
      >
        <div className="inspector-toggle-left">
          <TerminalSquare size={15} />
          <span className="inspector-title">Deterministic Protocol Audit Trail</span>
          <span className="inspector-count">SDK: {sdkLogs.length}</span>
          <span className="inspector-count">Telegram: {telegramLogs.length}</span>
          <span className="inspector-count">
            Pretext: {layout.bodyMetrics.pretextLineCount}L / {layout.bodyMetrics.pretextHeight}px
          </span>
        </div>
        <div className="inspector-toggle-right">
          <span>{open ? 'Collapse Inspector' : 'Inspect Live SDK & Telegram JSON'}</span>
          {open ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </div>
      </button>

      {open ? (
        <div className="inspector-body">
          <div className="inspector-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'sdk'}
              className={`inspector-tab ${tab === 'sdk' ? 'inspector-tab-active' : ''}`}
              onClick={() => setTab('sdk')}
            >
              <Cpu size={13} />
              Even Hub SDK ({sdkLogs.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'telegram'}
              className={`inspector-tab ${tab === 'telegram' ? 'inspector-tab-active' : ''}`}
              onClick={() => setTab('telegram')}
            >
              <Send size={13} />
              Telegram Bot API ({telegramLogs.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'pretext'}
              className={`inspector-tab ${tab === 'pretext' ? 'inspector-tab-active' : ''}`}
              onClick={() => setTab('pretext')}
            >
              <Layers size={13} />
              @evenrealities/pretext 576×288
            </button>
          </div>

          {tab === 'sdk' ? (
            <div className="audit-list">
              {sdkLogs.slice(0, 14).map((entry) => (
                <details key={entry.id} className="audit-row">
                  <summary className="audit-summary">
                    <span className={`audit-dir ${entry.direction === 'G2 -> APP' ? 'dir-in' : 'dir-out'}`}>
                      {entry.direction}
                    </span>
                    <code className="audit-method">{entry.method}</code>
                    <span className="audit-desc">{entry.summary}</span>
                    <span className={`audit-valid ${entry.validated ? 'is-ok' : 'is-err'}`}>
                      {entry.validated ? 'VALID' : 'ERR'}
                    </span>
                  </summary>
                  <pre className="audit-json">{JSON.stringify(entry.payload, null, 2)}</pre>
                </details>
              ))}
            </div>
          ) : null}

          {tab === 'telegram' ? (
            <div className="audit-list">
              {telegramLogs.length === 0 ? (
                <div className="audit-empty">
                  No Telegram API payloads dispatched yet. Tap any smart reply or Voice preset to trigger a verifiable <code>sendMessage</code> payload (protected by the 3-second Tap-to-Undo guard).
                </div>
              ) : (
                telegramLogs.slice(0, 12).map((entry) => (
                  <details key={entry.id} className="audit-row" open={telegramLogs[0]?.id === entry.id}>
                    <summary className="audit-summary">
                      <span className={`audit-dir ${entry.status === 'ok' ? 'dir-out' : 'dir-warn'}`}>
                        {entry.mode.toUpperCase()} · {entry.status.toUpperCase()}
                      </span>
                      <code className="audit-method">{entry.endpoint}</code>
                      <span className="audit-desc">{entry.latencyMs}ms</span>
                    </summary>
                    <div className="audit-split-json">
                      <div>
                        <span className="json-label">Request JSON</span>
                        <pre className="audit-json">{JSON.stringify(entry.request, null, 2)}</pre>
                      </div>
                      <div>
                        <span className="json-label">Response JSON</span>
                        <pre className="audit-json">{JSON.stringify(entry.response, null, 2)}</pre>
                      </div>
                    </div>
                  </details>
                ))
              )}
            </div>
          ) : null}

          {tab === 'pretext' ? (
            <div className="pretext-metrics-grid">
              {layout.boxes.map((box) => (
                <div key={box.id} className="pretext-box-card">
                  <div className="pretext-box-head">
                    <code>
                      #{box.id} {box.name}
                    </code>
                    <span>
                      x:{box.x} y:{box.y} · {box.width}×{box.height}px · z:{box.zOrderIndex} · c:{box.textColor}
                    </span>
                  </div>
                  <div className="pretext-lines">
                    {box.lines.map((line, i) => (
                      <div key={i} className="pretext-line-row">
                        <span className="pretext-line-text">{line || '(empty)'}</span>
                        <code className="pretext-line-px">{box.lineWidths[i] ?? 0}px</code>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
};
