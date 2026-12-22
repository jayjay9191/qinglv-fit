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
  uncertain?: boolean;
}

export type Fullness='还饿'|'刚好'|'有点撑';
export interface MealEntry {
  fullness?:Fullness;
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

export interface Lift {
  reserve?: '0–1'|'2+'|'变形';
  name: string;
  kg: number;
  reps: number;
  sets: number;
}

export interface StrengthDraft {
  recap?: { minutes: string; effort?: WorkoutEntry['effort'] };
  extras?: string[];
  started: number;
  restUntil: number;
  mode: 'home'|'gym';
  names: string[];
  rounds: number;
  goalMinutes: number;
  completed: Lift[];
}

export interface WorkoutEntry {
  effort?: '轻松'|'适中'|'吃力';
  lifts?: Lift[];
  id: string;
  modes: WorkoutMode[];
  tags: string[];
  minutes: number;
  intensity: IntensityLevel;
  met: number;
  kcal: number;
  time: string;
}

export type Feeling = '轻松' | '一般' | '疲劳' | '很饿';

export type BriefMeal={label:'正常吃了'|'外食聚餐'|'吃了夜宵'|'记不清了';kcal?:number};
export interface CheckIn {
  brief?:BriefMeal;
  restToday?: boolean;
  dietLog?: '完整'|'漏记';
  waist?: number;
  poorSleep?: boolean;
  sore?: '上肢'|'下肢'|'腰腹'|'全身';
}
export interface DayRecord extends CheckIn {
  strengthDraft?: StrengthDraft;
  feeling?: Feeling;
  hungerHour?: number;
  journal?: string;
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

export type Scene = 'home' | 'campus' | 'gym' | 'travel' | 'busy';
export interface AppSettings {
  dumbbell?: boolean;
  excludedMoves?: string[];
  ignoreHistory?: boolean;
  mealSource?: 'family' | 'canteen' | 'delivery';
  wakeHour?: number;
  sessionLimit?: number;
  profileMode?: 'guided' | 'journal';
  scene?: Scene;
  pace?: 'maintain' | 'gentle' | 'steady';
  experience?: 'new' | 'regular';
  foodBudget?: 'simple' | 'varied';
  lowImpact?: boolean;
  avoidFoods?: string;
  workoutTime?: string;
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
  moves?:string[];
  note?:string;
  day: string; // 周一..周日
  modes: WorkoutMode[]; // empty means rest/refeed
  title: string;
  minutes: number;
  isRefeed?: boolean;
}

export interface MealPlanItem {
  parts?: MealPart[];
  slot: string; // 早 / 午 / 晚
  suggestion: string;
  kcal: number;
  protein: number;
}

export interface ActivePlan {
  startedOn?: string;
  history?: {date:string; reason:string; kcal:number}[];
  reviewedOn?: string;
  maintenanceSince?: string;
  previousReview?: {
    plan: Omit<ActivePlan, 'previousReview'>;
    kcal?: number;
    pace?: AppSettings['pace'];
  };
  title: string;
  citation: string;
  updatedAt: string;
  mealPlan: MealPlanItem[];
  waterSchedule: string;
  weekSchedule: DayScheduleItem[];
}

export interface PlanPatch {
  maintenance?: boolean;
  reason?: string;
  scene?: Scene;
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
