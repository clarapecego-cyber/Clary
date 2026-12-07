import { useCallback, useEffect, useRef, useState } from 'react';
import type { LanguageCode } from '../data/claraProfile';

export type VoiceStatus = 'idle' | 'connecting' | 'listening' | 'speaking';
export type MicIssue = 'none' | 'denied' | 'not-found' | 'unsupported' | 'failed';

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
  const wsRef = useRef<WebSocket | null>(null);
  const connectTimeoutRef = useRef<number | null>(null);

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

    if (connectTimeoutRef.current !== null) {
      window.clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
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

    // Web Audio createBuffer(..., 24000) plays cleanly at 24kHz even if outputCtx uses native 44.1/48kHz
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
        // Fallback to minimal audio constraint if browser rejects specific constraint keys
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

      // Buffer ~100ms at native sample rate before downsampling to 16kHz and streaming
      const targetChunkSamples = Math.max(1600, Math.round(inputCtx.sampleRate * 0.1));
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
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;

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
          const base64Audio = float32ToBase64Pcm16(resampled);
          ws.send(JSON.stringify({ type: 'audio', data: base64Audio }));
        }
      };

      const silentGain = inputCtx.createGain();
      silentGain.gain.value = 0;
      silentGainRef.current = silentGain;

      // Prefer AudioWorklet (off-main-thread, reliable across modern browsers), with ScriptProcessor fallback
      let usedWorklet = false;
      if (typeof inputCtx.audioWorklet?.addModule === 'function' && typeof AudioWorkletNode !== 'undefined') {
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
    [cleanupMicrophone],
  );

  const startConversation = useCallback(
    async (language: LanguageCode, initialPrompt?: string) => {
      cleanupResources();
      const currentSessionId = sessionIdRef.current;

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

      // Create BOTH AudioContexts synchronously inside the user gesture before any await
      // (prevents Safari suspended-context lock and Firefox sample-rate mismatch crashes)
      let outputCtx: AudioContext;
      let inputCtx: AudioContext;
      try {
        outputCtx = createAudioContextSafe(24000);
        inputCtx = createAudioContextSafe(); // Native hardware sample rate (44.1kHz / 48kHz), resampled to 16kHz
      } catch {
        setError('Your browser could not initialize Web Audio. Please try another browser or reload the page.');
        cleanupResources();
        return;
      }

      const outputAnalyser = outputCtx.createAnalyser();
      outputAnalyser.fftSize = 256;
      outputAnalyser.connect(outputCtx.destination);
      outputCtxRef.current = outputCtx;
      outputAnalyserRef.current = outputAnalyser;
      inputCtxRef.current = inputCtx;

      // Unlock both audio contexts immediately within user gesture
      outputCtx.resume().catch(() => {});
      inputCtx.resume().catch(() => {});

      // Open WebSocket immediately in parallel with microphone permission prompt
      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProtocol}//${window.location.host}/api/live`);
      wsRef.current = ws;

      connectTimeoutRef.current = window.setTimeout(() => {
        if (sessionIdRef.current === currentSessionId && !isReadyRef.current) {
          setError('Connection to Clary timed out. Please try starting again.');
          cleanupResources();
        }
      }, 15000);

      ws.onopen = () => {
        if (sessionIdRef.current !== currentSessionId) return;
        ws.send(
          JSON.stringify({
            type: 'start',
            language,
            initialPrompt,
          }),
        );
      };

      ws.onmessage = (event) => {
        if (sessionIdRef.current !== currentSessionId) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }

        switch (msg.type) {
          case 'ready':
            if (connectTimeoutRef.current !== null) {
              window.clearTimeout(connectTimeoutRef.current);
              connectTimeoutRef.current = null;
            }
            isReadyRef.current = true;
            setStatus('listening');
            break;
          case 'audio':
            if (typeof msg.data === 'string') {
              scheduleAudioChunk(msg.data, currentSessionId);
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
                : 'Unable to continue the voice session.',
            );
            cleanupResources();
            break;
          case 'closed':
            if (sessionIdRef.current === currentSessionId) {
              cleanupResources();
            }
            break;
        }
      };

      ws.onerror = () => {
        if (sessionIdRef.current === currentSessionId) {
          setError('Connection to Clary was interrupted. Please try starting again.');
          cleanupResources();
        }
      };

      ws.onclose = () => {
        if (sessionIdRef.current === currentSessionId) {
          cleanupResources();
        }
      };

      // Attach microphone concurrently so Clary starts connecting immediately even while user responds to mic prompt
      await attachMicrophonePipeline(inputCtx, currentSessionId);
    },
    [
      appendTranscriptChunk,
      attachMicrophonePipeline,
      cleanupResources,
      clearScheduledPlayback,
      scheduleAudioChunk,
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

      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN || !isReadyRef.current) {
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

      ws.send(JSON.stringify({ type: 'text', text: trimmed }));
    },
    [startConversation],
  );

  const updateSessionLanguage = useCallback((language: LanguageCode) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && isReadyRef.current) {
      ws.send(JSON.stringify({ type: 'language', language }));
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
