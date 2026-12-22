import { newestMeals } from './diary.ts';
import type { MealEntry, MealPart } from '../types';

// Keep preparation qualifiers. Only explicitly equivalent rice names share a portion.
export function foodKey(name: string) {
  const key = name.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  return /^(熟白米饭|熟米饭|米饭|白米饭|米饭\(熟\)|白米饭\(熟\))$/.test(key) ? '熟米饭' : key;
}

export function mealMemory(meals: MealEntry[]) {
  const portions = new Map<string, number>();
  const recent: MealEntry[] = [];
  const seen = new Set<string>();
  for (const meal of meals) {
    if (meal.demo || meal.isCheat || meal.parts?.some(p=>p.uncertain)) continue;
    const parts = meal.parts;
    if (Array.isArray(parts) && parts.length && parts.every(validPart)) {
      const key = JSON.stringify(parts.map(part => foodKey(part.name)).sort());
      if (!seen.has(key) && recent.length < 4) recent.push(meal);
      seen.add(key);
      for (const part of parts) {
        const food = foodKey(part.name);
        if (part.corrected && !portions.has(food)) portions.set(food, part.grams);
      }
    }
  }
  return { portions, recent };
}

export function validPart(part: MealPart) {
  return typeof part?.name === 'string' && Number.isInteger(part.grams) && part.grams > 0 && part.grams <= 9999 &&
    [part.kcalPer100g, part.proteinPer100g, part.carbPer100g, part.fatPer100g].every(n => Number.isFinite(n) && n >= 0);
}

export function usualMeals(days:import('../types').FitState['days'],date:string){
  const combinations=new Map<string,{parts:MealPart[];count:number;time:string;comfortable:number;rated:number}>();
  for(const key of Object.keys(days).filter(k=>k<date && Date.parse(date)-Date.parse(k)<=56*86400000).sort().reverse()){
    const d=days[key];
    if(d.brief || d.cheatUsed || d.dietLog==='漏记')continue;
    const seen=new Set<string>();
    for(const m of d.meals){
      if(m.isCheat||m.demo||m.parts?.some(p=>p.uncertain)||!m.parts?.length||!m.parts.every(validPart))continue;
      const id=m.parts.map(p=>foodKey(p.name)).sort().join('|');
      if(seen.has(id))continue;
      seen.add(id);
      const prior=combinations.get(id);
      const row=prior??{parts:m.parts,count:0,time:m.time,comfortable:0,rated:0};
      row.count++;
      if(m.fullness)row.rated++;
      if(m.fullness==='刚好')row.comfortable++;
      combinations.set(id,row);
    }
  }
  return [...combinations.values()].filter(m=>m.count>=2).sort((a,b)=>b.count-a.count).slice(0,6);
}


export function diarySuggestions(days:import('../types').FitState['days'], date:string, paused=false){
  const list=paused?[]:Object.keys(days)
    .filter(key=>key<=date && Date.parse(date)-Date.parse(key)<=56*86400000)
    .sort().reverse().flatMap(key=>newestMeals(days[key].meals))
    .filter(m=>!m.demo && !m.isCheat && m.kcal>0 && !m.parts?.some(p=>p.uncertain));
  const seen=new Set<string>();
  const recentMeals:MealEntry[]=[];
  for(const meal of list){
    if(seen.has(meal.name))continue;
    seen.add(meal.name);
    recentMeals.push(meal);
    if(recentMeals.length===4)break;
  }
  return {memory:mealMemory(list),recentMeals};
}
