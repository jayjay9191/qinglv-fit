import { useRef, useState } from 'react';
import { playTick, triggerHaptic } from '../utils/sound';

interface TactileRulerProps {
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  majorEvery?: number;
  soundEnabled?: boolean;
  onChange: (val: number) => void;
}

export function TactileRuler({
  value,
  min,
  max,
  step,
  unit,
  majorEvery = 5,
  soundEnabled = true,
  onChange,
}: TactileRulerProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const dragRef = useRef<{ startX: number; startVal: number; lastTickVal: number } | null>(null);

  const decimals = step < 1 ? (step < 0.1 ? 2 : 1) : 0;
  const displayDecimals = unit==='kg' ? 2 : decimals;
  const pxPerStep = 14;

  const clampSnap = (v: number) => {
    const snapped = Math.round(v / step) * step;
    const clamped = Math.min(max, Math.max(min, snapped));
    return Number(clamped.toFixed(decimals));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startVal: value, lastTickVal: value };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = dragRef.current.startX - e.clientX;
    const deltaSteps = dx / pxPerStep;
    const next = unit === 'g'
      ? Math.min(max, Math.max(min, dragRef.current.startVal + Math.round(deltaSteps) * step))
      : clampSnap(dragRef.current.startVal + deltaSteps * step);
    if (next !== dragRef.current.lastTickVal) {
      dragRef.current.lastTickVal = next;
      playTick(soundEnabled);
      triggerHaptic(5);
      onChange(next);
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const origin = unit === 'g' ? 0 : min;
  const centerIdx = Math.round((value - origin) / step);
  const totalSteps = Math.floor((max - origin) / step);
  const visibleTicks: number[] = [];
  for (let i = centerIdx - 14; i <= centerIdx + 14; i++) {
    if (i >= Math.ceil((min - origin) / step) && i <= totalSteps) visibleTicks.push(i);
  }

  return (
    <div className="w-full select-none">
      <div className="mb-2.5 flex items-baseline justify-center gap-1.5">
        {editing ? (
          <input
            type="number"
            inputMode="decimal"
            step={unit==='kg'?0.01:step}
            autoFocus
            aria-label={"直接输入数值，单位"+unit}
            onFocus={e=>e.currentTarget.select()}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              const num = parseFloat(draft);
              if (Number.isFinite(num)) {
                // Drag in increments, but respect an exact typed weight.
                const typed = Number(num.toFixed(displayDecimals));
                onChange(unit === 'g' || unit === 'kg' ? Math.max(min, Math.min(max, typed)) : clampSnap(num));
              }
              setEditing(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') { e.preventDefault(); setEditing(false); }
            }}
            className="mono w-28 rounded-xl bg-[#F3F4F7] px-2 py-0.5 text-center text-3xl font-semibold text-[#111318] outline-none ring-2 ring-[#10B981]/50"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraft(value.toFixed(displayDecimals));
              setEditing(true);
            }}
            className="mono text-3xl font-semibold tracking-tight text-[#111318] hover:text-[#10B981]"
            title="点击直接输入"
          >
            {decimals > 0 ? value.toFixed(displayDecimals) : value}
          </button>
        )}
        <span className="mono text-xs font-medium text-[#6B7280]">{unit}</span>
      </div>

      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative h-14 w-full cursor-ew-resize overflow-hidden rounded-2xl border border-black/[0.06] bg-[#F3F4F7] touch-none"
      >
        <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-[#F3F4F7] to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-[#F3F4F7] to-transparent" />

        <div className="pointer-events-none absolute top-1.5 left-1/2 z-20 h-9 w-[2.5px] -translate-x-1/2 rounded-full bg-[#10B981]" />

        <div className="relative h-full w-full">
          {visibleTicks.map((idx) => {
            const offsetPx = (idx - (value - origin) / step) * pxPerStep;
            const isMajor = idx % majorEvery === 0;
            const tickVal = Number((origin + idx * step).toFixed(decimals));
            return (
              <div
                key={idx}
                className="pointer-events-none absolute top-2.5 flex flex-col items-center"
                style={{
                  left: `calc(50% + ${offsetPx}px)`,
                  transform: 'translateX(-50%)',
                }}
              >
                <div
                  className={`rounded-full ${
                    isMajor ? 'h-5 w-[2px] bg-[#6B7280]' : 'h-3 w-[1.5px] bg-[#CBD5E1]'
                  }`}
                />
                {isMajor && (
                  <span className="mono mt-1 text-[10px] font-medium text-[#6B7280]">
                    {tickVal}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-1.5 text-center text-[11px] text-[#9CA3AF]">左右滑动刻度 · 点数字可手输</div>
    </div>
  );
}
