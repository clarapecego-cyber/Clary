import { useCallback, useEffect, useRef, useState } from 'react';
import type { LanguageCode } from '../data/claraProfile';

export type VoiceStatus = 'idle' | 'connecting' | 'listening' | 'speaking';
export type MicIssue = 'none' | 'denied' | 'not-found' | 'unsupported' | 'failed';
type TransportMode = 'none' | 'ws' | 'http';

export interface TranscriptEntry {
  id: string;
  speaker: 'user' | 'clary';
  text: string;
}

export interface AudioLevels {
  input: number;
  output: number;
}

interface UseClaryVoiceReturn {
  status: VoiceStatus;
  isActive: boolean;
  isMuted: boolean;
  micUnavailable: boolean;
  micIssue: MicIssue;
  error: string | null;
  transcript: TranscriptEntry[];
  startConversation: (language: LanguageCode, initialPrompt?: string) => Promise<void>;
  stopConversation: () => void;
  retryMicrophone: () => Promise<void>;
  toggleMute: () => void;
  sendTextMessage: (text: string, language: LanguageCode) => Promise<void>;
  updateSessionLanguage: (language: LanguageCode) => void;
  clearError: () => void;
  getAudioLevels: () => AudioLevels;
}

const WORKLET_PROCESSOR_CODE = `
class ClaryPcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel && channel.length > 0) {
      this.port.postMessage(new Float32Array(channel));
    }
    return true;
  }
}
registerProcessor('clary-pcm-capture', ClaryPcmCaptureProcessor);
`;

const CONNECTION_ERROR_TEXT: Record<LanguageCode, string> = {
  en: 'Unable to reach Clary right now. Please try starting the conversation again.',
  fr: 'Impossible de joindre Clary pour le moment. Veuillez réessayer de lancer la conversation.',
  es: 'No fue posible conectar con Clary en este momento. Intenta iniciar la conversación nuevamente.',
};

const TIMEOUT_ERROR_TEXT: Record<LanguageCode, string> = {
  en: 'Connection to Clary timed out. Please try again.',
  fr: 'La connexion avec Clary a expiré. Veuillez réessayer.',
  es: 'Se agotó el tiempo de conexión con Clary. Inténtalo de nuevo.',
};

const AUDIO_INIT_ERROR_TEXT: Record<LanguageCode, string> = {
  en: 'Your browser could not initialize Web Audio. Please reload or try another browser.',
  fr: 'Votre navigateur n’a pas pu initialiser l’audio. Veuillez recharger la page ou essayer un autre navigateur.',
  es: 'Tu navegador no pudo inicializar el audio web. Recarga la página o prueba con otro navegador.',
};

function getAudioContextConstructor(): typeof AudioContext {
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext || win.webkitAudioContext!;
}

function createAudioContextSafe(preferredSampleRate?: number): AudioContext {
  const Ctor = getAudioContextConstructor();
  if (preferredSampleRate) {
    try {
      return new Ctor({ sampleRate: preferredSampleRate });
    } catch {
      return new Ctor();
    }
  }
  return new Ctor();
}

function downsampleTo16k(input: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === 16000) return input;
  const ratio = sourceRate / 16000;
  const targetLength = Math.max(1, Math.floor(input.length / ratio));
  const output = new Float32Array(targetLength);
  for (let i = 0; i < targetLength; i++) {
    const srcStart = Math.floor(i * ratio);
    const srcEnd = Math.min(input.length, Math.max(srcStart + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = srcStart; j < srcEnd; j++) {
      sum += input[j];
    }
    output[i] = sum / (srcEnd - srcStart);
  }
  return output;
}

function float32ToBase64Pcm16(samples: Float32Array): string {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(i * 2, int16, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const float32 = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

function computeAnalyserRms(
  analyser: AnalyserNode | null,
  buffer: Uint8Array<ArrayBuffer>,
): number {
  if (!analyser) return 0;
  analyser.getByteTimeDomainData(buffer);
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    const normalized = (buffer[i] - 128) / 128;
    sum += normalized * normalized;
  }
  return Math.min(1, Math.sqrt(sum / buffer.length) * 2.8);
}

function computeFloatRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.min(1, Math.sqrt(sum / samples.length) * 4.2);
}

function classifyMicError(err: unknown): MicIssue {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name: string }).name);
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      return 'denied';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'not-found';
    }
  }
  return 'failed';
}

