import { useEffect, useState } from 'react';
import { Check, ChevronRight, Dumbbell, Minus, Plus, RotateCcw, X } from 'lucide-react';
import type { StrengthDraft, WorkoutEntry } from '../types';
import type { Progress } from '../utils/progression';
import { recapMinutes, canSaveRecap, machine, totalSets, setGoal, appendSet, countSets, cues, nextExercise, previousSet } from '../utils/strength';
import { playTick, triggerHaptic } from '../utils/sound';
import { BottomSheet } from './BottomSheet';

type Props={
  notice:string;
  progress:Progress[]; draft:StrengthDraft; history:WorkoutEntry[]; sound:boolean;
  change:(draft?:StrengthDraft)=>void; close:()=>void;
  save:(minutes:number,effort:WorkoutEntry['effort'])=>void;
};
const primary='tactile flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 font-bold text-white disabled:opacity-40';
function Rest({until,skip,extend}:{until:number;skip:()=>void;extend:()=>void}){
  const [now,tick]=useState(Date.now);
  const seconds=Math.max(0,Math.ceil((until-now)/1000));
  useEffect(()=>{
    if(!seconds)return;
    const id=window.setTimeout(()=>tick(Date.now()),Math.min(1000,Math.max(50,until-now)));
    return ()=>clearTimeout(id);
  },[now,until,seconds]);
  useEffect(()=>{if(!seconds)skip()},[seconds,skip]);
  return <div className="fit-arrive rounded-2xl bg-sky-50 p-3 text-sky-900">
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2"><b className="mono text-2xl">{seconds}s</b> 组间休息</div>
      <button onClick={extend} className="tactile rounded-xl bg-white px-3 py-2">＋30 秒</button>
      <button onClick={skip} className="tactile py-2 font-semibold">跳过休息</button>
    </div>
    <div className="mt-2 h-1 overflow-hidden rounded-full bg-sky-100"><div className="h-full origin-left bg-sky-500 transition-transform duration-700" style={{transform:'scaleX('+Math.min(1,seconds/75)+')'}}/></div>
  </div>;
}

