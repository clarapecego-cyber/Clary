import { useEffect, useRef } from 'react';
import type { AudioLevels, VoiceStatus } from '../hooks/useClaryVoice';

interface VoiceOrbProps {
  status: VoiceStatus;
  isMuted: boolean;
  getAudioLevels: () => AudioLevels;
  onToggle: () => void;
  ariaLabel: string;
}

export function VoiceOrb({
  status,
  isMuted,
  getAudioLevels,
  onToggle,
  ariaLabel,
}: VoiceOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statusRef = useRef<VoiceStatus>(status);
  const mutedRef = useRef<boolean>(isMuted);

  statusRef.current = status;
  mutedRef.current = isMuted;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let animationId = 0;
    let phase = 0;
    let smoothLevel = 0;

    const size = 248;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const cx = size / 2;
    const cy = size / 2;

    const render = () => {
      const currentStatus = statusRef.current;
      const levels = getAudioLevels();
      const targetLevel =
        currentStatus === 'speaking'
          ? Math.max(0.18, levels.output)
          : currentStatus === 'listening' && !mutedRef.current
            ? Math.max(0.06, levels.input)
            : currentStatus === 'connecting'
              ? 0.1
              : 0;

      smoothLevel += (targetLevel - smoothLevel) * 0.14;
      if (!prefersReducedMotion) {
        phase += currentStatus === 'speaking' ? 0.036 : currentStatus === 'idle' ? 0.008 : 0.02;
      }

      ctx.clearRect(0, 0, size, size);

      // Subtle archival paper medallion background
      ctx.beginPath();
      ctx.arc(cx, cy, 72, 0, Math.PI * 2);
      ctx.fillStyle = currentStatus === 'idle' ? '#FCF9F4' : '#F4EDE1';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle =
        currentStatus === 'speaking'
          ? 'rgba(122, 92, 62, 0.42)'
          : 'rgba(30, 27, 24, 0.14)';
      ctx.stroke();

      // Three delicate harmonic acoustic rings
      const rings = [
        { baseRadius: 84, weight: 1.15, freq: 3, amp: 10, opacity: 0.45 },
        { baseRadius: 98, weight: 0.85, freq: 4, amp: 14, opacity: 0.28 },
        { baseRadius: 112, weight: 0.65, freq: 2, amp: 16, opacity: 0.16 },
      ];

      for (let rIdx = 0; rIdx < rings.length; rIdx++) {
        const ring = rings[rIdx];
        ctx.beginPath();
        const segments = 120;
        const dynamicAmp = prefersReducedMotion ? 0 : ring.amp * smoothLevel;
        const expansion = smoothLevel * (6 + rIdx * 4);

        for (let i = 0; i <= segments; i++) {
          const theta = (i / segments) * Math.PI * 2;
          const wave =
            Math.sin(theta * ring.freq + phase * (rIdx % 2 === 0 ? 1 : -1.2)) * dynamicAmp +
            Math.cos(theta * (ring.freq + 1) - phase * 0.7) * (dynamicAmp * 0.45);
          const radius = ring.baseRadius + expansion + wave;
          const x = cx + Math.cos(theta) * radius;
          const y = cy + Math.sin(theta) * radius;
          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.closePath();
        ctx.lineWidth = ring.weight;
        if (currentStatus === 'speaking') {
          ctx.strokeStyle = `rgba(122, 92, 62, ${Math.min(0.85, ring.opacity + smoothLevel * 0.4)})`;
        } else if (currentStatus === 'listening' && !mutedRef.current) {
          ctx.strokeStyle = `rgba(30, 27, 24, ${Math.min(0.7, ring.opacity + smoothLevel * 0.35)})`;
        } else {
          ctx.strokeStyle = `rgba(30, 27, 24, ${ring.opacity * 0.65})`;
        }
        ctx.stroke();
      }

      animationId = window.requestAnimationFrame(render);
    };

    animationId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(animationId);
  }, [getAudioLevels]);

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={ariaLabel}
      className="group relative mx-auto flex h-[248px] w-[248px] cursor-pointer items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#7A5C3E]"
    >
      <canvas
        ref={canvasRef}
        className="h-[248px] w-[248px] transition-transform duration-200 ease-out group-hover:scale-[1.015]"
        aria-hidden="true"
      />
      <span
        className={`pointer-events-none absolute font-serif text-5xl font-normal tracking-tight transition-colors duration-200 ${
          status === 'speaking'
            ? 'text-[#7A5C3E]'
            : status === 'idle'
              ? 'text-[#1E1B18] group-hover:text-[#7A5C3E]'
              : 'text-[#1E1B18]'
        }`}
      >
        C
      </span>
    </button>
  );
}
