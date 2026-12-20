import { useEffect, useState } from 'react';
import { Moon, Sun, X } from 'lucide-react';
import { playTick } from '../utils/sound';

interface FastingPillProps {
  enabled: boolean;
  eatStartHour: number;
  eatEndHour: number;
  soundEnabled: boolean;
  onUpdate: (patch: { fastingEnabled?: boolean; eatStartHour?: number; eatEndHour?: number }) => void;
}

function getFastingState(eatStartHour: number, eatEndHour: number, now: Date) {
  const curMin = now.getHours() * 60 + now.getMinutes();
  const startMin = eatStartHour * 60;
  const endMin = eatEndHour * 60;

  const isEating = curMin >= startMin && curMin < endMin;
  if (isEating) {
    const leftMin = endMin - curMin;
    const totalMin = Math.max(60, endMin - startMin);
    const pct = Math.min(1, (curMin - startMin) / totalMin);
    const h = Math.floor(leftMin / 60);
    const m = leftMin % 60;
    return { isEating: true, label: `剩 ${h}h${m > 0 ? `${m}m` : ''}`, pct };
  }
  const fastTotal = 24 * 60 - Math.max(60, endMin - startMin);
  const elapsed = curMin >= endMin ? curMin - endMin : 24 * 60 - endMin + curMin;
  const pct = Math.min(1, elapsed / Math.max(60, fastTotal));
  const h = Math.floor(elapsed / 60);
  const m = elapsed % 60;
  return { isEating: false, label: `停口 ${h}h${m > 0 ? `${m}m` : ''}`, pct };
}

export function FastingPill({
  enabled,
  eatStartHour,
  eatEndHour,
  soundEnabled,
  onUpdate,
}: FastingPillProps) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const info = getFastingState(eatStartHour, eatEndHour, now);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          playTick(soundEnabled);
          setOpen(true);
        }}
        className="hw-btn relative overflow-hidden flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold text-[#111318]"
      >
        {enabled && (
          <span
            aria-hidden
            className={`absolute bottom-0 left-0 h-[2px] transition-all duration-500 ${
              info.isEating ? 'bg-[#F59E0B]' : 'bg-[#0EA5E9]'
            }`}
            style={{ width: `${Math.round(info.pct * 100)}%` }}
          />
        )}
        <span
          className={`led-dot ${enabled ? 'animate-led-pulse' : ''}`}
          style={
            enabled
              ? info.isEating
                ? { backgroundColor: '#F59E0B', borderColor: '#F59E0B' }
                : { backgroundColor: '#0EA5E9', borderColor: '#0EA5E9' }
              : undefined
          }
        />
        {enabled &&
          (info.isEating ? (
            <Sun className="h-3 w-3 text-[#D97706]" />
          ) : (
            <Moon className="h-3 w-3 text-[#0284C7]" />
          ))}
        <span className="mono">{enabled ? info.label : '16:8 关'}</span>
      </button>

      {open && (
        <div
          className="animate-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/30 backdrop-blur-[3px]"
          onClick={() => setOpen(false)}
        >
          <div
            className="animate-sheet-up pb-safe w-full max-w-[430px] rounded-t-[28px] border-t border-black/[0.06] bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-black/10" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#111318]">16+8 进食窗口</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="hw-btn flex h-8 w-8 items-center justify-center rounded-full text-[#6B7280]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex items-center justify-between rounded-2xl bg-[#F5F6F9] px-4 py-3">
              <span className="text-sm font-medium text-[#111318]">启用轻断食提示</span>
              <button
                type="button"
                onClick={() => {
                  playTick(soundEnabled);
                  onUpdate({ fastingEnabled: !enabled });
                }}
                className={`relative h-7 w-12 rounded-full transition-colors ${
                  enabled ? 'bg-[#10B981]' : 'bg-[#D1D5DB]'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${
                    enabled ? 'translate-x-5' : ''
                  }`}
                />
              </button>
            </div>

            {enabled && (
              <div className="mt-3.5 space-y-2.5">
                <div className="text-xs font-medium text-[#6B7280]">进食窗口预设</div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { s: 10, e: 18, label: '10:00–18:00' },
                    { s: 11, e: 19, label: '11:00–19:00' },
                    { s: 12, e: 20, label: '12:00–20:00' },
                  ].map((opt) => {
                    const active = eatStartHour === opt.s && eatEndHour === opt.e;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => {
                          playTick(soundEnabled);
                          onUpdate({ eatStartHour: opt.s, eatEndHour: opt.e });
                        }}
                        className={`mono rounded-xl py-2.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[#111318] text-white'
                            : 'bg-[#F3F4F7] text-[#4B5563]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
