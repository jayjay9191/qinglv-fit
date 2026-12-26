import { createTrial } from '../utils/trial';
import { undoWorkoutSave } from '../utils/strength';
import { mealSnapshot, restoreRow, undoMeal } from '../utils/diary';
import {flexStatus} from '../utils/flexMeal';
import {eatingWindows,intakeText} from '../utils/mealWindows';
import { makePlan, menu, schedule, matches, scenes } from '../utils/plans';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { backupJson, prepareRestore } from '../utils/backup';
import { DEFAULT_PRESETS, DRINK_META } from '../data/presets';
import type {
  ActivePlan,
  AppSettings,
  DayRecord,
  DrinkType,
  FitState,
  MealEntry,
  PlanPatch,
  PresetCategory,
  QuickMealPreset,
  WorkoutEntry,
  WorkoutMode,
} from '../types';
import {
  calcScienceProfile,
  calcStepsKcal,
  type IntensityLevel,
} from '../utils/science';

const STORAGE_KEY = 'qinglv_fit_state_v1';
const RECOVERY = STORAGE_KEY + '_recovery';

function readRecovery() {
  try {
    const raw = localStorage.getItem(RECOVERY);
    return raw ? JSON.parse(raw) as { date: string; json: string } : null;
  } catch { return null; }
}

// Publish persistence results only when a recovery point or save status changes.
function createSaveStatus(trial:boolean) {
  let status = { recovery: trial ? null : readRecovery(), saveError: false };
  const listeners = new Set<() => void>();
  return {
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    read: () => status,
    publish(saveError: boolean, recovery = status.recovery) {
      if (saveError === status.saveError && recovery === status.recovery) return;
      status = { recovery, saveError };
      listeners.forEach(fn=>fn());
    },
  };
}

export function getLocalDateStr(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getTimeStr(d = new Date()): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function uid(): string {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
}

const DEFAULT_SETTINGS: AppSettings = {
  heightCm: 0,
  age: 0,
  sex: 'male',
  activityFactor: 1.375,
  kcalTarget: 0,
  proteinTarget: 0,
  waterTarget: 0,
  stepsTarget: 10000,
  weeklyWorkoutTarget: 3,
  startWeight: 0,
  targetWeight: 0,
  fastingEnabled: false,
  eatStartHour: 12,
  eatEndHour: 20,
  soundEnabled: true,
  lastBackupAt: null,
  cheatCycleDays: 7,
  lastCheatDate: null,
  aiBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  aiModel: 'qwen-plus',
  aiApiKey: '',
  visionBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  visionModel: 'qwen-vl-plus',
  visionApiKey: '',
};

const DEFAULT_ACTIVE_PLAN: ActivePlan = {
  title: '待建立计划', citation: '', updatedAt: '', mealPlan: [], weekSchedule: [], waterSchedule: '',
};

export function createInitialState(): FitState {
  return {
    version: 3,
    days: {},
    weights: [],
    presets: DEFAULT_PRESETS,
    settings: DEFAULT_SETTINGS,
    activePlan: DEFAULT_ACTIVE_PLAN,
  };
}

function loadState(): FitState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<FitState>;
    // Keep user custom presets while refreshing built-in presets to include authoritative gram weights
    const customPresets = Array.isArray(parsed.presets)
      ? parsed.presets
          .filter((p) => p.category === 'custom')
          .map((p) => ({ ...p, grams: p.grams || 200 }))
      : [];
    const mergedPresets =
      parsed.version && parsed.version >= 3 && Array.isArray(parsed.presets) && parsed.presets.length > 0
        ? parsed.presets
        : [...customPresets, ...DEFAULT_PRESETS];

    return {
      version: 3,
      days: parsed.days ?? {},
      weights:
        Array.isArray(parsed.weights) && parsed.weights.length > 0
          ? parsed.weights
          : createInitialState().weights,
      presets: mergedPresets,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      activePlan: parsed.activePlan ?? DEFAULT_ACTIVE_PLAN,
    };
  } catch {
    return createInitialState();
  }
}

export function emptyDay(date: string): DayRecord {
  return { date, meals: [], waterLogs: [], steps: 0, workouts: [], cheatUsed: false };
}

