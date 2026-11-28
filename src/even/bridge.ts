import {
  AudioInputSource,
  AudioSpeakerRole,
  CreateStartUpPageContainer,
  DeviceConnectType,
  DeviceModel,
  EvenAppBridge,
  EventSourceType,
  OsEventTypeList,
  RebuildPageContainer,
  StartUpPageCreateResult,
  TextContainerUpgrade,
  evenHubEventFromJson,
  validateEvenHubPageContainer,
  waitForEvenAppBridge,
  type EvenHubEvent,
} from '@evenrealities/even_hub_sdk';
import type {
  BridgeRuntimeMode,
  DeviceTelemetry,
  SdkAuditEntry,
} from '../types/telepilot';

export interface NormalizedGestureEvent {
  eventType: OsEventTypeList;
  eventSource: EventSourceType;
  listIndex?: number;
  listItemName?: string;
  menuItemId?: number;
  rawEvent: EvenHubEvent;
}

export interface AudioPcmSignal {
  byteLength: number;
  source: AudioInputSource;
  speakerRole: AudioSpeakerRole;
  direction: number | null;
}

export interface BridgeListeners {
  onGesture?: (gesture: NormalizedGestureEvent) => void;
  onAudioPcm?: (audio: AudioPcmSignal) => void;
  onDeviceTelemetry?: (telemetry: DeviceTelemetry) => void;
  onAudit?: (entry: SdkAuditEntry) => void;
}

declare global {
  interface Window {
    flutter_inappwebview?: {
      callHandler?: (handlerName: string, ...args: unknown[]) => Promise<unknown>;
    };
  }
}

let auditCounter = 1;

function nextAuditId(): string {
  auditCounter += 1;
  return `sdk-${Date.now()}-${auditCounter}`;
}

export function isNativeEvenAppWebView(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.flutter_inappwebview &&
      typeof window.flutter_inappwebview.callHandler === 'function',
  );
}

export function describeEventSource(source?: EventSourceType): string {
  switch (source) {
    case EventSourceType.TOUCH_EVENT_FROM_RING:
      return 'Even R1 Ring';
    case EventSourceType.TOUCH_EVENT_FROM_GLASSES_R:
      return 'G2 Right Temple';
    case EventSourceType.TOUCH_EVENT_FROM_GLASSES_L:
      return 'G2 Left Temple';
    default:
      return 'Even Hub Host';
  }
}

export function describeOsEventType(eventType?: OsEventTypeList): string {
  switch (eventType) {
    case OsEventTypeList.CLICK_EVENT:
      return 'CLICK_EVENT';
    case OsEventTypeList.DOUBLE_CLICK_EVENT:
      return 'DOUBLE_CLICK_EVENT';
    case OsEventTypeList.SCROLL_TOP_EVENT:
      return 'SCROLL_TOP_EVENT';
    case OsEventTypeList.SCROLL_BOTTOM_EVENT:
      return 'SCROLL_BOTTOM_EVENT';
    case OsEventTypeList.LONG_PRESS_EVENT:
      return 'LONG_PRESS_EVENT';
    case OsEventTypeList.LONG_PRESS_RELEASE_EVENT:
      return 'LONG_PRESS_RELEASE_EVENT';
    case OsEventTypeList.FOREGROUND_ENTER_EVENT:
      return 'FOREGROUND_ENTER_EVENT';
    case OsEventTypeList.FOREGROUND_EXIT_EVENT:
      return 'FOREGROUND_EXIT_EVENT';
    default:
      return String(eventType ?? 'UNKNOWN');
  }
}

/**
 * Real @evenrealities/even_hub_sdk controller.
 * - Native Even App WebView: awaits waitForEvenAppBridge() and sends live PB container/audio calls.
 * - Browser / Simulator: validates every container with validateEvenHubPageContainer() and routes
 *   simulated R1 Ring / G2 Temple / Audio PCM frames through evenHubEventFromJson().
 */
export class EvenHubBridgeController {
  private bridge: EvenAppBridge | null = null;
  private listeners: BridgeListeners = {};
  private unsubscribers: Array<() => void> = [];
  private startupInitialized = false;
  private telemetry: DeviceTelemetry = {
    runtimeMode: 'g2_simulator',
    model: 'g2',
    connected: true,
    batteryLevel: 86,
    isWearing: true,
    launchSource: 'glassesMenu',
    micActive: false,
    textBrightness: 4,
  };

