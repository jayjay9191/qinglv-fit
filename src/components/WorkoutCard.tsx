import { BottomSheet } from './BottomSheet';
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
import { StrengthSession } from './StrengthSession';
import type { Progress } from '../utils/progression';
import { exerciseList, machine, totalSets } from '../utils/strength';
import type { StrengthDraft, DayScheduleItem, Lift, WorkoutEntry, WorkoutMode } from '../types';
import { calcWorkoutKcal, INTENSITY_META, type IntensityLevel } from '../utils/science';
import { playSuccess, playTick, triggerHaptic } from '../utils/sound';
import { HoldActionButton } from './HoldActionButton';
import { TactileRuler } from './TactileRuler';
import { WorkoutTimerStrip } from './WorkoutTimerStrip';

interface WorkoutCardProps {
  trainingOptions:import('../utils/adaptiveCoach').PlanReview['training'];
  sore?:import('../types').CheckIn['sore'];
  poorSleep?:boolean;
  plan: DayScheduleItem | null;
  recoveryDay: boolean;
  draft?: StrengthDraft;
  onDraft: (draft?:StrengthDraft)=>void;
  date: string;
  isToday: boolean;
  regular: boolean;
  progress:Progress[];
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
    met: number,
    lifts?: Lift[], effort?: WorkoutEntry['effort']
  ) => void;
  history: WorkoutEntry[];
  onEditWorkout: (entry: WorkoutEntry) => void;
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

