import {
  getAdvW,
  getTextWidth,
  measureTextWrap,
  pxTruncate,
} from '@evenrealities/pretext';
import {
  CreateStartUpPageContainer,
  ListContainerProperty,
  ListItemContainerProperty,
  MenuContainerProperty,
  MenuItemProperty,
  RebuildPageContainer,
  TextContainerProperty,
  TextContainerUpgrade,
  validateEvenHubPageContainer,
  type EvenHubPageContainerValidationResult,
} from '@evenrealities/even_hub_sdk';
import { redactSensitiveText } from './privacy';
import type { HudRenderSnapshot } from '../types/telepilot';

/** Exact Even Realities G2 optical waveguide resolution and LVGL typography metrics */
export const G2_DISPLAY_WIDTH = 576;
export const G2_DISPLAY_HEIGHT = 288;
export const G2_LINE_HEIGHT = 27;

/** 4-bit Monochrome Green 5-step brightness palette (textColor 0..4) */
export const G2_TEXT_BRIGHTNESS_HEX: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: '#04120a',
  1: '#0e4d29',
  2: '#18984f',
  3: '#22d972',
  4: '#5cff9d',
};

/** Stable container IDs matching G2 firmware container slots */
export const G2_CONTAINER_IDS = {
  HEADER: 1,
  BODY: 2,
  ACTION_LIST: 3,
  FOOTER: 4,
} as const;

export const G2_MENU_ITEM_IDS = {
  TOGGLE_PRIVACY: 101,
  START_VOICE: 102,
  SYNC_TELEGRAM: 103,
  NEXT_THREAD: 104,
} as const;

export interface WrappedG2Text {
  lines: string[];
  lineWidths: number[];
  totalHeight: number;
  truncated: boolean;
  budgetPx: number;
  pretextLineCount: number;
  pretextHeight: number;
  pretextLineWidths: number[];
}

export interface G2ContainerBox {
  id: number;
  name: string;
  kind: 'text' | 'list';
  x: number;
  y: number;
  width: number;
  height: number;
  padding: number;
  borderWidth: number;
  zOrderIndex: number;
  textColor: 0 | 1 | 2 | 3 | 4;
  lines: string[];
  lineWidths: number[];
  selectedIndex?: number;
}

export interface G2LayoutBuildResult {
  boxes: G2ContainerBox[];
  startupContainer: CreateStartUpPageContainer;
  rebuildContainer: RebuildPageContainer;
  bodyUpgrade: TextContainerUpgrade;
  validation: EvenHubPageContainerValidationResult;
  bodyMetrics: WrappedG2Text;
  redactedCount: number;
}

export function clampBrightness(level: number): 0 | 1 | 2 | 3 | 4 {
  const clamped = Math.max(0, Math.min(4, Math.round(level)));
  return clamped as 0 | 1 | 2 | 3 | 4;
}

export function measureSingleLinePx(text: string): number {
  return getTextWidth(text);
}

export function truncateSingleLinePx(text: string, maxPx: number): string {
  if (maxPx <= 0) return '';
  return pxTruncate(text, maxPx);
}

export function getCodepointAdvancePx(char: string): number {
  const cp = char.codePointAt(0);
  if (cp === undefined) return 0;
  return getAdvW(cp) / 16;
}

/**
 * Pixel-accurate text wrapper backed directly by @evenrealities/pretext.
 * Guarantees every output line fits strictly within `maxWidthPx` and clamps cleanly
 * to `maxLines` with `pxTruncate(..., maxWidthPx)` so LVGL never clips on 576×288.
 */