  constructor(listeners: BridgeListeners = {}) {
    this.listeners = listeners;
  }

  public setListeners(listeners: BridgeListeners): void {
    this.listeners = listeners;
  }

  public getTelemetry(): DeviceTelemetry {
    return { ...this.telemetry };
  }

  public isStartupInitialized(): boolean {
    return this.startupInitialized;
  }

  private emitAudit(
    direction: SdkAuditEntry['direction'],
    method: string,
    summary: string,
    validated: boolean,
    payload: Record<string, unknown>,
  ): void {
    this.listeners.onAudit?.({
      id: nextAuditId(),
      timestamp: new Date().toISOString(),
      direction,
      method,
      summary,
      validated,
      payload,
    });
  }

  private emitTelemetry(): void {
    this.listeners.onDeviceTelemetry?.({ ...this.telemetry });
  }

  /**
   * Initializes bridge connection. Auto-detects `window.flutter_inappwebview`.
   */
  public async connect(): Promise<DeviceTelemetry> {
    const isNative = isNativeEvenAppWebView();
    const runtimeMode: BridgeRuntimeMode = isNative ? 'native_webview' : 'g2_simulator';
    this.telemetry = { ...this.telemetry, runtimeMode };

    if (isNative) {
      try {
        const bridge = await waitForEvenAppBridge();
        this.bridge = bridge;

        this.emitAudit(
          'APP -> G2',
          'waitForEvenAppBridge',
          'Attached to native Even App WebView bridge (flutter_inappwebview)',
          true,
          { runtimeMode: 'native_webview', sdkVersion: '0.0.16' },
        );

        const device = await bridge.getDeviceInfo().catch(() => null);
        if (device) {
          this.telemetry = {
            ...this.telemetry,
            model:
              device.model === DeviceModel.G1
                ? 'g1'
                : device.model === DeviceModel.Ring1
                  ? 'ring1'
                  : 'g2',
            connected: device.status.connectType === DeviceConnectType.Connected,
            batteryLevel: device.status.batteryLevel ?? 86,
            isWearing: device.status.isWearing ?? true,
          };
        }

        const unsubStatus = bridge.onDeviceStatusChanged((status) => {
          this.telemetry = {
            ...this.telemetry,
            connected: status.connectType === DeviceConnectType.Connected,
            batteryLevel: status.batteryLevel ?? this.telemetry.batteryLevel,
            isWearing: status.isWearing ?? this.telemetry.isWearing,
          };
          this.emitTelemetry();
          this.emitAudit(
            'G2 -> APP',
            'onDeviceStatusChanged',
            `BLE=${status.connectType} Battery=${status.batteryLevel ?? '?'}%`,
            true,
            status.toJson(),
          );
        });

        const unsubLaunch = bridge.onLaunchSource((source) => {
          this.telemetry = { ...this.telemetry, launchSource: source };
          this.emitTelemetry();
          this.emitAudit(
            'G2 -> APP',
            'onLaunchSource',
            `Opened from ${source}`,
            true,
            { launchSource: source },
          );
        });

        const unsubHub = bridge.onEvenHubEvent((event) => {
          this.handleIncomingEvenHubEvent(event);
        });

        this.unsubscribers.push(unsubStatus, unsubLaunch, unsubHub);
      } catch (err) {
        this.bridge = null;
        this.telemetry = { ...this.telemetry, runtimeMode: 'g2_simulator' };
        this.emitAudit(
          'APP -> G2',
          'waitForEvenAppBridge',
          `Native bridge unavailable, using G2 Simulator (${err instanceof Error ? err.message : 'fallback'})`,
          true,
          { runtimeMode: 'g2_simulator' },
        );
      }
    } else {
      this.emitAudit(
        'APP -> G2',
        'EvenAppBridge.init',
        'Even G2 Optical Simulator Mode active (no flutter_inappwebview detected)',
        true,
        {
          runtimeMode: 'g2_simulator',
          resolution: '576x288',
          sdkVersion: '0.0.16',
          pretextVersion: '0.1.4',
        },
      );
    }

    this.emitTelemetry();
    return this.getTelemetry();
  }

