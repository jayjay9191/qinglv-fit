import { newestMeals } from './diary.ts';
import type { MealEntry, MealPart, FitState } from '../types';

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


function minute(time:string){
  const m=/^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(time);
  return m ? +m[1]*60 + +m[2] : NaN;
}

// A shortcut, never an inferred log. Keep each group anchored to its first item.
export function repeatMeal(days:FitState['days'],date:string,time:string,paused=false){
  const at=minute(time);
  const target=days[date];
  const timestamp=Date.parse(date);
  if(paused || !Number.isFinite(timestamp) || !Number.isFinite(at) || target?.brief || target?.cheatUsed ||
    target?.meals.some(m=>!m.demo && Math.abs(minute(m.time)-at)<=90))return;
  for(let offset=1;offset<=7;offset++){
    const key=new Date(timestamp-offset*86400000).toISOString().slice(0,10);
    const day=days[key];
    if(!day || day.brief || day.cheatUsed || day.dietLog==='漏记')continue;
    const groups:MealEntry[][]=[];
    const entries=day.meals.filter(m=>!m.demo && Number.isFinite(minute(m.time)))
      .sort((a,b)=>minute(a.time)-minute(b.time));
    for(const entry of entries){
      const last=groups.at(-1);
      if(last && minute(entry.time)-minute(last[0].time)<=45)last.push(entry);
      else groups.push([entry]);
    }
    const distance=(group:MealEntry[])=>Math.abs(minute(group[0].time)-at);
    const group=groups.sort((a,b)=>distance(a)-distance(b))[0];
    if(!group || distance(group)>90 || group.some(m=>m.isCheat || !m.parts?.length || !Number.isFinite(m.kcal) || m.kcal<=0 || !Number.isFinite(m.protein) ||
      m.parts.some(part=>!validPart(part) || part.uncertain)))continue;
    // Check each entry separately so opposite manual corrections cannot cancel out.
    if(group.some(m=>{
      const kcal=m.parts!.reduce((n,p)=>n+p.grams*p.kcalPer100g/100,0);
      const protein=m.parts!.reduce((n,p)=>n+p.grams*p.proteinPer100g/100,0);
      return Math.abs(kcal-m.kcal)>1 || Math.abs(protein-m.protein)>0.100001;
    }))continue;
    const parts=group.flatMap(m=>m.parts!.map(part=>({...part,corrected:false})));
    if(parts.length>12)continue;
    const total=(field:'kcalPer100g'|'proteinPer100g'|'carbPer100g'|'fatPer100g')=>
      parts.reduce((sum,p)=>sum+p.grams*p[field]/100,0);
    const kcal=Math.round(total('kcalPer100g'));
    const protein=Math.round(total('proteinPer100g')*10)/10;
    if(kcal<1)continue;
    const name=parts.map(p=>p.name+p.grams+'g').join(' + ');
    const meal:MealEntry={id:group[0].id,name,parts,time:group[0].time,kcal,protein,
      carb:Math.round(total('carbPer100g')*10)/10,fat:Math.round(total('fatPer100g')*10)/10};
    return {label:offset===1?'昨天':key.slice(5),meal};
  }
}
