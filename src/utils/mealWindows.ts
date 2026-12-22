import type {DayRecord} from '../types';

export function intakeText(day:DayRecord,totals:{kcalIn:number;protein:number}){
  const meals=day.meals.filter(m=>!m.demo&&!m.isCheat);
  const lines:string[]=[];
  if(meals.length)lines.push('餐食明细约 '+totals.kcalIn+' kcal，蛋白质约 '+Math.round(totals.protein)+' g');
  if(day.brief)lines.push('简记'+(day.brief.kcal?'约 '+day.brief.kcal+' kcal':'份量未知'));
  if(day.cheatUsed)lines.push('弹性餐日');
  if(!lines.length)lines.push('暂无餐量记录');
  if(!meals.length || day.brief || day.cheatUsed || day.dietLog!=='完整' || meals.some(m=>m.parts?.some(p=>p.uncertain)))
    lines.push('全天摄入未核实');
  return lines.join('，');
}

// Heuristic for fragmented entries, not a nutrition rule. Anchor each
// window to its first item, so sipping or snacking cannot chain all day.
export function eatingWindows(meals:readonly {time?:string}[]){
  const times=meals.flatMap(({time})=>{
    const m=/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(time??'');
    return m?[Number(m[1])*60+Number(m[2])]:[];
  }).sort((a,b)=>a-b);
  let start=-Infinity,count=0;
  for(const minute of times)if(minute-start>=90){
    start=minute;
    count++;
  }
  return count;
}