function SetInputs({draft,name,history,change,sound,progress}:Pick<Props,'progress'|'draft'|'history'|'change'|'sound'> & {name:string}){
  const count=countSets(draft.completed,name);
  const prev=previousSet(history,name,count);
  const last=draft.completed.findLast(l=>l.name===name);
  const plan=progress.find(p=>p.name===name);
  const initial=(!plan || plan.reset)?last:prev?.lift??last;
  const extra=draft.extras?.includes(name);
  const [reserve,setReserve]=useState<StrengthDraft['completed'][number]['reserve']>();
  const stop=reserve==='0–1'||reserve==='变形';
  const suggest=!stop && plan?.advance && setGoal(draft,name)<=plan.samples[0].sets;
  const repeat=!stop && plan && !plan.holdVolume && !plan.reset && !plan.samples[0].hard && plan.samples[0].sets===2 && draft.rounds===1 && !extra && plan.samples[0].age>=2;
  const offer=suggest && !repeat && plan.target && initial?.kg===plan.samples[0].kg;
  const goal=setGoal(draft,name);
  const [reps,setReps]=useState(String(initial?.reps??(name==='站姿后抬腿'?5:8)));
  const [kg,setKg]=useState(initial ? String(initial.kg) : machine(name)?'':'0');
  const cue=cues[name];
  const valid=!!kg && (machine(name)?+kg>0:+kg>=0) && +kg<=1000 && Number.isInteger(+reps) && +reps>=1 && +reps<=100;
  return <div className="fit-arrive space-y-3">
    <div className="rounded-2xl bg-[#f4f6f8] p-3.5">
      <div className="flex items-center justify-between"><b className="text-base">{name}</b>
        <a className="text-xs text-emerald-800 underline" href={cue.url} target="_blank" rel="noreferrer">{cue.url.includes('nhs.uk')?'NHS':'Mayo Clinic'} 示范 ↗</a>
      </div>
      <p className="mt-2 text-[13px] leading-5 text-slate-700">{cue.cue}</p>
      <div className="mt-3 border-t border-black/5 pt-2 text-xs leading-5 text-emerald-800">
        {prev?<><b>上次 {prev.lift.kg?prev.lift.kg+' kg':'自重'} × {prev.lift.reps} 次</b> · {stop?'按实际完成的标准次数记。':plan ? (suggest ? (plan.target?'动作稳定时再试加一次。':plan.reason) : plan.advance?'先保持训练量。':plan.reason) : '近期无可比记录，先轻量试练。'}</>:
          '第一次练，从能控制的难度开始。先热身，动作变形或疼痛就停下。'}
      </div>
    </div>
    {offer && +kg===plan.samples[0].kg && +reps===plan.samples[0].reps &&
      <button className="tactile w-full rounded-xl bg-emerald-50 py-2 text-xs text-emerald-800" onClick={()=>setReps(String(plan.target))}>两次同量有余力 · 本组试 {plan.target} 次</button>}
    {(repeat || (suggest && plan.offerSet)) &&
      <button className="tactile w-full rounded-xl bg-emerald-50 py-2 text-xs text-emerald-800" onClick={()=>change({...draft,extras:[...draft.extras??[],name]})}>{repeat?"沿用上次 · 做两组":"时间充足 · 仅这个动作多练一组"}</button>}
    {!stop && extra && !count && <button className="text-xs text-emerald-800" onClick={()=>change({...draft,extras:draft.extras?.filter(n=>n!==name)})}>已加一组 · 撤回</button>}
    <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
      <span>第 {count+1} / {goal} 组 · 填实际完成量</span>
      <span>{name==='站姿后抬腿'?'左右各 5 次起步':'参考 8–12 次'}</span>
    </div>
    <div className="grid grid-cols-[1fr_1.4fr] gap-2 text-xs text-slate-600">
      <label className="flex min-w-0 items-center rounded-xl border border-slate-200 px-3">
        <input aria-label="负重公斤" type="number" min="0" step="0.5" inputMode="decimal" placeholder="负重" value={kg} onFocus={e=>e.target.select()} onChange={e=>setKg(e.target.value)} className="mono h-12 min-w-0 flex-1 font-bold text-slate-900 outline-none"/>
        {kg==='0'&&!machine(name)?'自重':'kg'}
      </label>
      <div className="flex items-center rounded-xl bg-slate-100">
        <button className="tactile grid size-11 shrink-0 place-items-center" aria-label="少做一次" onClick={()=>setReps(String(Math.max(1,+reps-1)))}><Minus size={17}/></button>
        <input aria-label="完成次数" type="number" min="1" max="100" inputMode="numeric" value={reps} onFocus={e=>e.target.select()} onChange={e=>setReps(e.target.value)} className="mono h-12 min-w-0 flex-1 text-center font-bold text-slate-900"/>
        次<button className="tactile grid size-11 shrink-0 place-items-center" aria-label="多做一次" onClick={()=>setReps(String(Math.min(100,+reps+1)))}><Plus size={17}/></button>
      </div>
    </div>
    {machine(name) && kg && +kg<=0 && <p className="text-xs text-amber-800">核对器械负重，不能以 0 kg 记自重。</p>}
    {!draft.restUntil && <div className="flex items-center gap-1 text-xs text-slate-600">
      <span className="mr-auto">还能做几次<span className="text-[10px]"> · 选填</span></span>
      {(['0–1','2+','变形'] as const).map(v=><button key={v} aria-pressed={reserve===v}
        onClick={()=>setReserve(reserve===v?undefined:v)}
        className="tactile h-10 rounded-xl bg-slate-100 px-3 aria-pressed:bg-emerald-100 aria-pressed:text-emerald-900">{v==='变形'?'动作变形':v+' 次'}</button>)}
    </div>}
    {stop && <p role="status" className="fit-arrive text-xs text-amber-800">本动作到此为止，疼痛时停练。</p>}
    {draft.restUntil ? <Rest until={draft.restUntil} skip={()=>change({...draft,restUntil:0})}
      extend={()=>change({...draft,restUntil:draft.restUntil+30000})}/> :
      <button className={primary} disabled={!valid} onClick={()=>{
        const next=appendSet(draft,name,+reps,+kg,Date.now(),reserve);
        if(next!==draft){playTick(sound);triggerHaptic(10);change(next)}
      }}><Check size={18}/>完成这一组</button>}
  </div>;
}