export function wrapTextForG2(
  text: string,
  maxWidthPx: number,
  maxLines = 5,
): WrappedG2Text {
  const safeMaxWidth = Math.max(40, Math.floor(maxWidthPx));
  const safeMaxLines = Math.max(1, maxLines);
  const paragraphs = (text || '').replace(/\r\n/g, '\n').split('\n');
  const rawLines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      rawLines.push('');
      continue;
    }

    const tokens = trimmed.split(/\s+/);
    let current = '';

    for (const token of tokens) {
      const candidate = current ? `${current} ${token}` : token;
      if (getTextWidth(candidate) <= safeMaxWidth) {
        current = candidate;
        continue;
      }

      if (current) {
        rawLines.push(current);
        current = '';
      }

      if (getTextWidth(token) <= safeMaxWidth) {
        current = token;
      } else {
        // Hard-break an oversized unbroken token (e.g. URL or hash) codepoint by codepoint
        let slice = '';
        for (const ch of Array.from(token)) {
          const nextSlice = slice + ch;
          if (getTextWidth(nextSlice) > safeMaxWidth && slice) {
            rawLines.push(slice);
            slice = ch;
          } else {
            slice = nextSlice;
          }
        }
        current = slice;
      }
    }

    if (current) {
      rawLines.push(current);
    }
  }

  let truncated = false;
  let finalLines = rawLines;

  if (rawLines.length > safeMaxLines) {
    truncated = true;
    finalLines = rawLines.slice(0, safeMaxLines);
    const overflowSeed = `${finalLines[safeMaxLines - 1]} ${rawLines[safeMaxLines]}`.trim();
    finalLines[safeMaxLines - 1] = pxTruncate(overflowSeed, safeMaxWidth);
  }

  finalLines = finalLines.map((line) =>
    getTextWidth(line) > safeMaxWidth ? pxTruncate(line, safeMaxWidth) : line,
  );

  const lineWidths = finalLines.map((line) => getTextWidth(line));
  const pretextCheck = measureTextWrap(finalLines.join('\n'), safeMaxWidth);

  return {
    lines: finalLines,
    lineWidths,
    totalHeight: Math.max(1, finalLines.length) * G2_LINE_HEIGHT,
    truncated,
    budgetPx: safeMaxWidth,
    pretextLineCount: pretextCheck.lineCount,
    pretextHeight: pretextCheck.height,
    pretextLineWidths: pretextCheck.lineWidths,
  };
}

function buildContextMenu(): MenuContainerProperty {
  return new MenuContainerProperty({
    menuItems: [
      new MenuItemProperty({
        itemID: G2_MENU_ITEM_IDS.TOGGLE_PRIVACY,
        itemName: 'Eyes-Only Lock',
      }),
      new MenuItemProperty({
        itemID: G2_MENU_ITEM_IDS.START_VOICE,
        itemName: 'Voice Reply',
      }),
      new MenuItemProperty({
        itemID: G2_MENU_ITEM_IDS.NEXT_THREAD,
        itemName: 'Next Priority',
      }),
      new MenuItemProperty({
        itemID: G2_MENU_ITEM_IDS.SYNC_TELEGRAM,
        itemName: 'Sync Telegram',
      }),
    ],
  });
}

/**
 * Generates exact 576×288 Even G2 LVGL container definitions AND SDK-validated
 * CreateStartUpPageContainer / RebuildPageContainer / TextContainerUpgrade payloads.
 */
