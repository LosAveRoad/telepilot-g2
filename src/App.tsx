import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Glasses, MessageSquare, SlidersHorizontal } from 'lucide-react';
import { GlassesTab } from './components/GlassesTab';
import { InboxTab } from './components/InboxTab';
import { SettingsTab } from './components/SettingsTab';
import { UndoToast } from './components/UndoToast';
import {
  AudioInputSource,
  EvenHubBridgeController,
  EventSourceType,
  OsEventTypeList,
  isNativeEvenAppWebView,
} from './even/bridge';
import { buildG2Layout } from './even/layout';
import {
  createInitialState,
  getActiveThread,
  getActiveThreadIndex,
  telepilotReducer,
} from './state/telepilotMachine';
import {
  checkRelayHealth,
  dispatchTelegramReply,
  pollTelegramThreads,
  type LiveRelayConfig,
} from './telegram/client';
import { createInitialDemoThreads } from './telegram/demoData';
import type {
  DeviceTelemetry,
  HudRenderSnapshot,
  MtprotoUser,
  RelayHealthStatus,
  TelegramThread,
} from './types/telepilot';
import {
  computePcmRmsLevel,
  concatUint8Arrays,
  encodePcm16ToWav,
  startBrowserPcmRecorder,
  type BrowserMicCaptureHandle,
} from './voice/pcmWav';
import {
  refineVoiceDraftViaRelay,
  startBrowserSpeechCapture,
  transcribeWavViaRelay,
} from './voice/voiceEngine';

type CompanionTab = 'inbox' | 'glasses' | 'settings';

const IDLE_WAVEFORM = new Array<number>(20).fill(0.06);