export function StrengthSession({notice,draft,history,progress,change,close,save,sound}:Props){
  const [picked,pick]=useState('');
  const done=draft.completed.length;
  const total=totalSets(draft);
  const active=picked && countSets(draft.completed,picked)<setGoal(draft,picked)?picked:nextExercise(draft);
  const review=!!notice||!!draft.recap||!active;
  const minutes=draft.recap?.minutes??'';
  const effort=draft.recap?.effort;
  const validTime=canSaveRecap(minutes);
  function recap(next:StrengthDraft){
    change({...next,recap:{minutes:recapMinutes(next,Date.now())}});
  }
  function commit(next?:StrengthDraft){
    if(next && next.completed.length===totalSets(next) && !review) recap(next);
    else change(next);
  }
  return <BottomSheet label="力量跟练" onClose={close}>
    <div className="fit-content no-scrollbar space-y-4 overflow-y-auto overscroll-contain px-4 pb-3 text-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2"><span className="grid size-10 place-items-center rounded-2xl bg-emerald-50 text-emerald-700"><Dumbbell size={20}/></span>
          <div><b>{review?'核对训练记录':draft.mode==='gym'?'器械力量':'居家力量'}</b><p className="text-xs text-slate-500">计划 {draft.goalMinutes} 分钟 · 已完成 {done}/{total} 组</p></div>
        </div>
        <button className="hw-btn grid size-10 place-items-center rounded-full" onClick={close} aria-label="收起跟练"><X size={17}/></button>
      </div>
      <div className="flex gap-1">{Array.from({length:total},(_,i)=><span key={i} className="h-1 flex-1 rounded-full bg-slate-100">
        {i<done && <i className="fit-grow block h-full rounded-full bg-emerald-500"/>}</span>)}</div>
      {notice && <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">{notice}</p>}
      {review && !done ? <p className="text-slate-600">还没完成任何组，可以放弃这份草稿。</p> : !review && active ? <>
        <div className="flex gap-1.5">{draft.names.map(name=>{
          const complete=countSets(draft.completed,name)===setGoal(draft,name);
          return <button key={name} disabled={complete} aria-pressed={active===name} onClick={()=>pick(name)}
            className="tactile flex min-h-10 flex-1 items-center justify-center gap-0.5 rounded-xl bg-slate-100 text-xs font-medium text-slate-600 aria-pressed:bg-emerald-100 aria-pressed:text-emerald-900 disabled:text-emerald-700">
            {complete && <Check size={13}/>}{name}</button>
        })}</div>
        <SetInputs progress={progress} key={active+done} name={active} draft={draft} history={history} sound={sound} change={commit}/>
        <div className="flex items-center justify-between text-xs text-slate-600">
          <button onClick={close} className="py-2">收起 · 今天可继续</button>
          {done>0 && <button className="flex items-center gap-1 py-2 font-bold text-emerald-800" onClick={()=>recap(draft)}>提前结束<ChevronRight size={14}/></button>}
        </div>
      </>:<div className="fit-arrive space-y-3">
        <p className="text-xs leading-5 text-slate-600">核对实际训练时长，扣除中途离开的时间。</p>
        <label className="flex items-center justify-between rounded-2xl bg-slate-100 px-3 py-2">实际时长
          <span><input type="number" aria-label="实际时长" inputMode="numeric" min="1" max="180" value={minutes} onChange={e=>{
            const value=e.target.value;
            if(/^\d{0,3}$/.test(value))change({...draft,recap:{minutes:value,effort}});
          }} className="mono mr-2 h-10 w-20 rounded-xl bg-white text-center font-bold"/>分钟</span>
        </label>
        <div className="flex gap-2">{(['轻松','适中','吃力'] as const).map(v=>
          <button key={v} className="h-11 flex-1 rounded-xl bg-slate-100 text-sm aria-pressed:bg-emerald-100 aria-pressed:text-emerald-800" aria-pressed={effort===v} onClick={()=>change({...draft,recap:{minutes,effort:v}})}>{v}</button>)}</div>
        <button className={primary} disabled={!effort||!validTime}
          onClick={()=>save(+minutes,effort)}>{!validTime?'请填写 1–180 分钟':!effort?'选一下训练感受':'保存 '+done+' 组训练'}</button>
        {active && !notice && <button className="w-full py-1 text-xs text-emerald-800" onClick={()=>change({...draft,recap:undefined})}>继续训练</button>}
      </div>}
      {!!done && <div className="rounded-2xl border border-black/5 px-3 py-2 text-xs">
        <div className="mb-1 flex items-center justify-between"><b>本次完成</b>
          <button className="flex items-center gap-1 py-2 text-emerald-800" onClick={()=>{
            const last=draft.completed.at(-1)!;
            change({...draft,completed:draft.completed.slice(0,-1),recap:undefined,restUntil:0});pick(last.name)
          }}><RotateCcw size={13}/>撤销上一组</button></div>
        {draft.completed.map((l,i)=><div key={i} className="mono flex justify-between py-1 text-slate-600"><span>{i+1}　{l.name}</span><span>{l.kg?l.kg+' kg':'自重'} × {l.reps} 次{l.reserve && (l.reserve==='变形'?' · 变形':' · 余 '+l.reserve+' 次')}</span></div>)}
      </div>}
      <details className="text-[11px] leading-5 text-slate-600">
        <summary className="cursor-pointer">训练依据与计时规则</summary>
        <a className="underline" href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11569527/" target="_blank" rel="noreferrer">剩余次数</a> 是主观估计，不确定可跳过。一般成人力量训练参考 <a className="underline" href="https://www.cdc.gov/physical-activity-basics/adding-adults/what-counts.html" target="_blank" rel="noreferrer">CDC</a>。不要求练到力竭，见 <a className="underline" target="_blank" href="https://acsm.org/resistance-training-guidelines-update-2026/" rel="noreferrer">ACSM 2026</a>。组数、加减次数提示和 75 秒休息是应用建议，可按恢复程度延长。热量按 <a className="underline" target="_blank" rel="noreferrer" href="https://pacompendium.com/wp-content/uploads/2024/03/1_2024-adult-compendium_1_2024.pdf#page=2">活动代谢当量表</a> 估算。
      </details>
      <button className="w-full py-1 text-xs text-slate-500" onClick={()=>{if(!done||confirm('放弃本次跟练草稿？已保存的其他训练会保留。')){change();close()}}}>放弃本次跟练</button>
    </div>
  </BottomSheet>;
}