export function useFitStore(trial=false) {
  // Pair the one visible toast with its inverse in the same React update.
  // Only state is persisted. A second edit snapshots the result of the first.
  type Change = {kind:'meal'|'workout'|'water'|'removeWorkout'; id:string};
  type Undo = Change & {date:string; restore:(day:DayRecord)=>DayRecord};
  const [{state},commit]=useState<{state:FitState;undo?:Undo}>(()=>({state:trial?createTrial(createInitialState(),getLocalDateStr()):loadState()}));
  const setState=useCallback((action:FitState|((prev:FitState)=>FitState))=>{
    commit(prev=>typeof action==='function' ? {...prev,state:action(prev.state)} : {state:action});
  },[]);
  const rollback=(kind:Change['kind'],id:string)=>commit(prev=>{
    const {state,undo}=prev;
    if(!undo || undo.kind!==kind || undo.id!==id || undo.date!==selectedDate)return prev;
    const day=state.days[undo.date];
    if(!day)return {state};
    return {state:{...state,days:{...state.days,[undo.date]:undo.restore(day)}}};
  });
  const [clock,setClock] = useState(()=>new Date());
  const [pinnedDate,pinDate] = useState<string | null>(null);
  const liveDate = getLocalDateStr(clock);
  const selectedDate = pinnedDate ?? liveDate;
  const setSelectedDate = (value:string)=>pinDate(value===getLocalDateStr()?null:value);
  useEffect(()=>{
    let timer: number;
    function schedule() {
      const now = new Date();
      const next = new Date(now);
      next.setHours(now.getHours()+1,0,0,0);
      timer=window.setTimeout(sync,Math.max(1,next.getTime()-now.getTime()));
    }
    function sync() {
      window.clearTimeout(timer);
      setClock(new Date());
      schedule();
    }
    schedule();
    document.addEventListener('visibilitychange',sync);
    return ()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',sync)};
  },[]);

  const [status] = useState(()=>createSaveStatus(trial));
  const { recovery, saveError } = useSyncExternalStore(status.subscribe,status.read);
  const snapshot = useCallback((previous: FitState) => {
    if(trial)return;
    const point = { date: getLocalDateStr(), json: backupJson(previous) };
    localStorage.setItem(RECOVERY, JSON.stringify(point));
    status.publish(status.read().saveError,point);
  }, [status,trial]);

  useEffect(() => {
    if (trial || (!state.settings.profileMode && !state.settings.lastBackupAt)) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const json = JSON.stringify(state);
      if (raw && raw !== json && status.read().recovery?.date !== getLocalDateStr()) {
        const previous = JSON.parse(raw) as FitState;
        if (previous.weights?.length || Object.keys(previous.days ?? {}).length) {
          try { snapshot(previous); } catch { /* Prioritize saving the current log. */ }
        }
      }
      localStorage.setItem(STORAGE_KEY, json);
      status.publish(false);
    } catch { status.publish(true); }
  }, [state, status, snapshot, trial]);

  const selectedDay=state.days[selectedDate]??emptyDay(selectedDate);
  const today=useMemo(()=>selectedDay.brief?{...selectedDay,dietLog:'漏记' as const}:selectedDay,[selectedDay]);

  const latestWeight = useMemo(() => {
    if (state.weights.length === 0) return state.settings.startWeight;
    return state.weights[state.weights.length - 1].kg;
  }, [state.weights, state.settings.startWeight]);

  const science = useMemo(
    () =>
      calcScienceProfile({
        heightCm: state.settings.heightCm,
        weightKg: latestWeight,
        age: state.settings.age, pace: state.settings.pace, targetWeight: state.settings.targetWeight,
        sex: state.settings.sex,
        activityFactor: state.settings.activityFactor,
      }),
    [
      state.settings.heightCm,
      state.settings.age, state.settings.pace, state.settings.targetWeight,
      state.settings.sex,
      state.settings.activityFactor,
      latestWeight,
    ]
  );

  const updateDay = useCallback(
    (updater:(day:DayRecord)=>DayRecord, date=selectedDate, feedback=false, change?:Change)=>{
      commit(prev=>{
        const cur=prev.state.days[date] ?? emptyDay(date);
        const next=updater(cur);
        if(next===cur)return prev;
        const mealChange=change?.kind==='meal' ? mealSnapshot(cur,change.id) : undefined;
        const demo=mealChange?.entry?.demo;
        if(!feedback && !demo && (next.meals!==cur.meals || next.brief!==cur.brief) && cur.dietLog==='完整')
          next.dietLog=undefined;
        const state={...prev.state,days:{...prev.state.days,[date]:next}};
        if(!change)return {...prev,state};
        const {id,kind}=change;
        const draft=kind==='workout' && !next.strengthDraft ? cur.strengthDraft : undefined;
        const restore=(day:DayRecord)=>{
          if(kind==='water')return {...day,waterLogs:restoreRow(cur.waterLogs,day.waterLogs,id)};
          if(kind==='removeWorkout')return {...day,workouts:restoreRow(cur.workouts,day.workouts,id)};
          return mealChange ? undoMeal(day,mealChange) : undoWorkoutSave(day,id,draft);
        };
        return {state,undo:{kind,id,date,restore}};
      });
    },[selectedDate]
  );

  const addMeal = useCallback(
    (meal: Omit<MealEntry, 'id' | 'time'> & { time?: string }): MealEntry => {
      const entry: MealEntry = {
        id: uid(),
        name: meal.name.trim() || '一餐记录',
        kcal: Math.max(0, Math.round(meal.kcal)),
        protein: Math.max(0, Math.round(meal.protein * 10) / 10),
        carb: meal.carb,
        fat: meal.fat,
        time: meal.time ?? getTimeStr(),
        isCheat: meal.isCheat,
        parts: meal.parts,
        demo: meal.demo,
      };
      updateDay((day) => ({
        ...day,
        meals: [entry, ...day.meals],
      }), selectedDate, !!entry.demo, {kind:'meal',id:entry.id});
      return entry;
    },
    [updateDay, selectedDate]
  );

  const removeMeal = (id:string)=>updateDay(day=>
    day.meals.some(m=>m.id===id && !m.isCheat)
      ? {...day,meals:day.meals.filter(m=>m.id!==id)} : day,
    selectedDate,false,{kind:'meal',id});

  const addWater = useCallback(
    (ml: number, drinkType: DrinkType = 'water') => {
      const factor = DRINK_META[drinkType].factor;
      const effectiveMl = Math.round(ml * factor);
      updateDay((day) => ({
        ...day,
        waterLogs: [
          { id: uid(), ml, effectiveMl, drinkType, time: getTimeStr() },
          ...day.waterLogs,
        ],
      }));
    },
    [updateDay]
  );

  const removeWater=(id:string)=>updateDay(day=>day.waterLogs.some(w=>w.id===id)
    ? {...day,waterLogs:day.waterLogs.filter(w=>w.id!==id)} : day,
    selectedDate,false,{kind:'water',id});

  const undoLastWater = useCallback(() => {
    updateDay((day) => ({
      ...day,
      waterLogs: day.waterLogs.slice(1),
    }));
  }, [updateDay]);

  const setSteps = useCallback(
    (steps: number) => {
      updateDay((day) => ({ ...day, steps: Math.max(0, Math.round(steps)) }));
    },
    [updateDay]
  );

  const addWorkout = useCallback(
    (
      modes: WorkoutMode[],
      tags: string[],
      minutes: number,
      kcal: number,
      intensity: IntensityLevel = 'moderate',
      met = 6.0,
      lifts?: WorkoutEntry['lifts'], effort?: WorkoutEntry['effort']
    ): WorkoutEntry => {
      const entry: WorkoutEntry = {
        id: uid(),
        modes,
        tags,
        lifts, effort,
        minutes: Math.max(1, Math.round(minutes)),
        intensity,
        met,
        kcal: Math.max(0, Math.round(kcal)),
        time: getTimeStr(),
      };
      updateDay((day) => ({
        ...day,
        strengthDraft: effort ? undefined : day.strengthDraft,
        workouts: [effort && day.strengthDraft
          ? {...entry,time:getTimeStr(new Date(day.strengthDraft.started))} : entry, ...day.workouts],
      }),selectedDate,false,{kind:'workout',id:entry.id});
      return entry;
    },
    [updateDay,selectedDate]
  );

  const removeWorkout=(id:string)=>updateDay(day=>day.workouts.some(w=>w.id===id)
    ? {...day,workouts:day.workouts.filter(w=>w.id!==id)} : day,
    selectedDate,false,{kind:'removeWorkout',id});

  const activateCheatMeal = useCallback(
    (label = '本周 弹性餐') => {
      setState((prev) => {
        const cur = prev.days[selectedDate] ?? emptyDay(selectedDate);
        if(flexStatus(prev,selectedDate).blocked)return prev;
        return {
          ...prev,
          days: {
            ...prev.days,
            [selectedDate]: {
              ...cur,
              dietLog:undefined, cheatUsed: true,
              meals: [
                    {
                      id: uid(),
                      name: label,
                      kcal: 0,
                      protein: 0,
                      time: getTimeStr(),
                      isCheat: true,
                    },
                    ...cur.meals,
                  ],
            },
          },
          settings: {
            ...prev.settings,
            lastCheatDate: [prev.settings.lastCheatDate,selectedDate].filter(Boolean).sort().at(-1)??selectedDate,
          },
        };
      });
    },
    [setState, selectedDate]
  );

  const cancelCheatMeal = useCallback(() => {
    setState((prev) => {
      const cur = prev.days[selectedDate] ?? emptyDay(selectedDate);
      return {
        ...prev,
        days: {
          ...prev.days,
          [selectedDate]: {
            ...cur,
            dietLog:undefined, cheatUsed: false,
            meals: cur.meals.filter((m) => !m.isCheat),
          },
        },
        settings: {
          ...prev.settings,
          lastCheatDate:
            prev.settings.lastCheatDate === selectedDate ? Object.keys(prev.days).filter(k=>k!==selectedDate && prev.days[k].cheatUsed).sort().at(-1)??null : prev.settings.lastCheatDate,
        },
      };
    });
  }, [setState, selectedDate]);

  const addPreset = useCallback((preset: Omit<QuickMealPreset, 'id'>) => {
    setState((prev) => ({
      ...prev,
      presets: [{ ...preset, id: uid() }, ...prev.presets],
    }));
  }, [setState]);

  const logWeight = useCallback(
    (kg: number, date = selectedDate) => {
      const clean = Math.round(kg * 100) / 100;
      setState((prev) => {
        const filtered = prev.weights.filter((w) => w.date !== date);
        const next = [...filtered, { date, kg: clean }].sort((a, b) =>
          a.date.localeCompare(b.date)
        );
        const weightKg = next[next.length-1].kg;
        const ref = calcScienceProfile({...prev.settings,weightKg});
        if (prev.settings.kcalTarget >= ref.safeKcalMin) return { ...prev, weights: next };
        const settings = {...prev.settings,kcalTarget:ref.safeKcalMin};
        return { ...prev, weights:next, settings, activePlan:{...prev.activePlan,mealPlan:menu(settings),
          updatedAt:getLocalDateStr(), previousReview:undefined} };
      });
    },
    [setState, selectedDate]
  );

  const setupProfile = (patch: Partial<AppSettings>, kg: number) => {
    const date = getLocalDateStr();
    setState(prev => {
      if (patch.profileMode === 'journal') return { ...prev, settings: { ...prev.settings, profileMode: 'journal' } };
      const settings: AppSettings = { ...prev.settings, ...patch, profileMode: 'guided',
        fastingEnabled: prev.settings.profileMode === 'guided' && prev.settings.fastingEnabled,
        startWeight: prev.weights.length ? prev.settings.startWeight || kg : kg };
      const ref = calcScienceProfile({ ...settings, weightKg: kg });
      Object.assign(settings, { kcalTarget: ref.recommendedKcal, proteinTarget: ref.proteinTarget, waterTarget: ref.waterBaseline });
      const weights = prev.weights.at(-1)?.kg === kg ? prev.weights :
        [...prev.weights.filter(w => w.date !== date), { date, kg }].sort((a,b) => a.date.localeCompare(b.date));
      return { ...prev, weights, settings, activePlan: { ...makePlan(settings, date), startedOn:prev.activePlan.startedOn??prev.weights[0]?.date??date, history:prev.activePlan.history, maintenanceSince:settings.pace==="maintain"?prev.activePlan.maintenanceSince:undefined, reviewedOn:prev.activePlan.reviewedOn } };
    });
  };

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setState(prev => {
      const settings = { ...prev.settings, ...patch };
      const rebuild = patch.avoidFoods !== undefined || patch.kcalTarget !== undefined || patch.proteinTarget !== undefined;
      return { ...prev, settings, activePlan: rebuild ? { ...prev.activePlan, mealPlan: menu(settings),
        updatedAt: getLocalDateStr(), previousReview: undefined } : prev.activePlan };
    });
  }, [setState]);

  const applyScienceTargets = useCallback(() => {
    updateSettings({
      kcalTarget: science.recommendedKcal,
      proteinTarget: science.proteinTarget,
      waterTarget: science.waterBaseline,
    });
  }, [science, updateSettings]);

  // Direct agentic plan mutation: Coach writes targets & weekly schedule straight into live app
  const applyPlanPatch = useCallback((patch: PlanPatch, review = false) => {
    setState((prev) => {
      const nextSettings: AppSettings = { ...prev.settings };
      if (typeof patch.kcalTarget === 'number' && Number.isFinite(patch.kcalTarget)) {
        nextSettings.kcalTarget = Math.max(science.safeKcalMin, Math.round(patch.kcalTarget));
      }
      if (typeof patch.proteinTarget === 'number' && patch.proteinTarget >= 50) {
        nextSettings.proteinTarget = Math.round(patch.proteinTarget);
      }
      if (typeof patch.waterTarget === 'number' && patch.waterTarget >= 1200) {
        nextSettings.waterTarget = Math.round(patch.waterTarget);
      }
      if (typeof patch.stepsTarget === 'number' && patch.stepsTarget >= 3000) {
        nextSettings.stepsTarget = Math.round(patch.stepsTarget);
      }
      if (typeof patch.weeklyWorkoutTarget === 'number' && patch.weeklyWorkoutTarget >= 1) {
        nextSettings.weeklyWorkoutTarget = Math.min(7, Math.round(patch.weeklyWorkoutTarget));
      }
      if (review && patch.maintenance) nextSettings.pace='maintain';
      if (patch.scene && Object.hasOwn(scenes, patch.scene)) {
        nextSettings.scene = patch.scene;
        return { ...prev, settings: nextSettings, activePlan: { ...makePlan(nextSettings, getLocalDateStr()), history:prev.activePlan.history, startedOn:prev.activePlan.startedOn, maintenanceSince:prev.activePlan.maintenanceSince, reviewedOn: prev.activePlan.reviewedOn } };
      }
      const start = patch.eatStartHour, end = patch.eatEndHour;
      if (start !== undefined && end !== undefined && start >= 0 && end <= 24 && end - start >= 8) {
        Object.assign(nextSettings, { eatStartHour: start, eatEndHour: end, fastingEnabled: true });
      }
      const previousPlan = { ...prev.activePlan };
      delete previousPlan.previousReview;
      const nextPlan: ActivePlan = {
        ...prev.activePlan,
        history: review ? [...(previousPlan.history??[]),{date:getLocalDateStr(),reason:patch.reason??'阶段调整',kcal:nextSettings.kcalTarget}].slice(-12) : previousPlan.history,
        maintenanceSince: review && patch.maintenance ? getLocalDateStr() : prev.activePlan.maintenanceSince,
        reviewedOn: review ? getLocalDateStr() : prev.activePlan.reviewedOn,
        previousReview: review ? {
          plan: previousPlan, pace:prev.settings.pace,
          kcal: patch.kcalTarget === undefined ? undefined : prev.settings.kcalTarget,
        } : undefined,
        title: patch.title ?? prev.activePlan.title,
        citation: patch.citation ?? prev.activePlan.citation,
        updatedAt: getLocalDateStr(),
        mealPlan: patch.mealPlan && matches(patch.mealPlan, nextSettings) ? patch.mealPlan :
          patch.kcalTarget || patch.proteinTarget ? menu(nextSettings) : prev.activePlan.mealPlan,
        waterSchedule: patch.waterSchedule ?? prev.activePlan.waterSchedule,
        weekSchedule: patch.weekSchedule ?? (patch.weeklyWorkoutTarget ? schedule(nextSettings) : prev.activePlan.weekSchedule),
      };

      return {
        ...prev,
        settings: nextSettings,
        activePlan: nextPlan,
      };
    });
  }, [setState, science.safeKcalMin]);

  const undoReview = useCallback(() => {
    setState(prev => {
      const previous = prev.activePlan.previousReview;
      if (!previous) return prev;
      return {
        ...prev, activePlan: previous.plan,
        settings: previous.kcal === undefined ? prev.settings : {
          ...prev.settings, pace:previous.pace??prev.settings.pace, kcalTarget: Math.max(science.safeKcalMin, previous.kcal),
        },
      };
    });
  }, [setState, science.safeKcalMin]);

  const resetForFreshStart = useCallback(() => {
    try { snapshot(state); } catch { return false; }
    setState((prev) => {
      const curWeight =
        prev.weights.length > 0 ? prev.weights[prev.weights.length - 1].kg : prev.settings.startWeight;
      return {
        ...prev,
        days: {},
        activePlan: { ...makePlan(prev.settings,getLocalDateStr()), startedOn:getLocalDateStr() },
        weights: [],
        settings: {
          ...prev.settings,
          startWeight: curWeight,
          lastCheatDate: null,
        },
      };
    });
    pinDate(null);
    return true;
  }, [setState, snapshot, state, pinDate]);

  const exportJson = () => backupJson(state);
  const importJson = (raw: string) => {
    if(trial)return false;
    try {
      const restored = prepareRestore(raw, state.settings, createInitialState(), getLocalDateStr());
      const s = restored.settings;
      if (s.profileMode === 'guided') {
        const weightKg = restored.weights.at(-1)?.kg ?? s.startWeight;
        const ref = calcScienceProfile({...s,weightKg});
        if (!Number.isInteger(s.age) || s.age<18 || s.age>64 || s.heightCm<120 || s.heightCm>230 ||
          !['male','female'].includes(s.sex) || ![1.2,1.375,1.55,1.725].includes(s.activityFactor) ||
          !s.scene || !Object.hasOwn(scenes,s.scene) || s.targetWeight < 18.5*(s.heightCm/100)**2 ||
          s.kcalTarget<ref.safeKcalMin || s.kcalTarget>ref.tdee+500 || s.proteinTarget<30 || s.proteinTarget>250 ||
          s.waterTarget<1200 || s.waterTarget>3500 || s.weeklyWorkoutTarget<1 || s.weeklyWorkoutTarget>7)
          s.profileMode = undefined;
      }
      snapshot(state);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(restored));
      setState(restored);
      setSelectedDate(getLocalDateStr());
      return true;
    } catch { return false; }
  };

  const editMeal = (entry: MealEntry) => updateDay(day => ({
    ...day, meals: day.meals.map(m => m.id === entry.id ? entry : m),
  }), selectedDate, !!entry.demo, {kind:'meal',id:entry.id});
  const editWorkout = (entry: WorkoutEntry) => updateDay(day => ({
    ...day, workouts: day.workouts.map(w => w.id === entry.id ? entry : w),
  }));
  const setFeeling = (feeling: DayRecord['feeling']) => updateDay(day => ({
    ...day, feeling,
    hungerHour: feeling==='很饿' && day.date===liveDate ? clock.getHours() : undefined,
  }));

  const summary = useMemo(() => {
    const recorded=today.meals.filter(m=>!m.demo && !m.isCheat);
    const kcalIn = recorded.reduce((s, m) => s + m.kcal, 0);
    const protein = Math.round(recorded.reduce((s, m) => s + m.protein, 0) * 10) / 10;
    const waterMl = today.waterLogs.reduce((s, w) => s + w.effectiveMl, 0);
    const workoutKcal = today.workouts.reduce((s, w) => s + w.kcal, 0);
    const workoutMin = today.workouts.reduce((s, w) => s + w.minutes, 0);
    const stepsKcal = calcStepsKcal(today.steps, latestWeight);
    const activeBurn = Math.max(workoutKcal, stepsKcal);
    const totalBurnEst = science.tdee;
    const netDeficit = kcalIn > 0 ? totalBurnEst - kcalIn : 0;
    const remainingKcal = state.settings.kcalTarget - kcalIn;

    return {
      kcalIn,
      protein,
      waterMl,
      workoutKcal,
      workoutMin,
      stepsKcal,
      activeBurn,
      totalBurnEst,
      netDeficit,
      remainingKcal,
    };
  }, [today, state.settings.kcalTarget, latestWeight, science.tdee]);

  const cheatStatus=useMemo(()=>flexStatus(state,selectedDate),[state,selectedDate]);

  const weeklyStats = useMemo(() => {
    const list: DayRecord[] = [];
    const base = new Date(selectedDate + 'T00:00:00');
    for (let i = 6; i >= 0; i--) {
      const d = new Date(base);
      d.setDate(base.getDate() - i);
      const key = getLocalDateStr(d);
      list.push(state.days[key] ?? emptyDay(key));
    }
    const workoutDays = list.filter((d) => d.workouts.length > 0).length;
    const waterHitDays = list.filter(
      (d) => d.waterLogs.reduce((s, w) => s + w.effectiveMl, 0) >= state.settings.waterTarget
    ).length;
    const proteinHitDays = list.filter(
      (d) => !d.cheatUsed && !d.brief && d.dietLog!=='漏记' && d.meals.filter(m=>!m.demo&&!m.isCheat).reduce((s, m) => s + m.protein, 0) >= state.settings.proteinTarget
    ).length;
    const loggedKcalDays = list.filter(d=> !d.cheatUsed && !d.brief && d.dietLog!=='漏记').map(d => d.meals.filter(m=>!m.isCheat && !m.demo && m.kcal>0))
      .filter(meals=>!meals.some(m=>m.parts?.some(p=>p.uncertain)) && eatingWindows(meals)>=2);
    const avgKcal =
      loggedKcalDays.length > 0
        ? Math.round(
            loggedKcalDays.reduce(
              (sum, meals) => sum + meals.reduce((s, m) => s + m.kcal, 0),
              0
            ) / loggedKcalDays.length
          )
        : null;
    return { list, workoutDays, waterHitDays, proteinHitDays, avgKcal };
  }, [selectedDate, state.days, state.settings.proteinTarget, state.settings.waterTarget]);

  const needsBackup = useMemo(() => {
    if(trial)return false;
    const hasData = Object.keys(state.days).length > 0;
    if (!hasData && !state.weights.length) return false;
    if (!state.settings.lastBackupAt) return new Set([
      ...Object.keys(state.days), ...state.weights.map(w=>w.date),
    ]).size >= 3;
    const days = (clock.getTime() - new Date(state.settings.lastBackupAt).getTime()) / 86400000;
    return days >= 7;
  }, [clock, state.days, state.weights, state.settings.lastBackupAt,trial]);

  const getTodayMarkdownRow = useCallback(() => {
    const mmdd = selectedDate.slice(5);
    const wEntry = state.weights.find((w) => w.date === selectedDate);
    const weightStr = wEntry ? `${wEntry.kg}` : '—';
    const names=today.meals.filter(m=>!m.demo&&!m.isCheat).slice(0,4).map(m=>m.name.replace(/[|\r\n]/g,' '));
    if(today.brief)names.push('简记 · '+today.brief.label);
    const mealText=names.join(' / ')||'—';
    const actParts: string[] = [];
    if (today.steps > 0) actParts.push(`${today.steps} 步`);
    if (today.workouts.length > 0) {
      actParts.push(
        today.workouts.map((w) => `${w.tags.slice(0, 2).join('+')} ${w.minutes}m`).join(' / ')
      );
    }
    const actStr = actParts.length > 0 ? actParts.join(' + ') : '—';
    const note = intakeText(today,summary)+' · 喝水 '+summary.waterMl+' ml';
    return `| ${mmdd} | ${weightStr} | ${mealText} | ${actStr} | ${note} |`;
  }, [selectedDate, state.weights, summary, today]);

  return {
    state,
    selectedDate, liveDate, hour:clock.getHours(),
    holdSelectedDate: () => pinDate(selectedDate),
    setSelectedDate,
    today,
    latestWeight,
    science,
    summary,
    cheatStatus,
    weeklyStats,
    needsBackup,
    addMeal,
    undoMealChange:(id:string)=>rollback('meal',id),
    removeMeal,
    addWater,
    undoLastWater, removeWater, restoreWater:(id:string)=>rollback('water',id),
    setSteps,
    addWorkout,
    restoreWorkout:(id:string)=>rollback('removeWorkout',id),
    undoWorkout:(id:string)=>rollback('workout',id),
    removeWorkout,
    activateCheatMeal,
    cancelCheatMeal,
    addPreset,
    logWeight,
    updateSettings,
    applyScienceTargets,
    applyPlanPatch,
    undoReview,
    rateMeal:(id:string,fullness:MealEntry['fullness'])=>updateDay(day=>({
      ...day, meals:day.meals.map(m=>m.id===id?{...m,fullness}:m)
    }),selectedDate,true),
    checkIn:(patch:Partial<import('../types').CheckIn>)=>updateDay(day=>({...day,...patch})),
    setStrengthDraft: (strengthDraft?:DayRecord['strengthDraft']) => updateDay(day => ({ ...day, strengthDraft })),
    setupProfile, setJournal: (journal: string) => updateDay(day => ({ ...day, journal })),
    resetForFreshStart,
    recovery, saveError, editMeal, editWorkout, setFeeling,
    exportJson,
    importJson,
    getTodayMarkdownRow,
  };
}

export type PresetCategoryOption = PresetCategory;
