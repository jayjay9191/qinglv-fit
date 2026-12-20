import { useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  Dumbbell,
  Flame,
  Footprints,
  Home,
  Plus,
  SlidersHorizontal,
  Timer,
  Trees,
  Trash2,
  X,
} from 'lucide-react';
import { WORKOUT_COMBO_TEMPLATES, WORKOUT_MODES } from '../data/presets';
import type { WorkoutEntry, WorkoutMode } from '../types';
import { calcWorkoutKcal, INTENSITY_META, type IntensityLevel } from '../utils/science';
import { playSuccess, playTick, triggerHaptic } from '../utils/sound';
import { HoldActionButton } from './HoldActionButton';
import { TactileRuler } from './TactileRuler';
import { WorkoutTimerStrip } from './WorkoutTimerStrip';

interface WorkoutCardProps {
  weightKg: number;
  steps: number;
  stepsTarget: number;
  workouts: WorkoutEntry[];
  soundEnabled: boolean;
  onSetSteps: (steps: number) => void;
  onAddWorkout: (
    modes: WorkoutMode[],
    tags: string[],
    minutes: number,
    kcal: number,
    intensity: IntensityLevel,
    met: number
  ) => void;
  onRemoveWorkout: (id: string) => void;
}

const MODE_META: Record<
  WorkoutMode,
  { icon: typeof Home; led: string; bg: string; border: string; text: string }
> = {
  home: {
    icon: Home,
    led: '#10B981',
    bg: '#ECFDF5',
    border: 'rgba(16,185,129,0.35)',
    text: '#059669',
  },
  outdoor: {
    icon: Trees,
    led: '#0EA5E9',
    bg: '#F0F9FF',
    border: 'rgba(14,165,233,0.35)',
    text: '#0284C7',
  },
  gym: {
    icon: Dumbbell,
    led: '#F59E0B',
    bg: '#FFFBEB',
    border: 'rgba(245,158,11,0.38)',
    text: '#B45309',
  },
};

const STEP_PRESETS = [6000, 8000, 10000, 12000];

