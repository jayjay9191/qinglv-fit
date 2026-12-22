import { useState } from 'react';
import { CalendarPlus, Check, ChevronDown, RefreshCw, ArrowRight } from 'lucide-react';
import type { ActivePlan, DayScheduleItem, MealPlanItem } from '../types';
import type { CoachInput } from '../utils/coach';
import { getTodaySchedule, mealChoices, trainingCue } from '../utils/coach';
import { patterns } from '../utils/routine';
import { mealSource, menu, sources, portionPreview } from '../utils/plans';

const guide='https://www.nhc.gov.cn/wjw/ylyjs/202412/b3d40e0141834897808ce6c9dce76a60/files/1736390749000_59785.pdf#page=9';
const activity='https://www.cdc.gov/physical-activity-basics/adding-adults/what-counts.html';

function saveReview(date:string){
  const day=date.replaceAll('-','');
  const stamp=new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z';
  const data=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Qinglv//Fit//ZH','BEGIN:VEVENT',
    'UID:check-'+day+'@qinglv.local','DTSTAMP:'+stamp,'DTSTART:'+day+'T200000','DTEND:'+day+'T201000',
    'SUMMARY:轻律周复盘','BEGIN:VALARM','TRIGGER:-PT10M','ACTION:DISPLAY','DESCRIPTION:轻律周复盘',
    'END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([data],{type:'text/calendar;charset=utf-8'}));
  a.download='轻律复盘-'+date+'.ics';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}

export function Journey({input,plan}:{input:CoachInput;plan:ActivePlan}) {
  const {journey:j,recap,weeksLog,budgetReview,quality,follow}=input.review;
  const labels=['适应','减脂','巩固','维持'];
  const history=plan.history??[];
  return <details className="group rounded-2xl bg-[#ecf9f3] px-3.5 text-xs text-[#125845]">
    <summary className="cursor-pointer list-none py-3">
      <div className="flex items-center justify-between"><strong className="text-[15px]">{j.phase} · 第 {j.dayNo} 天</strong>
        <span className="flex items-center gap-1 text-[11px]">{j.remaining?'观察还剩 '+j.remaining+' 天':j.nextCheck.slice(5).replace('-','/')+' 复盘'}
          <ChevronDown size={14} className="transition-transform group-open:rotate-180"/></span>
      </div>
      <div className="my-2.5 flex gap-1" aria-hidden>{labels.map((label,i)=>
        <span key={label} className={'h-1 flex-1 rounded-full '+(i===j.step?'fit-grow bg-emerald-600':'bg-emerald-900/10')}/>)}</div>
      <div className="fit-arrive space-y-1 leading-5" key={recap.summary+recap.nextStep} aria-live="polite">
        <div className="flex items-center justify-between gap-1">
          <b className="mono text-[14px]">{budgetReview.budget} kcal <span className="text-[11px] font-medium">· {budgetReview.decision}</span></b>
          <span className="text-[11px]">校准可用 {quality.verifiedWeek}/7 天</span>
        </div>
        <p>{recap.summary}</p>
        <p className="flex items-start gap-1.5"><span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-emerald-600"/><strong>{recap.nextStep}</strong></p>
      </div>
    </summary>
    <div className="fit-arrive space-y-2 border-t border-emerald-900/10 pb-3 pt-2 text-[11px] leading-5">
      {follow.stage && <div className="py-1">
        <div className="flex justify-between"><b>下一站 · {follow.stage.kg} kg</b><span>按周均重 · 全程 {follow.stage.percent}%</span></div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-emerald-900/10"><div className="fit-grow h-full rounded-full bg-emerald-600" style={{width:follow.stage.percent+'%'}}/></div>
      </div>}
      <div className="rounded-xl bg-white/80 p-2.5">
        <b>预算依据{recap.rate!==null?' · 周均重变化 '+(recap.rate>0?'+':'')+recap.rate+'%':''}</b>
        {budgetReview.reason!==recap.nextStep && <p>{budgetReview.reason}</p>}
        {follow.movement && !recap.nextStep.includes(follow.movement) && <p>{follow.movement}</p>}
        <p>可用日需确认记全、餐次相隔至少 90 分钟、无待核量且达到参考下限。{budgetReview.recoveryDays>0?'近 7 天有 '+budgetReview.recoveryDays+' 天反馈饥饿、疲劳或恢复不佳。':''}</p>
      </div>
      <div className="flex justify-between"><b>前 7 天 → 近 7 天</b><span>截至昨天</span></div>
      <div className="grid grid-cols-3 gap-1 text-center">
        {['多餐记录','训练天数','训练分钟'].map((label,i)=><div key={label} className="rounded-xl bg-white/85 py-1">{label}
          <div className="mono text-sm font-bold">{[1,0].map(w=>[weeksLog[w].days.filter(d=>d.eligible).length,weeksLog[w].stats.workoutDays,weeksLog[w].days.reduce((n,d)=>n+d.minutes,0)][i]).join(' → ')}</div>
        </div>)}
      </div>

      <div className="flex justify-between"><b>四周均重 · kg</b><span>每周至少 3 天称重</span></div>
      <div className="grid grid-cols-4 gap-1 text-center">{j.averages.map((kg,i)=><div key={i} className="rounded-xl bg-white/85 py-1">
        <div>{['四周前','三周前','前 7 天','近 7 天'][i]}</div>
        <b className="mono text-sm">{kg===null?'—':kg.toFixed(1)}</b></div>)}</div>
      <p>{j.consolidating?'巩固观察按两周计算，每周至少称重 3 天、记录多餐 5 天。稳定后转入日常维持。':input.settings.pace==='maintain'?'维持期以周均体重和感受为参考，不继续压低预算。':'先积累记录，再稳步减脂。每周复盘，连续两周均重达到阶段目标或 BMI 24 界线后，建议转入维持。'}</p>
      <p>{input.review.energy.confirmedEstimate?'日消耗参考约 '+input.review.energy.estimated+' kcal/天 · 已按四周记录校准':'日消耗沿用公式 · 校准窗口 21 天内已确认 '+input.review.quality.confirmed+' 天，至少需要 18 天且校准通过。'}</p>
      <p>记录天数和调整幅度为应用规则。<a className="underline" href="https://www.cdc.gov/healthy-weight-growth/losing-weight/" target="_blank" rel="noreferrer">CDC 目标与复盘 ↗</a></p>
      <button type="button" onClick={()=>saveReview(j.nextCheck)} className="tactile flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-white text-xs font-semibold text-emerald-800">
        <CalendarPlus size={15}/>{j.nextCheck.slice(5).replace('-','/')} 20:00 · 下载复盘日历
      </button>
      {history.length>0 && <details><summary className="cursor-pointer font-bold">已采用的调整 · {history.length} 次</summary>
        {[...history].reverse().map((entry,i)=><p className="mt-1" key={i}>{entry.date.slice(5)}　{entry.reason}</p>)}</details>}
      <a className="underline" href={guide} target="_blank" rel="noreferrer">国家卫健委 · 体重管理指导原则 ↗</a>
      <p>阶段划分和复盘周期为轻律规则。日期用于提醒，不承诺减重速度。</p>
    </div>
  </details>;
}

