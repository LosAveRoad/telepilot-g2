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
  utf8ByteLength,
  validateEvenHubPageContainer,
  type EvenHubPageContainerValidationResult,
} from '@evenrealities/even_hub_sdk';
import { redactSensitiveText } from './privacy';
import type { HudRenderSnapshot } from '../types/telepilot';

/** Official Even Realities G2 optical waveguide resolution & LVGL metrics */
export const G2_DISPLAY_WIDTH = 576;
export const G2_DISPLAY_HEIGHT = 288;
export const G2_LINE_HEIGHT = 27;

/** Simulator v0.9.5 / firmware hard protocol caps */
export const G2_MAX_LIST_ITEM_BYTES = 63;
export const G2_SAFE_LIST_ITEM_BYTES = 48;
export const G2_MAX_LIST_ITEMS = 20;
export const G2_MAX_TEXT_BYTES = 999;
export const G2_MAX_MENU_ITEM_BYTES = 32;

export const G2_CONTAINER_IDS = {
  HEADER: 1,
  BODY: 2,
  ACTION_LIST: 3,
  FOOTER: 4,
} as const;

export const G2_MENU_ITEM_IDS = {
  TOGGLE_PRIVACY: 101,
  START_VOICE: 102,
  NEXT_THREAD: 103,
  SYNC_TELEGRAM: 104,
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
  headerLeft: string;
  headerRight: string;
  startupContainer: CreateStartUpPageContainer;
  rebuildContainer: RebuildPageContainer;
  headerUpgrade: TextContainerUpgrade;
  bodyUpgrade: TextContainerUpgrade;
  footerUpgrade: TextContainerUpgrade;
  validation: EvenHubPageContainerValidationResult;
  bodyMetrics: WrappedG2Text;
  redactedCount: number;
}

export interface SimulatorSchemaAuditResult {
  ok: boolean;
  errors: string[];
}

const ALLOWED_TEXT_KEYS = new Set([
  'containerID',
  'containerName',
  'xPosition',
  'yPosition',
  'width',
  'height',
  'borderWidth',
  'borderColor',
  'borderRadius',
  'paddingLength',
  'isEventCapture',
  'zOrderIndex',
  'content',
  'textColor',
]);

const ALLOWED_LIST_KEYS = new Set([
  'containerID',
  'containerName',
  'xPosition',
  'yPosition',
  'width',
  'height',
  'borderWidth',
  'borderColor',
  'borderRadius',
  'paddingLength',
  'isEventCapture',
  'zOrderIndex',
  'itemContainer',
]);

const ALLOWED_LIST_ITEM_KEYS = new Set([
  'itemCount',
  'itemWidth',
  'isItemSelectBorderEn',
  'itemName',
]);

export function clampBrightness(level: number): 0 | 1 | 2 | 3 | 4 {
  const clamped = Math.max(0, Math.min(4, Math.round(level)));
  return clamped as 0 | 1 | 2 | 3 | 4;
}

/**
 * Truncates text safely so UTF-8 byte length never exceeds `maxBytes`.
 */