export function WorkoutCard({
  weightKg,
  steps,
  stepsTarget,
  workouts,
  soundEnabled,
  onSetSteps,
  onAddWorkout,
  onRemoveWorkout,
}: WorkoutCardProps) {
  const [selectedModes, setSelectedModes] = useState<WorkoutMode[]>(['gym']);
  const [selectedTags, setSelectedTags] = useState<string[]>(['推日·胸肩三头']);
  const [minutes, setMinutes] = useState(45);
  const [intensity, setIntensity] = useState<IntensityLevel>('moderate');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [timerOpen, setTimerOpen] = useState(false);
  const [customAction, setCustomAction] = useState('');

  const toggleMode = (mode: WorkoutMode) => {
    playTick(soundEnabled);
    triggerHaptic(6);
    setSelectedModes((prev) => {
      if (prev.includes(mode)) {
        return prev.length > 1 ? prev.filter((m) => m !== mode) : prev;
      }
      if (prev.length >= 2) return [prev[1], mode];
      return [...prev, mode];
    });
  };

  const exerciseLookup = useMemo(() => {
    const map = new Map<string, number>();
    (['home', 'outdoor', 'gym'] as WorkoutMode[]).forEach((m) => {
      WORKOUT_MODES[m].exercises.forEach((ex) => map.set(ex.name, ex.met));
    });
    return map;
  }, []);

  const activeTagsLabel = useMemo(() => {
    if (selectedTags.length > 0) return selectedTags.join(' + ');
    return WORKOUT_MODES[selectedModes[0]].exercises[0].name;
  }, [selectedTags, selectedModes]);

  const toggleTag = (tag: string) => {
    playTick(soundEnabled);
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev.slice(-3), tag]
    );
  };

  const addCustomTag = () => {
    const clean = customAction.trim();
    if (!clean) return;
    playTick(soundEnabled);
    setSelectedTags((prev) => (prev.includes(clean) ? prev : [...prev.slice(-3), clean]));
    setCustomAction('');
  };

  const applyTemplate = (tpl: (typeof WORKOUT_COMBO_TEMPLATES)[number]) => {
    playTick(soundEnabled);
    triggerHaptic(8);
    setSelectedModes(tpl.modes);
    setSelectedTags(tpl.tags);
    setMinutes(tpl.minutes);
    setIntensity(tpl.intensity);
  };

  const { effectiveMet, kcal: estKcal } = useMemo(() => {
    const mets = selectedTags
      .map((t) => exerciseLookup.get(t))
      .filter((v): v is number => typeof v === 'number');
    const baseMet =
      mets.length > 0
        ? mets.reduce((a, b) => a + b, 0) / mets.length
        : selectedModes.reduce((s, m) => s + WORKOUT_MODES[m].defaultMet, 0) /
          Math.max(1, selectedModes.length);
    return calcWorkoutKcal(baseMet, intensity, weightKg, minutes);
  }, [selectedTags, exerciseLookup, selectedModes, intensity, weightKg, minutes]);

  const modeComboLabel = selectedModes.map((m) => WORKOUT_MODES[m].short).join(' + ');

  const commitWorkout = () => {
    const finalTags =
      selectedTags.length > 0
        ? selectedTags
        : [WORKOUT_MODES[selectedModes[0]].exercises[0].name];
    onAddWorkout(selectedModes, finalTags, minutes, estKcal, intensity, effectiveMet);
  };

  return (
    <>
      <section className="lux-card rounded-[24px] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-[#111318]">训练</span>
            <span className="rounded-full bg-[#F3F4F7] px-2.5 py-0.5 text-[11px] font-medium text-[#4B5563]">
              {modeComboLabel}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                playTick(soundEnabled);
                setTimerOpen((v) => !v);
              }}
              aria-label="组间/HIIT计时器"
              className={`hw-btn flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold ${
                timerOpen ? '!border-[#10B981]/50 !bg-[#ECFDF5] text-[#059669]' : 'text-[#4B5563]'
              }`}
            >
              <Timer className="h-3 w-3 text-[#10B981]" />
              <span>计时</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playTick(soundEnabled);
                setDrawerOpen(true);
              }}
              className="hw-btn flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold text-[#111318]"
            >
              <SlidersHorizontal className="h-3 w-3 text-[#10B981]" />
              <span>动作·强度</span>
            </button>
          </div>
        </div>

        {timerOpen && <WorkoutTimerStrip soundEnabled={soundEnabled} />}

        <div className="mt-3 grid grid-cols-3 gap-2">
          {(['home', 'outdoor', 'gym'] as WorkoutMode[]).map((key) => {
            const active = selectedModes.includes(key);
            const meta = MODE_META[key];
            const Icon = meta.icon;
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleMode(key)}
                className="tactile flex h-10 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold"
                style={
                  active
                    ? { backgroundColor: meta.bg, borderColor: meta.border, color: meta.text }
                    : { backgroundColor: '#F5F6F9', borderColor: 'transparent', color: '#6B7280' }
                }
              >
                <span
                  className="led-dot shrink-0"
                  style={
                    active ? { backgroundColor: meta.led, borderColor: meta.led } : undefined
                  }
                />
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{WORKOUT_MODES[key].label}</span>
              </button>
            );
          })}
        </div>

        {/* Compact Plan Summary + Hold-to-Log Row */}
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              playTick(soundEnabled);
              setDrawerOpen(true);
            }}
            className="tactile flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl bg-[#F5F6F9] px-3 py-2 text-left"
          >
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-[#111318]">
                {activeTagsLabel}
              </div>
              <div className="mono mt-0.5 flex items-center gap-1 text-[10px] text-[#6B7280]">
                <Flame className="h-3 w-3 shrink-0 text-[#F59E0B]" />
                <span>
                  {minutes}m · {INTENSITY_META[intensity].short} · {effectiveMet} MET
                </span>
              </div>
            </div>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9CA3AF]" />
          </button>

          <HoldActionButton
            onComplete={commitWorkout}
            soundEnabled={soundEnabled}
            fillColor="rgba(255,255,255,0.28)"
            className="h-11 shrink-0 whitespace-nowrap rounded-full bg-[#10B981] px-4 text-xs font-semibold text-white shadow-[0_3px_10px_rgba(16,185,129,0.28)]"
          >
            <span>长按打卡 · -{estKcal} kcal</span>
          </HoldActionButton>
        </div>

        {workouts.length > 0 && (
          <div className="mt-3 divide-y divide-black/[0.05] border-t border-black/[0.06] pt-1">
            {workouts.map((w) => (
              <div key={w.id} className="flex items-center justify-between py-2 text-xs">
                <div className="flex min-w-0 items-center gap-2 pr-2">
                  <span className="shrink-0 rounded-md bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-semibold text-[#059669]">
                    {w.modes.map((m) => WORKOUT_MODES[m].short).join('+')}
                  </span>
                  <span className="truncate font-medium text-[#111318]">{w.tags.join(' · ')}</span>
                </div>
                <div className="mono flex shrink-0 items-center gap-2 text-[#6B7280]">
                  <span>
                    {w.minutes}m / -{w.kcal}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveWorkout(w.id)}
                    aria-label="删除运动"
                    className="text-[#9CA3AF] hover:text-[#EF4444]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 flex items-center justify-between border-t border-black/[0.06] pt-3">
          <div className="flex items-center gap-1.5 text-xs">
            <Footprints className="h-3.5 w-3.5 text-[#10B981]" />
            <span className="mono font-bold text-[#111318]">{steps.toLocaleString()}</span>
            <span className="mono text-[11px] text-[#6B7280]">/ {stepsTarget / 1000}k</span>
          </div>
          <div className="flex items-center gap-1">
            {STEP_PRESETS.map((s) => {
              const active = steps === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    playTick(soundEnabled);
                    triggerHaptic(6);
                    onSetSteps(active ? 0 : s);
                  }}
                  className={`tactile mono rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    active ? 'bg-[#111318] text-white' : 'bg-[#F3F4F7] text-[#6B7280]'
                  }`}
                >
                  {s / 1000}k
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {drawerOpen && (
        <div
          className="animate-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/30 backdrop-blur-[3px]"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="animate-sheet-up pb-safe flex max-h-[86vh] w-full max-w-[430px] flex-col rounded-t-[28px] border-t border-black/[0.06] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pt-2.5 pb-1">
              <div className="mx-auto h-1 w-10 rounded-full bg-black/10" />
            </div>

            <div className="flex items-center justify-between px-4 pb-3 pt-1">
              <div>
                <h3 className="text-base font-semibold text-[#111318]">训练方案与强度</h3>
                <div className="mono text-[11px] text-[#6B7280]">
                  ACSM 代谢当量 · 按当前 {weightKg.toFixed(1)}kg 精准换算
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="hw-btn flex h-8 w-8 items-center justify-center rounded-full text-[#6B7280]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="no-scrollbar flex-1 space-y-4 overflow-y-auto px-4 pb-4">
              <div>
                <div className="mb-2 text-xs font-medium text-[#6B7280]">推荐组合方案</div>
                <div className="grid grid-cols-2 gap-2">
                  {WORKOUT_COMBO_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => applyTemplate(tpl)}
                      className="hw-btn rounded-xl p-2.5 text-left"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#111318]">{tpl.label}</span>
                        <span className="mono text-[10px] font-semibold text-[#059669]">
                          {tpl.minutes}m
                        </span>
                      </div>
                      <div className="mt-1 text-[10px] text-[#6B7280]">{tpl.note}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#6B7280]">场景模式（支持两两组合）</span>
                  <span className="text-[11px] font-semibold text-[#059669]">{modeComboLabel}</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['home', 'outdoor', 'gym'] as WorkoutMode[]).map((key) => {
                    const active = selectedModes.includes(key);
                    const meta = MODE_META[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleMode(key)}
                        className="tactile flex h-9 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold"
                        style={
                          active
                            ? { backgroundColor: meta.bg, borderColor: meta.border, color: meta.text }
                            : { backgroundColor: '#F3F4F7', borderColor: 'transparent', color: '#6B7280' }
                        }
                      >
                        <span
                          className="led-dot"
                          style={active ? { backgroundColor: meta.led, borderColor: meta.led } : undefined}
                        />
                        <span>{WORKOUT_MODES[key].label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedModes.map((m) => (
                <div key={m}>
                  <div className="mb-2 text-xs font-medium text-[#6B7280]">
                    {WORKOUT_MODES[m].label}动作库（多选）
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {WORKOUT_MODES[m].exercises.map((ex) => {
                      const picked = selectedTags.includes(ex.name);
                      const meta = MODE_META[m];
                      return (
                        <button
                          key={ex.name}
                          type="button"
                          onClick={() => toggleTag(ex.name)}
                          className="tactile flex items-center justify-between rounded-xl border px-3 py-2 text-left"
                          style={
                            picked
                              ? { backgroundColor: meta.bg, borderColor: meta.border }
                              : { backgroundColor: '#F5F6F9', borderColor: 'transparent' }
                          }
                        >
                          <div className="min-w-0 pr-1">
                            <div
                              className="truncate text-xs font-semibold"
                              style={{ color: picked ? meta.text : '#111318' }}
                            >
                              {ex.name}
                            </div>
                            <div className="text-[10px] text-[#6B7280]">{ex.focus}</div>
                          </div>
                          <span className="mono shrink-0 text-[10px] text-[#6B7280]">{ex.met}M</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={customAction}
                  onChange={(e) => setCustomAction(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addCustomTag();
                  }}
                  placeholder="自定义动作（如：羽毛球、游泳）"
                  className="flex-1 rounded-xl border border-black/[0.08] bg-[#F5F6F9] px-3 py-2 text-xs text-[#111318] placeholder-[#9CA3AF] outline-none focus:border-[#10B981]"
                />
                <button
                  type="button"
                  onClick={addCustomTag}
                  className="hw-btn flex items-center gap-1 rounded-xl px-3 text-xs font-semibold text-[#059669]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>添加</span>
                </button>
              </div>

              <div>
                <div className="mb-2 text-xs font-medium text-[#6B7280]">训练强度（心率区间）</div>
                <div className="grid grid-cols-3 gap-2">
                  {(['light', 'moderate', 'vigorous'] as IntensityLevel[]).map((lvl) => {
                    const active = intensity === lvl;
                    const meta = INTENSITY_META[lvl];
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => {
                          playTick(soundEnabled);
                          setIntensity(lvl);
                        }}
                        className={`rounded-xl py-2 text-center transition-colors ${
                          active
                            ? 'bg-[#111318] text-white'
                            : 'bg-[#F3F4F7] text-[#4B5563]'
                        }`}
                      >
                        <div className="text-xs font-semibold">{meta.label}</div>
                        <div className="mono mt-0.5 text-[10px] opacity-80">{meta.hrZone}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-2 text-xs font-medium text-[#6B7280]">训练时长</div>
                <TactileRuler
                  value={minutes}
                  min={10}
                  max={120}
                  step={5}
                  unit="分钟"
                  majorEvery={4}
                  soundEnabled={soundEnabled}
                  onChange={setMinutes}
                />
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-[#F5F6F9] px-4 py-3">
                <div>
                  <div className="mono text-[11px] text-[#6B7280]">
                    ACSM {effectiveMet} MET · {minutes}m
                  </div>
                  <div className="mono text-lg font-bold text-[#059669]">-{estKcal} kcal</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    commitWorkout();
                    playSuccess(soundEnabled);
                    triggerHaptic([12, 25, 12]);
                    setDrawerOpen(false);
                  }}
                  className="tactile flex items-center gap-1.5 rounded-full bg-[#10B981] px-5 py-2.5 text-sm font-semibold text-white shadow-sm"
                >
                  <Check className="h-4 w-4" />
                  <span>记录训练</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