type DailyProps={input:CoachInput;log:(meal:MealPlanItem)=>void;prepare:(session:DayScheduleItem)=>void};
export function MealChoice({input,log}:Pick<DailyProps,'input'|'log'>) {
  const {settings,today,summary}=input;
  const [source,setSource]=useState(mealSource(settings));
  const [index,cycle]=useState(0);
  const missing=today.dietLog==='漏记'||today.cheatUsed||today.feeling==='很饿'||today.meals.some(m=>!m.demo && m.parts?.some(p=>p.uncertain));
  const {choices,selected}=mealChoices(input,input.hour,source);
  const choice=choices[index%Math.max(choices.length,1)];
  const [edit,setEdit]=useState<{key:string;values:Record<number,string>}>();
  const key=JSON.stringify([source,index,choice?.item.slot,choice?.item.suggestion]);
  const values=edit?.key===key?edit.values:{};
  const preview=choice && portionPreview(choice.item,values);
  const m=preview?.item;
  const valid=preview?.valid;
  const parts=choice?.item.parts;
  return <div className="space-y-2 text-xs">
    <div className="flex gap-1 rounded-xl bg-white/80 p-1">
      {(Object.keys(sources) as (keyof typeof sources)[]).map(k=>
        <button key={k} aria-pressed={source===k} className="fit-choice h-9 flex-1 rounded-lg font-semibold text-slate-600 aria-pressed:bg-emerald-700 aria-pressed:text-white" onClick={()=>{setSource(k);cycle(0);setEdit(undefined)}}>{sources[k].name}</button>)}
    </div>
    <div className="fit-arrive rounded-xl bg-white p-3 leading-5 text-slate-700" key={source+index}>
      {m && choice ? <>
        <div className="mb-1 flex justify-between font-bold text-emerald-800"><span>{m.slot}参考</span><span aria-live="polite">{valid?'约 '+m.kcal+' kcal · 蛋白 '+m.protein+'g':'请核对克数'}</span></div>
        {parts?.length?<details key={key} className="group">
          <summary className="flex cursor-pointer list-none items-center gap-1 py-1">
            <span className="flex flex-1 flex-wrap gap-x-2 group-open:hidden">{!valid?'请核对克数':m.suggestion.split(' · ').map((part,i)=><span key={i}>{part}</span>)}</span>
            <span className="hidden flex-1 text-[11px] text-slate-600 group-open:block">肉菜默认生重，熟食按标注。填 0 去掉。</span>
            <span className="flex min-h-9 shrink-0 items-center text-emerald-800"><span className="group-open:hidden">改份量</span><span className="hidden group-open:inline">收起</span><ChevronDown size={13} className="group-open:rotate-180"/></span>
          </summary>
          <div className="fit-arrive divide-y divide-slate-100">
            {parts.map((part,i)=>{
              const grams=values[i]??String(part.grams);
              const step=part.grams<=20?1:10;
              const change=(g:string)=>setEdit({key,values:{...values,[i]:g}});
              return <div key={i} className="flex items-center gap-1 py-1">
                <span className={'min-w-0 flex-1 truncate '+(grams==='0'?'text-slate-400 line-through':'')}>{part.name}</span>
                <button className="tactile size-10 rounded-xl bg-slate-50 text-base" aria-label={'减少'+part.name} onClick={()=>change(String(Math.max(0,(+grams||0)-step)))}>−</button>
                <label className="flex items-center"><input inputMode="numeric" aria-label={part.name+'克数'} value={grams} maxLength={4} onFocus={e=>e.target.select()} onChange={e=>{if(/^\d*$/.test(e.target.value))change(e.target.value)}} className="mono h-10 w-14 rounded-xl text-center text-base font-semibold focus:bg-emerald-50 focus:outline-emerald-600"/>g</label>
                <button className="tactile size-10 rounded-xl bg-slate-50 text-base" aria-label={'增加'+part.name} onClick={()=>change(String(Math.min(9999,(+grams||0)+step)))}>＋</button>
              </div>;
            })}
            {preview.changed && <div className="flex items-center justify-between text-xs text-slate-600">
              <span>{valid?'比原份量 '+(m.kcal>choice.item.kcal?'+':'')+(m.kcal-choice.item.kcal)+' kcal':'至少保留一项，克数不能为空'}</span>
              <button className="h-9 text-emerald-800" onClick={()=>setEdit(undefined)}>恢复原份</button>
            </div>}
          </div>
        </details>:<p>{m.suggestion}</p>}
        <p className="mt-1 text-[11px] text-slate-600">{preview.changed?'仅修改本餐。':choice.reason}{sources[source].tip}</p>
        {valid && !missing && <div className="fit-arrive mt-2 rounded-xl bg-slate-50 px-2.5 py-2 text-[11px] text-slate-700">
          <div className="flex justify-between"><b>吃完这份预计</b><span>蛋白质约 {Math.round(summary.protein+m.protein)} / {settings.proteinTarget} g</span></div>
          <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
            <span className="bg-emerald-700" style={{width:Math.min(100,100*summary.kcalIn/settings.kcalTarget)+'%'}}/>
            <span className="fit-grow bg-emerald-300" style={{width:Math.min(Math.max(0,summary.remainingKcal),m.kcal)*100/settings.kcalTarget+'%'}}/>
          </div>
          <p className="mt-1">累计约 {summary.kcalIn+m.kcal} / {settings.kcalTarget} kcal · {summary.remainingKcal>=m.kcal?'余 '+(summary.remainingKcal-m.kcal):'超出约 '+(m.kcal-summary.remainingKcal)} kcal</p>
        </div>}
        <div className="mt-2 flex gap-2">
        {choices.length>1 && <button className="tactile flex h-10 shrink-0 items-center gap-1 rounded-xl bg-slate-100 px-3 text-emerald-800" onClick={()=>{cycle(index+1);setEdit(undefined)}}><RefreshCw size={13}/>换一套</button>}
        <button disabled={!valid} className="tactile h-10 w-full rounded-xl bg-emerald-50 font-bold text-emerald-800 disabled:opacity-40" onClick={()=>log(m)}>按这份记入{m.slot}</button></div>
      </> : <p>{today.dietLog==='完整'?'今天已确认记全。需要补记时按实际份量记录。':summary.remainingKcal<=0?'已到参考预算，先核对份量。饿了仍可正常进餐。':!selected?.length?'当前偏好下缺少匹配餐单，请按实际用餐记录。':'这个时段没有待记的计划餐，按饥饿感安排即可。'}{sources[source].tip}</p>}
      {today.cheatUsed && <p>弹性餐未计入预算，余量仅作参考。</p>}
    </div>
    <details className="text-[11px] leading-5 text-slate-600"><summary className="cursor-pointer">为什么这样搭配</summary>
      按时段和预算优先安排正餐。晚餐若有热量相差不超过 50 kcal、能多补至少 5 g 蛋白的搭配，会优先展示。这是应用排序规则。换餐参考蛋白缺口、忌口和常吃搭配。预算偏少时仅将主食参考量调低约 15%，反馈很饿时不减量。肉菜默认生重，外食油量有误差。切换仅影响这次参考。
      <a className="underline" href={guide} target="_blank" rel="noreferrer">均衡膳食原则 ↗</a>
    </details>
  </div>;
}

