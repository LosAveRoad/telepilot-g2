import React, { useEffect, useState } from 'react';
import type { ArmedSendState } from '../types/telepilot';

interface UndoToastProps {
  armedSend: ArmedSendState;
  onCancel: () => void;
  onSendNow: () => void;
}

export const UndoToast: React.FC<UndoToastProps> = ({
  armedSend,
  onCancel,
  onSendNow,
}) => {
  const [displayTenths, setDisplayTenths] = useState(armedSend.secondsRemaining * 10);

  useEffect(() => {
    setDisplayTenths(armedSend.secondsRemaining * 10);
  }, [armedSend.secondsRemaining, armedSend.threadId, armedSend.replyText]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setDisplayTenths((prev) => Math.max(0, prev - 1));
    }, 100);
    return () => window.clearInterval(id);
  }, [armedSend.threadId, armedSend.replyText]);

  const totalTenths = Math.max(10, armedSend.totalSeconds * 10);
  const pct = Math.max(0, Math.min(100, (displayTenths / totalTenths) * 100));
  const formatted = (displayTenths / 10).toFixed(1);

  return (
    <div className="undo-toast-wrap" role="status" aria-live="polite">
      <div className="undo-toast">
        <div className="undo-toast-info">
          <div className="undo-toast-title">
            <span className="status-dot is-pulse" />
            <span className="tabular">
              Sending to {armedSend.recipientLabel} in {formatted}s
            </span>
          </div>
          <div className="undo-toast-sub">{armedSend.replyText}</div>
        </div>

        <div className="undo-toast-actions">
          <button type="button" className="undo-send-now" onClick={onSendNow}>
            Now
          </button>
          <button type="button" className="undo-cancel-pill" onClick={onCancel}>
            Cancel
          </button>
        </div>

        <div className="undo-progress-track">
          <div className="undo-progress-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
};
