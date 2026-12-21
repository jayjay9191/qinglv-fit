import { useCallback, useEffect, useMemo, useState } from 'react';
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
  heightCm: 176,
  age: 20,
  sex: 'male',
  activityFactor: 1.375,
  kcalTarget: 1650,
  proteinTarget: 115,
  waterTarget: 2600,
  stepsTarget: 10000,
  weeklyWorkoutTarget: 3,
  startWeight: 95.0,
  targetWeight: 75.0,
  fastingEnabled: true,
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
  title: '稳健保肌 · 三模式减脂计划',
  citation: '依据：Mifflin-St Jeor · ISSN 1.6g/kg · WHO 活动指南',
  updatedAt: '2026-12-20',
  waterSchedule: '晨起 350ml · 上午 500ml · 餐前各 300ml · 训练中 500ml · 睡前小口',
  mealPlan: [
    { slot: '早/首餐', suggestion: '双蛋100g + 无糖豆浆300ml + 全麦吐司60g', kcal: 380, protein: 26 },
    { slot: '午餐', suggestion: '食堂半饭120g + 两荤150g + 绿叶菜150g（过水去油）', kcal: 560, protein: 35 },
    { slot: '晚餐', suggestion: '清汤麻辣烫（蔬菜260g+鸡胸/瘦肉140g）或轻食盒380g', kcal: 480, protein: 38 },
  ],
  weekSchedule: [
    { day: '周一', modes: ['gym'], title: '推日·胸肩三头 + 爬坡15m', minutes: 55 },
    { day: '周二', modes: ['outdoor'], title: '操场慢跑 / 快走恢复', minutes: 35 },
    { day: '周三', modes: ['gym'], title: '拉日·背二头 + 椭圆机15m', minutes: 55 },
    { day: '周四', modes: [], title: '主动恢复 · 步数拉满 10k', minutes: 0 },
    { day: '周五', modes: ['gym', 'outdoor'], title: '腿臀分化 + 户外快走', minutes: 55 },
    { day: '周六', modes: ['home'], title: '居家核心 + 拉伸放松', minutes: 30 },
    { day: '周日', modes: [], title: 'Refeed 放纵餐日 · 稳瘦素', minutes: 0, isRefeed: true },
  ],
};

