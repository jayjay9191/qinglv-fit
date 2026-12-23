import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { playSuccess, triggerHaptic } from '../utils/sound';

interface HoldActionButtonProps {
  onComplete: () => void;
  durationMs?: number;
  soundEnabled?: boolean;
  disabled?: boolean;
  className?: string;
  fillColor?: string;
  children: ReactNode;
}

export function HoldActionButton({
  onComplete,
  durationMs = 520,
  soundEnabled = true,
  disabled = false,
  className = '',
  fillColor = 'rgba(52, 211, 153, 0.35)',
  children,
}: HoldActionButtonProps) {
  const [progress, setProgress] = useState(0);
  const [popped, setPopped] = useState(false);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number | null>(null);
  const doneRef = useRef(false);
  const resetRef = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    startRef.current = null;
    if (!doneRef.current) setProgress(0);
  }, []);

  useEffect(()=>{
    window.addEventListener('blur',stop);
    document.addEventListener('visibilitychange',stop);
    return ()=>{
      window.removeEventListener('blur',stop);
      document.removeEventListener('visibilitychange',stop);
    };
  },[stop]);

  const start = useCallback(() => {
    if (disabled || startRef.current !== null || resetRef.current !== null) return;
    doneRef.current = false;
    startRef.current = performance.now();

    const tick = (now: number) => {
      if (startRef.current===null) return;
      const pct = Math.min(1, (now - startRef.current) / durationMs);
      setProgress(pct);
      if (pct >= 1) {
        doneRef.current = true;
        setPopped(true);
        playSuccess(soundEnabled);
        triggerHaptic([12, 30, 18]);
        onComplete();
        resetRef.current = window.setTimeout(() => {
          resetRef.current = null;
          setPopped(false);
          setProgress(0);
        }, 580);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [disabled, durationMs, onComplete, soundEnabled]);

  useEffect(() => () => {
    stop();
    if (resetRef.current !== null) window.clearTimeout(resetRef.current);
  }, [stop]);

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={e => { if (e.isPrimary && e.button === 0) start(); }}
      onPointerMove={e=>{
        if(!e.isPrimary || startRef.current===null)return;
        // Phones implicitly capture a touch even after the finger slides outside.
        const box=e.currentTarget.getBoundingClientRect();
        if(e.clientX<box.left || e.clientX>box.right || e.clientY<box.top || e.clientY>box.bottom)stop();
      }}
      onLostPointerCapture={stop}
      onKeyDown={e => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          if (!e.repeat) start();
        }
      }}
      onKeyUp={e => { if (e.key === ' ' || e.key === 'Enter') stop(); }}
      onBlur={stop}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative overflow-hidden select-none touch-pan-y transition-transform duration-200 ${
        progress > 0 ? 'motion-safe:scale-[0.96]' : ''
      } ${popped ? 'animate-pop' : ''} ${className}`}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0"
        style={{
          width: `${progress * 100}%`,
          background: fillColor,
        }}
      />
      {progress > 0 && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-[2px] bg-white/80 shadow-[0_0_10px_#fff]"
          style={{ left: `${progress * 100}%` }}
        />
      )}
      <span className={'relative z-10 flex items-center justify-center gap-1.5 ' + (popped ? 'invisible' : '')}>{children}</span>
      {popped && <span className="absolute inset-0 z-10 flex items-center justify-center">
        <svg width="24" height="24" viewBox="0 0 24 24" aria-label="完成">
          <path d="M4 12.5 9.5 18 20 6" fill="none" stroke="currentColor" strokeWidth="2.6"
            strokeLinecap="round" strokeLinejoin="round" className="fit-trace" pathLength="1" />
        </svg>
      </span>}
    </button>
  );
}
