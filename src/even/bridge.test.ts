import { describe, expect, it, vi } from 'vitest';
import {
  CreateStartUpPageContainer,
  TextContainerProperty,
} from '@evenrealities/even_hub_sdk';
import {
  AudioInputSource,
  AudioSpeakerRole,
  EvenHubBridgeController,
  EventSourceType,
  OsEventTypeList,
  StartUpPageCreateResult,
} from './bridge';
import { buildG2Layout, G2_MENU_ITEM_IDS } from './layout';
import { createInitialDemoThreads } from '../telegram/demoData';
import type { SdkAuditEntry } from '../types/telepilot';

describe('EvenHubBridgeController (@evenrealities/even_hub_sdk)', () => {
  it('connects in simulator mode, initializes startup page, and records SDK audit entries', async () => {
    const audits: SdkAuditEntry[] = [];
    const controller = new EvenHubBridgeController({
      onAudit: (entry) => audits.push(entry),
    });

    const telemetry = await controller.connect();
    expect(telemetry.runtimeMode).toBe('g2_simulator');

    const threads = createInitialDemoThreads();
    const layout = buildG2Layout({
      mode: 'triage',
      thread: threads[0],
      queueIndex: 0,
      queueTotal: threads.length,
      selectedActionIndex: 0,
      privacyMasked: true,
      brightness: 4,
      connectionMode: 'demo',
      armedSend: null,
      sentConfirm: null,
      voice: {
        active: false,
        source: 'glasses_mic',
        status: 'idle',
        interimTranscript: '',
        finalTranscript: '',
        pcmFramesReceived: 0,
        speakerRole: 'self',
      },
      statusBanner: null,
      device: telemetry,
    });

    const res = await controller.createStartUpPageContainer(layout.startupContainer);
    expect(res).toBe(StartUpPageCreateResult.success);
    expect(controller.isStartupInitialized()).toBe(true);

    const upgraded = await controller.textContainerUpgrade(layout.bodyUpgrade);
    expect(upgraded).toBe(true);

    const micOpen = await controller.audioControl(true, AudioInputSource.Glasses);
    expect(micOpen).toBe(true);
    expect(controller.getTelemetry().micActive).toBe(true);

    const methods = audits.map((a) => a.method);
    expect(methods).toContain('createStartUpPageContainer');
    expect(methods).toContain('textContainerUpgrade');
    expect(methods).toContain('audioControl');
  });

  it('rejects invalid SDK containers (out-of-range textColor) before reaching host', async () => {
    const audits: SdkAuditEntry[] = [];
    const controller = new EvenHubBridgeController({
      onAudit: (e) => audits.push(e),
    });

    const invalidContainer = new CreateStartUpPageContainer({
      containerTotalNum: 1,
      textObject: [
        new TextContainerProperty({
          containerID: 1,
          containerName: 'bad-bright',
          xPosition: 0,
          yPosition: 0,
          width: 200,
          height: 50,
          zOrderIndex: 1,
          content: 'invalid',
          textColor: 9, // Firmware valid range is 0..4
        }),
      ],
    });

    const res = await controller.createStartUpPageContainer(invalidContainer);
    expect(res).toBe(StartUpPageCreateResult.invalid);
    expect(audits[0]?.validated).toBe(false);
  });

  it('routes simulated R1 Ring gestures, menu clicks, and G2 Mic AudioEvent frames through SDK parsers', () => {
    const onGesture = vi.fn();
    const onAudioPcm = vi.fn();
    const controller = new EvenHubBridgeController({ onGesture, onAudioPcm });

    controller.dispatchSimulatedTouch(
      OsEventTypeList.SCROLL_BOTTOM_EVENT,
      EventSourceType.TOUCH_EVENT_FROM_RING,
    );
    expect(onGesture).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: OsEventTypeList.SCROLL_BOTTOM_EVENT,
        eventSource: EventSourceType.TOUCH_EVENT_FROM_RING,
      }),
    );

    controller.dispatchSimulatedMenuClick(G2_MENU_ITEM_IDS.TOGGLE_PRIVACY);
    expect(onGesture).toHaveBeenCalledWith(
      expect.objectContaining({
        menuItemId: G2_MENU_ITEM_IDS.TOGGLE_PRIVACY,
      }),
    );

    controller.dispatchSimulatedAudioFrame([10, 20, 30, 40]);
    expect(onAudioPcm).toHaveBeenCalledWith(
      expect.objectContaining({
        byteLength: 4,
        source: AudioInputSource.Glasses,
        speakerRole: AudioSpeakerRole.Self,
        direction: 12,
      }),
    );
  });
});
