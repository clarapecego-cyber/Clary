import { useCallback, useEffect, useRef, useState } from 'react';
import type { LanguageCode } from '../data/claraProfile';

export type VoiceStatus = 'idle' | 'connecting' | 'listening' | 'speaking';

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
  error: string | null;
  transcript: TranscriptEntry[];
  startConversation: (language: LanguageCode, initialPrompt?: string) => Promise<void>;
  stopConversation: () => void;
  toggleMute: () => void;
  sendTextMessage: (text: string, language: LanguageCode) => Promise<void>;
  updateSessionLanguage: (language: LanguageCode) => void;
  clearError: () => void;
  getAudioLevels: () => AudioLevels;
}

function downsampleTo16k(input: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === 16000) return input;
  const ratio = sourceRate / 16000;
  const targetLength = Math.max(1, Math.floor(input.length / ratio));
  const output = new Float32Array(targetLength);
  for (let i = 0; i < targetLength; i++) {
    const srcIndex = i * ratio;
    const low = Math.floor(srcIndex);
    const high = Math.min(low + 1, input.length - 1);
    const weight = srcIndex - low;
    output[i] = input[low] * (1 - weight) + input[high] * weight;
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

function computeRms(analyser: AnalyserNode | null, buffer: Uint8Array<ArrayBuffer>): number {
  if (!analyser) return 0;
  analyser.getByteTimeDomainData(buffer);
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    const normalized = (buffer[i] - 128) / 128;
    sum += normalized * normalized;
  }
  return Math.min(1, Math.sqrt(sum / buffer.length) * 2.8);
}

export function useClaryVoice(): UseClaryVoiceReturn {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [isMuted, setIsMuted] = useState(false);
  const [micUnavailable, setMicUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);

  const isMutedRef = useRef(false);
  const isReadyRef = useRef(false);
  const isDisposingRef = useRef(false);
  const turnOpenSpeakerRef = useRef<'user' | 'clary' | null>(null);

  const inputMeterBufferRef = useRef<Uint8Array<ArrayBuffer>>(
    new Uint8Array(new ArrayBuffer(256)),
  );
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

  const cleanupResources = useCallback(() => {
    isDisposingRef.current = true;
    isReadyRef.current = false;
    turnOpenSpeakerRef.current = null;

    clearScheduledPlayback();

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    inputAnalyserRef.current = null;
    outputAnalyserRef.current = null;

    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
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
  }, [clearScheduledPlayback]);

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

  const scheduleAudioChunk = useCallback((base64Pcm: string) => {
    const outputCtx = outputCtxRef.current;
    const outputAnalyser = outputAnalyserRef.current;
    if (!outputCtx || !outputAnalyser) return;

    if (outputCtx.state === 'suspended') {
      outputCtx.resume().catch(() => {});
    }

    const float32 = base64Pcm16ToFloat32(base64Pcm);
    if (float32.length === 0) return;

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
      if (activeSourcesRef.current.size === 0 && isReadyRef.current && !isDisposingRef.current) {
        setStatus('listening');
      }
    };

    source.start(startTime);
  }, []);

  const startConversation = useCallback(
    async (language: LanguageCode, initialPrompt?: string) => {
      cleanupResources();
      isDisposingRef.current = false;
      setError(null);
      setMicUnavailable(false);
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

      // Initialize 24kHz playback context inside user interaction gesture
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      const outputAnalyser = outputCtx.createAnalyser();
      outputAnalyser.fftSize = 256;
      outputAnalyser.connect(outputCtx.destination);
      outputCtxRef.current = outputCtx;
      outputAnalyserRef.current = outputAnalyser;
      if (outputCtx.state === 'suspended') {
        await outputCtx.resume().catch(() => {});
      }

      // Attempt microphone capture (gracefully fallback to text-to-voice if mic denied)
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        mediaStreamRef.current = stream;

        const inputCtx = new AudioContext({ sampleRate: 16000 });
        inputCtxRef.current = inputCtx;
        if (inputCtx.state === 'suspended') {
          await inputCtx.resume().catch(() => {});
        }

        const source = inputCtx.createMediaStreamSource(stream);
        const inputAnalyser = inputCtx.createAnalyser();
        inputAnalyser.fftSize = 256;
        inputAnalyserRef.current = inputAnalyser;

        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        // Zero-gain sink avoids microphone loopback while keeping ScriptProcessor alive
        const silentGain = inputCtx.createGain();
        silentGain.gain.value = 0;

        source.connect(inputAnalyser);
        inputAnalyser.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inputCtx.destination);

        processor.onaudioprocess = (event) => {
          if (isMutedRef.current || !isReadyRef.current || isDisposingRef.current) {
            return;
          }
          const ws = wsRef.current;
          if (!ws || ws.readyState !== WebSocket.OPEN) return;

          const rawChannel = event.inputBuffer.getChannelData(0);
          const resampled = downsampleTo16k(rawChannel, inputCtx.sampleRate);
          const base64Audio = float32ToBase64Pcm16(resampled);
          ws.send(JSON.stringify({ type: 'audio', data: base64Audio }));
        };
      } catch {
        setMicUnavailable(true);
      }

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProtocol}//${window.location.host}/api/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'start',
            language,
            initialPrompt,
          }),
        );
      };

      ws.onmessage = (event) => {
        if (isDisposingRef.current) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }

        switch (msg.type) {
          case 'ready':
            isReadyRef.current = true;
            setStatus('listening');
            break;
          case 'audio':
            if (typeof msg.data === 'string') {
              scheduleAudioChunk(msg.data);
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
            if (!isDisposingRef.current) {
              cleanupResources();
            }
            break;
        }
      };

      ws.onerror = () => {
        if (!isDisposingRef.current) {
          setError('Connection to Clary was interrupted. Please try starting again.');
          cleanupResources();
        }
      };

      ws.onclose = () => {
        if (!isDisposingRef.current) {
          cleanupResources();
        }
      };
    },
    [appendTranscriptChunk, cleanupResources, clearScheduledPlayback, scheduleAudioChunk],
  );

  const stopConversation = useCallback(() => {
    cleanupResources();
  }, [cleanupResources]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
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
    const input = isMutedRef.current
      ? 0
      : computeRms(inputAnalyserRef.current, inputMeterBufferRef.current);
    const output = computeRms(outputAnalyserRef.current, outputMeterBufferRef.current);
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
    micUnavailable,
    error,
    transcript,
    startConversation,
    stopConversation,
    toggleMute,
    sendTextMessage,
    updateSessionLanguage,
    clearError,
    getAudioLevels,
  };
}
