import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Coffee, Droplets, Leaf, RotateCcw, X } from 'lucide-react';
import { DRINK_META } from '../data/presets';
import type { DrinkType, WaterEntry } from '../types';
import { playSuccess, playTick, playWaterDrop, triggerHaptic } from '../utils/sound';
import { RollingNumber } from './RollingNumber';
import { TactileRuler } from './TactileRuler';

interface WaterWaveCardProps {
  waterMl: number;
  targetMl: number;
  logs: WaterEntry[];
  soundEnabled: boolean;
  onAdd: (ml: number, drinkType: DrinkType) => void;
  onUndo: () => void;
  onShowLogs: () => void;
}

interface FluidBubble {
  x: number;
  y: number;
  r: number;
  vy: number;
  wobblePhase: number;
  wobbleAmp: number;
  alpha: number;
}

export function WaterWaveCard({
  waterMl,
  targetMl,
  logs,
  soundEnabled,
  onAdd,
  onUndo, onShowLogs,
}: WaterWaveCardProps) {
  const hasLogs = logs.length>0;
  const [expanded,expand] = useState(false);
  const wake = useRef<() => void>(() => {});

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetRatioRef = useRef(0);
  const splashRef = useRef<(normX: number, strength: number, spawnBubbles: number) => void>(() => {});
  const [floatPop, setFloatPop] = useState<{ id: number; text: string; left: string } | null>(null);
  const badgeTimerRef = useRef<number | null>(null);
  const [drinkSheet, setDrinkSheet] = useState<'tea' | 'coffee' | null>(null);
  const [drinkMl, setDrinkMl] = useState(500);

  const pct = Math.min(100, Math.floor((waterMl / Math.max(1, targetMl)) * 100));
  useEffect(() => {
    targetRatioRef.current = waterMl <= 0 ? 0 : Math.min(0.82, Math.max(0.14, (waterMl / Math.max(1, targetMl)) * 0.76));
    wake.current();
  }, [waterMl, targetMl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const N = 40;
    const yOff = new Float32Array(N);
    const vel = new Float32Array(N);
    const leftD = new Float32Array(N);
    const rightD = new Float32Array(N);

    let level = targetRatioRef.current;
    let levelVel = 0;
    const bubbles: FluidBubble[] = [];

    let width = 0;
    let height = 0;
    let dpr = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 3);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    splashRef.current = (normX: number, strength: number, spawnCount: number) => {
      if (motion.matches) return;
      const idx = Math.max(1, Math.min(N - 2, Math.round(normX * (N - 1))));
      vel[idx] += strength;
      vel[idx - 1] += strength * 0.55;
      vel[idx + 1] += strength * 0.55;
      levelVel += 0.012;

      const surfaceY = height * (1 - level);
      for (let i = 0; i < spawnCount; i++) {
        bubbles.push({
          x: Math.max(14, Math.min(width - 14, normX * width + (Math.random() - 0.5) * 90)),
          y: Math.max(surfaceY + 12, height - 6 - Math.random() * 18),
          r: 2 + Math.random() * 2.8,
          vy: 0.45 + Math.random() * 0.75,
          wobblePhase: Math.random() * Math.PI * 2,
          wobbleAmp: 0.35 + Math.random() * 0.55,
          alpha: 0.45 + Math.random() * 0.35,
        });
      }
    };

    let rafId = 0;
    let lastTime = performance.now();

    const render = (now: number) => {
      if (motion.matches || !visible || (!targetRatioRef.current && level < 0.001 && levelVel <= 0)) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        rafId = 0;
        return;
      }
      const dt = Math.min(0.033, (now - lastTime) / 1000);
      lastTime = now;
      const t = now * 0.001;

      const target = targetRatioRef.current;
      const levelForce = (target - level) * 18;
      levelVel = (levelVel + levelForce * dt) * Math.pow(0.08, dt);
      level = Math.max(0, Math.min(0.9, level + levelVel * dt * 2.2));

      const tension = 0.022;
      const damping = 0.036;
      const spread = 0.22;

      for (let i = 0; i < N; i++) {
        const accel = -tension * yOff[i] - damping * vel[i];
        vel[i] += accel;
        yOff[i] += vel[i];
      }
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < N; i++) {
          if (i > 0) {
            leftD[i] = spread * (yOff[i] - yOff[i - 1]);
            vel[i - 1] += leftD[i];
          }
          if (i < N - 1) {
            rightD[i] = spread * (yOff[i] - yOff[i + 1]);
            vel[i + 1] += rightD[i];
          }
        }
        for (let i = 0; i < N; i++) {
          if (i > 0) yOff[i - 1] += leftD[i];
          if (i < N - 1) yOff[i + 1] += rightD[i];
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      if (level > 0.004) {
        const baseY = height * (1 - level);
        const stepX = width / (N - 1);

        const waveY = (i: number, phaseShift: number, ampScale: number) => {
          const xNorm = i / (N - 1);
          const swell =
            Math.sin(xNorm * Math.PI * 2.4 + t * 1.6 + phaseShift) * 3.2 * ampScale +
            Math.sin(xNorm * Math.PI * 4.2 - t * 1.15 + phaseShift * 1.4) * 1.4 * ampScale;
          return baseY + swell + yOff[i] * ampScale;
        };

        // Crystal-clear daylight sky-blue back wave
        ctx.beginPath();
        ctx.moveTo(0, height);
        for (let i = 0; i < N; i++) {
          const x = i * stepX;
          const y = waveY(i, 1.9, 0.72) - 2.5;
          if (i === 0) ctx.lineTo(x, y);
          else {
            const px = (i - 1) * stepX;
            const py = waveY(i - 1, 1.9, 0.72) - 2.5;
            ctx.quadraticCurveTo(px, py, (px + x) * 0.5, (py + y) * 0.5);
          }
        }
        ctx.lineTo(width, waveY(N - 1, 1.9, 0.72) - 2.5);
        ctx.lineTo(width, height);
        ctx.closePath();
        const backGrad = ctx.createLinearGradient(0, baseY - 12, 0, height);
        backGrad.addColorStop(0, 'rgba(14, 165, 233, 0.14)');
        backGrad.addColorStop(1, 'rgba(56, 189, 248, 0.05)');
        ctx.fillStyle = backGrad;
        ctx.fill();

        // Front daylight sky-blue liquid body
        ctx.beginPath();
        ctx.moveTo(0, height);
        for (let i = 0; i < N; i++) {
          const x = i * stepX;
          const y = waveY(i, 0, 1);
          if (i === 0) ctx.lineTo(x, y);
          else {
            const px = (i - 1) * stepX;
            const py = waveY(i - 1, 0, 1);
            ctx.quadraticCurveTo(px, py, (px + x) * 0.5, (py + y) * 0.5);
          }
        }
        ctx.lineTo(width, waveY(N - 1, 0, 1));
        ctx.lineTo(width, height);
        ctx.closePath();
        const frontGrad = ctx.createLinearGradient(0, baseY - 8, 0, height);
        frontGrad.addColorStop(0, 'rgba(14, 165, 233, 0.22)');
        frontGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.14)');
        frontGrad.addColorStop(1, 'rgba(186, 230, 253, 0.22)');
        ctx.fillStyle = frontGrad;
        ctx.fill();

        // Crisp curved meniscus highlight
        ctx.beginPath();
        for (let i = 0; i < N; i++) {
          const x = i * stepX;
          const y = waveY(i, 0, 1);
          if (i === 0) ctx.moveTo(x, y);
          else {
            const px = (i - 1) * stepX;
            const py = waveY(i - 1, 0, 1);
            ctx.quadraticCurveTo(px, py, (px + x) * 0.5, (py + y) * 0.5);
          }
        }
        ctx.lineTo(width, waveY(N - 1, 0, 1));
        ctx.strokeStyle = 'rgba(14, 165, 233, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Crisp white-rim bubbles
        for (let i = bubbles.length - 1; i >= 0; i--) {
          const b = bubbles[i];
          b.y -= b.vy;
          b.x += Math.sin(t * 4.5 + b.wobblePhase) * b.wobbleAmp;
          const col = Math.max(0, Math.min(N - 1, Math.round((b.x / width) * (N - 1))));
          const surf = waveY(col, 0, 1);
          if (b.y <= surf + 3) {
            vel[col] -= 0.45;
            bubbles.splice(i, 1);
            continue;
          }
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 255, 255, ${b.alpha * 0.7})`;
          ctx.fill();
          ctx.strokeStyle = `rgba(14, 165, 233, ${b.alpha * 0.5})`;
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    let visible = true;
    const resume = () => {
      if (!rafId && visible && !motion.matches) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(render);
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      resume();
    });
    observer.observe(canvas);
    motion.addEventListener('change', resume);
    wake.current = resume;
    resume();
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', resume);
      if (badgeTimerRef.current) window.clearTimeout(badgeTimerRef.current);
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const triggerDrink = (ml: number, type: DrinkType, normX: number) => {
    const meta = DRINK_META[type];
    const effective = Math.round(ml * meta.factor);
    const nextMl = waterMl + effective;
    onAdd(ml, type);
    if (expanded) onShowLogs();
    const strength = ml >= 500 ? -11.5 : -7.5;
    splashRef.current(normX, strength, ml >= 500 ? 7 : 5);

    if (badgeTimerRef.current) window.clearTimeout(badgeTimerRef.current);
    setFloatPop({
      id: Date.now(),
      text: `+${effective}ml`,
      left: `${Math.round(normX * 100)}%`,
    });
    badgeTimerRef.current = window.setTimeout(() => {
      setFloatPop(null);
    }, 1500);

    if (waterMl < targetMl && nextMl >= targetMl) {
      playSuccess(soundEnabled);
      triggerHaptic([12, 30, 15]);
    } else {
      playWaterDrop(soundEnabled);
      triggerHaptic(8);
    }
  };

  return (
    <>
      <section className="lux-card relative overflow-hidden rounded-[24px] p-4">
        <canvas
          ref={canvasRef}
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full"
        />

        {floatPop && (
          <span
            key={floatPop.id}
            aria-hidden
            className="animate-float-up mono pointer-events-none absolute bottom-12 z-20 -translate-x-1/2 rounded-full bg-[#0EA5E9] px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm"
            style={{ left: floatPop.left }}
          >
            {floatPop.text}
          </span>
        )}

        <div className="relative z-10">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F2FE] text-[#0284C7] ${
                  pct >= 100 ? 'animate-pop' : ''
                }`}
              >
                <Droplets key={waterMl} className="fit-drop h-4 w-4" />
              </span>
              <button type="button" className="tactile text-left" disabled={!hasLogs}
                aria-expanded={hasLogs && expanded} onClick={()=>{playTick(soundEnabled);if(!expanded) onShowLogs();expand(!expanded)}}>
                <span className="flex items-baseline gap-1.5">
                  <RollingNumber
                    value={waterMl}
                    className="mono text-2xl font-bold tracking-tight text-[#111318]"
                  />
                  <span className="mono text-xs text-[#6B7280]">/ {targetMl} ml</span>
                </span>
                <span className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-slate-600">
                  {hasLogs ? <>
                    <span key={logs[0].id} className="fit-arrive mono">上次 {logs[0].time} · {pct>=100 ? "已达标" : "还差 "+(targetMl-waterMl)+" ml"}</span>
                    <ChevronDown size={13} className={expanded?'rotate-180 transition-transform':'transition-transform'}/>
                  </> : '点下方记录第一杯'}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <span
                className={`mono inline-flex items-center gap-0.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold backdrop-blur-sm ${
                  pct >= 100
                    ? 'bg-[#ECFDF5]/95 text-[#059669] ring-1 ring-[#10B981]/30'
                    : 'bg-[#F0F9FF] text-[#0369A1]'
                }`}
              >
                {pct >= 100 ? (
                  <>
                    <Check className="h-3 w-3 stroke-[2.5]" />
                    <span>达标</span>
                  </>
                ) : (
                  `${pct}%`
                )}
              </span>
              {hasLogs && (
                <button
                  type="button"
                  onClick={() => {
                    setFloatPop(null);
                    if (logs.length===1) expand(false);
                    onUndo();
                    splashRef.current(0.85, 5.5, 0);
                  }}
                  aria-label="撤回上一杯"
                  className="hw-btn flex h-9 w-9 items-center justify-center rounded-full text-[#6B7280] hover:text-[#111318]"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {hasLogs && expanded && <div className="fit-arrive mt-2 rounded-2xl bg-white/85 p-2.5 text-xs">
            <div className="mb-2 flex justify-between font-medium text-sky-900">
              <span>饮水记录 · {logs.length} 次</span>
              <span>最近优先</span>
            </div>
            <ol className="max-h-32 divide-y divide-sky-900/5 overflow-y-auto overscroll-contain">
              {logs.map(log=><li key={log.id} className="fit-arrive mono flex items-center gap-3 py-2">
                <span className="text-slate-500">{log.time}</span>
                {DRINK_META[log.drinkType]?.label || '饮水'}
                <span className="ml-auto font-semibold">{log.ml ?? log.effectiveMl} ml</span>
              </li>)}
            </ol>
          </div>}
          <div className="mt-3.5 grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => triggerDrink(250, 'water', 0.14)}
              className="tactile mono flex h-11 flex-col items-center justify-center rounded-xl bg-[#E0F2FE] text-sm font-bold text-[#0369A1]"
            >
              <span>+250</span>
              <span className="text-[10px] font-medium text-[#0369A1]">ml</span>
            </button>
            <button
              type="button"
              onClick={() => triggerDrink(500, 'water', 0.38)}
              className="hw-btn mono flex h-11 flex-col items-center justify-center rounded-xl bg-white/90 text-sm font-bold text-[#111318] backdrop-blur-sm"
            >
              <span>+500</span>
              <span className="text-[10px] font-normal text-[#6B7280]">ml</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playTick(soundEnabled);
                setDrinkMl(500);
                setDrinkSheet('tea');
              }}
              className="hw-btn flex h-11 flex-col items-center justify-center rounded-xl bg-white/90 text-xs font-semibold text-[#059669] backdrop-blur-sm"
            >
              <span className="flex items-center gap-1">
                <Leaf className="h-3 w-3" />
                <span>茶</span>
              </span>
              <span className="mono text-[10px] text-[#6B7280]">选容量</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playTick(soundEnabled);
                setDrinkMl(350);
                setDrinkSheet('coffee');
              }}
              className="hw-btn flex h-11 flex-col items-center justify-center rounded-xl bg-white/90 text-xs font-semibold text-[#92400E] backdrop-blur-sm"
            >
              <span className="flex items-center gap-1">
                <Coffee className="h-3 w-3" />
                <span>美式</span>
              </span>
              <span className="mono text-[10px] text-[#6B7280]">选容量</span>
            </button>
          </div>
        </div>
      </section>

      {drinkSheet && (
        <div
          className="animate-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/30 backdrop-blur-[3px]"
          onClick={() => setDrinkSheet(null)}
        >
          <div
            className="animate-sheet-up pb-safe w-full max-w-[430px] rounded-t-[28px] border-t border-black/[0.06] bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-black/10" />
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#111318]">
                  {drinkSheet === 'tea' ? '无糖茶饮' : '冰美式 / 黑咖啡'}
                </h3>
                <div className="mono text-[11px] text-[#6B7280]">
                  按实际饮用量记录
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrinkSheet(null)}
                className="hw-btn flex h-8 w-8 items-center justify-center rounded-full text-[#6B7280]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-4 grid grid-cols-4 gap-2">
              {(drinkSheet === 'tea'
                ? [
                    { ml: 250, label: '一杯' },
                    { ml: 350, label: '小瓶' },
                    { ml: 500, label: '标准瓶' },
                    { ml: 900, label: '大瓶' },
                  ]
                : [
                    { ml: 250, label: '小杯' },
                    { ml: 350, label: '中杯' },
                    { ml: 480, label: '大杯' },
                    { ml: 600, label: '超大杯' },
                  ]
              ).map((opt) => {
                const active = drinkMl === opt.ml;
                return (
                  <button
                    key={opt.ml}
                    type="button"
                    onClick={() => {
                      playTick(soundEnabled);
                      setDrinkMl(opt.ml);
                    }}
                    className={`rounded-xl py-2 text-center transition-colors ${
                      active
                        ? 'bg-[#0EA5E9] text-white'
                        : 'bg-[#F3F4F7] text-[#4B5563]'
                    }`}
                  >
                    <div className="text-[11px] font-semibold">{opt.label}</div>
                    <div className="mono text-[10px] opacity-85">{opt.ml}ml</div>
                  </button>
                );
              })}
            </div>

            <TactileRuler
              value={drinkMl}
              min={50}
              max={1000}
              step={25}
              unit="ml"
              majorEvery={4}
              soundEnabled={soundEnabled}
              onChange={setDrinkMl}
            />

            <div className="mt-4 flex items-center justify-between rounded-2xl bg-[#F5F6F9] px-4 py-3">
              <div>
                <div className="mono text-[11px] text-[#6B7280]">
                  {drinkMl} ml × {Math.round(DRINK_META[drinkSheet].factor * 100)}%
                </div>
                <div className="mono text-lg font-bold text-[#0284C7]">
                  +{Math.round(drinkMl * DRINK_META[drinkSheet].factor)} ml
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const type = drinkSheet;
                  const ml = drinkMl;
                  setDrinkSheet(null);
                  triggerDrink(ml, type, type === 'tea' ? 0.64 : 0.88);
                }}
                className="tactile flex items-center gap-1 rounded-full bg-[#0EA5E9] px-5 py-2.5 text-sm font-semibold text-white shadow-sm"
              >
                <Check className="h-4 w-4" />
                <span>记入补水</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
