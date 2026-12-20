import { Sparkles, Ticket, Undo2 } from 'lucide-react';
import { HoldActionButton } from './HoldActionButton';

interface CheatMealStripProps {
  stamps: number;
  cycle: number;
  unlocked: boolean;
  activeToday: boolean;
  daysLeft: number;
  soundEnabled: boolean;
  onActivate: () => void;
  onCancel: () => void;
}

export function CheatMealStrip({
  stamps,
  cycle,
  unlocked,
  activeToday,
  daysLeft,
  soundEnabled,
  onActivate,
  onCancel,
}: CheatMealStripProps) {
  if (activeToday) {
    return (
      <section className="brass-ticket ticket-stub flex items-center justify-between rounded-[20px] px-4 py-3">
        <div className="flex items-center gap-2.5 pl-1">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#D97706]">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <div className="text-xs font-semibold text-[#92400E]">本周 Refeed · 享受这一顿</div>
            <div className="text-[11px] text-[#B45309]">不标红不内疚 · 多喝水明天归位</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="hw-btn flex h-8 items-center gap-1 rounded-full px-3 text-[11px] font-medium text-[#92400E]"
        >
          <Undo2 className="h-3 w-3" />
          <span>撤回</span>
        </button>
      </section>
    );
  }

  return (
    <section
      className={`ticket-stub flex items-center justify-between rounded-[20px] px-4 py-3 ${
        unlocked ? 'brass-ticket' : 'lux-card'
      }`}
    >
      <div className="flex items-center gap-2.5 pl-1">
        <span
          className={`flex h-8 w-8 items-center justify-center rounded-xl ${
            unlocked ? 'bg-[#FEF3C7] text-[#D97706]' : 'bg-[#F3F4F7] text-[#6B7280]'
          }`}
        >
          <Ticket className="h-4 w-4" />
        </span>
        <div>
          <div className="flex items-center gap-2">
            <span className={`text-xs font-semibold ${unlocked ? 'text-[#92400E]' : 'text-[#111318]'}`}>
              {unlocked ? '本周放纵券已解锁' : `7日放纵券 ${stamps}/${cycle}`}
            </span>
            {!unlocked && <span className="mono text-[10px] text-[#6B7280]">剩 {daysLeft} 天</span>}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5">
            {Array.from({ length: cycle }).map((_, i) => {
              const lit = i < stamps;
              return (
                <span
                  key={i}
                  className="led-dot"
                  style={
                    lit
                      ? {
                          backgroundColor: '#F59E0B',
                          borderColor: '#D97706',
                          boxShadow: '0 0 6px rgba(245,158,11,0.55)',
                        }
                      : undefined
                  }
                />
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3 border-l border-dashed border-black/10 pl-3">
        <HoldActionButton
          onComplete={onActivate}
          soundEnabled={soundEnabled}
          fillColor="rgba(245,158,11,0.28)"
          className={`hw-btn shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-semibold ${
            unlocked ? '!border-[#F59E0B]/50 text-[#B45309]' : 'text-[#374151]'
          }`}
        >
          <span>{unlocked ? '长按撕券' : '长按提前用'}</span>
        </HoldActionButton>
      </div>
    </section>
  );
}