export function clampUtf8Bytes(input: string, maxBytes: number): string {
  const str = String(input || '');
  if (utf8ByteLength(str) <= maxBytes) return str;

  const ellipsis = '...';
  const target = Math.max(0, maxBytes - utf8ByteLength(ellipsis));
  let acc = '';
  for (const ch of Array.from(str)) {
    const next = acc + ch;
    if (utf8ByteLength(next) > target) break;
    acc = next;
  }
  return `${acc.trimEnd()}${ellipsis}`;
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
 * Composes a Leica-rangefinder left/right aligned optical metadata line using
 * exact `@evenrealities/pretext` advance widths so the line stays strictly within `maxPx`.
 */
export function alignOpticalRow(left: string, right: string, maxPx: number): string {
  const safeRight = pxTruncate(right.trim(), Math.floor(maxPx * 0.45));
  if (!safeRight) return pxTruncate(left.trim(), maxPx);

  const rightPx = getTextWidth(safeRight);
  const spacePx = Math.max(4, getTextWidth(' '));
  const minGapPx = spacePx * 3;
  const safeLeft = pxTruncate(left.trim(), Math.max(40, maxPx - rightPx - minGapPx));
  const leftPx = getTextWidth(safeLeft);

  const remainingPx = Math.max(minGapPx, maxPx - leftPx - rightPx - 4);
  const spaceCount = Math.max(2, Math.floor(remainingPx / spacePx));
  const combined = `${safeLeft}${' '.repeat(spaceCount)}${safeRight}`;

  return getTextWidth(combined) <= maxPx
    ? combined
    : `${safeLeft}  ${safeRight}`;
}

/**
 * Pixel-accurate text wrapper backed directly by @evenrealities/pretext.
 * Guarantees every output line fits strictly within `maxWidthPx` and clamps cleanly
 * to `maxLines` with `pxTruncate(..., maxWidthPx)` so LVGL never clips on 576×288.
 */
export function wrapTextForG2(
  text: string,
  maxWidthPx: number,
  maxLines = 3,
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
        itemName: clampUtf8Bytes('Eyes-Only Mask', G2_MAX_MENU_ITEM_BYTES),
      }),
      new MenuItemProperty({
        itemID: G2_MENU_ITEM_IDS.START_VOICE,
        itemName: clampUtf8Bytes('Reply by voice', G2_MAX_MENU_ITEM_BYTES),
      }),
      new MenuItemProperty({
        itemID: G2_MENU_ITEM_IDS.NEXT_THREAD,
        itemName: clampUtf8Bytes('Next message', G2_MAX_MENU_ITEM_BYTES),
      }),
      new MenuItemProperty({
        itemID: G2_MENU_ITEM_IDS.SYNC_TELEGRAM,
        itemName: clampUtf8Bytes('Sync Telegram', G2_MAX_MENU_ITEM_BYTES),
      }),
    ],
  });
}

function sanitizeActionLabel(raw: string): string {
  const pxSafe = pxTruncate(raw.trim(), 480);
  return clampUtf8Bytes(pxSafe, G2_SAFE_LIST_ITEM_BYTES);
}

/**
 * Verifies every strict EvenHub Simulator v0.9.5 & G2 firmware constraint on serialized JSON.
 */
