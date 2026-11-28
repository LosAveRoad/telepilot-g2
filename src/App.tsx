import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  BellPlus,
  Glasses,
  Radio,
  RotateCcw,
  TerminalSquare,
} from 'lucide-react';
import { ActionConsole } from './components/ActionConsole';
import { G2WaveguideCanvas } from './components/G2WaveguideCanvas';
import { HardwareDeck } from './components/HardwareDeck';
import { LiveTelegramModal } from './components/LiveTelegramModal';
import { ProtocolInspector } from './components/ProtocolInspector';
import {
  AudioInputSource,
  EvenHubBridgeController,
  EventSourceType,
  OsEventTypeList,
} from './even/bridge';
import { buildG2Layout } from './even/layout';
import {
  createInitialState,
  getActiveThread,
  getActiveThreadIndex,
  telepilotReducer,
} from './state/telepilotMachine';
import {
  createAbortedAuditEntry,
  dispatchTelegramReply,
  pollTelegramThreads,
  type LiveRelayConfig,
} from './telegram/client';
import {
  createInitialDemoThreads,
  createInjectedUrgentThread,
} from './telegram/demoData';
import type {
  DeviceTelemetry,
  HudRenderSnapshot,
  SdkAuditEntry,
  TelegramAuditEntry,
} from './types/telepilot';
import {
  createSimulatedPcmFrame,
  parseVoiceIntent,
  startBrowserSpeechCapture,
  type VoicePreset,
} from './voice/voiceEngine';

