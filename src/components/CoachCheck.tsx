import { useState } from 'react';
import type { AppSettings, CheckIn } from '../types';
import type { CoachInput } from '../utils/coach';
import { cues } from '../utils/strength';

const chip='fit-choice min-h-10 rounded-xl bg-white px-2 text-xs text-slate-700 aria-pressed:bg-emerald-700 aria-pressed:text-white';
export function CoachCheck({input,save,update}:{input:CoachInput;save:(v:CheckIn)=>void;update:(v:Partial<AppSettings>)=>void}){
  const {settings,today,review:{quality,training,favorites}}=input;
  const [cm,setCm]=useState(String(today.waist??''));
  const excluded=settings.excludedMoves??[];
  return <details className="group rounded-2xl bg-slate-50 px-3 text-xs leading-5 text-slate-700">
    <summary className="flex min-h-11 cursor-pointer items-center gap-2">
      <b>恢复与进展</b><span className="ml-auto text-emerald-800">{[today.poorSleep?'没睡好':'',today.sore?today.sore+'酸痛':'',today.waist?today.waist+' cm':''].filter(Boolean).join(' · ')||'身体反馈 · 腰围 · 偏好'}</span><span className="group-open:rotate-90">›</span>
    </summary>
    <div className="fit-arrive space-y-3 pb-3">
      <div className="flex items-center justify-between"><b>酸痛部位 · 选填</b>
        <button className={chip} aria-pressed={!!today.poorSleep} onClick={()=>save({poorSleep:!today.poorSleep})}>昨晚没睡好</button></div>
      <div className="grid grid-cols-4 gap-1">{(['上肢','下肢','腰腹','全身'] as const).map(s=>
        <button key={s} className={chip} aria-pressed={today.sore===s} onClick={()=>save({sore:today.sore===s?undefined:s})}>{s}</button>)}</div>
      <p role="status">{training.note||'按实际感受调整，疼痛就停练。'} <a className="underline" href="https://www.mayoclinic.org/healthy-lifestyle/fitness/basics/strength-training/hlv-20049447" target="_blank" rel="noreferrer">训练与休息 ↗</a></p>
      <div className="rounded-xl bg-white p-3">
        <div className="flex items-center gap-2"><b className="mr-auto">腰围 · cm</b>
          <input aria-label="腰围厘米" className="mono h-10 w-20 rounded-xl bg-slate-50 px-2 text-base" placeholder="选填" inputMode="decimal" type="number" value={cm} onChange={e=>setCm(e.target.value)}/>
          <button disabled={cm!=='' && !(+cm>=30&&+cm<=250) || cm===String(today.waist??'')} className="h-10 font-semibold text-emerald-800 disabled:text-slate-400"
            onClick={()=>{const waist=cm?Math.round(+cm*10)/10:undefined;save({waist});setCm(String(waist??''))}}>{cm?(cm===String(today.waist)?'已记':'保存'):'清除'}</button>
        </div>
        <p className="my-1 text-[11px] text-slate-500">肋骨下缘与髋骨上缘中点，自然呼气后量。<a className="underline" href="https://www.uhnm.nhs.uk/media/0dcbvi12/20240809-obesity-identification-assessment-and-management-foi-ref-203-2425-2-of-2.pdf#page=8" target="_blank" rel="noreferrer">测法 ↗</a></p>
        <p>{quality.waistText}{quality.performance}</p>
      </div>
      <details><summary className="cursor-pointer py-1 font-semibold">器械与不做的动作 · 已排除 {excluded.length} 项</summary>
        <button className={chip} aria-pressed={!!settings.dumbbell} onClick={()=>update({dumbbell:!settings.dumbbell})}>有哑铃和稳固训练凳</button>
        <p className="my-1">点选不方便做的动作，再点恢复。</p>
        <div className="flex flex-wrap gap-1">{Object.keys(cues).map(n=><button className={chip} key={n} aria-pressed={excluded.includes(n)}
          onClick={()=>update({excludedMoves:excluded.includes(n)?excluded.filter(x=>x!==n):[...excluded,n]})}>{n}</button>)}</div>
      </details>
      <details><summary className="cursor-pointer py-1 font-semibold">常吃与训练习惯 · 近 8 周</summary>
        {!settings.ignoreHistory && <>
          <p>{input.review.hunger?.text??'近 28 天同一 3 小时内有 3 天反馈很饿，才会提醒。'}只记当天主动反馈的时段。</p>
          {input.review.usualTime && <p>近一周常在 {input.review.usualTime} 开始训练，手选时段优先。</p>}
          {favorites.map((m,i)=><p key={i}>{m.count} 天{m.rated?' · '+m.comfortable+'/'+m.rated+' 次刚好':''} · {m.parts.map(p=>p.name+p.grams+'g').join('、')}</p>)}
          <p>{training.habit}{training.typical?'常练约 '+training.typical+' 分钟，单次时长会参考这个值。':'至少记录 4 次训练后参考常用时长。'}</p>
          <p>同一搭配至少两天才记住。修改原餐记录可纠正份量。</p>
        </>}
        <button className={chip} aria-pressed={!settings.ignoreHistory} onClick={()=>update({ignoreHistory:!settings.ignoreHistory})}>{settings.ignoreHistory?'启用习惯推荐':'已启用习惯推荐 · 点此暂停'}</button>
      </details>
    </div>
  </details>;
}
