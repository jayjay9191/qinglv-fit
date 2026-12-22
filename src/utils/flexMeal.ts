import type {FitState} from '../types';

export function flexStatus(state:FitState,date:string){
  const cycle=7;
  const used=Object.keys(state.days).filter(k=>state.days[k].cheatUsed);
  if(state.settings.lastCheatDate)used.push(state.settings.lastCheatDate);
  const distance=(key:string)=>Math.round((Date.parse(date)-Date.parse(key))/86400000);
  const activeToday=!!state.days[date]?.cheatUsed;
  const blocked=used.some(k=>Math.abs(distance(k))<cycle);
  const previous=used.filter(k=>k<date).sort().at(-1);
  const stamps=activeToday?cycle:previous?Math.min(cycle,distance(previous)):
    Object.keys(state.days).filter(k=>{
      if(distance(k)<0 || distance(k)>=cycle)return false;
      const rec=state.days[k];
      const kcal=rec.meals.reduce((n,m)=>n+(m.demo||m.isCheat?0:m.kcal),0);
      return (kcal>0 && kcal<=state.settings.kcalTarget+100)||rec.workouts.length>0;
    }).length;
  const daysLeft=blocked?Math.max(0,...used.map(distance).filter(n=>n>=0 && n<cycle).map(n=>cycle-n)):cycle-stamps;
  return {cycle,stamps,activeToday,blocked,unlocked:!blocked&&stamps>=cycle,daysLeft};
}