  public async createStartUpPageContainer(
    container: CreateStartUpPageContainer,
  ): Promise<StartUpPageCreateResult> {
    const validation = validateEvenHubPageContainer(container);
    const jsonPayload = container.toJson();

    if (!validation.valid) {
      this.emitAudit(
        'APP -> G2',
        'createStartUpPageContainer',
        `Rejected by SDK validator: ${validation.message}`,
        false,
        jsonPayload,
      );
      return StartUpPageCreateResult.invalid;
    }

    let result = StartUpPageCreateResult.success;
    if (this.bridge) {
      result = await this.bridge.createStartUpPageContainer(container);
    }

    this.startupInitialized = result === StartUpPageCreateResult.success;
    this.emitAudit(
      'APP -> G2',
      'createStartUpPageContainer',
      `Initialized ${container.containerTotalNum ?? 0} containers (576×288 LVGL + contextual menu) -> result=${result}`,
      result === StartUpPageCreateResult.success,
      jsonPayload,
    );
    return result;
  }

  public async rebuildPageContainer(
    container: RebuildPageContainer,
  ): Promise<boolean> {
    const validation = validateEvenHubPageContainer(container);
    const jsonPayload = container.toJson();

    if (!validation.valid) {
      this.emitAudit(
        'APP -> G2',
        'rebuildPageContainer',
        `Rejected by SDK validator: ${validation.message}`,
        false,
        jsonPayload,
      );
      return false;
    }

    let ok = true;
    if (this.bridge) {
      ok = await this.bridge.rebuildPageContainer(container);
    }

    this.emitAudit(
      'APP -> G2',
      'rebuildPageContainer',
      `Rebuilt ${container.containerTotalNum ?? 0} G2 containers (zOrder 1..4)`,
      ok,
      jsonPayload,
    );
    return ok;
  }

  public async textContainerUpgrade(
    upgrade: TextContainerUpgrade,
  ): Promise<boolean> {
    const jsonPayload = upgrade.toJson();
    let ok = true;
    if (this.bridge) {
      ok = await this.bridge.textContainerUpgrade(upgrade);
    }

    this.emitAudit(
      'APP -> G2',
      'textContainerUpgrade',
      `Patched container #${upgrade.containerID} (${upgrade.containerName ?? 'text'}) brightness=${upgrade.textColor ?? 'keep'}`,
      ok,
      jsonPayload,
    );
    return ok;
  }

  public async audioControl(
    isOpen: boolean,
    source: AudioInputSource = AudioInputSource.Glasses,
  ): Promise<boolean> {
    let ok = true;
    if (this.bridge) {
      ok = await this.bridge.audioControl(isOpen, source);
    }

    this.telemetry = { ...this.telemetry, micActive: isOpen && ok };
    this.emitTelemetry();

    this.emitAudit(
      'APP -> G2',
      'audioControl',
      `${isOpen ? 'Opened' : 'Closed'} ${source === AudioInputSource.Glasses ? 'Even G2 Glasses MIC' : 'Phone MIC'}`,
      ok,
      { isOpen, source },
    );
    return ok;
  }

  public setBrightnessTelemetry(brightness: 0 | 1 | 2 | 3 | 4): void {
    this.telemetry = { ...this.telemetry, textBrightness: brightness };
    this.emitTelemetry();
  }

  /**
   * Simulates an inbound EvenHub PB touch/gesture event from Even R1 Ring or G2 Temples,
   * parsed via the real SDK `evenHubEventFromJson()` so native and simulator paths share 100% logic.
   */
  public dispatchSimulatedTouch(
    eventType: OsEventTypeList,
    eventSource: EventSourceType = EventSourceType.TOUCH_EVENT_FROM_RING,
  ): EvenHubEvent {
    const parsed = evenHubEventFromJson({
      type: 'sysEvent',
      jsonData: {
        eventType,
        eventSource,
      },
    });
    this.handleIncomingEvenHubEvent(parsed);
    return parsed;
  }

