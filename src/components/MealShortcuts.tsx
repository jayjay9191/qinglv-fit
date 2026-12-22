import {useState} from 'react';
import {Camera, ChevronDown} from 'lucide-react';
import type {AppSettings,BriefMeal} from '../types';
import {compressImageToDataUrl,readMenu} from '../utils/visionMeal';
import {pickLunch} from '../utils/plans';

export function BriefEntry({value,save}:{value?:BriefMeal;save:(v?:BriefMeal)=>void}){
  const [label,pick]=useState<BriefMeal['label']>(value?.label??'正常吃了');
  const [amount,set]=useState(value?.kcal?.toString()??'');
  return <details open={!!value} className="group mb-2 rounded-2xl bg-slate-50 px-3 text-xs text-slate-700">
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between">
      <strong>{value?'修改简记':'忙时简记'}</strong><span className="flex items-center gap-1">不用称重<ChevronDown size={14} className="group-open:rotate-180"/></span>
    </summary>
    <div className="fit-arrive pb-3">
      <div className="grid grid-cols-2 gap-1">{(['正常吃了','外食聚餐','吃了夜宵','记不清了'] as const).map(x=>
        <button key={x} onClick={()=>pick(x)} aria-pressed={label===x} className="fit-choice min-h-10 rounded-xl bg-white aria-pressed:bg-emerald-700 aria-pressed:text-white">{x}</button>)}</div>
      <p className="my-2 leading-5">每天一条，汇总没逐餐记的部分。补齐明细后移除简记，避免重复。当天不参与热量校准。</p>
      <div className="flex items-center gap-2">
        <input className="min-w-0 flex-1 rounded-xl bg-white p-2.5 text-base placeholder:text-xs focus:outline-emerald-600" aria-label="未记部分估算热量" inputMode="numeric" maxLength={4} value={amount} placeholder="估算 kcal · 可不填" onChange={e=>{if(/^\d*$/.test(e.target.value))set(e.target.value)}}/>
        {value&&<button onClick={()=>save()} className="min-h-11">移除</button>}
        <button onClick={()=>save({label,kcal:amount?Number(amount):undefined})} disabled={!!amount&&!Number(amount)} className="tactile min-h-11 rounded-xl bg-emerald-700 px-4 text-white disabled:opacity-40">存简记</button>
      </div>
    </div>
  </details>;
}

export function MenuPicker({settings,needProtein}:{settings:AppSettings;needProtein:boolean}){
  const [text,set]=useState('');
  const [busy,wait]=useState(false);
  const [error,warn]=useState('');
  const result=pickLunch(text,settings,needProtein);
  const online=!!(settings.aiApiKey||settings.visionApiKey)?.trim();
  return <section className="rounded-2xl bg-emerald-50 p-3 text-xs leading-5 text-emerald-950">
    <div className="flex items-center justify-between"><strong className="text-sm">食堂和外卖怎么选</strong>
      {online&&<label className="flex min-h-10 items-center gap-1 rounded-xl bg-white px-3"><Camera size={15}/>{busy?'识别中…':'拍菜单'}
        <input type="file" accept="image/*" disabled={busy} className="sr-only" onChange={async e=>{
          const file=e.target.files?.[0];if(!file)return;
          e.target.value='';wait(true);warn('');
          try{set(await readMenu(await compressImageToDataUrl(file),settings))}
          catch{warn('菜单未识别，可直接填菜名。')}finally{wait(false)}
        }}/>
      </label>}
    </div>
    <textarea rows={2} maxLength={300} className="my-2 block w-full rounded-xl bg-white p-2.5 text-base placeholder:text-xs focus:outline-emerald-600" value={text} disabled={busy} aria-label="可选菜名" placeholder="用逗号分隔，如米饭、鸡腿、西兰花" onChange={e=>set(e.target.value)}/>
    {online&&<p>选图将发给已配置的 AI 服务，请先遮住个人信息。</p>}
    {error&&<p role="alert">{error}</p>}
    {text.trim()&&<div className="fit-arrive mb-1" aria-live="polite"><strong>{result.items.join(' ＋ ')}</strong><p>{result.tip}</p></div>}
    <p className="text-[11px]">按菜名初筛，不自动记餐。配料和过敏原请另行确认。<a className="inline-block underline" href="https://www.nhc.gov.cn/cms-search/downFiles/bab283a5cf2a4895a90642824f79cb71.pdf#page=2" target="_blank" rel="noreferrer">平衡膳食餐盘 ↗</a></p>
  </section>;
}