export function buildG2Layout(snapshot: HudRenderSnapshot): G2LayoutBuildResult {
  const brightPrimary = clampBrightness(snapshot.brightness);
  const brightSecondary = clampBrightness(Math.max(1, snapshot.brightness - 1));
  const brightMuted = clampBrightness(Math.max(1, snapshot.brightness - 2));

  const headerInnerPx = 560 - 16; // 544px
  const bodyInnerPx = 560 - 20; // 540px
  const footerInnerPx = 560 - 16;

  let headerText = 'TELEPILOT G2  ·  INBOX CLEAR';
  let bodySourceText = 'All priority Telegram threads resolved. Tap Sync or Inject Urgent DM to test live triage.';
  let actionLabels: string[] = ['Sync Telegram', 'Voice Command'];
  let footerText = 'R1: SCROLL  ·  TAP: CONFIRM  ·  HOLD: VOICE  ·  2X: UNDO';
  let redactedCount = 0;

  if (snapshot.mode === 'armed_send' && snapshot.armedSend) {
    const secs = snapshot.armedSend.secondsRemaining;
    headerText = pxTruncate(
      `ARMED SEND (${secs}s)  ->  ${snapshot.armedSend.recipientLabel}`,
      headerInnerPx,
    );
    const maskedDraft = redactSensitiveText(snapshot.armedSend.replyText, snapshot.privacyMasked);
    redactedCount = maskedDraft.redactedCount;
    bodySourceText = `"${maskedDraft.text}"\nSending via Telegram sendMessage in ${secs}s...`;
    actionLabels = ['[2X TAP / ESC] ABORT SEND', '[TAP] SEND IMMEDIATELY'];
    footerText = pxTruncate(
      `SAFETY GUARD ACTIVE  ·  ${secs}s TAP-TO-UNDO WINDOW`,
      footerInnerPx,
    );
  } else if (snapshot.mode === 'voice_capture') {
    const target = snapshot.thread ? snapshot.thread.senderHandle : 'Telegram';
    headerText = pxTruncate(
      `G2 MIC LIVE [SELF]  ->  ${target}`,
      headerInnerPx,
    );
    const spoken =
      snapshot.voice.interimTranscript ||
      snapshot.voice.finalTranscript ||
      'Listening on Even G2 beamformed mic... speak reply or say "Cancel".';
    bodySourceText = spoken;
    actionLabels = ['Confirm Voice Draft', 'Abort Voice Capture'];
    footerText = pxTruncate(
      `PCM FRAMES: ${snapshot.voice.pcmFramesReceived}  ·  TAP TO ARM 3s SEND`,
      footerInnerPx,
    );
  } else if (snapshot.mode === 'sent_confirm' && snapshot.sentConfirm) {
    headerText = pxTruncate(
      `SENT TO ${snapshot.sentConfirm.recipientLabel}  ·  MSG #${snapshot.sentConfirm.telegramMessageId}`,
      headerInnerPx,
    );
    const maskedSent = redactSensitiveText(snapshot.sentConfirm.replyText, snapshot.privacyMasked);
    redactedCount = maskedSent.redactedCount;
    bodySourceText = `Delivered (${snapshot.sentConfirm.mode.toUpperCase()}): "${maskedSent.text}"`;
    actionLabels = ['Next Priority Card', 'Keep Reviewing'];
    footerText = pxTruncate(
      'TELEGRAM WRITE CONFIRMED  ·  ADVANCING QUEUE',
      footerInnerPx,
    );
  } else if (snapshot.thread) {
    const t = snapshot.thread;
    const latestInbound = [...t.messages].reverse().find((m) => m.direction === 'inbound') ?? t.messages[0];
    const privacyTag = snapshot.privacyMasked ? 'EYES-ONLY' : 'OPEN';
    const queueLabel = `${snapshot.queueIndex + 1}/${Math.max(1, snapshot.queueTotal)}`;
    const modeTag = snapshot.connectionMode === 'live' ? 'LIVE' : 'DEMO';
    headerText = pxTruncate(
      `${t.priority} ${t.category} · ${t.senderName} (${t.senderHandle}) [${queueLabel} ${privacyTag} ${modeTag}]`,
      headerInnerPx,
    );

    const rawBody = latestInbound ? latestInbound.text : t.summary;
    const redaction = redactSensitiveText(rawBody, snapshot.privacyMasked);
    redactedCount = redaction.redactedCount;
    bodySourceText = redaction.text;

    actionLabels = t.actions.map((a, idx) =>
      pxTruncate(`${idx + 1}. ${a.label}`, 250),
    );

    const statusHint = snapshot.statusBanner
      ? snapshot.statusBanner
      : redactedCount > 0
        ? `${redactedCount} SENSITIVE FIELD${redactedCount > 1 ? 'S' : ''} MASKED · [P] REVEAL · [V] VOICE`
        : 'R1 SCROLL ACTIONS · TAP CONFIRM · HOLD VOICE · [P] PRIVACY';
    footerText = pxTruncate(statusHint, footerInnerPx);
  }

  const bodyMetrics = wrapTextForG2(bodySourceText, bodyInnerPx, 4);

  const headerContainer = new TextContainerProperty({
    containerID: G2_CONTAINER_IDS.HEADER,
    containerName: 'telepilot-header',
    xPosition: 8,
    yPosition: 6,
    width: 560,
    height: 34,
    paddingLength: 6,
    borderWidth: 1,
    borderColor: 2,
    borderRadius: 4,
    zOrderIndex: 1,
    content: headerText,
    textColor: brightPrimary,
    isEventCapture: 0,
  });

  const bodyContainer = new TextContainerProperty({
    containerID: G2_CONTAINER_IDS.BODY,
    containerName: 'telepilot-body',
    xPosition: 8,
    yPosition: 44,
    width: 560,
    height: 126,
    paddingLength: 8,
    borderWidth: 1,
    borderColor: 1,
    borderRadius: 6,
    zOrderIndex: 2,
    content: bodyMetrics.lines.join('\n'),
    textColor: brightPrimary,
    isEventCapture: 0,
  });

  const listContainer = new ListContainerProperty({
    containerID: G2_CONTAINER_IDS.ACTION_LIST,
    containerName: 'telepilot-actions',
    xPosition: 8,
    yPosition: 174,
    width: 560,
    height: 76,
    paddingLength: 4,
    borderWidth: 1,
    borderColor: 2,
    borderRadius: 6,
    zOrderIndex: 3,
    isEventCapture: 1,
    itemContainer: new ListItemContainerProperty({
      itemCount: actionLabels.length,
      itemWidth: 544,
      isItemSelectBorderEn: 1,
      itemName: actionLabels,
    }),
  });

  const footerContainer = new TextContainerProperty({
    containerID: G2_CONTAINER_IDS.FOOTER,
    containerName: 'telepilot-footer',
    xPosition: 8,
    yPosition: 254,
    width: 560,
    height: 28,
    paddingLength: 4,
    borderWidth: 0,
    borderRadius: 0,
    zOrderIndex: 4,
    content: footerText,
    textColor: brightMuted,
    isEventCapture: 0,
  });

  const menuObject = buildContextMenu();

  const startupContainer = new CreateStartUpPageContainer({
    containerTotalNum: 4,
    textObject: [headerContainer, bodyContainer, footerContainer],
    listObject: [listContainer],
    menuObject,
  });

  const rebuildContainer = new RebuildPageContainer({
    containerTotalNum: 4,
    textObject: [headerContainer, bodyContainer, footerContainer],
    listObject: [listContainer],
    menuObject,
  });

  const bodyUpgrade = new TextContainerUpgrade({
    containerID: G2_CONTAINER_IDS.BODY,
    containerName: 'telepilot-body',
    content: bodyMetrics.lines.join('\n'),
    textColor: brightPrimary,
  });

  const validation = validateEvenHubPageContainer(startupContainer);

  const boxes: G2ContainerBox[] = [
    {
      id: G2_CONTAINER_IDS.HEADER,
      name: 'telepilot-header',
      kind: 'text',
      x: 8,
      y: 6,
      width: 560,
      height: 34,
      padding: 6,
      borderWidth: 1,
      zOrderIndex: 1,
      textColor: brightPrimary,
      lines: [headerText],
      lineWidths: [getTextWidth(headerText)],
    },
    {
      id: G2_CONTAINER_IDS.BODY,
      name: 'telepilot-body',
      kind: 'text',
      x: 8,
      y: 44,
      width: 560,
      height: 126,
      padding: 8,
      borderWidth: 1,
      zOrderIndex: 2,
      textColor: brightPrimary,
      lines: bodyMetrics.lines,
      lineWidths: bodyMetrics.lineWidths,
    },
    {
      id: G2_CONTAINER_IDS.ACTION_LIST,
      name: 'telepilot-actions',
      kind: 'list',
      x: 8,
      y: 174,
      width: 560,
      height: 76,
      padding: 4,
      borderWidth: 1,
      zOrderIndex: 3,
      textColor: brightSecondary,
      lines: actionLabels,
      lineWidths: actionLabels.map((lbl) => getTextWidth(lbl)),
      selectedIndex: Math.min(
        Math.max(0, snapshot.selectedActionIndex),
        Math.max(0, actionLabels.length - 1),
      ),
    },
    {
      id: G2_CONTAINER_IDS.FOOTER,
      name: 'telepilot-footer',
      kind: 'text',
      x: 8,
      y: 254,
      width: 560,
      height: 28,
      padding: 4,
      borderWidth: 0,
      zOrderIndex: 4,
      textColor: brightMuted,
      lines: [footerText],
      lineWidths: [getTextWidth(footerText)],
    },
  ];

  return {
    boxes,
    startupContainer,
    rebuildContainer,
    bodyUpgrade,
    validation,
    bodyMetrics,
    redactedCount,
  };
}
