import type { DayRecord, MealEntry } from '../types';

export function newestMeals(meals: MealEntry[]) {
  return [...meals].sort((a,b) => (b.time ?? '').localeCompare(a.time ?? ''));
}

// One inverse operation per toast. Feedback remains independent of nutrition edits.
export function mealSnapshot(day:DayRecord, id:string) {
  const index=day.meals.findIndex(m=>m.id===id);
  return {id,index,entry:day.meals[index],dietLog:day.dietLog};
}

export function undoMeal(day:DayRecord, before:ReturnType<typeof mealSnapshot>):DayRecord {
  const {id,index,entry}=before;
  const current=day.meals.find(m=>m.id===id);
  const meals=day.meals.filter(m=>m.id!==id);
  if(entry) meals.splice(index,0,current && current.fullness!==entry.fullness ? {...entry,fullness:current.fullness} : entry);
  const restore=!day.dietLog && !day.brief && !day.cheatUsed && before.dietLog==='完整';
  return {...day,meals,dietLog:restore?'完整':day.dietLog};
}

export function portionBase(name: string) {
  const match = /^(.+?)\s+([1-9]\d{0,3})\s*(?:g|克)$/i.exec(name.trim());
  return match && !/\d\s*(?:g|克)/i.test(match[1]) ?
    { label: match[1], grams: Number(match[2]) } : null;
}

export function scaleMeal(meal: MealEntry, grams: number) {
  const base = portionBase(meal.name);
  if (!base || !Number.isInteger(grams) || grams < 1 || grams > 9999) return;
  const scale = (value: number) => Math.round(value * grams * 10 / base.grams) / 10;
  return {
    name: grams === base.grams ? meal.name : base.label + ' ' + grams + 'g',
    kcal: Math.round(meal.kcal * grams / base.grams),
    protein: scale(meal.protein),
    carb: meal.carb == null ? undefined : scale(meal.carb),
    fat: meal.fat == null ? undefined : scale(meal.fat),
  };
}

export function customNutrition(grams: string, kcal: string, protein: string) {
  const g = Number(grams), k = Number(kcal), p = Number(protein);
  if (!Number.isInteger(g) || g < 1 || g > 9999) return '请填写 1–9999 的整数克数';
  if (!Number.isFinite(k) || Math.round(k) < 1 || k > 9999) return '请检查这份餐食的总热量';
  if (!protein.trim()) return '请填写蛋白质，确实没有可填 0';
  if (!Number.isFinite(p) || p < 0 || p > g) return '蛋白质克数应在 0 和总重量之间';
  return { grams: g, kcal: Math.round(k), protein: Math.round(p * 10) / 10 };
}
