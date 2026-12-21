import type { IntensityLevel, Sex } from './utils/science';

export type DrinkType = 'water' | 'coffee' | 'tea';

export type WorkoutMode = 'home' | 'outdoor' | 'gym';

export type PresetCategory = 'canteen' | 'store' | 'breakfast' | 'custom';

export interface MealPart {
  name: string;
  grams: number;
  kcalPer100g: number;
  proteinPer100g: number;
  carbPer100g: number;
  fatPer100g: number;
  corrected?: boolean;
}

export interface MealEntry {
  demo?: boolean;
  parts?: MealPart[];
  id: string;
  name: string;
  kcal: number;
  protein: number;
  carb?: number;
  fat?: number;
  time: string;
  isCheat?: boolean;
}

export interface WaterEntry {
  id: string;
  ml: number;
  effectiveMl: number;
  drinkType: DrinkType;
  time: string;
}

export interface WorkoutEntry {
  id: string;
  modes: WorkoutMode[];
  tags: string[];
  minutes: number;
  intensity: IntensityLevel;
  met: number;
  kcal: number;
  time: string;
}

export interface DayRecord {
  date: string;
  meals: MealEntry[];
  waterLogs: WaterEntry[];
  steps: number;
  workouts: WorkoutEntry[];
  cheatUsed: boolean;
}

export interface WeightEntry {
  date: string;
  kg: number;
}

export interface QuickMealPreset {
  id: string;
  name: string;
  grams: number;
  portionNote?: string;
  kcal: number;
  protein: number;
  category: PresetCategory;
  emoji: string;
}

export interface AppSettings {
  heightCm: number;
  age: number;
  sex: Sex;
  activityFactor: number;
  kcalTarget: number;
  proteinTarget: number;
  waterTarget: number;
  stepsTarget: number;
  weeklyWorkoutTarget: number;
  startWeight: number;
  targetWeight: number;
  fastingEnabled: boolean;
  eatStartHour: number;
  eatEndHour: number;
  soundEnabled: boolean;
  lastBackupAt: string | null;
  cheatCycleDays: number;
  lastCheatDate: string | null;
  aiBaseUrl?: string;
  aiModel?: string;
  aiApiKey?: string;
  visionBaseUrl?: string;
  visionModel?: string;
  visionApiKey?: string;
}

export interface DayScheduleItem {
  day: string; // 周一..周日
  modes: WorkoutMode[]; // empty means rest/refeed
  title: string;
  minutes: number;
  isRefeed?: boolean;
}

export interface MealPlanItem {
  slot: string; // 早 / 午 / 晚
  suggestion: string;
  kcal: number;
  protein: number;
}

export interface ActivePlan {
  reviewedOn?: string;
  previousReview?: {
    plan: Omit<ActivePlan, 'previousReview'>;
    kcal?: number;
  };
  title: string;
  citation: string;
  updatedAt: string;
  mealPlan: MealPlanItem[];
  waterSchedule: string;
  weekSchedule: DayScheduleItem[];
}

export interface PlanPatch {
  title?: string;
  citation?: string;
  kcalTarget?: number;
  proteinTarget?: number;
  waterTarget?: number;
  stepsTarget?: number;
  weeklyWorkoutTarget?: number;
  eatStartHour?: number;
  eatEndHour?: number;
  mealPlan?: MealPlanItem[];
  waterSchedule?: string;
  weekSchedule?: DayScheduleItem[];
}

export interface FitState {
  version: number;
  days: Record<string, DayRecord>;
  weights: WeightEntry[];
  presets: QuickMealPreset[];
  settings: AppSettings;
  activePlan: ActivePlan;
}

export type CompactFood = [string, number, number, number, number, string?];
