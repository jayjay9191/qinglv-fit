import {useState} from 'react';
import {ArrowUpRight, ChevronDown, ChevronRight, SlidersHorizontal} from 'lucide-react';
import type {CoachInput,CoachSnapshot} from '../utils/coach';
import type {CheckIn,Feeling} from '../types';
import {CoachAvatar} from './CoachAvatar';

type Props={
  input:CoachInput; snapshot:CoachSnapshot; act:()=>void; review:()=>void;
  feel:(value?:Feeling)=>void; check:(v:CheckIn)=>void;
};
export function TodayCoach({input,snapshot,act,review,feel,check}:Props){
  const [expanded,expand]=useState(false);
  const {today,isToday}=input;
  const {focus:f}=snapshot;
  const status=today.feeling??(today.poorSleep?'没睡好':today.sore?today.sore+'酸痛':'反馈');
  const tint=f.attention?'text-amber-800':'text-emerald-800';
  const chip='tactile h-10 flex-1 rounded-xl bg-white text-xs font-medium aria-pressed:bg-emerald-700 aria-pressed:text-white';
  const workout=f.priority==='workout';
  return <section className="coach-card animate-card-in relative rounded-[24px] p-3.5" aria-label="私教跟进">
    <div className="flex items-center gap-3">
      <button aria-label="查看私教判断依据" aria-expanded={expanded} className="tactile shrink-0" onClick={()=>expand(!expanded)}>
        <CoachAvatar size={45} mood={snapshot.bannerSeverity}/>
      </button>
      <div className="min-w-0 flex-1">
        <div className={'flex items-center gap-1.5 text-[11px] font-semibold '+tint}>
          <span>轻律私教</span><span aria-hidden>·</span><span>{isToday?input.review.journey.phase:'历史记录'}</span>
        </div>
        <h2 className="mt-0.5 text-[16px] font-bold leading-[1.35] tracking-tight">{isToday?f.title:today.date}</h2>
      </div>
      <button className="tactile flex min-h-10 shrink-0 items-center gap-1 rounded-full px-1 text-[11px] font-medium text-slate-600"
        aria-label="反馈与依据" aria-expanded={expanded} onClick={()=>expand(!expanded)}>
        {isToday?status:'依据'}<ChevronDown size={14} className={'transition-transform '+(expanded?'rotate-180':'')}/>
      </button>
    </div>
    <p className="fit-arrive mt-2.5 text-balance text-[13px] leading-[1.55] text-slate-700" key={f.detail} role="status">{f.detail}</p>
    {expanded && <div className="fit-arrive mt-2.5 rounded-2xl bg-slate-50 p-2.5 text-xs leading-5 text-slate-600">
      {isToday && <div className="mb-2 flex gap-1">
        {(['很饿','疲劳'] as const).map(v=><button key={v} className={chip} aria-pressed={today.feeling===v}
          onClick={()=>feel(today.feeling===v?undefined:v)}>{v}</button>)}
        {!today.workouts.length && !today.strengthDraft && <button className={chip} aria-pressed={!!today.restToday}
          onClick={()=>check({restToday:!today.restToday})}>{today.restToday?'取消休息':'今天休息'}</button>}
      </div>}
      <p>{f.why}</p>
      <div className="mt-1 text-[11px]">本机按记录更新 · <a className="inline-flex items-center underline underline-offset-2"
        href={workout?'https://www.mayoclinic.org/healthy-lifestyle/fitness/basics/strength-training/hlv-20049447':'https://www.nhc.gov.cn/wjw/ylyjs/202412/b3d40e0141834897808ce6c9dce76a60/files/1736390749000_59785.pdf#page=7'}
        target="_blank" rel="noreferrer">{workout?'训练与恢复':'体重管理指导原则'}<ArrowUpRight size={11}/></a></div>
    </div>}
    <div className="mt-2.5 flex items-center gap-2">
      <button className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 text-xs font-semibold ${f.action==='meal'?'apple-btn-tinted':'apple-btn-primary'}`} onClick={act}>{f.label}<ChevronRight size={14}/></button>
      <button className="tactile ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-full bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-800" onClick={review}>
        <SlidersHorizontal size={13}/>{f.action==='review'?'今日建议':'调整计划'}{input.review.patch&&f.action!=='review'&&<span className="size-1.5 rounded-full bg-emerald-600"/>}
      </button>
    </div>
  </section>;
}
