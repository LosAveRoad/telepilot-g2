import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Grid,
  Mic,
  RotateCcw,
  Sun,
} from 'lucide-react';
import { EventSourceType, OsEventTypeList } from '../even/bridge';

interface HardwareDeckProps {
  brightness: 0 | 1 | 2 | 3 | 4;
  privacyMasked: boolean;
  showBounds: boolean;
  micActive: boolean;
  lastGestureLabel: string;
  onEmitTouch: (eventType: OsEventTypeList, source: EventSourceType) => void;
  onSetBrightness: (level: 0 | 1 | 2 | 3 | 4) => void;
  onTogglePrivacy: () => void;
  onToggleBounds: () => void;
}

export const HardwareDeck: React.FC<HardwareDeckProps> = ({
  brightness,
  privacyMasked,
  showBounds,
  micActive,
  lastGestureLabel,
  onEmitTouch,
  onSetBrightness,
  onTogglePrivacy,
  onToggleBounds,
}) => {
  const [ringAngle, setRingAngle] = useState(0);

  const handleRingScroll = (dir: 'up' | 'down') => {
    setRingAngle((prev) => prev + (dir === 'up' ? -24 : 24));
    onEmitTouch(
      dir === 'up'
        ? OsEventTypeList.SCROLL_TOP_EVENT
        : OsEventTypeList.SCROLL_BOTTOM_EVENT,
      EventSourceType.TOUCH_EVENT_FROM_RING,
    );
  };

  return (
    <section className="hardware-deck" aria-label="Even R1 Ring and G2 Temple Hardware Controller">
      <div className="hardware-deck-grid">
        {/* Even R1 Ring Interactive Rotary Controller */}
        <div className="ring-module">
          <div className="module-eyebrow">EVEN R1 RING · TOUCH_EVENT_FROM_RING</div>
          <div className="ring-assembly">
            <div
              className="ring-halo"
              style={{ transform: `rotate(${ringAngle}deg)` }}
              aria-hidden="true"
            />
            <button
              type="button"
              className="ring-btn ring-up"
              onClick={() => handleRingScroll('up')}
              title="R1 Scroll Up (Arrow Up)"
            >
              <ChevronUp size={15} />
              <span>SCROLL</span>
            </button>

            <button
              type="button"
              className="ring-btn ring-center"
              onClick={() =>
                onEmitTouch(
                  OsEventTypeList.CLICK_EVENT,
                  EventSourceType.TOUCH_EVENT_FROM_RING,
                )
              }
              title="R1 Tap / Confirm (Enter or Space)"
            >
              <span className="ring-center-label">TAP</span>
              <span className="ring-center-sub">CONFIRM</span>
            </button>

            <button
              type="button"
              className="ring-btn ring-down"
              onClick={() => handleRingScroll('down')}
              title="R1 Scroll Down (Arrow Down)"
            >
              <span>SCROLL</span>
              <ChevronDown size={15} />
            </button>
          </div>

          <div className="ring-secondary-row">
            <button
              type="button"
              className="chip-btn"
              onClick={() =>
                onEmitTouch(
                  OsEventTypeList.DOUBLE_CLICK_EVENT,
                  EventSourceType.TOUCH_EVENT_FROM_RING,
                )
              }
              title="R1 Double-Tap: Abort 3s Guard or Toggle Eyes-Only (Esc)"
            >
              <RotateCcw size={13} />
              2× Tap (Undo)
            </button>
            <button
              type="button"
              className={`chip-btn ${micActive ? 'chip-btn-live' : ''}`}
              onClick={() =>
                onEmitTouch(
                  OsEventTypeList.LONG_PRESS_EVENT,
                  EventSourceType.TOUCH_EVENT_FROM_RING,
                )
              }
              title="R1 Long-Press: Open Even G2 Glasses Mic (V)"
            >
              <Mic size={13} />
              Hold (Voice)
            </button>
          </div>
        </div>

        {/* G2 Left / Right Temple Touch Pads + Display Calibration */}
        <div className="temple-module">
          <div className="module-eyebrow">G2 TEMPLES & OPTICAL CALIBRATION</div>

          <div className="temple-pad-grid">
            <button
              type="button"
              className="temple-pad"
              onClick={() =>
                onEmitTouch(
                  OsEventTypeList.CLICK_EVENT,
                  EventSourceType.TOUCH_EVENT_FROM_GLASSES_L,
                )
              }
            >
              <span className="temple-title">LEFT TEMPLE TAP</span>
              <span className="temple-desc">Next Priority Card</span>
            </button>

            <button
              type="button"
              className="temple-pad"
              onClick={() =>
                onEmitTouch(
                  OsEventTypeList.CLICK_EVENT,
                  EventSourceType.TOUCH_EVENT_FROM_GLASSES_R,
                )
              }
            >
              <span className="temple-title">RIGHT TEMPLE TAP</span>
              <span className="temple-desc">Execute Action</span>
            </button>

            <button
              type="button"
              className={`temple-pad ${privacyMasked ? 'temple-pad-active' : ''}`}
              onClick={onTogglePrivacy}
            >
              <span className="temple-title">
                {privacyMasked ? <EyeOff size={13} /> : <Eye size={13} />} EYES-ONLY
              </span>
              <span className="temple-desc">
                {privacyMasked ? 'Tap to Reveal [P]' : 'Tap to Mask [P]'}
              </span>
            </button>

            <button
              type="button"
              className={`temple-pad ${showBounds ? 'temple-pad-active' : ''}`}
              onClick={onToggleBounds}
            >
              <span className="temple-title">
                <Grid size={13} /> PRETEXT BOUNDS
              </span>
              <span className="temple-desc">
                {showBounds ? 'LVGL Overlay ON' : 'Inspect 576×288'}
              </span>
            </button>
          </div>

          <div className="brightness-strip">
            <span className="brightness-label">
              <Sun size={13} />
              textColor (0–4)
            </span>
            <div className="brightness-pills" role="group" aria-label="Even G2 text brightness levels">
              {([0, 1, 2, 3, 4] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className={`bright-pill ${brightness === lvl ? 'bright-pill-active' : ''}`}
                  onClick={() => onSetBrightness(lvl)}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <div className="gesture-telemetry-line">
            <span className="gesture-dot" />
            <span className="gesture-text">{lastGestureLabel}</span>
          </div>
        </div>
      </div>

      <div className="kbd-legend" aria-label="Keyboard shortcuts">
        <span><kbd>↑</kbd><kbd>↓</kbd> R1 Scroll</span>
        <span><kbd>Enter</kbd> / <kbd>Space</kbd> Tap</span>
        <span><kbd>←</kbd><kbd>→</kbd> Card</span>
        <span><kbd>V</kbd> Voice Mic</span>
        <span><kbd>P</kbd> Eyes-Only</span>
        <span><kbd>Esc</kbd> Abort Guard</span>
      </div>
    </section>
  );
};
