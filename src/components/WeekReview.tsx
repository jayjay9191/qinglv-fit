import {useState} from 'react';
import {ChevronLeft,ChevronRight,ChevronDown} from 'lucide-react';
import type {PlanReview} from '../utils/adaptiveCoach';
import type {AppSettings} from '../types';

const short=(date:string)=>date.slice(5).replace('-','/');
type Days=PlanReview['weeksLog'][number]['days'];
function groups(days:Days){
  const moves=new Map<string,number>();
  for(const {lifts} of days)for(const {name,sets} of lifts) moves.set(name,(moves.get(name)??0)+sets);
  return {moves:[...moves],total:[...moves.values()].reduce((a,b)=>a+b,0)};
}

export function WeekReview({review,settings,onDay,selectedDate}:{selectedDate:string;review:PlanReview;settings:AppSettings;onDay:(date:string)=>void}){
  const [week,setWeek]=useState(()=>Math.max(0,review.weeksLog.findIndex(w=>w.days.some(d=>d.date===selectedDate))));
  const [index,select]=useState(()=>{
    const i=review.weeksLog[week].days.findIndex(d=>d.date===selectedDate);
    return i<0?6:i;
  });
  const {days,stats,coverage,social}=review.weeksLog[week];
  const day=days[index];
  const max=Math.max(1,...days.map(d=>d.kcal??0));
  const logged=days.filter(d=>d.eligible).length;
  const pending=days.filter(d=>d.status==='待核量'||d.status==='待核对');
  const training=groups(days);
  const prior=groups(review.weeksLog[week+1]?.days??[]);
  const change=(i:number)=>{setWeek(i);select(6)};
  return <section className="lux-card rounded-[24px] px-4 pb-3 pt-2 text-xs text-slate-600">
    <div className="flex items-center justify-between">
      <h3 className="font-bold text-sm text-slate-950">一周回顾</h3>
      <div className="flex items-center tabular-nums">
        <button className="tactile grid size-11 place-items-center disabled:opacity-25" aria-label="前一周" disabled={week===3} onClick={()=>change(week+1)}><ChevronLeft size={16}/></button>
        {short(days[0].date)} – {short(days[6].date)}
        <button className="tactile -mr-3 grid size-11 place-items-center disabled:opacity-25" aria-label="后一周" disabled={!week} onClick={()=>change(week-1)}><ChevronRight size={16}/></button>
      </div>
    </div>
    <div className="grid grid-cols-4 text-center text-[11px]">
      {[[logged?logged+' 天日均':'多餐日均',stats.avgKcal??'—','kcal'],['蛋白达标',stats.proteinHitDays,'天'],['喝水达标',stats.waterHitDays,'天'],['训练记录',stats.workoutDays+'/'+settings.weeklyWorkoutTarget,'天']].map(([label,value,unit])=>
        <div key={label}>{label}<div><b className="mono text-base text-slate-950">{value}</b> {unit}</div></div>)}
    </div>
    <div className="fit-arrive mt-3 grid grid-cols-7" key={week}>
      {days.map((d,i)=><button key={d.date} aria-label={d.date+' '+d.status} aria-pressed={i===index} onClick={()=>select(i)}
        className="tactile flex flex-col items-center rounded-xl py-1.5 transition-colors aria-pressed:bg-emerald-50 aria-pressed:font-bold aria-pressed:text-emerald-900">
        <span className="flex h-12 w-4 items-end rounded-md bg-slate-50">
          <span className={'w-full rounded-md '+(d.eligible?'bg-emerald-500':d.kcal?'bg-amber-400':'border border-dashed border-slate-300')} style={{height:d.kcal?Math.max(4,48*d.kcal/max):48}}/>
        </span>
        <span className="my-1">{Number(d.date.slice(-2))}</span>
        <span className={'size-1.5 rounded-full '+(d.minutes?'bg-blue-500':'')}/>
      </button>)}
    </div>
    <div className="my-2 flex justify-center gap-3 text-[11px]">
      <span><i className="inline-block size-2 rounded-sm bg-emerald-500"/> 多餐计入均值</span>
      <span><i className="inline-block size-2 rounded-sm bg-amber-400"/> 未计入</span>
      <span><i className="inline-block size-2 rounded-full bg-blue-500"/> 训练</span>
    </div>
    {coverage&&<p className="mb-2 text-center text-[11px] leading-4">{social?'简记或弹性餐 '+social+' 天 · ':''}{coverage}</p>}
    <button className="tactile flex w-full items-center justify-between rounded-2xl bg-slate-50 p-3 text-left" onClick={()=>onDay(day.date)}>
      <span key={day.date} className="fit-arrive min-w-0 leading-5" aria-live="polite">
        <b className="block text-slate-900">{short(day.date)} · {day.status}{day.minutes>0?' · 训练 '+day.minutes+' 分钟':''}</b>
        {day.brief?<span className="block">{day.brief.label} · {day.brief.kcal?'简记约 '+day.brief.kcal+' kcal':'份量未知'}</span>:null}
        {day.kcal!==null?'已记约 '+Math.round(day.kcal)+' kcal'+(day.brief?'（含简记）':' · 蛋白 '+Math.round(day.protein)+' g'):day.brief?'未估算热量':'暂无餐量数据'}
        {day.lifts.length>0&&<span className="block">{groups([day]).moves.map(([n,v])=>n+' '+v+'组').join(' · ')}</span>}
      </span>
      <span className="flex shrink-0 items-center font-semibold text-emerald-800">查看当天<ChevronRight size={14}/></span>
    </button>
    {pending.length>0&&<button type="button" onClick={()=>{
      const next=pending.find(d=>d.date>day.date)??pending[0];
      if(day===next)onDay(next.date);
      else select(days.indexOf(next));
    }} className="tactile flex min-h-11 w-full items-center justify-between border-b border-slate-100 text-emerald-800">
      <span>{pending.length} 天待核对 · 确认餐量和漏记</span><b className="flex items-center">{pending.length===1?'去核对':'下一天'}<ChevronRight size={14}/></b>
    </button>}
    {training.total>0&&<details className="group mt-1">
      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between">
        <b>力量训练 · 已记 {training.total} 组</b>
        <span className="flex items-center gap-1">{prior.total?'前一周 '+prior.total+' 组':'查看动作'}<ChevronDown size={14} className="group-open:rotate-180"/></span>
      </summary>
      <div className="fit-arrive pb-2">
        <p className="mb-1 text-[11px]">四周组数 · 从早到晚，横线代表未记录</p>
        {training.moves.map(([name,sets])=>{
          const counts=review.weeksLog.map(w=>w.days.reduce((n,d)=>n+d.lifts.filter(l=>l.name===name).reduce((a,l)=>a+l.sets,0),0));
          return <div key={name} className="flex min-h-9 items-center gap-1">
            <span className="min-w-0 flex-1 truncate">{name}</span>
            {[3,2,1,0].map(i=><span key={i} className={'mono grid h-7 w-8 place-items-center rounded-lg '+(i===week?'bg-emerald-100 font-semibold text-emerald-900':'bg-slate-50')}>{counts[i]||'—'}</span>)}
            <b className="w-12 text-right">{sets} 组</b>
          </div>;
        })}
      </div>
    </details>}
  </section>
}