export function useClaryVoice(): UseClaryVoiceReturn {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [isMuted, setIsMuted] = useState(false);
  const [micIssue, setMicIssue] = useState<MicIssue>('none');
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);

  const sessionIdRef = useRef<number>(0);
  const languageRef = useRef<LanguageCode>('en');
  const transportModeRef = useRef<TransportMode>('none');
  const wsRef = useRef<WebSocket | null>(null);
  const httpSessionIdRef = useRef<string | null>(null);
  const httpAbortRef = useRef<AbortController | null>(null);
  const httpAudioQueueRef = useRef<Float32Array[]>([]);
  const httpAudioFlushingRef = useRef<boolean>(false);

  const connectTimeoutRef = useRef<number | null>(null);
  const wsFallbackTimerRef = useRef<number | null>(null);

  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const workletUrlRef = useRef<string | null>(null);

  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);

  const isMutedRef = useRef(false);
  const isReadyRef = useRef(false);
  const turnOpenSpeakerRef = useRef<'user' | 'clary' | null>(null);
  const micLevelRef = useRef<number>(0);

  const outputMeterBufferRef = useRef<Uint8Array<ArrayBuffer>>(
    new Uint8Array(new ArrayBuffer(256)),
  );

  const clearScheduledPlayback = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // Already stopped
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
  }, []);

  const cleanupMicrophone = useCallback(() => {
    micLevelRef.current = 0;

    if (workletNodeRef.current) {
      workletNodeRef.current.port.onmessage = null;
      try {
        workletNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      workletNodeRef.current = null;
    }

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }

    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      sourceNodeRef.current = null;
    }

    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      silentGainRef.current = null;
    }

    if (workletUrlRef.current) {
      URL.revokeObjectURL(workletUrlRef.current);
      workletUrlRef.current = null;
    }

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
  }, []);

  const cleanupResources = useCallback(() => {
    sessionIdRef.current += 1;
    isReadyRef.current = false;
    turnOpenSpeakerRef.current = null;
    transportModeRef.current = 'none';
    httpAudioQueueRef.current = [];
    httpAudioFlushingRef.current = false;

    if (connectTimeoutRef.current !== null) {
      window.clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }

    if (wsFallbackTimerRef.current !== null) {
      window.clearTimeout(wsFallbackTimerRef.current);
      wsFallbackTimerRef.current = null;
    }

    clearScheduledPlayback();
    cleanupMicrophone();

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    outputAnalyserRef.current = null;

    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'stop' }));
        } catch {
          // Ignore
        }
      }
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
    }

    if (httpAbortRef.current) {
      httpAbortRef.current.abort();
      httpAbortRef.current = null;
    }

    if (httpSessionIdRef.current) {
      const sid = httpSessionIdRef.current;
      httpSessionIdRef.current = null;
      fetch(`/api/live/input/${encodeURIComponent(sid)}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'stop' }),
      }).catch(() => {});
    }

    setStatus('idle');
    setIsMuted(false);
    isMutedRef.current = false;
  }, [cleanupMicrophone, clearScheduledPlayback]);

  const appendTranscriptChunk = useCallback((speaker: 'user' | 'clary', chunk: string) => {
    if (!chunk) return;
    setTranscript((prev) => {
      if (turnOpenSpeakerRef.current === speaker && prev.length > 0) {
        const last = prev[prev.length - 1];
        if (last.speaker === speaker) {
          const updated = [...prev];
          updated[updated.length - 1] = {
            ...last,
            text: last.text + chunk,
          };
          return updated;
        }
      }
      turnOpenSpeakerRef.current = speaker;
      return [
        ...prev,
        {
          id: `${speaker}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          speaker,
          text: chunk.trimStart(),
        },
      ];
    });
  }, []);

  const scheduleAudioChunk = useCallback((base64Pcm: string, activeSessionId: number) => {
    if (sessionIdRef.current !== activeSessionId) return;
    const outputCtx = outputCtxRef.current;
    const outputAnalyser = outputAnalyserRef.current;
    if (!outputCtx || !outputAnalyser) return;

    if (outputCtx.state === 'suspended') {
      outputCtx.resume().catch(() => {});
    }

    const float32 = base64Pcm16ToFloat32(base64Pcm);
    if (float32.length === 0) return;

    // Web Audio createBuffer(..., 24000) plays accurately at 24kHz regardless of outputCtx hardware sample rate
    const audioBuffer = outputCtx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const source = outputCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(outputAnalyser);

    const now = outputCtx.currentTime;
    if (nextStartTimeRef.current < now) {
      nextStartTimeRef.current = now + 0.02;
    }

    const startTime = nextStartTimeRef.current;
    nextStartTimeRef.current = startTime + audioBuffer.duration;

    activeSourcesRef.current.add(source);
    setStatus('speaking');

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (
        activeSourcesRef.current.size === 0 &&
        isReadyRef.current &&
        sessionIdRef.current === activeSessionId
      ) {
        setStatus('listening');
      }
    };

    source.start(startTime);
  }, []);

  const flushHttpAudioQueue = useCallback(async (activeSessionId: number) => {
    if (httpAudioFlushingRef.current) return;
    httpAudioFlushingRef.current = true;

    try {
      while (
        sessionIdRef.current === activeSessionId &&
        transportModeRef.current === 'http' &&
        httpSessionIdRef.current &&
        httpAudioQueueRef.current.length > 0
      ) {
        const chunks = httpAudioQueueRef.current.splice(0, httpAudioQueueRef.current.length);
        let totalLen = 0;
        for (const c of chunks) totalLen += c.length;
        const merged = new Float32Array(totalLen);
        let offset = 0;
        for (const c of chunks) {
          merged.set(c, offset);
          offset += c.length;
        }

        const base64Audio = float32ToBase64Pcm16(merged);
        const sid = httpSessionIdRef.current;
        if (!sid) break;

        const res = await fetch(`/api/live/input/${encodeURIComponent(sid)}`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'audio', data: base64Audio }),
        });

        if (!res.ok) {
          break;
        }
      }
    } catch {
      // Ignore transient audio flush error; SSE stream manages lifecycle
    } finally {
      httpAudioFlushingRef.current = false;
    }
  }, []);

  const sendPcm16kChunk = useCallback(
    (resampled16k: Float32Array, activeSessionId: number) => {
      if (sessionIdRef.current !== activeSessionId || !isReadyRef.current) return;

      if (transportModeRef.current === 'ws') {
        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'audio', data: float32ToBase64Pcm16(resampled16k) }));
        }
      } else if (transportModeRef.current === 'http' && httpSessionIdRef.current) {
        httpAudioQueueRef.current.push(resampled16k);
        // Prevent unbounded backlog if network stalls
        if (httpAudioQueueRef.current.length > 12) {
          httpAudioQueueRef.current.splice(0, httpAudioQueueRef.current.length - 4);
        }
        void flushHttpAudioQueue(activeSessionId);
      }
    },
    [flushHttpAudioQueue],
  );

  const handleServerEvent = useCallback(
    (msg: Record<string, unknown>, activeSessionId: number) => {
      if (sessionIdRef.current !== activeSessionId) return;

      switch (msg.type) {
        case 'ready':
          if (connectTimeoutRef.current !== null) {
            window.clearTimeout(connectTimeoutRef.current);
            connectTimeoutRef.current = null;
          }
          if (wsFallbackTimerRef.current !== null) {
            window.clearTimeout(wsFallbackTimerRef.current);
            wsFallbackTimerRef.current = null;
          }
          isReadyRef.current = true;
          setStatus('listening');
          break;
        case 'audio':
          if (typeof msg.data === 'string') {
            scheduleAudioChunk(msg.data, activeSessionId);
          }
          break;
        case 'inputTranscript':
          if (typeof msg.text === 'string') {
            appendTranscriptChunk('user', msg.text);
          }
          break;
        case 'outputTranscript':
          if (typeof msg.text === 'string') {
            appendTranscriptChunk('clary', msg.text);
          }
          break;
        case 'interrupted':
          clearScheduledPlayback();
          turnOpenSpeakerRef.current = null;
          if (isReadyRef.current) {
            setStatus('listening');
          }
          break;
        case 'turnComplete':
          turnOpenSpeakerRef.current = null;
          break;
        case 'error':
          setError(
            typeof msg.message === 'string'
              ? msg.message
              : CONNECTION_ERROR_TEXT[languageRef.current],
          );
          cleanupResources();
          break;
        case 'closed':
          if (sessionIdRef.current === activeSessionId) {
            cleanupResources();
          }
          break;
      }
    },
    [appendTranscriptChunk, cleanupResources, clearScheduledPlayback, scheduleAudioChunk],
  );

  const startHttpStreamTransport = useCallback(
    async (activeSessionId: number, language: LanguageCode, initialPrompt?: string) => {
      if (sessionIdRef.current !== activeSessionId) return;

      // Cleanly detach any pending WebSocket attempt
      if (wsFallbackTimerRef.current !== null) {
        window.clearTimeout(wsFallbackTimerRef.current);
        wsFallbackTimerRef.current = null;
      }
      if (wsRef.current) {
        const oldWs = wsRef.current;
        wsRef.current = null;
        oldWs.onopen = null;
        oldWs.onmessage = null;
        oldWs.onerror = null;
        oldWs.onclose = null;
        try {
          oldWs.close();
        } catch {
          // Ignore
        }
      }

      transportModeRef.current = 'http';
      const abortController = new AbortController();
      httpAbortRef.current = abortController;

      try {
        const createRes = await fetch('/api/live/session', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language, initialPrompt }),
          signal: abortController.signal,
        });

        if (sessionIdRef.current !== activeSessionId) return;

        if (!createRes.ok) {
          let errMsg = CONNECTION_ERROR_TEXT[language];
          try {
            const errBody = await createRes.json();
            if (typeof errBody?.error === 'string') errMsg = errBody.error;
          } catch {
            // Keep default message
          }
          setError(errMsg);
          cleanupResources();
          return;
        }

        const { sessionId } = (await createRes.json()) as { sessionId?: string };
        if (!sessionId || sessionIdRef.current !== activeSessionId) return;

        httpSessionIdRef.current = sessionId;

        const streamRes = await fetch(`/api/live/stream/${encodeURIComponent(sessionId)}`, {
          method: 'GET',
          credentials: 'same-origin',
          headers: { Accept: 'text/event-stream' },
          signal: abortController.signal,
        });

        if (sessionIdRef.current !== activeSessionId) return;

        if (!streamRes.ok || !streamRes.body) {
          setError(CONNECTION_ERROR_TEXT[language]);
          cleanupResources();
          return;
        }

        const reader = streamRes.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (sessionIdRef.current === activeSessionId) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            const lines = frame.split('\n');
            for (const line of lines) {
              if (!line.startsWith('data:')) continue;
              const jsonText = line.slice(5).trim();
              if (!jsonText) continue;
              try {
                const parsed = JSON.parse(jsonText) as Record<string, unknown>;
                handleServerEvent(parsed, activeSessionId);
              } catch {
                // Ignore malformed SSE frame
              }
            }
          }
        }

        if (sessionIdRef.current === activeSessionId) {
          cleanupResources();
        }
      } catch (err) {
        if (abortController.signal.aborted || sessionIdRef.current !== activeSessionId) {
          return;
        }
        const message =
          err instanceof Error && err.message ? CONNECTION_ERROR_TEXT[language] : CONNECTION_ERROR_TEXT[language];
        setError(message);
        cleanupResources();
      }
    },
    [cleanupResources, handleServerEvent],
  );

  const attachMicrophonePipeline = useCallback(
    async (inputCtx: AudioContext, activeSessionId: number) => {
      cleanupMicrophone();

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        setMicIssue('unsupported');
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (primaryErr) {
        const issue = classifyMicError(primaryErr);
        if (issue === 'denied' || issue === 'not-found') {
          setMicIssue(issue);
          return;
        }
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (fallbackErr) {
          setMicIssue(classifyMicError(fallbackErr));
          return;
        }
      }

      if (sessionIdRef.current !== activeSessionId) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }

      mediaStreamRef.current = stream;
      setMicIssue('none');

      if (inputCtx.state === 'suspended') {
        await inputCtx.resume().catch(() => {});
      }

      if (sessionIdRef.current !== activeSessionId) return;

      const source = inputCtx.createMediaStreamSource(stream);
      sourceNodeRef.current = source;

      // Buffer ~120ms at native sample rate before downsampling to 16kHz and streaming
      const targetChunkSamples = Math.max(1920, Math.round(inputCtx.sampleRate * 0.12));
      let pendingChunks: Float32Array[] = [];
      let pendingLength = 0;

      const pushSamples = (chunk: Float32Array) => {
        if (sessionIdRef.current !== activeSessionId) return;
        if (isMutedRef.current) {
          micLevelRef.current = 0;
          pendingChunks = [];
          pendingLength = 0;
          return;
        }

        micLevelRef.current = computeFloatRms(chunk);

        if (!isReadyRef.current) return;

        pendingChunks.push(chunk);
        pendingLength += chunk.length;

        if (pendingLength >= targetChunkSamples) {
          const merged = new Float32Array(pendingLength);
          let offset = 0;
          for (const part of pendingChunks) {
            merged.set(part, offset);
            offset += part.length;
          }
          pendingChunks = [];
          pendingLength = 0;

          const resampled = downsampleTo16k(merged, inputCtx.sampleRate);
          sendPcm16kChunk(resampled, activeSessionId);
        }
      };

      const silentGain = inputCtx.createGain();
      silentGain.gain.value = 0;
      silentGainRef.current = silentGain;

      let usedWorklet = false;
      if (
        typeof inputCtx.audioWorklet?.addModule === 'function' &&
        typeof AudioWorkletNode !== 'undefined'
      ) {
        try {
          const blob = new Blob([WORKLET_PROCESSOR_CODE], { type: 'application/javascript' });
          const blobUrl = URL.createObjectURL(blob);
          workletUrlRef.current = blobUrl;
          await inputCtx.audioWorklet.addModule(blobUrl);

          if (sessionIdRef.current !== activeSessionId) return;

          const workletNode = new AudioWorkletNode(inputCtx, 'clary-pcm-capture');
          workletNodeRef.current = workletNode;
          workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
            if (event.data instanceof Float32Array) {
              pushSamples(event.data);
            }
          };

          source.connect(workletNode);
          workletNode.connect(silentGain);
          silentGain.connect(inputCtx.destination);
          usedWorklet = true;
        } catch {
          // Fall through cleanly to ScriptProcessorNode if CSP or browser rejects Blob worklet
        }
      }

      if (!usedWorklet && sessionIdRef.current === activeSessionId) {
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;
        processor.onaudioprocess = (event) => {
          const rawChannel = event.inputBuffer.getChannelData(0);
          pushSamples(new Float32Array(rawChannel));
        };
        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inputCtx.destination);
      }
    },
    [cleanupMicrophone, sendPcm16kChunk],
  );

  const startConversation = useCallback(
    async (language: LanguageCode, initialPrompt?: string) => {
      cleanupResources();
      const currentSessionId = sessionIdRef.current;
      languageRef.current = language;

      setError(null);
      setMicIssue('none');
      setStatus('connecting');

      if (initialPrompt && initialPrompt.trim()) {
        turnOpenSpeakerRef.current = null;
        setTranscript((prev) => [
          ...prev,
          {
            id: `user-${Date.now()}`,
            speaker: 'user',
            text: initialPrompt.trim(),
          },
        ]);
      }

      // Create BOTH AudioContexts synchronously inside the user click gesture before any await
      let outputCtx: AudioContext;
      let inputCtx: AudioContext;
      try {
        outputCtx = createAudioContextSafe(24000);
        inputCtx = createAudioContextSafe(); // Native hardware rate, resampled to 16kHz
      } catch {
        setError(AUDIO_INIT_ERROR_TEXT[language]);
        cleanupResources();
        return;
      }

      const outputAnalyser = outputCtx.createAnalyser();
      outputAnalyser.fftSize = 256;
      outputAnalyser.connect(outputCtx.destination);
      outputCtxRef.current = outputCtx;
      outputAnalyserRef.current = outputAnalyser;
      inputCtxRef.current = inputCtx;

      outputCtx.resume().catch(() => {});
      inputCtx.resume().catch(() => {});

      connectTimeoutRef.current = window.setTimeout(() => {
        if (sessionIdRef.current === currentSessionId && !isReadyRef.current) {
          setError(TIMEOUT_ERROR_TEXT[language]);
          cleanupResources();
        }
      }, 18000);

      // Try WebSocket first; if an iframe/proxy blocks WS upgrades (e.g. 302 auth redirect),
      // silently and instantaneously fall back to HTTP/2 SSE + POST streaming.
      let fallbackTriggered = false;
      const triggerHttpFallback = () => {
        if (fallbackTriggered || sessionIdRef.current !== currentSessionId) return;
        fallbackTriggered = true;
        void startHttpStreamTransport(currentSessionId, language, initialPrompt);
      };

      try {
        transportModeRef.current = 'ws';
        const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${wsProtocol}//${window.location.host}/api/live`);
        wsRef.current = ws;

        wsFallbackTimerRef.current = window.setTimeout(() => {
          if (sessionIdRef.current === currentSessionId && !isReadyRef.current) {
            triggerHttpFallback();
          }
        }, 3500);

        ws.onopen = () => {
          if (sessionIdRef.current !== currentSessionId || fallbackTriggered) return;
          ws.send(
            JSON.stringify({
              type: 'start',
              language,
              initialPrompt,
            }),
          );
        };

        ws.onmessage = (event) => {
          if (sessionIdRef.current !== currentSessionId || fallbackTriggered) return;
          try {
            const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
            handleServerEvent(msg, currentSessionId);
          } catch {
            // Ignore malformed frame
          }
        };

        ws.onerror = () => {
          if (sessionIdRef.current !== currentSessionId) return;
          if (!isReadyRef.current) {
            triggerHttpFallback();
            return;
          }
          setError(CONNECTION_ERROR_TEXT[languageRef.current]);
          cleanupResources();
        };

        ws.onclose = () => {
          if (sessionIdRef.current !== currentSessionId) return;
          if (!isReadyRef.current) {
            triggerHttpFallback();
            return;
          }
          cleanupResources();
        };
      } catch {
        triggerHttpFallback();
      }

      // Attach microphone concurrently so Clary starts connecting immediately
      await attachMicrophonePipeline(inputCtx, currentSessionId);
    },
    [
      attachMicrophonePipeline,
      cleanupResources,
      handleServerEvent,
      startHttpStreamTransport,
    ],
  );

  const retryMicrophone = useCallback(async () => {
    const activeSessionId = sessionIdRef.current;
    let inputCtx = inputCtxRef.current;
    if (!inputCtx || inputCtx.state === 'closed') {
      inputCtx = createAudioContextSafe();
      inputCtxRef.current = inputCtx;
    }
    inputCtx.resume().catch(() => {});
    await attachMicrophonePipeline(inputCtx, activeSessionId);
  }, [attachMicrophonePipeline]);

  const stopConversation = useCallback(() => {
    cleanupResources();
  }, [cleanupResources]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      if (next) {
        micLevelRef.current = 0;
      }
      return next;
    });
  }, []);

  const sendTextMessage = useCallback(
    async (text: string, language: LanguageCode) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      const isWsOpen =
        transportModeRef.current === 'ws' &&
        wsRef.current &&
        wsRef.current.readyState === WebSocket.OPEN &&
        isReadyRef.current;
      const isHttpOpen =
        transportModeRef.current === 'http' &&
        Boolean(httpSessionIdRef.current) &&
        isReadyRef.current;

      if (!isWsOpen && !isHttpOpen) {
        await startConversation(language, trimmed);
        return;
      }

      turnOpenSpeakerRef.current = null;
      setTranscript((prev) => [
        ...prev,
        {
          id: `user-${Date.now()}`,
          speaker: 'user',
          text: trimmed,
        },
      ]);

      if (isWsOpen && wsRef.current) {
        wsRef.current.send(JSON.stringify({ type: 'text', text: trimmed }));
      } else if (isHttpOpen && httpSessionIdRef.current) {
        await fetch(`/api/live/input/${encodeURIComponent(httpSessionIdRef.current)}`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'text', text: trimmed }),
        }).catch(() => {});
      }
    },
    [startConversation],
  );

  const updateSessionLanguage = useCallback((language: LanguageCode) => {
    languageRef.current = language;
    if (!isReadyRef.current) return;

    if (
      transportModeRef.current === 'ws' &&
      wsRef.current &&
      wsRef.current.readyState === WebSocket.OPEN
    ) {
      wsRef.current.send(JSON.stringify({ type: 'language', language }));
    } else if (transportModeRef.current === 'http' && httpSessionIdRef.current) {
      fetch(`/api/live/input/${encodeURIComponent(httpSessionIdRef.current)}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'language', language }),
      }).catch(() => {});
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const getAudioLevels = useCallback((): AudioLevels => {
    const input = isMutedRef.current ? 0 : micLevelRef.current;
    const output = computeAnalyserRms(outputAnalyserRef.current, outputMeterBufferRef.current);
    return { input, output };
  }, []);

  useEffect(() => {
    return () => {
      cleanupResources();
    };
  }, [cleanupResources]);

  return {
    status,
    isActive: status !== 'idle',
    isMuted,
    micUnavailable: micIssue !== 'none',
    micIssue,
    error,
    transcript,
    startConversation,
    stopConversation,
    retryMicrophone,
    toggleMute,
    sendTextMessage,
    updateSessionLanguage,
    clearError,
    getAudioLevels,
  };
}
