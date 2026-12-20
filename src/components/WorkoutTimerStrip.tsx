import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { playSuccess, playTick, triggerHaptic } from '../utils/sound';

interface WorkoutTimerStripProps {
  soundEnabled: boolean;
}

type TimerMode = 'rest' | 'hiit';

export function WorkoutTimerStrip({ soundEnabled }: WorkoutTimerStripProps) {
  const [mode, setMode] = useState<TimerMode>('rest');
  const [presetSec, setPresetSec] = useState(60);
  const [leftSec, setLeftSec] = useState(60);
  const [running, setRunning] = useState(false);
  const [hiitPhase, setHiitPhase] = useState<'work' | 'rest'>('work');
  const [hiitRound, setHiitRound] = useState(1);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setLeftSec((prev) => {
        if (prev <= 1) {
          playSuccess(soundEnabled);
          triggerHaptic([18, 40, 18]);
          if (mode === 'hiit') {
            setHiitPhase((ph) => {
              const next = ph === 'work' ? 'rest' : 'work';
              if (next === 'work') setHiitRound((r) => r + 1);
              return next;
            });
            return hiitPhase === 'work' ? 15 : 30;
          }
          setRunning(false);
          return presetSec;
        }
        if (prev <= 4) playTick(soundEnabled);
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, mode, presetSec, hiitPhase, soundEnabled]);

  const switchMode = (m: TimerMode) => {
    playTick(soundEnabled);
    setRunning(false);
    setMode(m);
    if (m === 'rest') {
      setLeftSec(presetSec);
    } else {
      setHiitPhase('work');
      setHiitRound(1);
      setLeftSec(30);
    }
  };

  const mm = String(Math.floor(leftSec / 60)).padStart(2, '0');
  const ss = String(leftSec % 60).padStart(2, '0');

  return (
    <div className="animate-fade-in mt-2.5 flex items-center justify-between gap-2 rounded-2xl border border-black/[0.06] bg-[#F5F6F9] px-3 py-2">
      <div className="flex items-center gap-2">
        <div className="flex rounded-lg bg-white p-0.5 text-[10px] shadow-2xs">
          <button
            type="button"
            onClick={() => switchMode('rest')}
            className={`rounded-md px-2 py-1 font-semibold ${
              mode === 'rest' ? 'bg-[#111318] text-white' : 'text-[#6B7280]'
            }`}
          >
            组间
          </button>
          <button
            type="button"
            onClick={() => switchMode('hiit')}
            className={`rounded-md px-2 py-1 font-semibold ${
              mode === 'hiit' ? 'bg-[#111318] text-white' : 'text-[#6B7280]'
            }`}
          >
            HIIT
          </button>
        </div>

        <span
          className={`mono text-lg font-bold ${
            mode === 'hiit' && hiitPhase === 'work' ? 'text-[#D97706]' : 'text-[#059669]'
          }`}
        >
          {mm}:{ss}
        </span>

        {mode === 'rest' ? (
          <div className="flex gap-1">
            {[60, 90, 120].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  playTick(soundEnabled);
                  setRunning(false);
                  setPresetSec(s);
                  setLeftSec(s);
                }}
                className={`mono rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                  presetSec === s ? 'bg-[#ECFDF5] text-[#059669]' : 'text-[#6B7280]'
                }`}
              >
                {s}s
              </button>
            ))}
          </div>
        ) : (
          <span className="mono text-[10px] text-[#6B7280]">
            {hiitPhase === 'work' ? '练30s' : '休15s'} · R{hiitRound}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => {
            playTick(soundEnabled);
            setRunning((r) => !r);
          }}
          aria-label={running ? '暂停' : '开始'}
          className="tactile flex h-7 w-7 items-center justify-center rounded-full bg-[#10B981] text-white"
        >
          {running ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
        </button>
        <button
          type="button"
          onClick={() => {
            playTick(soundEnabled);
            setRunning(false);
            setLeftSec(mode === 'rest' ? presetSec : 30);
            setHiitPhase('work');
            setHiitRound(1);
          }}
          aria-label="重置"
          className="hw-btn flex h-7 w-7 items-center justify-center rounded-full text-[#6B7280]"
        >
          <RotateCcw className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