  public dispatchSimulatedMenuClick(itemID: number): EvenHubEvent {
    const parsed = evenHubEventFromJson({
      type: 'menuItemClickEvent',
      jsonData: { itemID },
    });
    this.handleIncomingEvenHubEvent(parsed);
    return parsed;
  }

  public dispatchSimulatedAudioFrame(pcmBytes: number[]): EvenHubEvent {
    const parsed = evenHubEventFromJson({
      type: 'audioEvent',
      jsonData: {
        audioPcm: pcmBytes,
        source: AudioInputSource.Glasses,
        direction: 12,
        speakerRole: AudioSpeakerRole.Self,
      },
    });
    this.handleIncomingEvenHubEvent(parsed);
    return parsed;
  }

  public handleIncomingEvenHubEvent(event: EvenHubEvent): void {
    if (event.audioEvent) {
      const audio = event.audioEvent;
      this.listeners.onAudioPcm?.({
        byteLength: audio.audioPcm.length,
        source: audio.source,
        speakerRole: audio.speakerRole,
        direction: audio.direction,
      });
      this.emitAudit(
        'G2 -> APP',
        'onEvenHubEvent(audioEvent)',
        `PCM ${audio.audioPcm.length}B · source=${audio.source} · speaker=${audio.speakerRole}`,
        true,
        {
          bytes: audio.audioPcm.length,
          source: audio.source,
          speakerRole: audio.speakerRole,
          direction: audio.direction,
        },
      );
      return;
    }

    if (event.menuItemClickEvent && event.menuItemClickEvent.itemID !== undefined) {
      const itemID = event.menuItemClickEvent.itemID;
      this.emitAudit(
        'G2 -> APP',
        'onEvenHubEvent(menuItemClickEvent)',
        `Contextual menu itemID=${itemID}`,
        true,
        event.menuItemClickEvent.toJson(),
      );
      this.listeners.onGesture?.({
        eventType: OsEventTypeList.CLICK_EVENT,
        eventSource: EventSourceType.TOUCH_EVENT_FROM_RING,
        menuItemId: itemID,
        rawEvent: event,
      });
      return;
    }

    if (event.listEvent) {
      const evType = event.listEvent.eventType ?? OsEventTypeList.CLICK_EVENT;
      this.emitAudit(
        'G2 -> APP',
        'onEvenHubEvent(listEvent)',
        `${describeOsEventType(evType)} · item[${event.listEvent.currentSelectItemIndex ?? 0}]=${event.listEvent.currentSelectItemName ?? ''}`,
        true,
        event.listEvent.toJson(),
      );
      this.listeners.onGesture?.({
        eventType: evType,
        eventSource: EventSourceType.TOUCH_EVENT_FROM_RING,
        listIndex: event.listEvent.currentSelectItemIndex,
        listItemName: event.listEvent.currentSelectItemName,
        rawEvent: event,
      });
      return;
    }

    if (event.sysEvent && event.sysEvent.eventType !== undefined) {
      const evType = event.sysEvent.eventType;
      const evSource =
        event.sysEvent.eventSource ?? EventSourceType.TOUCH_EVENT_FROM_RING;
      this.emitAudit(
        'G2 -> APP',
        'onEvenHubEvent(sysEvent)',
        `${describeOsEventType(evType)} from ${describeEventSource(evSource)}`,
        true,
        event.sysEvent.toJson(),
      );
      this.listeners.onGesture?.({
        eventType: evType,
        eventSource: evSource,
        rawEvent: event,
      });
      return;
    }

    if (event.textEvent && event.textEvent.eventType !== undefined) {
      const evType = event.textEvent.eventType;
      this.emitAudit(
        'G2 -> APP',
        'onEvenHubEvent(textEvent)',
        `${describeOsEventType(evType)} on ${event.textEvent.containerName ?? 'text'}`,
        true,
        event.textEvent.toJson(),
      );
      this.listeners.onGesture?.({
        eventType: evType,
        eventSource: EventSourceType.TOUCH_EVENT_FROM_GLASSES_R,
        rawEvent: event,
      });
    }
  }

  public dispose(): void {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers = [];
  }
}

export {
  AudioInputSource,
  AudioSpeakerRole,
  EventSourceType,
  OsEventTypeList,
  StartUpPageCreateResult,
};