export function WorkoutCard({ date, plan, trainingOptions, sore, poorSleep, recoveryDay, draft, onDraft, isToday, regular, progress,
  weightKg,
  steps,
  stepsTarget,
  workouts,
  soundEnabled,
  onSetSteps,
  onAddWorkout,
  onRemoveWorkout, history, onEditWorkout,
}: WorkoutCardProps) {
  const [training,setTraining]=useState(false);
  const [selectedModes, setSelectedModes] = useState<WorkoutMode[]>(plan?.modes.length ? plan.modes : ['outdoor']);
  const [selectedTags, setSelectedTags] = useState<string[]>(plan?.minutes ? [plan.title] : ['散步']);
  const [minutes, setMinutes] = useState(plan?.minutes || 15);
  const [intensity, setIntensity] = useState<IntensityLevel>((plan?.minutes || 0) <= 15 ? 'light' : 'moderate');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [timerOpen, setTimerOpen] = useState(false);
  const [customAction, setCustomAction] = useState('');

  const [editing, setEditing] = useState<WorkoutEntry | null>(null);
  const [lifts, setLifts] = useState<Lift[]>([]);
  const [beforeEdit, setBeforeEdit] = useState<Pick<WorkoutEntry, 'modes' | 'tags' | 'minutes' | 'intensity'>>();
  const applyFields = (w: Pick<WorkoutEntry, 'modes' | 'tags' | 'minutes' | 'intensity'>) => {
    setSelectedModes(w.modes);
    setSelectedTags(w.tags);
    setMinutes(w.minutes);
    setIntensity(w.intensity);
  };
  const startEditing = (w: WorkoutEntry) => {
    setBeforeEdit({ modes: selectedModes, tags: selectedTags, minutes, intensity });
    setEditing(w);
    applyFields(w);
    setLifts(w.lifts ?? []);
    setDrawerOpen(true);
  };
  const [confirmDiscard,askDiscard]=useState(false);
  const requestClose=()=>{
    const changed=editing
      ? minutes!==editing.minutes || intensity!==editing.intensity ||
        JSON.stringify([selectedModes,selectedTags,lifts])!==JSON.stringify([editing.modes,editing.tags,editing.lifts??[]])
      : lifts.length>0;
    if(changed)askDiscard(true);
    else closeDrawer();
  };
  const closeDrawer = () => {
    askDiscard(false);
    if (beforeEdit) applyFields(beforeEdit);
    setBeforeEdit(undefined);
    setEditing(null);
    setLifts([]);
    setDrawerOpen(false);
  };
  const lastLifts = useMemo(() => {
    const byName = new Map<string, Lift>();
    for (const w of history) {
      if (w.id === editing?.id) continue;
      for (const lift of w.lifts ?? []) if (!byName.has(lift.name)) byName.set(lift.name, lift);
      if (byName.size >= 6) break;
    }
    return [...byName.values()].slice(0, 6);
  }, [history, editing]);
  const invalid = lifts.some(l => !l.name.trim() || (machine(l.name.trim()) && l.kg===0) || !Number.isFinite(l.kg) || l.kg < 0 ||
    !Number.isInteger(l.reps) || !Number.isInteger(l.sets) || l.reps < 1 || l.sets < 1);

  const toggleMode = (mode: WorkoutMode) => {
    playTick(soundEnabled);
    triggerHaptic(6);
    if(selectedModes.length===2) setSelectedTags([]);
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
    if (editing && editing.tags === selectedTags && editing.modes === selectedModes &&
        editing.intensity === intensity && editing.minutes > 0) {
      return { effectiveMet: editing.met, kcal: Math.round(editing.kcal * minutes / editing.minutes) };
    }
    const mets = selectedTags
      .map((t) => exerciseLookup.get(t))
      .filter((v): v is number => typeof v === 'number');
    const baseMet =
      mets.length > 0
        ? mets.reduce((a, b) => a + b, 0) / mets.length
        : selectedModes.reduce((s, m) => s + WORKOUT_MODES[m].defaultMet, 0) /
          Math.max(1, selectedModes.length);
    return calcWorkoutKcal(baseMet, intensity, weightKg, minutes);
  }, [editing, selectedTags, exerciseLookup, selectedModes, intensity, weightKg, minutes]);

  const modeComboLabel = selectedModes.map((m) => WORKOUT_MODES[m].short).join(' + ');

  const commitWorkout = () => {
    const finalTags =
      selectedTags.length > 0
        ? selectedTags
        : [WORKOUT_MODES[selectedModes[0]].exercises[0].name];
    const details = lifts.map(l => ({ ...l, name: l.name.trim() }));
    if (editing) {
      onEditWorkout({ ...editing, tags: finalTags, modes: selectedModes, minutes, intensity, lifts: details,
        met: effectiveMet, kcal: estKcal });
    } else {
      onAddWorkout(selectedModes, finalTags, minutes, estKcal, intensity, effectiveMet, details);
    }
  };

  const mode=selectedModes.includes('gym')?'gym':'home';
  const allowed=trainingOptions[mode];
  const names=(plan?.moves && plan.title===activeTagsLabel && plan.modes.includes(mode)?plan.moves:exerciseList(activeTagsLabel,mode)).filter(n=>allowed.includes(n));
  const aligned=activeTagsLabel.includes(names[0]) || activeTagsLabel.includes('墙面推撑') || activeTagsLabel.includes('坐站');
  const easing=progress.some(p=>p.reset && names.includes(p.name));
  const rounds=regular && minutes>=20 && !poorSleep && !sore && !easing ? 2 : 1;
  const notice=!isToday ? '补记 '+date.slice(5)+' 的训练，只保存实际完成的组。' : trainingOptions.draftNotice;
  const guide=!!draft || (isToday && !recoveryDay && names.length>0 && selectedModes.length===1 && selectedModes[0]!=='outdoor');
  return (
    <>
      {training && draft && <StrengthSession notice={notice}
        draft={draft} progress={progress} history={history} sound={soundEnabled} close={()=>setTraining(false)} change={onDraft}
        save={(duration,effort)=>{
          const tags=[...new Set(draft.completed.map(l=>l.name))];
          const {kcal,effectiveMet:met}=calcWorkoutKcal(3.5,'moderate',weightKg,duration);
          onAddWorkout([draft.mode],tags,duration,kcal,'moderate',met,draft.completed,effort);
          setTraining(false);
          playSuccess(soundEnabled);
        }}/>}
      <section className="lux-card rounded-[24px] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-[#111318]">训练</span>
            <span className="rounded-full bg-[#F3F4F7] px-2.5 py-0.5 text-[11px] font-medium text-[#4B5563]">
              {recoveryDay?'优先恢复':modeComboLabel}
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
              className={`hw-btn flex h-8 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold ${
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
              className="hw-btn flex h-8 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold text-[#111318]"
            >
              <SlidersHorizontal className="h-3 w-3 text-[#10B981]" />
              <span>动作·强度</span>
            </button>
          </div>
        </div>

        {plan?.note && !recoveryDay && !draft && <p className="fit-arrive mt-2 text-[11px] text-emerald-800">{plan.note}</p>}
        {timerOpen && <WorkoutTimerStrip soundEnabled={soundEnabled} />}

        {recoveryDay ? <p className="fit-arrive mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
          今天不追加训练。已经活动过，可从「动作·强度」按实际情况记录。
        </p> : <>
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
              <div className="line-clamp-2 text-xs font-semibold text-[#111318]">
                {activeTagsLabel}
              </div>
              <div className="mono mt-0.5 flex items-center gap-1 text-[11px] text-[#6B7280]">
                <Flame className="h-3 w-3 shrink-0 text-[#F59E0B]" />
                <span>
                  {minutes}m · {INTENSITY_META[intensity].short} · {effectiveMet} MET
                </span>
              </div>
            </div>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9CA3AF]" />
          </button>

          {!draft && <HoldActionButton
            onComplete={commitWorkout}
            soundEnabled={soundEnabled}
            fillColor="rgba(255,255,255,0.28)"
            className="h-11 shrink-0 whitespace-nowrap rounded-full apple-btn-primary px-4 text-xs font-semibold"
          >
            <span>长按打卡 · -{estKcal} kcal</span>
          </HoldActionButton>}
        </div>
        </>}
        {guide && <button id="guided-session" className="tactile mt-2 flex min-h-12 w-full items-center gap-2 rounded-2xl bg-emerald-50 px-3 py-2 text-left text-xs text-emerald-800"
          onClick={()=>{
            if(!draft) onDraft({started:Date.now(),restUntil:0,mode,names,rounds,goalMinutes:minutes,completed:[]});
            setTraining(true);
          }}>
          <Dumbbell size={16}/>
          <strong className="shrink-0">{draft?(notice || draft.recap || draft.completed.length===totalSets(draft)?'核对跟练':'继续跟练'):mode==='gym'?'器械力量跟练':'居家力量跟练'}</strong>
          <span className="ml-auto truncate text-[11px]">{draft?draft.completed.length+' / '+totalSets(draft)+' 组':aligned?names.length+' 个动作 · 各 '+rounds+' 组 · 休息计时':names.join(' · ')}</span>
          <ChevronRight size={14}/>
        </button>}

        {workouts.length > 0 && (
          <div className="mt-3 divide-y divide-black/[0.05] border-t border-black/[0.06] pt-1">
            {workouts.map((w) => (
              <div key={w.id} className="flex items-center justify-between py-2 text-xs">
                <button type="button" onClick={() => startEditing(w)} aria-label={'编辑训练 ' + w.tags.join(' ')}
                  className="flex min-w-0 flex-1 items-center gap-2 py-1 pr-2 text-left">
                  <span className="shrink-0 rounded-md bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-semibold text-[#059669]">
                    {w.modes.map((m) => WORKOUT_MODES[m].short).join('+')}
                  </span>
                  <span className="min-w-0 font-medium text-[#111318]">
                    <span className="block truncate">{w.effort && w.effort+' · '}{w.tags.join(' · ')}</span>
                    {w.lifts?.map((l,i) => <span key={i} className="block truncate text-[11px] text-[#596273]">
                      {l.name} {l.kg ? l.kg + 'kg' : machine(l.name)?'重量待核对':'自重'} × {l.reps} × {l.sets}{l.reserve && ' · '+(l.reserve==='变形'?'变形':'余 '+l.reserve)}
                    </span>)}
                  </span>
                  <ChevronRight className="h-3 w-3 shrink-0 text-gray-400" />
                </button>
                <div className="mono flex shrink-0 items-center gap-2 text-[#6B7280]">
                  <span>
                    {w.minutes}m / -{w.kcal}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveWorkout(w.id)}
                    aria-label={'删除运动 '+w.tags.join(' ')+' '+w.minutes+' 分钟'}
                    className="tactile -mx-2 grid size-10 place-items-center rounded-full text-slate-500 active:bg-rose-50 active:text-rose-600"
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
                    active ? 'apple-btn-tinted' : 'bg-[#F3F4F7] text-[#6B7280]'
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
        <BottomSheet label={editing?'编辑训练':'训练方案与强度'} onClose={requestClose}>
            <div className="flex items-center justify-between px-4 pb-3 pt-1">
              <div>
                <h3 className="text-base font-semibold text-[#111318]">{editing ? '编辑训练' : '训练方案与强度'}</h3>
                <div className="mono text-[11px] text-[#6B7280]">
                  活动消耗参考 · 按当前 {weightKg.toFixed(1)}kg 估算
                </div>
              </div>
              <button
                type="button"
                onClick={requestClose} aria-label="关闭训练"
                className="hw-btn flex size-10 items-center justify-center rounded-full text-[#6B7280]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="no-scrollbar flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pb-4">
              <details className="rounded-2xl bg-[#F5F6F9] px-3 text-xs" open={!!editing?.lifts?.length || undefined}>
                <summary className="py-3 font-semibold">力量记录 · {lifts.length ? lifts.length + ' 个动作' : '选填'}</summary>
                <div className="space-y-2 pb-3">
                  {lastLifts.length > 0 && <div className="no-scrollbar flex gap-2 overflow-x-auto">
                    {lastLifts.map(l => <button type="button" key={l.name} onClick={() => setLifts(list => [...list, {name:l.name,kg:l.kg,reps:l.reps,sets:l.sets}])}
                      className="shrink-0 rounded-xl bg-[#E2F7EF] px-3 py-2 text-left text-[#065F46]">
                      <strong>沿用 · {l.name}</strong>
                      <span className="mt-0.5 block">{l.kg ? l.kg + 'kg' : machine(l.name)?'重量待核对':'自重'} × {l.reps}次 × {l.sets}组</span>
                    </button>)}
                  </div>}
                  {lifts.map((lift, i) => (
                    <div key={i} className="fit-arrive rounded-xl bg-white p-2.5">
                      <div className="flex items-center gap-2">
                        <input aria-label="力量动作" placeholder="动作，如哑铃卧推" value={lift.name}
                          className="min-w-0 flex-1 py-1 text-base" onChange={e => setLifts(lifts.map((l,j) => i === j ? { ...l, name: e.target.value, reserve: undefined } : l))} />
                        <button aria-label="移除动作" className="p-2 text-gray-500" onClick={() => setLifts(lifts.filter((_,j) => j !== i))}><X className="h-4 w-4"/></button>
                      </div>
                      <div className="mt-1 grid grid-cols-3 gap-2">
                        {(['kg','reps','sets'] as const).map((key,k) => (
                          <label key={key} className="min-w-0 text-[11px] text-[#596273]">
                            {['重量 kg','每组次数','组数'][k]}
                            <input type="number" min={k ? 1 : 0} step={k ? 1 : 'any'} inputMode={k ? 'numeric' : 'decimal'}
                              className="fit-field" placeholder={k ? '' : '自重'} value={lift[key] || ''}
                              onChange={e => setLifts(lifts.map((l,j) => i === j ? { ...l, [key]: Number(e.target.value) } : l))} />
                          </label>
                        ))}
                      </div>
                      <LiftDifference lift={lift} last={lastLifts.find(l => l.name === lift.name.trim())} />
                    </div>
                  ))}
                  <button type="button" className="w-full rounded-xl bg-white py-3 font-semibold text-[#047857]"
                    onClick={() => setLifts([...lifts, { name: '', kg: 0, reps: 10, sets: 3 }])}>＋ 添加动作</button>
                  {invalid && <p role="alert" className="text-amber-800">请核对动作名称和器械负重，次数和组数需为正整数。</p>}
                </div>
              </details>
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
                <div className="mb-2 text-xs font-medium text-[#6B7280]">主观强度 · <a className="underline" target="_blank" rel="noreferrer" href="https://www.cdc.gov/physical-activity-basics/measuring/index.html">有氧说话测试</a></div>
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
                            ? 'apple-btn-tinted'
                            : 'bg-[#F3F4F7] text-[#4B5563]'
                        }`}
                      >
                        <div className="text-xs font-semibold">{meta.label}</div>
                        <div className="mono mt-0.5 text-[10px] opacity-80">{meta.effortHint}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-2 text-xs font-medium text-[#6B7280]">训练时长</div>
                <TactileRuler
                  value={minutes}
                  min={editing?1:10}
                  max={editing?180:120}
                  step={editing?1:5}
                  unit="分钟"
                  majorEvery={4}
                  soundEnabled={soundEnabled}
                  onChange={setMinutes}
                />
              </div>

            </div>
            {confirmDiscard ? (
              <div className="fit-arrive mx-4 flex shrink-0 items-center gap-2 rounded-2xl bg-amber-50 p-2 text-xs">
                <span role="alert" className="mr-auto pl-1 text-amber-900">{editing?'修改未保存':'力量动作未记录'}</span>
                <button type="button" onClick={closeDrawer} className="shrink-0 rounded-full px-2 text-red-700">放弃</button>
                <button type="button" autoFocus onClick={()=>askDiscard(false)} className="apple-btn-tinted shrink-0 rounded-full px-3 font-semibold">继续填写</button>
              </div>
            ) : <div className="mx-4 mb-1 flex shrink-0 items-center justify-between rounded-2xl bg-[#F5F6F9] px-4 py-3">
                <div>
                  <div className="mono text-[11px] text-[#6B7280]">
                    估算 {effectiveMet} MET · {minutes}m
                  </div>
                  <div key={estKcal} className="fit-value mono text-lg font-bold text-[#047857]">-{estKcal} kcal</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (invalid) return;
                    commitWorkout();
                    playSuccess(soundEnabled);
                    triggerHaptic([12, 25, 12]);
                    closeDrawer();
                  }}
                  disabled={invalid} className="tactile flex items-center gap-1.5 rounded-full apple-btn-primary px-5 py-2.5 text-sm font-semibold"
                >
                  <Check className="h-4 w-4" />
                  <span>{editing ? '保存训练' : '记录训练'}</span>
                </button>
            </div>}
        </BottomSheet>
      )}
    </>
  );
}

function LiftDifference({ lift, last }: { lift: Lift; last?: Lift }) {
  if (!last || !lift.sets || !lift.reps) return null;
  const reps = lift.reps * lift.sets - last.reps * last.sets;
  const load = Math.round((lift.kg - last.kg) * 100) / 100;
  const changes = [
    load && (load > 0 ? '+' : '') + load + ' kg',
    reps && (reps > 0 ? '多 ' : '少 ') + Math.abs(reps) + ' 次',
  ].filter(Boolean).join(' · ');
  return <p key={changes} role="status" className="fit-arrive mt-2 text-[11px] font-medium text-[#047857]">
    {changes ? '相比上次 · ' + changes : '与上次总次数和重量相同'}
  </p>;
}