function createInitialState(): FitState {
  return {
    version: 3,
    days: {},
    weights: [
      { date: '2026-09-07', kg: 95.0 },
      { date: '2026-09-28', kg: 92.25 },
    ],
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

function diffDays(dateA: string, dateB: string): number {
  const a = new Date(dateA + 'T00:00:00').getTime();
  const b = new Date(dateB + 'T00:00:00').getTime();
  return Math.round((b - a) / 86400000);
}

export function useFitStore() {
  const [state, setState] = useState<FitState>(() => loadState());
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateStr());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [state]);

  const today = state.days[selectedDate] ?? emptyDay(selectedDate);

  const latestWeight = useMemo(() => {
    if (state.weights.length === 0) return state.settings.startWeight;
    return state.weights[state.weights.length - 1].kg;
  }, [state.weights, state.settings.startWeight]);

  const science = useMemo(
    () =>
      calcScienceProfile({
        heightCm: state.settings.heightCm,
        weightKg: latestWeight,
        age: state.settings.age,
        sex: state.settings.sex,
        activityFactor: state.settings.activityFactor,
      }),
    [
      state.settings.heightCm,
      state.settings.age,
      state.settings.sex,
      state.settings.activityFactor,
      latestWeight,
    ]
  );

  const updateDay = useCallback(
    (updater: (day: DayRecord) => DayRecord, date = selectedDate) => {
      setState((prev) => {
        const cur = prev.days[date] ?? emptyDay(date);
        return {
          ...prev,
          days: { ...prev.days, [date]: updater(cur) },
        };
      });
    },
    [selectedDate]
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
      }));
      return entry;
    },
    [updateDay]
  );

  const restoreMeal = useCallback(
    (entry: MealEntry) => {
      updateDay((day) => ({
        ...day,
        meals: [entry, ...day.meals.filter((m) => m.id !== entry.id)],
      }));
    },
    [updateDay]
  );

  const removeMeal = useCallback(
    (id: string) => {
      updateDay((day) => ({
        ...day,
        meals: day.meals.filter((m) => m.id !== id),
      }));
    },
    [updateDay]
  );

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
      met = 6.0
    ): WorkoutEntry => {
      const entry: WorkoutEntry = {
        id: uid(),
        modes,
        tags,
        minutes: Math.max(5, Math.round(minutes)),
        intensity,
        met,
        kcal: Math.max(15, Math.round(kcal)),
        time: getTimeStr(),
      };
      updateDay((day) => ({
        ...day,
        workouts: [entry, ...day.workouts],
      }));
      return entry;
    },
    [updateDay]
  );

  const restoreWorkout = useCallback(
    (entry: WorkoutEntry) => {
      updateDay((day) => ({
        ...day,
        workouts: [entry, ...day.workouts.filter((w) => w.id !== entry.id)],
      }));
    },
    [updateDay]
  );

  const removeWorkout = useCallback(
    (id: string) => {
      updateDay((day) => ({
        ...day,
        workouts: day.workouts.filter((w) => w.id !== id),
      }));
    },
    [updateDay]
  );

  const activateCheatMeal = useCallback(
    (label = '本周 Refeed 放纵餐') => {
      setState((prev) => {
        const cur = prev.days[selectedDate] ?? emptyDay(selectedDate);
        const already = cur.cheatUsed;
        return {
          ...prev,
          days: {
            ...prev.days,
            [selectedDate]: {
              ...cur,
              cheatUsed: true,
              meals: already
                ? cur.meals
                : [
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
            lastCheatDate: selectedDate,
          },
        };
      });
    },
    [selectedDate]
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
            cheatUsed: false,
            meals: cur.meals.filter((m) => !m.isCheat),
          },
        },
        settings: {
          ...prev.settings,
          lastCheatDate:
            prev.settings.lastCheatDate === selectedDate ? null : prev.settings.lastCheatDate,
        },
      };
    });
  }, [selectedDate]);

  const addPreset = useCallback((preset: Omit<QuickMealPreset, 'id'>) => {
    setState((prev) => ({
      ...prev,
      presets: [{ ...preset, id: uid() }, ...prev.presets],
    }));
  }, []);

  const logWeight = useCallback(
    (kg: number, date = selectedDate) => {
      const clean = Math.round(kg * 100) / 100;
      setState((prev) => {
        const filtered = prev.weights.filter((w) => w.date !== date);
        const next = [...filtered, { date, kg: clean }].sort((a, b) =>
          a.date.localeCompare(b.date)
        );
        return { ...prev, weights: next };
      });
    },
    [selectedDate]
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
      activePlan: patch.kcalTarget !== undefined && prev.activePlan.previousReview
        ? { ...prev.activePlan, previousReview: undefined } : prev.activePlan,
    }));
  }, []);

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
      if (typeof patch.eatStartHour === 'number') {
        nextSettings.eatStartHour = Math.max(5, Math.min(16, Math.round(patch.eatStartHour)));
        nextSettings.fastingEnabled = true;
      }
      if (typeof patch.eatEndHour === 'number') {
        nextSettings.eatEndHour = Math.max(15, Math.min(23, Math.round(patch.eatEndHour)));
        nextSettings.fastingEnabled = true;
      }

      const previousPlan = { ...prev.activePlan };
      delete previousPlan.previousReview;
      const nextPlan: ActivePlan = {
        ...prev.activePlan,
        reviewedOn: review ? getLocalDateStr() : prev.activePlan.reviewedOn,
        previousReview: review ? {
          plan: previousPlan,
          kcal: patch.kcalTarget === undefined ? undefined : prev.settings.kcalTarget,
        } : undefined,
        title: patch.title ?? prev.activePlan.title,
        citation: patch.citation ?? prev.activePlan.citation,
        updatedAt: getLocalDateStr(),
        mealPlan: patch.mealPlan ?? prev.activePlan.mealPlan,
        waterSchedule: patch.waterSchedule ?? prev.activePlan.waterSchedule,
        weekSchedule: patch.weekSchedule ?? prev.activePlan.weekSchedule,
      };

      return {
        ...prev,
        settings: nextSettings,
        activePlan: nextPlan,
      };
    });
  }, [science.safeKcalMin]);

  const undoReview = useCallback(() => {
    setState(prev => {
      const previous = prev.activePlan.previousReview;
      if (!previous) return prev;
      return {
        ...prev, activePlan: previous.plan,
        settings: previous.kcal === undefined ? prev.settings : {
          ...prev.settings, kcalTarget: Math.max(science.safeKcalMin, previous.kcal),
        },
      };
    });
  }, [science.safeKcalMin]);

  const resetForFreshStart = useCallback(() => {
    const todayStr = getLocalDateStr();
    setState((prev) => {
      const curWeight =
        prev.weights.length > 0 ? prev.weights[prev.weights.length - 1].kg : prev.settings.startWeight;
      return {
        ...prev,
        days: {},
        activePlan: { ...prev.activePlan, reviewedOn: undefined, previousReview: undefined },
        weights: [{ date: todayStr, kg: curWeight }],
        settings: {
          ...prev.settings,
          startWeight: curWeight,
          lastCheatDate: null,
        },
      };
    });
    setSelectedDate(todayStr);
  }, []);

  const exportJson = useCallback(() => {
    const now = new Date().toISOString();
    const nextState: FitState = {
      ...state,
      settings: { ...state.settings, lastBackupAt: now },
    };
    setState(nextState);
    return JSON.stringify(nextState, null, 2);
  }, [state]);

  const importJson = useCallback((raw: string): boolean => {
    try {
      const parsed = JSON.parse(raw) as FitState;
      if (!parsed || typeof parsed !== 'object' || !parsed.settings) return false;
      setState({
        version: 3,
        days: parsed.days ?? {},
        weights: Array.isArray(parsed.weights) ? parsed.weights : [],
        presets: Array.isArray(parsed.presets) ? parsed.presets : DEFAULT_PRESETS,
        settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
        activePlan: parsed.activePlan ?? DEFAULT_ACTIVE_PLAN,
      });
      return true;
    } catch {
      return false;
    }
  }, []);

  const summary = useMemo(() => {
    const kcalIn = today.meals.reduce((s, m) => s + (m.isCheat ? 0 : m.kcal), 0);
    const protein = Math.round(today.meals.reduce((s, m) => s + m.protein, 0) * 10) / 10;
    const waterMl = today.waterLogs.reduce((s, w) => s + w.effectiveMl, 0);
    const workoutKcal = today.workouts.reduce((s, w) => s + w.kcal, 0);
    const workoutMin = today.workouts.reduce((s, w) => s + w.minutes, 0);
    const stepsKcal = calcStepsKcal(today.steps, latestWeight);
    const activeBurn = workoutKcal + stepsKcal;
    const totalBurnEst = science.bmr + Math.round(science.bmr * 0.2) + activeBurn;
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
  }, [today, state.settings.kcalTarget, latestWeight, science.bmr]);

  const cheatStatus = useMemo(() => {
    const cycle = state.settings.cheatCycleDays || 7;
    const todayStr = selectedDate;
    const lastCheat = state.settings.lastCheatDate;
    let stamps = 0;

    if (today.cheatUsed) {
      return { stamps: cycle, cycle, unlocked: false, activeToday: true, daysLeft: cycle };
    }

    if (lastCheat && lastCheat < todayStr) {
      const elapsed = diffDays(lastCheat, todayStr);
      stamps = Math.min(cycle, Math.max(0, elapsed));
    } else {
      const allDates = Object.keys(state.days).sort();
      const recent = allDates.filter((d) => {
        const diff = diffDays(d, todayStr);
        if (diff < 0 || diff >= cycle) return false;
        const rec = state.days[d];
        const k = rec.meals.reduce((s, m) => s + m.kcal, 0);
        return (k > 0 && k <= state.settings.kcalTarget + 100) || rec.workouts.length > 0;
      });
      stamps = Math.min(cycle, recent.length);
    }

    const daysLeft = Math.max(0, cycle - stamps);
    return { stamps, cycle, unlocked: stamps >= cycle, activeToday: false, daysLeft };
  }, [
    state.days,
    state.settings.cheatCycleDays,
    state.settings.kcalTarget,
    state.settings.lastCheatDate,
    selectedDate,
    today.cheatUsed,
  ]);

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
      (d) => d.meals.reduce((s, m) => s + m.protein, 0) >= state.settings.proteinTarget
    ).length;
    const loggedKcalDays = list.filter((d) => d.meals.some((m) => !m.isCheat && m.kcal > 0));
    const avgKcal =
      loggedKcalDays.length > 0
        ? Math.round(
            loggedKcalDays.reduce(
              (sum, d) => sum + d.meals.reduce((s, m) => s + (m.isCheat ? 0 : m.kcal), 0),
              0
            ) / loggedKcalDays.length
          )
        : 0;
    return { list, workoutDays, waterHitDays, proteinHitDays, avgKcal };
  }, [selectedDate, state.days, state.settings.proteinTarget, state.settings.waterTarget]);

  const needsBackup = useMemo(() => {
    const hasData = Object.keys(state.days).length > 0;
    if (!hasData) return false;
    if (!state.settings.lastBackupAt) return Object.keys(state.days).length >= 3;
    const days = (Date.now() - new Date(state.settings.lastBackupAt).getTime()) / 86400000;
    return days >= 7;
  }, [state.days, state.settings.lastBackupAt]);

  const getTodayMarkdownRow = useCallback(() => {
    const mmdd = selectedDate.slice(5);
    const wEntry = state.weights.find((w) => w.date === selectedDate);
    const weightStr = wEntry ? `${wEntry.kg}` : '—';
    const mealText = today.cheatUsed
      ? 'Refeed 放纵餐 ✨'
      : today.meals.length > 0
        ? `~${summary.kcalIn} kcal（${today.meals.map((m) => m.name).slice(0, 4).join(' / ')}）`
        : '—';
    const actParts: string[] = [];
    if (today.steps > 0) actParts.push(`${today.steps} 步`);
    if (today.workouts.length > 0) {
      actParts.push(
        today.workouts.map((w) => `${w.tags.slice(0, 2).join('+')} ${w.minutes}m`).join(' / ')
      );
    }
    const actStr = actParts.length > 0 ? actParts.join(' + ') : '—';
    const note = `蛋白 ${summary.protein}g · 喝水 ${summary.waterMl}ml · 缺口 ${summary.netDeficit}`;
    return `| ${mmdd} | ${weightStr} | ${mealText} | ${actStr} | ${note} |`;
  }, [selectedDate, state.weights, summary, today]);

  return {
    state,
    selectedDate,
    setSelectedDate,
    today,
    latestWeight,
    science,
    summary,
    cheatStatus,
    weeklyStats,
    needsBackup,
    addMeal,
    restoreMeal,
    removeMeal,
    addWater,
    undoLastWater,
    setSteps,
    addWorkout,
    restoreWorkout,
    removeWorkout,
    activateCheatMeal,
    cancelCheatMeal,
    addPreset,
    logWeight,
    updateSettings,
    applyScienceTargets,
    applyPlanPatch,
    undoReview,
    resetForFreshStart,
    exportJson,
    importJson,
    getTodayMarkdownRow,
  };
}

export type PresetCategoryOption = PresetCategory;
