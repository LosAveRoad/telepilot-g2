import React, { useEffect, useRef } from 'react';
import {
  G2_DISPLAY_HEIGHT,
  G2_DISPLAY_WIDTH,
  G2_LINE_HEIGHT,
  G2_TEXT_BRIGHTNESS_HEX,
  type G2LayoutBuildResult,
} from '../even/layout';
import type { HudRenderSnapshot } from '../types/telepilot';

interface G2WaveguideCanvasProps {
  snapshot: HudRenderSnapshot;
  layout: G2LayoutBuildResult;
  showBounds: boolean;
  incomingFlash: boolean;
  onSelectAction: (index: number) => void;
  onTriggerAction: (index: number) => void;
}

export const G2WaveguideCanvas: React.FC<G2WaveguideCanvasProps> = ({
  snapshot,
  layout,
  showBounds,
  incomingFlash,
  onSelectAction,
  onTriggerAction,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = G2_DISPLAY_WIDTH * dpr;
    canvas.height = G2_DISPLAY_HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Deep optical waveguide glass dark substrate
    ctx.fillStyle = '#020805';
    ctx.fillRect(0, 0, G2_DISPLAY_WIDTH, G2_DISPLAY_HEIGHT);

    // Subtle waveguide optical vignette glow
    const vignette = ctx.createRadialGradient(
      G2_DISPLAY_WIDTH / 2,
      G2_DISPLAY_HEIGHT / 2,
      36,
      G2_DISPLAY_WIDTH / 2,
      G2_DISPLAY_HEIGHT / 2,
      330,
    );
    vignette.addColorStop(0, 'rgba(34, 217, 114, 0.08)');
    vignette.addColorStop(1, 'rgba(2, 8, 5, 0.35)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, G2_DISPLAY_WIDTH, G2_DISPLAY_HEIGHT);

    // Subtle horizontal scanlines mimicking micro-LED waveguide optics
    ctx.fillStyle = 'rgba(34, 217, 114, 0.03)';
    for (let y = 0; y < G2_DISPLAY_HEIGHT; y += 3) {
      ctx.fillRect(0, y, G2_DISPLAY_WIDTH, 1);
    }

    const activeColor = G2_TEXT_BRIGHTNESS_HEX[snapshot.brightness];
    const borderColor = G2_TEXT_BRIGHTNESS_HEX[Math.max(1, Math.min(2, snapshot.brightness)) as 1 | 2];
    const dimColor = G2_TEXT_BRIGHTNESS_HEX[Math.max(1, snapshot.brightness - 2) as 0 | 1 | 2];

    // 2. Render each Even G2 LVGL container in exact 576x288 coordinates
    for (const box of layout.boxes) {
      const boxColor = G2_TEXT_BRIGHTNESS_HEX[box.textColor];

      // Container border (rounded rect matching Border_Width / Border_Radius)
      if (box.borderWidth > 0) {
        ctx.save();
        ctx.strokeStyle =
          box.name === 'telepilot-header'
            ? activeColor
            : borderColor;
        ctx.globalAlpha = box.name === 'telepilot-header' ? 0.52 : 0.34;
        ctx.lineWidth = box.borderWidth;
        ctx.beginPath();
        ctx.roundRect(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1, 5);
        ctx.stroke();
        ctx.restore();
      }

      if (box.kind === 'text') {
        ctx.save();
        ctx.fillStyle = boxColor;
        ctx.shadowColor = activeColor;
        ctx.shadowBlur = snapshot.brightness >= 3 ? 6 : 2;
        ctx.textBaseline = 'top';

        const isHeader = box.name === 'telepilot-header';
        const isFooter = box.name === 'telepilot-footer';
        const fontSize = isHeader ? 14 : isFooter ? 12 : 16;
        const lineStep = isHeader || isFooter ? 20 : G2_LINE_HEIGHT;
        ctx.font = `${isHeader ? '600' : '500'} ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;

        box.lines.forEach((line, idx) => {
          const drawX = box.x + box.padding;
          const drawY = box.y + box.padding + idx * lineStep;
          if (drawY + fontSize <= box.y + box.height + 2) {
            ctx.fillText(line, drawX, drawY, box.width - box.padding * 2);
          }
        });

        // Special progress bar inside body container during 3s Tap-to-Undo guard
        if (box.name === 'telepilot-body' && snapshot.mode === 'armed_send' && snapshot.armedSend) {
          const barX = box.x + box.padding;
          const barY = box.y + box.height - 16;
          const barW = box.width - box.padding * 2;
          const ratio =
            snapshot.armedSend.secondsRemaining / Math.max(1, snapshot.armedSend.totalSeconds);

          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(14, 77, 41, 0.55)';
          ctx.fillRect(barX, barY, barW, 6);

          ctx.fillStyle = activeColor;
          ctx.shadowColor = activeColor;
          ctx.shadowBlur = 8;
          ctx.fillRect(barX, barY, Math.max(8, barW * ratio), 6);
        }

        // Special animated waveform bars inside body container during Voice Capture
        if (box.name === 'telepilot-body' && snapshot.mode === 'voice_capture') {
          const waveY = box.y + box.height - 20;
          const bars = 24;
          const startX = box.x + box.padding;
          ctx.shadowBlur = 4;
          ctx.fillStyle = activeColor;
          for (let i = 0; i < bars; i += 1) {
            const amp =
              4 +
              Math.abs(
                Math.sin((i + snapshot.voice.pcmFramesReceived) * 0.75),
              ) *
                10;
            ctx.fillRect(startX + i * 11, waveY + (14 - amp), 6, amp);
          }
        }

        ctx.restore();
      } else if (box.kind === 'list') {
        // Render 2-column compact action grid inside the 560x76 LVGL action container
        const cols = 2;
        const rows = Math.ceil(box.lines.length / cols);
        const cellGapX = 8;
        const cellGapY = 6;
        const innerW = box.width - box.padding * 2;
        const innerH = box.height - box.padding * 2;
        const cellW = (innerW - cellGapX * (cols - 1)) / cols;
        const cellH = (innerH - cellGapY * Math.max(0, rows - 1)) / Math.max(1, rows);

        box.lines.forEach((label, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const cx = box.x + box.padding + col * (cellW + cellGapX);
          const cy = box.y + box.padding + row * (cellH + cellGapY);
          const isSelected = idx === box.selectedIndex;

          ctx.save();
          if (isSelected) {
            ctx.fillStyle = 'rgba(34, 217, 114, 0.16)';
            ctx.strokeStyle = activeColor;
            ctx.lineWidth = 1.5;
            ctx.shadowColor = activeColor;
            ctx.shadowBlur = 7;
          } else {
            ctx.fillStyle = 'rgba(14, 77, 41, 0.14)';
            ctx.strokeStyle = dimColor;
            ctx.lineWidth = 1;
            ctx.shadowBlur = 0;
          }
          ctx.beginPath();
          ctx.roundRect(cx, cy, cellW, cellH, 4);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = isSelected ? activeColor : G2_TEXT_BRIGHTNESS_HEX[Math.max(1, snapshot.brightness - 1) as 1 | 2 | 3];
          ctx.font = `${isSelected ? '700' : '500'} 13px "JetBrains Mono", ui-monospace, monospace`;
          ctx.textBaseline = 'middle';
          const prefix = isSelected ? '▸ ' : '  ';
          ctx.fillText(prefix + label, cx + 8, cy + cellH / 2 + 0.5, cellW - 14);
          ctx.restore();
        });
      }

      // Optional LVGL + @evenrealities/pretext diagnostic bounds overlay
      if (showBounds) {
        ctx.save();
        ctx.strokeStyle = '#5cff9d';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1;
        ctx.strokeRect(box.x, box.y, box.width, box.height);
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(2, 14, 8, 0.9)';
        const tag = `id:${box.id} z:${box.zOrderIndex} ${box.width}x${box.height} c:${box.textColor} w:${Math.max(0, ...box.lineWidths)}px`;
        ctx.font = '600 9px "JetBrains Mono", monospace';
        const tw = ctx.measureText(tag).width + 8;
        ctx.fillRect(box.x + box.width - tw - 2, box.y + 2, tw, 13);
        ctx.fillStyle = '#5cff9d';
        ctx.textBaseline = 'top';
        ctx.fillText(tag, box.x + box.width - tw + 2, box.y + 4);
        ctx.restore();
      }
    }

    // Subtle incoming urgent DM optical edge pulse
    if (incomingFlash) {
      ctx.save();
      ctx.strokeStyle = '#5cff9d';
      ctx.lineWidth = 4;
      ctx.shadowColor = '#5cff9d';
      ctx.shadowBlur = 16;
      ctx.strokeRect(2, 2, G2_DISPLAY_WIDTH - 4, G2_DISPLAY_HEIGHT - 4);
      ctx.restore();
    }
  }, [snapshot, layout, showBounds, incomingFlash]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * G2_DISPLAY_WIDTH;
    const y = ((e.clientY - rect.top) / rect.height) * G2_DISPLAY_HEIGHT;

    const actionBox = layout.boxes.find((b) => b.kind === 'list');
    if (!actionBox) return;

    if (
      x >= actionBox.x &&
      x <= actionBox.x + actionBox.width &&
      y >= actionBox.y &&
      y <= actionBox.y + actionBox.height
    ) {
      const cols = 2;
      const rows = Math.ceil(actionBox.lines.length / cols);
      const col = x < actionBox.x + actionBox.width / 2 ? 0 : 1;
      const row =
        rows <= 1
          ? 0
          : y < actionBox.y + actionBox.height / 2
            ? 0
            : 1;
      const idx = row * cols + col;
      if (idx >= 0 && idx < actionBox.lines.length) {
        onSelectAction(idx);
        onTriggerAction(idx);
      }
    }
  };

  return (
    <div className="g2-bezel-shell" aria-label="Even Realities G2 576 by 288 Optical Waveguide Display">
      <div className="g2-bezel-top">
        <div className="g2-bezel-brand">
          <span className="g2-led-dot" data-active={snapshot.device.connected ? 'true' : 'false'} />
          <span className="g2-bezel-title">EVEN G2 · WAVEGUIDE HUD</span>
          <span className="g2-spec-chip">576×288 · 4-BIT EMERALD</span>
        </div>
        <div className="g2-bezel-telemetry">
          <span>textColor:{snapshot.brightness}/4</span>
          <span>pretext:{layout.bodyMetrics.pretextLineCount}L/{layout.bodyMetrics.pretextHeight}px</span>
          <span>BLE {snapshot.device.batteryLevel}%</span>
        </div>
      </div>

      <div className="g2-lens-aperture">
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          className="g2-canvas"
          role="img"
          aria-label={`Even G2 monochrome green HUD showing ${snapshot.thread ? snapshot.thread.senderName : 'inbox status'}`}
        />
      </div>

      <div className="g2-bezel-bottom">
        <span className="g2-sdk-badge" data-valid={layout.validation.valid ? 'true' : 'false'}>
          {layout.validation.valid
            ? 'SDK VALIDATED · 4 LVGL CONTAINERS · zOrder 1..4'
            : 'VALIDATION WARNING'}
        </span>
        <span className="g2-privacy-pill" data-masked={snapshot.privacyMasked ? 'true' : 'false'}>
          {snapshot.privacyMasked
            ? `EYES-ONLY MASK (${layout.redactedCount} REDACTED)`
            : 'EYES-ONLY UNLOCKED'}
        </span>
      </div>
    </div>
  );
};