export const App: React.FC = () => {
  const [state, dispatch] = useReducer(
    telepilotReducer,
    undefined,
    () => createInitialState(createInitialDemoThreads()),
  );

  const [activeTab, setActiveTab] = useState<CompanionTab>('inbox');
  const [openThreadId, setOpenThreadId] = useState<string | null>(null);
  const [useSampleInbox, setUseSampleInbox] = useState(true);
  const [bridgeReady, setBridgeReady] = useState(false);

  const [device, setDevice] = useState<DeviceTelemetry>({
    runtimeMode: isNativeEvenAppWebView() ? 'native_webview' : 'g2_simulator',
    model: 'g2',
    connected: true,
    batteryLevel: 88,
    isWearing: true,
    launchSource: 'glassesMenu',
    micActive: false,
    textBrightness: 4,
  });

  const [relayUrl, setRelayUrl] = useState('http://127.0.0.1:8787');
  const [botToken, setBotToken] = useState('');
  const [mtprotoUser, setMtprotoUser] = useState<MtprotoUser | null>(null);
  const [botUsername, setBotUsername] = useState<string | null>(null);
  const [relayHealth, setRelayHealth] = useState<RelayHealthStatus | null>(null);

  const [waveformLevels, setWaveformLevels] = useState<number[]>(IDLE_WAVEFORM);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const bridgeRef = useRef<EvenHubBridgeController | null>(null);
  const g2PcmChunksRef = useRef<Uint8Array[]>([]);
  const browserRecorderRef = useRef<BrowserMicCaptureHandle | null>(null);
  const speechStopRef = useRef<(() => void) | null>(null);
  const latestBrowserTranscriptRef = useRef<string>('');
  const dispatchInFlightRef = useRef(false);
  const pollOffsetRef = useRef<number | undefined>(undefined);
  const lastLayoutSigRef = useRef<string>('');
  const lastModeRef = useRef<string>('triage');

  const activeThread = useMemo(() => getActiveThread(state), [state]);
  const queueIndex = useMemo(() => getActiveThreadIndex(state), [state]);

  const liveConfig: LiveRelayConfig = useMemo(
    () => ({ relayUrl, botToken }),
    [relayUrl, botToken],
  );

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

  const pushWaveformSample = useCallback((level: number) => {
    setWaveformLevels((prev) => [...prev.slice(1), Math.max(0.08, Math.min(1, level))]);
  }, []);

  const refreshRelayHealth = useCallback(async () => {
    const health = await checkRelayHealth(relayUrl);
    setRelayHealth(health);
    if (health.ok && health.mtprotoConnected && health.mtprotoUser) {
      setMtprotoUser(health.mtprotoUser);
    }
  }, [relayUrl]);

  useEffect(() => {
    if (activeTab === 'settings') {
      void refreshRelayHealth();
    }
  }, [activeTab, refreshRelayHealth]);

  // Apply finalized spoken transcript through `/api/voice/draft` (OpenRouter / OpenAI / deterministic)
  const applyVoiceTranscript = useCallback(
    async (transcript: string) => {
      const cleaned = transcript.trim();
      if (!cleaned) {
        dispatch({ type: 'VOICE_STOP' });
        return;
      }

      const drafted = await refineVoiceDraftViaRelay(relayUrl, {
        transcript: cleaned,
        thread: activeThread,
      });

      if (drafted.intent === 'cancel') {
        if (state.armedSend) {
          dispatch({ type: 'ABORT_ARMED_SEND', reason: 'Cancelled via voice' });
        } else {
          dispatch({ type: 'VOICE_STOP' });
        }
        return;
      }

      if (drafted.intent === 'next') {
        dispatch({ type: 'VOICE_STOP' });
        dispatch({ type: 'NEXT_THREAD' });
        return;
      }

      if (drafted.intent === 'reveal' || drafted.intent === 'hide') {
        dispatch({ type: 'VOICE_STOP' });
        dispatch({ type: 'TOGGLE_PRIVACY', masked: drafted.intent === 'hide' });
        return;
      }

      const replyText = drafted.replyDraft || cleaned;
      dispatch({
        type: 'ARM_REPLY',
        replyText,
        via: 'g2_voice',
      });
    },
    [relayUrl, activeThread, state.armedSend],
  );

  // Finalize G2 Glasses PCM or Browser PCM capture -> Whisper STT -> LLM Draft
  const finalizeVoiceCapture = useCallback(async () => {
    void bridgeRef.current?.audioControl(false);
    speechStopRef.current?.();
    speechStopRef.current = null;

    let wavBytes: Uint8Array | null = null;
    if (browserRecorderRef.current) {
      wavBytes = await browserRecorderRef.current.stop().catch(() => null);
      browserRecorderRef.current = null;
    } else if (g2PcmChunksRef.current.length > 0) {
      const rawPcm = concatUint8Arrays(g2PcmChunksRef.current);
      g2PcmChunksRef.current = [];
      wavBytes = encodePcm16ToWav(rawPcm, 16000, 1);
    }

    setWaveformLevels(IDLE_WAVEFORM);
    setRecordingSeconds(0);

    const browserFallbackText = latestBrowserTranscriptRef.current.trim();
    latestBrowserTranscriptRef.current = '';

    if (wavBytes && wavBytes.length > 44) {
      dispatch({ type: 'VOICE_TRANSCRIBING' });
      const stt = await transcribeWavViaRelay(relayUrl, wavBytes);
      if (stt.ok && stt.transcript) {
        dispatch({
          type: 'VOICE_INTERIM',
          transcript: stt.transcript,
          engine: stt.engine,
        });
        await applyVoiceTranscript(stt.transcript);
        return;
      }

      if (browserFallbackText) {
        await applyVoiceTranscript(browserFallbackText);
        return;
      }

      dispatch({
        type: 'VOICE_STOP',
        errorMessage: stt.error || 'No speech detected',
      });
      return;
    }

    if (browserFallbackText) {
      await applyVoiceTranscript(browserFallbackText);
      return;
    }

    dispatch({ type: 'VOICE_STOP' });
  }, [relayUrl, applyVoiceTranscript]);

  const finalizeVoiceCaptureRef = useRef(finalizeVoiceCapture);
  finalizeVoiceCaptureRef.current = finalizeVoiceCapture;

  // Start companion / glasses voice capture
  const handleStartVoice = useCallback(async () => {
    g2PcmChunksRef.current = [];
    latestBrowserTranscriptRef.current = '';
    setRecordingSeconds(0);

    void bridgeRef.current?.audioControl(true, AudioInputSource.Glasses);
    dispatch({ type: 'START_VOICE', source: 'browser_pcm' });

    // Start parallel browser SpeechRecognition so live transcripts work even without a Whisper API key
    const stopSpeech = startBrowserSpeechCapture({
      onInterim: (text) => {
        latestBrowserTranscriptRef.current = text;
        dispatch({ type: 'VOICE_INTERIM', transcript: text, engine: 'browser-speech' });
      },
      onFinal: (text) => {
        latestBrowserTranscriptRef.current = text;
        dispatch({ type: 'VOICE_INTERIM', transcript: text, engine: 'browser-speech' });
      },
      onError: () => {
        // Silent; PCM -> Whisper remains primary capture path
      },
      onEnd: () => {
        speechStopRef.current = null;
      },
    });
    speechStopRef.current = stopSpeech;

    try {
      const recorder = await startBrowserPcmRecorder({
        onPcmChunk: (_pcm, rms) => {
          pushWaveformSample(rms);
          dispatch({ type: 'VOICE_PCM_TICK', speakerRole: 'self' });
        },
      });
      browserRecorderRef.current = recorder;
    } catch (err) {
      if (!stopSpeech) {
        void bridgeRef.current?.audioControl(false);
        dispatch({
          type: 'VOICE_STOP',
          errorMessage:
            err instanceof Error
              ? err.message
              : 'Microphone access unavailable — hold G2 temple or allow mic permission',
        });
      }
    }
  }, [pushWaveformSample]);

  const handleToggleMic = useCallback(() => {
    if (state.voice.active) {
      void finalizeVoiceCapture();
    } else {
      void handleStartVoice();
    }
  }, [state.voice.active, finalizeVoiceCapture, handleStartVoice]);

  // Elapsed timer while recording
  useEffect(() => {
    if (!state.voice.active || state.voice.status !== 'listening') return;
    const id = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [state.voice.active, state.voice.status]);

  // Connect official @evenrealities/even_hub_sdk bridge cleanly BEFORE initializing startup page
  useEffect(() => {
    const controller = new EvenHubBridgeController({
      onDeviceTelemetry: setDevice,
      onAudioPcm: (audio) => {
        if (audio.pcmBytes.length > 0) {
          g2PcmChunksRef.current.push(audio.pcmBytes);
          pushWaveformSample(computePcmRmsLevel(audio.pcmBytes));
        }
        dispatch({ type: 'VOICE_PCM_TICK', speakerRole: audio.speakerRole });
      },
      onGesture: (gesture) => {
        if (gesture.eventType === OsEventTypeList.LONG_PRESS_EVENT) {
          g2PcmChunksRef.current = [];
          void controller.audioControl(true, AudioInputSource.Glasses);
        }
        if (gesture.eventType === OsEventTypeList.LONG_PRESS_RELEASE_EVENT) {
          dispatch({
            type: 'HARDWARE_GESTURE',
            eventType: gesture.eventType,
            eventSource: gesture.eventSource,
            listIndex: gesture.listIndex,
            menuItemId: gesture.menuItemId,
          });
          void finalizeVoiceCaptureRef.current();
          return;
        }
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
    let active = true;
    void controller.connect().then(() => {
      if (active) setBridgeReady(true);
    });

    return () => {
      active = false;
      speechStopRef.current?.();
      void browserRecorderRef.current?.stop().catch(() => {});
      controller.dispose();
    };
  }, [pushWaveformSample]);

  // Synchronize 576×288 G2 LVGL containers with official simulator & firmware rules
  useEffect(() => {
    const bridge = bridgeRef.current;
    if (!bridge || !bridgeReady) return;

    // Exclude selectedActionIndex during normal triage so Even G2's native ListContainer
    // highlight bar moves cleanly without resetting to index 0 on every R1 Ring scroll!
    const sig = JSON.stringify({
      mode: hudSnapshot.mode,
      threadId: hudSnapshot.thread?.id,
      msgCount: hudSnapshot.thread?.messages.length ?? 0,
      masked: hudSnapshot.privacyMasked,
      bright: hudSnapshot.brightness,
      sec: hudSnapshot.armedSend?.secondsRemaining,
      voiceStatus: hudSnapshot.voice.status,
      transcript: hudSnapshot.voice.interimTranscript,
      sentId: hudSnapshot.sentConfirm?.telegramMessageId,
      banner: hudSnapshot.statusBanner,
    });

    if (sig === lastLayoutSigRef.current) return;
    const prevMode = lastModeRef.current;
    lastLayoutSigRef.current = sig;
    lastModeRef.current = hudSnapshot.mode;

    if (!bridge.isStartupInitialized()) {
      void bridge.createStartUpPageContainer(layout.startupContainer);
      return;
    }

    if (prevMode === 'armed_send' && hudSnapshot.mode === 'armed_send') {
      // Smooth flicker-free countdown tick via textContainerUpgrade
      void bridge.textContainerUpgrade(layout.headerUpgrade);
      void bridge.textContainerUpgrade(layout.bodyUpgrade);
      return;
    }

    void bridge.rebuildPageContainer(layout.rebuildContainer);
  }, [bridgeReady, layout, hudSnapshot]);

  // Execute Telegram reply dispatch when 3s Tap-to-Undo countdown hits 0
  const executeArmedDispatch = useCallback(async () => {
    const armed = state.armedSend;
    if (!armed || dispatchInFlightRef.current) return;
    dispatchInFlightRef.current = true;

    const result = await dispatchTelegramReply({
      mode: state.connectionMode,
      transport: armed.transport,
      chatId: armed.chatId,
      text: armed.replyText,
      replyToMessageId: armed.replyToMessageId,
      liveConfig: state.connectionMode === 'live' ? liveConfig : undefined,
    });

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
        reason: result.error || 'Telegram send failed',
      });
    }
  }, [state.armedSend, state.connectionMode, liveConfig]);

  // 3-Second Tap-to-Undo timer driver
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

  // Auto-dismiss delivery confirmation cleanly after 1.8s
  useEffect(() => {
    if (state.mode !== 'sent_confirm') return;
    const timer = window.setTimeout(() => {
      dispatch({ type: 'DISMISS_SENT_CONFIRM', advanceQueue: true });
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [state.mode, state.sentConfirm]);

  // Silent keyboard shortcuts matching Even R1 Ring & G2 ergonomics (no UI clutter)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        dispatch({ type: 'SCROLL_ACTION', delta: -1 });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        dispatch({ type: 'SCROLL_ACTION', delta: 1 });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        dispatch({ type: 'NEXT_THREAD' });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        dispatch({ type: 'PREV_THREAD' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        dispatch({
          type: 'HARDWARE_GESTURE',
          eventType: OsEventTypeList.CLICK_EVENT,
          eventSource: EventSourceType.TOUCH_EVENT_FROM_RING,
        });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (state.mode === 'armed_send') {
          dispatch({ type: 'ABORT_ARMED_SEND', reason: 'Send cancelled' });
        } else if (state.mode === 'voice_capture') {
          void finalizeVoiceCapture();
        } else {
          dispatch({ type: 'TOGGLE_PRIVACY' });
        }
      } else if (e.key.toLowerCase() === 'v') {
        e.preventDefault();
        handleToggleMic();
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        dispatch({ type: 'TOGGLE_PRIVACY' });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.mode, finalizeVoiceCapture, handleToggleMic]);

  const handleToggleSampleInbox = useCallback(
    (enabled: boolean) => {
      setUseSampleInbox(enabled);
      if (state.connectionMode === 'demo') {
        dispatch({
          type: 'SET_THREADS',
          threads: enabled ? createInitialDemoThreads() : [],
        });
        setOpenThreadId(null);
      }
    },
    [state.connectionMode],
  );

  const handleMtprotoConnected = useCallback(
    (user: MtprotoUser, threads: TelegramThread[]) => {
      setMtprotoUser(user);
      dispatch({ type: 'SET_CONNECTION_MODE', mode: 'live', transport: 'mtproto' });
      if (threads.length > 0) {
        dispatch({ type: 'MERGE_LIVE_THREADS', threads, replaceDemo: true });
      }
    },
    [],
  );

  const handleMtprotoDisconnected = useCallback(() => {
    setMtprotoUser(null);
    dispatch({ type: 'SET_CONNECTION_MODE', mode: 'demo' });
    dispatch({
      type: 'SET_THREADS',
      threads: useSampleInbox ? createInitialDemoThreads() : [],
    });
  }, [useSampleInbox]);

  const handleBotPoll = useCallback(async (cfg: LiveRelayConfig) => {
    const res = await pollTelegramThreads(cfg, pollOffsetRef.current);
    if (res.ok) {
      if (res.nextOffset) pollOffsetRef.current = res.nextOffset;
      if (res.threads.length > 0) {
        dispatch({ type: 'MERGE_LIVE_THREADS', threads: res.threads, replaceDemo: true });
      }
    }
  }, []);

  const handleBotConnected = useCallback(
    async (username: string) => {
      setBotUsername(username);
      dispatch({ type: 'SET_CONNECTION_MODE', mode: 'live', transport: 'bot' });
      await handleBotPoll({ relayUrl, botToken });
    },
    [relayUrl, botToken, handleBotPoll],
  );

  const handleBotDisconnected = useCallback(() => {
    setBotUsername(null);
    dispatch({ type: 'SET_CONNECTION_MODE', mode: 'demo' });
    dispatch({
      type: 'SET_THREADS',
      threads: useSampleInbox ? createInitialDemoThreads() : [],
    });
  }, [useSampleInbox]);

  const unreadTotal = useMemo(
    () => state.threads.reduce((acc, t) => acc + (t.status === 'pending' ? t.unreadCount : 0), 0),
    [state.threads],
  );

  const sttLabel = !relayHealth?.ok
    ? 'Browser Speech'
    : relayHealth.sttEngine === 'groq'
      ? 'Groq Whisper'
      : relayHealth.sttEngine === 'openai'
        ? 'OpenAI Whisper'
        : 'Whisper / Speech';

  const isNative = device.runtimeMode === 'native_webview';
  const showMainHeader = !(activeTab === 'inbox' && openThreadId !== null);

  return (
    <div className={`companion-stage ${isNative ? 'is-native-webview' : ''}`}>
      <div className="companion-shell">
        {showMainHeader && (
          <header className="nav-header">
            <div className="nav-title-group">
              <h1 className="nav-title">
                {activeTab === 'inbox'
                  ? 'TelePilot'
                  : activeTab === 'glasses'
                    ? 'Even G2'
                    : 'Settings'}
              </h1>
              {activeTab === 'inbox' && <span className="nav-chip">G2</span>}
            </div>

            <button
              type="button"
              className="status-pill tabular"
              onClick={() => setActiveTab('glasses')}
            >
              <span className={`status-dot ${device.connected ? '' : 'is-muted'}`} />
              <span>G2 · {device.batteryLevel}%</span>
            </button>
          </header>
        )}

        {activeTab === 'inbox' && (
          <InboxTab
            threads={state.threads}
            activeG2Thread={activeThread}
            openThreadId={openThreadId}
            privacyMasked={state.privacyMasked}
            voice={state.voice}
            connectionMode={state.connectionMode}
            onOpenThread={setOpenThreadId}
            onPinToG2={(id) => dispatch({ type: 'SELECT_THREAD', threadId: id })}
            onNextG2Thread={() => dispatch({ type: 'NEXT_THREAD' })}
            onTogglePrivacy={() => dispatch({ type: 'TOGGLE_PRIVACY' })}
            onSendReply={(threadId, text) =>
              dispatch({ type: 'ARM_REPLY', threadId, replyText: text, via: 'companion' })
            }
            onToggleMic={handleToggleMic}
            onOpenSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'glasses' && (
          <GlassesTab
            device={device}
            layout={layout}
            voice={state.voice}
            waveformLevels={waveformLevels}
            recordingSeconds={recordingSeconds}
            privacyMasked={state.privacyMasked}
            undoGuardEnabled={state.undoGuardEnabled}
            brightness={state.brightness}
            sttEngineLabel={sttLabel}
            onPrevThread={() => dispatch({ type: 'PREV_THREAD' })}
            onNextThread={() => dispatch({ type: 'NEXT_THREAD' })}
            onTriggerOpticalAction={(idx) => {
              dispatch({ type: 'SET_ACTION_INDEX', index: idx });
              const act = activeThread?.actions[idx];
              if (state.mode === 'triage' && act?.kind === 'voice_reply') {
                void handleStartVoice();
                return;
              }
              dispatch({
                type: 'HARDWARE_GESTURE',
                eventType: OsEventTypeList.CLICK_EVENT,
                eventSource: EventSourceType.TOUCH_EVENT_FROM_RING,
                listIndex: idx,
              });
            }}
            onToggleMic={handleToggleMic}
            onTogglePrivacy={() => dispatch({ type: 'TOGGLE_PRIVACY' })}
            onToggleUndoGuard={() => dispatch({ type: 'TOGGLE_UNDO_GUARD' })}
            onSetBrightness={(lvl) => {
              dispatch({ type: 'SET_BRIGHTNESS', brightness: lvl });
              bridgeRef.current?.setBrightnessTelemetry(lvl);
            }}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            relayUrl={relayUrl}
            botToken={botToken}
            connectionMode={state.connectionMode}
            liveTransport={state.liveTransport}
            mtprotoUser={mtprotoUser}
            botUsername={botUsername}
            relayHealth={relayHealth}
            useSampleInbox={useSampleInbox}
            onChangeRelayUrl={setRelayUrl}
            onChangeBotToken={setBotToken}
            onRefreshHealth={refreshRelayHealth}
            onMtprotoConnected={handleMtprotoConnected}
            onMtprotoDisconnected={handleMtprotoDisconnected}
            onBotConnected={handleBotConnected}
            onBotPoll={handleBotPoll}
            onBotDisconnected={handleBotDisconnected}
            onToggleSampleInbox={handleToggleSampleInbox}
          />
        )}

        {state.mode === 'armed_send' && state.armedSend && (
          <UndoToast
            armedSend={state.armedSend}
            onCancel={() =>
              dispatch({ type: 'ABORT_ARMED_SEND', reason: 'Send cancelled' })
            }
            onSendNow={() => {
              void executeArmedDispatch();
            }}
          />
        )}

        <nav className="tab-bar" aria-label="Primary navigation">
          <button
            type="button"
            className={`tab-item ${activeTab === 'inbox' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('inbox')}
          >
            <span className="tab-icon-wrap">
              <MessageSquare size={20} strokeWidth={1.9} />
              {unreadTotal > 0 && (
                <span className="tab-badge tabular">{unreadTotal > 9 ? '9+' : unreadTotal}</span>
              )}
            </span>
            <span>Inbox</span>
          </button>

          <button
            type="button"
            className={`tab-item ${activeTab === 'glasses' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('glasses')}
          >
            <span className="tab-icon-wrap">
              <Glasses size={20} strokeWidth={1.9} />
            </span>
            <span>Glasses</span>
          </button>

          <button
            type="button"
            className={`tab-item ${activeTab === 'settings' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <span className="tab-icon-wrap">
              <SlidersHorizontal size={20} strokeWidth={1.9} />
            </span>
            <span>Settings</span>
          </button>
        </nav>
      </div>
    </div>
  );
};

export default App;