export const App: React.FC = () => {
  const [state, dispatch] = useReducer(
    telepilotReducer,
    undefined,
    () => createInitialState(createInitialDemoThreads()),
  );

  const [device, setDevice] = useState<DeviceTelemetry>({
    runtimeMode: 'g2_simulator',
    model: 'g2',
    connected: true,
    batteryLevel: 86,
    isWearing: true,
    launchSource: 'glassesMenu',
    micActive: false,
    textBrightness: 4,
  });

  const [sdkLogs, setSdkLogs] = useState<SdkAuditEntry[]>([]);
  const [telegramLogs, setTelegramLogs] = useState<TelegramAuditEntry[]>([]);
  const [showBounds, setShowBounds] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [liveModalOpen, setLiveModalOpen] = useState(false);
  const [incomingFlash, setIncomingFlash] = useState(false);
  const [liveConfig, setLiveConfig] = useState<LiveRelayConfig>({
    relayUrl: 'http://127.0.0.1:8787',
    botToken: '',
  });
  const pollOffsetRef = useRef<number | undefined>(undefined);

  const bridgeRef = useRef<EvenHubBridgeController | null>(null);
  const speechStopRef = useRef<(() => void) | null>(null);
  const presetTimersRef = useRef<number[]>([]);
  const dispatchInFlightRef = useRef(false);
  const lastLayoutSignatureRef = useRef<string>('');

  const activeThread = useMemo(() => getActiveThread(state), [state]);
  const queueIndex = useMemo(() => getActiveThreadIndex(state), [state]);

  const hudSnapshot: HudRenderSnapshot = useMemo(
    () => ({
      mode: state.mode,
      thread: activeThread,
      queueIndex,
      queueTotal: state.threads.length,
      selectedActionIndex: state.selectedActionIndex,
      privacyMasked: state.privacyMasked,
      brightness: state.brightness,
      connectionMode: state.connectionMode,
      armedSend: state.armedSend,
      sentConfirm: state.sentConfirm,
      voice: state.voice,
      statusBanner: state.statusBanner,
      device,
    }),
    [state, activeThread, queueIndex, device],
  );

  const layout = useMemo(() => buildG2Layout(hudSnapshot), [hudSnapshot]);

  const pushSdkAudit = useCallback((entry: SdkAuditEntry) => {
    setSdkLogs((prev) => [entry, ...prev].slice(0, 60));
  }, []);

  const pushTelegramAudit = useCallback((entry: TelegramAuditEntry) => {
    setTelegramLogs((prev) => [entry, ...prev].slice(0, 40));
  }, []);

  const clearPresetTimers = useCallback(() => {
    for (const id of presetTimersRef.current) {
      window.clearTimeout(id);
    }
    presetTimersRef.current = [];
  }, []);

  // Initialize real @evenrealities/even_hub_sdk controller once
  useEffect(() => {
    const controller = new EvenHubBridgeController({
      onAudit: pushSdkAudit,
      onDeviceTelemetry: setDevice,
      onAudioPcm: (audio) => {
        dispatch({ type: 'VOICE_PCM_TICK', speakerRole: audio.speakerRole });
      },
      onGesture: (gesture) => {
        dispatch({
          type: 'HARDWARE_GESTURE',
          eventType: gesture.eventType,
          eventSource: gesture.eventSource,
          listIndex: gesture.listIndex,
          menuItemId: gesture.menuItemId,
        });
      },
    });

    bridgeRef.current = controller;
    void controller.connect();

    return () => {
      clearPresetTimers();
      speechStopRef.current?.();
      controller.dispose();
    };
  }, [pushSdkAudit, clearPresetTimers]);

  // Synchronize 576x288 layout containers to Even Hub SDK whenever HUD content changes
  useEffect(() => {
    const bridge = bridgeRef.current;
    if (!bridge) return;

    const sig = JSON.stringify({
      mode: hudSnapshot.mode,
      threadId: hudSnapshot.thread?.id,
      sel: hudSnapshot.selectedActionIndex,
      masked: hudSnapshot.privacyMasked,
      bright: hudSnapshot.brightness,
      sec: hudSnapshot.armedSend?.secondsRemaining,
      transcript: hudSnapshot.voice.interimTranscript,
      sentId: hudSnapshot.sentConfirm?.telegramMessageId,
      banner: hudSnapshot.statusBanner,
    });

    if (sig === lastLayoutSignatureRef.current) return;
    const prevSig = lastLayoutSignatureRef.current;
    lastLayoutSignatureRef.current = sig;

    if (!bridge.isStartupInitialized()) {
      void bridge.createStartUpPageContainer(layout.startupContainer);
    } else if (prevSig && hudSnapshot.mode === 'armed_send') {
      // Fast delta update during 3s Tap-to-Undo countdown via textContainerUpgrade
      void bridge.textContainerUpgrade(layout.bodyUpgrade);
    } else {
      void bridge.rebuildPageContainer(layout.rebuildContainer);
    }
  }, [layout, hudSnapshot]);

  // Execute live or demo Telegram sendMessage when armedSend hits 0s
  const executeArmedDispatch = useCallback(async () => {
    const armed = state.armedSend;
    if (!armed || dispatchInFlightRef.current) return;
    dispatchInFlightRef.current = true;

    const result = await dispatchTelegramReply({
      mode: state.connectionMode,
      chatId: armed.chatId,
      text: armed.replyText,
      replyToMessageId: armed.replyToMessageId,
      liveConfig: state.connectionMode === 'live' ? liveConfig : undefined,
    });

    pushTelegramAudit(result.audit);
    dispatchInFlightRef.current = false;

    if (result.ok) {
      dispatch({
        type: 'COMPLETE_SEND',
        threadId: armed.threadId,
        replyText: armed.replyText,
        telegramMessageId: result.telegramMessageId,
        via: armed.via,
        mode: result.mode,
      });
    } else {
      dispatch({
        type: 'ABORT_ARMED_SEND',
        reason: `Telegram sendMessage error: ${result.error}`,
      });
    }
  }, [state.armedSend, state.connectionMode, liveConfig, pushTelegramAudit]);

  // 3-Second Tap-to-Undo countdown driver
  useEffect(() => {
    if (state.mode !== 'armed_send' || !state.armedSend) return;

    if (state.armedSend.secondsRemaining <= 0) {
      void executeArmedDispatch();
      return;
    }

    const timer = window.setTimeout(() => {
      dispatch({ type: 'TICK_ARMED_SEND' });
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [state.mode, state.armedSend, executeArmedDispatch]);

  // Auto-advance smoothly 2.4s after confirmed Telegram delivery
  useEffect(() => {
    if (state.mode !== 'sent_confirm') return;
    const timer = window.setTimeout(() => {
      dispatch({ type: 'DISMISS_SENT_CONFIRM', advanceQueue: true });
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [state.mode, state.sentConfirm]);

  // Handle Voice-to-Action parsed intent
  const applyVoiceTranscript = useCallback(
    (transcript: string) => {
      const intent = parseVoiceIntent(transcript, activeThread);
      void bridgeRef.current?.audioControl(false);

      if (intent.type === 'cancel_send') {
        if (state.armedSend) {
          pushTelegramAudit(
            createAbortedAuditEntry({
              mode: state.connectionMode,
              chatId: state.armedSend.chatId,
              text: state.armedSend.replyText,
              reason: `Voice abort command: "${intent.rawTranscript}"`,
            }),
          );
          dispatch({
            type: 'ABORT_ARMED_SEND',
            reason: `Aborted via voice ("${intent.rawTranscript}")`,
          });
        } else {
          dispatch({ type: 'VOICE_STOP' });
        }
        return;
      }

      if (intent.type === 'next_thread') {
        dispatch({ type: 'VOICE_STOP' });
        dispatch({ type: 'NEXT_THREAD' });
        return;
      }

      if (intent.type === 'toggle_privacy') {
        dispatch({ type: 'VOICE_STOP' });
        dispatch({ type: 'TOGGLE_PRIVACY', masked: !intent.reveal });
        return;
      }

      dispatch({
        type: 'ARM_REPLY',
        replyText: intent.replyText,
        via: 'g2_voice',
      });
    },
    [activeThread, state.armedSend, state.connectionMode, pushTelegramAudit],
  );

  // Open G2 Glasses MIC (Even Hub audioControl) + Browser Web Speech API when available
  const handleStartLiveVoice = useCallback(() => {
    clearPresetTimers();
    speechStopRef.current?.();

    void bridgeRef.current?.audioControl(true, AudioInputSource.Glasses);
    dispatch({ type: 'START_VOICE', source: 'glasses_mic' });

    // Emit initial synthetic glasses PCM ping in simulator mode for real AudioEvent telemetry
    bridgeRef.current?.dispatchSimulatedAudioFrame(createSimulatedPcmFrame(1, 320));

    const stopHandle = startBrowserSpeechCapture({
      onInterim: (text) => dispatch({ type: 'VOICE_INTERIM', transcript: text }),
      onFinal: (text) => {
        speechStopRef.current = null;
        applyVoiceTranscript(text);
      },
      onError: (errMsg) => {
        speechStopRef.current = null;
        void bridgeRef.current?.audioControl(false);
        dispatch({ type: 'VOICE_STOP', errorMessage: errMsg });
      },
      onEnd: () => {
        speechStopRef.current = null;
      },
    });

    speechStopRef.current = stopHandle;
  }, [clearPresetTimers, applyVoiceTranscript]);

  const handleStopVoice = useCallback(() => {
    clearPresetTimers();
    speechStopRef.current?.();
    speechStopRef.current = null;
    void bridgeRef.current?.audioControl(false);
    dispatch({ type: 'VOICE_STOP' });
  }, [clearPresetTimers]);

  // One-click realistic G2 Mic PCM Voice Simulation Preset (works headless / without mic)
  const handleRunVoicePreset = useCallback(
    (preset: VoicePreset) => {
      clearPresetTimers();
      speechStopRef.current?.();
      speechStopRef.current = null;

      void bridgeRef.current?.audioControl(true, AudioInputSource.Glasses);
      dispatch({ type: 'START_VOICE', source: 'pcm_sim' });

      const words = preset.transcript.split(/\s+/);
      const steps = Math.min(4, Math.max(2, Math.ceil(words.length / 3)));
      const stepMs = Math.round(preset.durationMs / (steps + 1));

      for (let i = 1; i <= steps; i += 1) {
        const timerId = window.setTimeout(() => {
          const partialCount = Math.ceil((words.length * i) / steps);
          const partial = words.slice(0, partialCount).join(' ');
          bridgeRef.current?.dispatchSimulatedAudioFrame(createSimulatedPcmFrame(i + 1, 320));
          dispatch({ type: 'VOICE_INTERIM', transcript: partial });
        }, stepMs * i);
        presetTimersRef.current.push(timerId);
      }

      const finalId = window.setTimeout(() => {
        applyVoiceTranscript(preset.transcript);
      }, preset.durationMs + 140);
      presetTimersRef.current.push(finalId);
    },
    [clearPresetTimers, applyVoiceTranscript],
  );

  // Intercept abort so we also append an explicit ABORTED entry in Telegram Audit Trail
  const handleAbortArmedSend = useCallback(
    (reason = 'Aborted during 3s Tap-to-Undo window') => {
      if (state.armedSend) {
        pushTelegramAudit(
          createAbortedAuditEntry({
            mode: state.connectionMode,
            chatId: state.armedSend.chatId,
            text: state.armedSend.replyText,
            reason,
          }),
        );
      }
      dispatch({ type: 'ABORT_ARMED_SEND', reason });
    },
    [state.armedSend, state.connectionMode, pushTelegramAudit],
  );

  // Route hardware button clicks through EvenHubBridgeController so SDK audit trail records real OsEventTypeList events
  const handleEmitTouch = useCallback(
    (eventType: OsEventTypeList, source: EventSourceType) => {
      if (eventType === OsEventTypeList.LONG_PRESS_EVENT) {
        bridgeRef.current?.dispatchSimulatedTouch(eventType, source);
        void bridgeRef.current?.audioControl(true, AudioInputSource.Glasses);
        return;
      }
      if (eventType === OsEventTypeList.DOUBLE_CLICK_EVENT && state.mode === 'armed_send') {
        bridgeRef.current?.dispatchSimulatedTouch(eventType, source);
        if (state.armedSend) {
          pushTelegramAudit(
            createAbortedAuditEntry({
              mode: state.connectionMode,
              chatId: state.armedSend.chatId,
              text: state.armedSend.replyText,
              reason: 'Aborted by Even R1/Temple DOUBLE_CLICK_EVENT',
            }),
          );
        }
        return;
      }
      bridgeRef.current?.dispatchSimulatedTouch(eventType, source);
    },
    [state.mode, state.armedSend, state.connectionMode, pushTelegramAudit],
  );

  const handlePollLiveTelegram = useCallback(
    async (cfg: LiveRelayConfig) => {
      const res = await pollTelegramThreads(cfg, pollOffsetRef.current);
      pushTelegramAudit(res.audit);
      if (res.ok) {
        if (res.nextOffset) pollOffsetRef.current = res.nextOffset;
        dispatch({ type: 'MERGE_LIVE_THREADS', threads: res.threads });
      }
    },
    [pushTelegramAudit],
  );

  const handleInjectUrgentDm = useCallback(() => {
    const urgent = createInjectedUrgentThread();
    dispatch({ type: 'INJECT_THREAD', thread: urgent });
    setIncomingFlash(true);
    window.setTimeout(() => setIncomingFlash(false), 950);
  }, []);

  const handleResetDemo = useCallback(() => {
    clearPresetTimers();
    speechStopRef.current?.();
    dispatch({ type: 'RESET_DEMO', threads: createInitialDemoThreads() });
  }, [clearPresetTimers]);

  // Global keyboard bindings matching Even R1 Ring & G2 Temple ergonomics
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || liveModalOpen) return;

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleEmitTouch(OsEventTypeList.SCROLL_TOP_EVENT, EventSourceType.TOUCH_EVENT_FROM_RING);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleEmitTouch(OsEventTypeList.SCROLL_BOTTOM_EVENT, EventSourceType.TOUCH_EVENT_FROM_RING);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        dispatch({ type: 'NEXT_THREAD' });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        dispatch({ type: 'PREV_THREAD' });
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleEmitTouch(OsEventTypeList.CLICK_EVENT, EventSourceType.TOUCH_EVENT_FROM_RING);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (state.mode === 'armed_send') {
          handleAbortArmedSend('Aborted via Esc key');
        } else if (state.mode === 'voice_capture') {
          handleStopVoice();
        }
      } else if (e.key.toLowerCase() === 'v') {
        e.preventDefault();
        if (state.voice.active) handleStopVoice();
        else handleStartLiveVoice();
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        dispatch({ type: 'TOGGLE_PRIVACY' });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    liveModalOpen,
    state.mode,
    state.voice.active,
    handleEmitTouch,
    handleAbortArmedSend,
    handleStopVoice,
    handleStartLiveVoice,
  ]);

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-cluster">
          <div className="brand-mark" aria-hidden="true">
            <Glasses size={18} />
          </div>
          <div>
            <h1 className="brand-name">TelePilot G2</h1>
            <p className="brand-tagline">
              One-Glance Read &amp; Write Telegram Copilot · Even Realities G2
            </p>
          </div>
        </div>

        <div className="top-actions">
          <span className="runtime-pill" data-native={device.runtimeMode === 'native_webview' ? 'true' : 'false'}>
            <span className="runtime-dot" />
            {device.runtimeMode === 'native_webview' ? 'EVEN G2 NATIVE' : 'G2 SIMULATOR · 576×288'}
          </span>

          <button
            type="button"
            className={`top-btn ${state.connectionMode === 'live' ? 'top-btn-emerald' : ''}`}
            onClick={() => setLiveModalOpen(true)}
          >
            <Radio size={14} />
            {state.connectionMode === 'live' ? 'Live Telegram Bot' : 'Demo Mode · Connect Bot'}
          </button>

          <button type="button" className="top-btn" onClick={handleInjectUrgentDm}>
            <BellPlus size={14} />
            Inject Urgent DM
          </button>

          <button
            type="button"
            className="top-btn top-btn-ghost"
            onClick={handleResetDemo}
            title="Reset demo priority queue"
          >
            <RotateCcw size={14} />
          </button>

          <button
            type="button"
            className={`top-btn ${inspectorOpen ? 'top-btn-emerald' : ''}`}
            onClick={() => setInspectorOpen((prev) => !prev)}
          >
            <TerminalSquare size={14} />
            SDK Audit ({sdkLogs.length})
          </button>
        </div>
      </header>

      <main className="studio-main">
        <div className="hero-column">
          <G2WaveguideCanvas
            snapshot={hudSnapshot}
            layout={layout}
            showBounds={showBounds}
            incomingFlash={incomingFlash}
            onSelectAction={(idx) => dispatch({ type: 'SET_ACTION_INDEX', index: idx })}
            onTriggerAction={(idx) => {
              dispatch({ type: 'SET_ACTION_INDEX', index: idx });
              handleEmitTouch(
                OsEventTypeList.CLICK_EVENT,
                EventSourceType.TOUCH_EVENT_FROM_RING,
              );
            }}
          />

          <HardwareDeck
            brightness={state.brightness}
            privacyMasked={state.privacyMasked}
            showBounds={showBounds}
            micActive={state.voice.active}
            lastGestureLabel={state.lastGestureLabel}
            onEmitTouch={handleEmitTouch}
            onSetBrightness={(lvl) => {
              dispatch({ type: 'SET_BRIGHTNESS', brightness: lvl });
              bridgeRef.current?.setBrightnessTelemetry(lvl);
            }}
            onTogglePrivacy={() => dispatch({ type: 'TOGGLE_PRIVACY' })}
            onToggleBounds={() => setShowBounds((prev) => !prev)}
          />
        </div>

        <ActionConsole
          threads={state.threads}
          activeThread={activeThread}
          selectedActionIndex={state.selectedActionIndex}
          mode={state.mode}
          privacyMasked={state.privacyMasked}
          armedSend={state.armedSend}
          voice={state.voice}
          lastAbortedDraft={state.lastAbortedDraft}
          onSelectThread={(threadId) => dispatch({ type: 'SELECT_THREAD', threadId })}
          onSelectAndTriggerAction={(idx) => {
            dispatch({ type: 'SET_ACTION_INDEX', index: idx });
            const act = activeThread?.actions[idx];
            if (act?.kind === 'voice_reply') {
              handleStartLiveVoice();
              return;
            }
            handleEmitTouch(
              OsEventTypeList.CLICK_EVENT,
              EventSourceType.TOUCH_EVENT_FROM_RING,
            );
          }}
          onStartLiveVoice={handleStartLiveVoice}
          onStopVoice={handleStopVoice}
          onRunVoicePreset={handleRunVoicePreset}
          onArmCustomReply={(text) =>
            dispatch({ type: 'ARM_REPLY', replyText: text, via: 'g2_ring' })
          }
          onAbortArmedSend={() => handleAbortArmedSend('Aborted from Safety Guard button')}
          onSendArmedNow={() => {
            void executeArmedDispatch();
          }}
          onTogglePrivacy={() => dispatch({ type: 'TOGGLE_PRIVACY' })}
        />
      </main>

      <ProtocolInspector
        open={inspectorOpen}
        onToggle={() => setInspectorOpen((prev) => !prev)}
        sdkLogs={sdkLogs}
        telegramLogs={telegramLogs}
        layout={layout}
      />

      <LiveTelegramModal
        open={liveModalOpen}
        connectionMode={state.connectionMode}
        liveConfig={liveConfig}
        onClose={() => setLiveModalOpen(false)}
        onUpdateConfig={setLiveConfig}
        onSwitchMode={(mode) => dispatch({ type: 'SET_CONNECTION_MODE', mode })}
        onPollNow={handlePollLiveTelegram}
      />
    </div>
  );
};

export default App;