export function WorkoutChoice({input,prepare}:Pick<DailyProps,'input'|'prepare'>) {
  const {today,settings,review}=input;
  const session=getTodaySchedule(input.schedule,today.date).item;
  const [limit,choose]=useState(0);
  const [alternate,swap]=useState(false);
  const [edited,setEdited]=useState<string[]>();
  if (!session?.minutes || (today.dietLog==='完整' && input.summary.kcalIn<input.science.safeKcalMin) || today.restToday || today.workouts.length || review.journey.recover ||
      today.strengthDraft || review.training.done>=settings.weeklyWorkoutTarget) return null;
  const duration=Math.min(limit||session.minutes,session.minutes,settings.sessionLimit??35);
  const strength=!!session.moves?.length;
  const moves=(edited??session.moves??[]).slice(0,duration<=10?2:3);
  const cue=trainingCue(input,moves);
  const title=strength?moves.join('、'):alternate?(session.title.includes('散步')?'轻松骑行':'平路散步'):session.title;
  const sets=duration>=20 && settings.experience==='regular' && !today.poorSleep && !today.sore &&
    !review.strength.some(p=>p.reset&&moves.includes(p.name))?2:1;
  return <div className="space-y-2 text-xs">
    <div className="flex items-center gap-1">
      {[10,20].filter(n=>n<session.minutes).concat(session.minutes).map(n=>
        <button key={n} aria-pressed={duration===n} onClick={()=>choose(n)} className="fit-choice flex-1 rounded-xl bg-white py-2.5 font-semibold aria-pressed:bg-emerald-700 aria-pressed:text-white">{n} 分钟</button>)}
      {!strength && <button className="tactile flex items-center gap-1 px-2 py-2 text-emerald-800" onClick={()=>swap(!alternate)}><RefreshCw size={13}/>{alternate?'原动作':'换动作'}</button>}
    </div>
    <div className="fit-arrive rounded-xl bg-white p-3 leading-5" key={title+duration}>
      {strength?<div className="mb-2 flex gap-1">{moves.map((name,i)=>{
        const pool=review.training.pool.filter(n=>n===name || !(edited??session.moves??[]).includes(n));
        return <select aria-label={'替换'+name} key={i} className="h-10 min-w-0 flex-1 rounded-lg bg-emerald-50 px-1 text-[12px] font-semibold text-emerald-800" value={name}
          onChange={e=>setEdited((edited??session.moves??[]).map((n,j)=>j===i?e.target.value:n))}>
          {pool.map(n=><option key={n} value={n}>{n===name?n:patterns[n]+' · '+n}</option>)}
        </select>;
      })}</div>:<b>{title}</b>}
      {cue && <details key={cue.line} className="fit-arrive my-2 rounded-xl bg-emerald-50 px-2.5 text-emerald-900">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between py-1">
          <span><b className="block">{cue.line}</b><span className="text-[11px]">{cue.record}</span></span><ChevronDown size={14}/>
        </summary>
        <p className="pb-2">{cue.reason} 进阶幅度为应用建议。<a className="underline" target="_blank" rel="noreferrer" href="https://acsm.org/resistance-training-guidelines-update-2026/">ACSM 训练原则 ↗</a></p>
      </details>}
      {session.note && <p>{session.note}</p>}
      <p>{strength?'每个动作 '+sets+' 组，每组 8–12 次，组间休息约 60–90 秒，没恢复就多休息。':'先慢行 2 分钟，再按能说话的速度活动 '+(duration-4)+' 分钟，最后放慢 2 分钟。'}</p>
      <p className="text-[11px] text-slate-500">含热身和放松。休息时长为应用参考，疼痛就停下。<a className="underline" target="_blank" rel="noreferrer" href={activity}>CDC 组数与强度 ↗</a></p>
    </div>
    <button className="tactile flex h-10 w-full items-center justify-center gap-1 rounded-xl bg-white font-bold text-emerald-800"
      onClick={()=>prepare({...session,moves:strength?moves:undefined,title,minutes:duration,modes:alternate?[strength?'home':'outdoor']:session.modes})}>
      带到训练卡 · 练完再记 <ArrowRight size={14}/></button>
  </div>;
}

export function PlanReceipt({input}:{input:CoachInput}) {
  const {review,settings}=input;
  const target=review.patch?.kcalTarget;
  if(!target) return null;
  const meals=review.patch?.mealPlan??menu({...settings,kcalTarget:target});
  return <p className="flex items-center gap-1 text-[11px] text-emerald-800">
    <Check size={13}/>{meals.length?'采用后同步重算餐单，保留已记餐食。':'这个预算暂时无法配齐餐单，采用后需自行记餐。'}</p>;
}