export function auditSimulatorContainerSchema(
  container: CreateStartUpPageContainer | RebuildPageContainer,
): SimulatorSchemaAuditResult {
  const errors: string[] = [];
  const sdkValidation = validateEvenHubPageContainer(container);
  if (!sdkValidation.valid) {
    errors.push(`SDK validation failed: ${sdkValidation.message}`);
  }

  const json = container.toJson();
  const texts = Array.isArray(json.textObject) ? json.textObject : [];
  const lists = Array.isArray(json.listObject) ? json.listObject : [];
  const total = texts.length + lists.length;

  if (json.containerTotalNum !== total) {
    errors.push(`containerTotalNum (${json.containerTotalNum}) !== actual (${total})`);
  }

  const zOrders = new Set<number>();
  let eventCaptureCount = 0;

  for (const t of texts) {
    for (const k of Object.keys(t)) {
      if (!ALLOWED_TEXT_KEYS.has(k)) errors.push(`Unknown text field: ${k}`);
    }
    if (typeof t.zOrderIndex !== 'number') {
      errors.push(`Missing zOrderIndex on text container ${t.containerName}`);
    } else if (zOrders.has(t.zOrderIndex)) {
      errors.push(`Duplicate zOrderIndex ${t.zOrderIndex}`);
    } else {
      zOrders.add(t.zOrderIndex);
    }
    if (t.isEventCapture === 1) eventCaptureCount += 1;
    const contentBytes = utf8ByteLength(String(t.content || ''));
    if (contentBytes > G2_MAX_TEXT_BYTES) {
      errors.push(`Text container ${t.containerName} exceeds 999 bytes (${contentBytes})`);
    }
    if ((t.xPosition ?? 0) + (t.width ?? 0) > G2_DISPLAY_WIDTH) {
      errors.push(`Text container ${t.containerName} overflows 576px width`);
    }
    if ((t.yPosition ?? 0) + (t.height ?? 0) > G2_DISPLAY_HEIGHT) {
      errors.push(`Text container ${t.containerName} overflows 288px height`);
    }
  }

  for (const l of lists) {
    for (const k of Object.keys(l)) {
      if (!ALLOWED_LIST_KEYS.has(k)) errors.push(`Unknown list field: ${k}`);
    }
    if (typeof l.zOrderIndex !== 'number') {
      errors.push(`Missing zOrderIndex on list container ${l.containerName}`);
    } else if (zOrders.has(l.zOrderIndex)) {
      errors.push(`Duplicate zOrderIndex ${l.zOrderIndex}`);
    } else {
      zOrders.add(l.zOrderIndex);
    }
    if (l.isEventCapture === 1) eventCaptureCount += 1;
    const ic = l.itemContainer;
    if (!ic) {
      errors.push(`Missing itemContainer on list ${l.containerName}`);
      continue;
    }
    for (const k of Object.keys(ic)) {
      if (!ALLOWED_LIST_ITEM_KEYS.has(k)) errors.push(`Unknown list item field: ${k}`);
    }
    const items: string[] = Array.isArray(ic.itemName) ? ic.itemName : [];
    if (items.length === 0 || items.length > G2_MAX_LIST_ITEMS) {
      errors.push(`List item count invalid: ${items.length}`);
    }
    if (ic.itemCount !== items.length) {
      errors.push(`List itemCount (${ic.itemCount}) !== itemName.length (${items.length})`);
    }
    for (const item of items) {
      const b = utf8ByteLength(item);
      if (b > G2_MAX_LIST_ITEM_BYTES) {
        errors.push(`List item exceeds 63 bytes (${b}): ${item}`);
      }
    }
    if ((l.xPosition ?? 0) + (l.width ?? 0) > G2_DISPLAY_WIDTH) {
      errors.push(`List container ${l.containerName} overflows 576px width`);
    }
    if ((l.yPosition ?? 0) + (l.height ?? 0) > G2_DISPLAY_HEIGHT) {
      errors.push(`List container ${l.containerName} overflows 288px height`);
    }
  }

  if (eventCaptureCount !== 1) {
    errors.push(`Expected exactly 1 isEventCapture container, found ${eventCaptureCount}`);
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Dieter Rams / Leica Rangefinder / Even Realities optical waveguide layout (576×288).
 * - Zero clunky nested boxes (borderWidth: 0 across header, body, list, footer).
 * - Refined 5-step optical luminance hierarchy (whisper header textColor 2, luminous hero body textColor 4,
 *   open-air action list with single native pill selection frame, whisper footer textColor 1).
 * - 100% compliant with @evenrealities/even_hub_sdk@0.0.16 & @evenrealities/evenhub-simulator@0.9.5.
 */
export function buildG2Layout(snapshot: HudRenderSnapshot): G2LayoutBuildResult {
  const brightHero = clampBrightness(snapshot.brightness);
  const brightMeta = clampBrightness(Math.min(2, Math.max(1, snapshot.brightness - 2)));
  const brightWhisper = clampBrightness(Math.min(1, Math.max(1, snapshot.brightness - 3)));

  const opticalX = 24;
  const opticalWidth = 528;

  let headerLeft = 'TelePilot';
  let headerRight = 'Clear';
  let bodySourceText = 'All priority messages handled.';
  let actionLabels: string[] = ['Sync Telegram', 'Reply by voice'];
  let footerText = 'Hold ring to dictate';
  let redactedCount = 0;

  if (snapshot.mode === 'armed_send' && snapshot.armedSend) {
    const secs = snapshot.armedSend.secondsRemaining;
    const recipient = snapshot.thread?.senderName ?? snapshot.armedSend.recipientLabel;
    const firstName = recipient.split(/\s+/)[0] || recipient;
    headerLeft = `Sending to ${firstName}`;
    headerRight = `${secs}s`;
    const maskedDraft = redactSensitiveText(snapshot.armedSend.replyText, snapshot.privacyMasked);
    redactedCount = maskedDraft.redactedCount;
    bodySourceText = `"${maskedDraft.text}"`;
    actionLabels = ['Cancel send', 'Send now'];
    footerText = 'Double-tap to cancel';
  } else if (snapshot.mode === 'voice_capture') {
    const target = snapshot.thread ? snapshot.thread.senderName : 'Telegram';
    headerLeft =
      snapshot.voice.status === 'transcribing'
        ? `Transcribing  ·  ${target}`
        : `Listening  ·  ${target}`;
    headerRight = 'Mic';
    bodySourceText =
      snapshot.voice.finalTranscript ||
      snapshot.voice.interimTranscript ||
      'Speak your reply naturally...';
    actionLabels = ['Send voice reply', 'Cancel'];
    footerText =
      snapshot.voice.status === 'transcribing'
        ? 'Processing via Whisper'
        : 'Release to transcribe';
  } else if (snapshot.mode === 'sent_confirm' && snapshot.sentConfirm) {
    const recipient = snapshot.thread?.senderName ?? snapshot.sentConfirm.recipientLabel;
    headerLeft = `Sent to ${recipient}`;
    headerRight = 'Done';
    const maskedSent = redactSensitiveText(snapshot.sentConfirm.replyText, snapshot.privacyMasked);
    redactedCount = maskedSent.redactedCount;
    bodySourceText = `"${maskedSent.text}"`;
    actionLabels = ['Next message', 'Stay here'];
    footerText = 'Delivered via Telegram';
  } else if (snapshot.thread) {
    const t = snapshot.thread;
    const latestInbound =
      [...t.messages].reverse().find((m) => m.direction === 'inbound') ?? t.messages[0];
    const queueLabel = `${snapshot.queueIndex + 1}/${Math.max(1, snapshot.queueTotal)}`;

    headerLeft = `${t.senderName}  ·  ${t.receivedAt}`;
    headerRight = snapshot.privacyMasked ? `Private  ·  ${queueLabel}` : queueLabel;

    const rawBody = latestInbound ? latestInbound.text : t.summary;
    const redaction = redactSensitiveText(rawBody, snapshot.privacyMasked);
    redactedCount = redaction.redactedCount;
    bodySourceText = redaction.text;

    actionLabels = t.actions.slice(0, 4).map((a) => sanitizeActionLabel(a.label));

    footerText =
      redactedCount > 0
        ? 'Private fields hidden  ·  Double-tap to reveal'
        : 'Scroll ring  ·  Tap to send  ·  Hold for voice';
  }

  const safeHeader = clampUtf8Bytes(
    alignOpticalRow(headerLeft, headerRight, opticalWidth),
    120,
  );
  const bodyMetrics = wrapTextForG2(bodySourceText, opticalWidth, 2);
  const safeBody = clampUtf8Bytes(bodyMetrics.lines.join('\n'), G2_MAX_TEXT_BYTES - 40);
  const safeActions = actionLabels.slice(0, 4).map(sanitizeActionLabel);
  const safeFooter = clampUtf8Bytes(pxTruncate(footerText, opticalWidth), 120);

  // Open-air floating layout: borderWidth: 0 on all text containers, generous heights so LVGL never draws scrollbars
  const headerContainer = new TextContainerProperty({
    containerID: G2_CONTAINER_IDS.HEADER,
    containerName: 'telepilot-header',
    xPosition: opticalX,
    yPosition: 6,
    width: opticalWidth,
    height: 36,
    paddingLength: 0,
    borderWidth: 0,
    borderColor: 0,
    borderRadius: 0,
    zOrderIndex: 1,
    content: safeHeader,
    textColor: brightMeta,
    isEventCapture: 0,
  });

  const bodyContainer = new TextContainerProperty({
    containerID: G2_CONTAINER_IDS.BODY,
    containerName: 'telepilot-body',
    xPosition: opticalX,
    yPosition: 46,
    width: opticalWidth,
    height: 70,
    paddingLength: 0,
    borderWidth: 0,
    borderColor: 0,
    borderRadius: 0,
    zOrderIndex: 2,
    content: safeBody,
    textColor: brightHero,
    isEventCapture: 0,
  });

  const listContainer = new ListContainerProperty({
    containerID: G2_CONTAINER_IDS.ACTION_LIST,
    containerName: 'telepilot-actions',
    xPosition: opticalX,
    yPosition: 120,
    width: opticalWidth,
    height: 128,
    paddingLength: 0,
    borderWidth: 0,
    borderColor: 0,
    borderRadius: 0,
    zOrderIndex: 3,
    isEventCapture: 1,
    itemContainer: new ListItemContainerProperty({
      itemCount: safeActions.length,
      itemWidth: opticalWidth - 4,
      isItemSelectBorderEn: 1,
      itemName: safeActions,
    }),
  });

  const footerContainer = new TextContainerProperty({
    containerID: G2_CONTAINER_IDS.FOOTER,
    containerName: 'telepilot-footer',
    xPosition: opticalX,
    yPosition: 252,
    width: opticalWidth,
    height: 36,
    paddingLength: 0,
    borderWidth: 0,
    borderColor: 0,
    borderRadius: 0,
    zOrderIndex: 4,
    content: safeFooter,
    textColor: brightWhisper,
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

  const headerUpgrade = new TextContainerUpgrade({
    containerID: G2_CONTAINER_IDS.HEADER,
    containerName: 'telepilot-header',
    content: safeHeader,
    textColor: brightMeta,
  });

  const bodyUpgrade = new TextContainerUpgrade({
    containerID: G2_CONTAINER_IDS.BODY,
    containerName: 'telepilot-body',
    content: safeBody,
    textColor: brightHero,
  });

  const footerUpgrade = new TextContainerUpgrade({
    containerID: G2_CONTAINER_IDS.FOOTER,
    containerName: 'telepilot-footer',
    content: safeFooter,
    textColor: brightWhisper,
  });

  const validation = validateEvenHubPageContainer(startupContainer);

  const boxes: G2ContainerBox[] = [
    {
      id: G2_CONTAINER_IDS.HEADER,
      name: 'telepilot-header',
      kind: 'text',
      x: opticalX,
      y: 6,
      width: opticalWidth,
      height: 36,
      padding: 0,
      borderWidth: 0,
      zOrderIndex: 1,
      textColor: brightMeta,
      lines: [safeHeader],
      lineWidths: [getTextWidth(safeHeader)],
    },
    {
      id: G2_CONTAINER_IDS.BODY,
      name: 'telepilot-body',
      kind: 'text',
      x: opticalX,
      y: 46,
      width: opticalWidth,
      height: 70,
      padding: 0,
      borderWidth: 0,
      zOrderIndex: 2,
      textColor: brightHero,
      lines: bodyMetrics.lines,
      lineWidths: bodyMetrics.lineWidths,
    },
    {
      id: G2_CONTAINER_IDS.ACTION_LIST,
      name: 'telepilot-actions',
      kind: 'list',
      x: opticalX,
      y: 120,
      width: opticalWidth,
      height: 128,
      padding: 0,
      borderWidth: 0,
      zOrderIndex: 3,
      textColor: brightHero,
      lines: safeActions,
      lineWidths: safeActions.map((lbl) => getTextWidth(lbl)),
      selectedIndex: Math.min(
        Math.max(0, snapshot.selectedActionIndex),
        Math.max(0, safeActions.length - 1),
      ),
    },
    {
      id: G2_CONTAINER_IDS.FOOTER,
      name: 'telepilot-footer',
      kind: 'text',
      x: opticalX,
      y: 252,
      width: opticalWidth,
      height: 36,
      padding: 0,
      borderWidth: 0,
      zOrderIndex: 4,
      textColor: brightWhisper,
      lines: [safeFooter],
      lineWidths: [getTextWidth(safeFooter)],
    },
  ];

  return {
    boxes,
    headerLeft,
    headerRight,
    startupContainer,
    rebuildContainer,
    headerUpgrade,
    bodyUpgrade,
    footerUpgrade,
    validation,
    bodyMetrics,
    redactedCount,
  };
}
