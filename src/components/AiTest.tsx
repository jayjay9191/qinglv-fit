import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ImagePlus, ScanLine, X } from 'lucide-react';
import { lazy, Suspense } from 'react';
const Bench=lazy(()=>import('./AiBench'));
import { BottomSheet } from './BottomSheet';
import { analyzeMealPhoto, compressImageToDataUrl, BAILIAN_VISION, type VisionMealResult } from '../utils/visionMeal';
import { ingredientReview, mealTotals } from '../utils/mealEstimate';

const provider={...BAILIAN_VISION,model:'qwen3-vl-plus'};
const storageKey='qinglv_fit_ai_test_tab_v1';
const scenes=[['canteen','食堂'],['delivery','外卖'],['family','家常菜']] as const;
const primary='apple-btn-primary tactile flex min-h-12 w-full items-center justify-center rounded-2xl px-3 text-sm font-bold disabled:opacity-45';

export function AiTestButton({wide=false}:{wide?:boolean}){
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" onClick={()=>setOpen(true)} className={wide?
      'flex w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl bg-white text-xs font-semibold text-emerald-800':
      'min-h-10 shrink-0 rounded-full bg-white px-2.5 text-xs font-semibold text-emerald-800'}>
      {wide && <ScanLine size={18}/>}AI 测试
    </button>
    {open && <BottomSheet label="AI 识餐测试" onClose={()=>setOpen(false)}>
      <div className="fit-content min-h-0 overflow-y-auto overscroll-contain px-4 pb-5">
        <TestPanel close={()=>setOpen(false)}/>
      </div>
    </BottomSheet>}
  </>;
}

export function AiTestPage(){
  return <main className="mx-auto min-h-dvh max-w-[430px] px-4 pt-safe pb-10">
    <div className="py-4 text-xs font-bold text-emerald-800">轻律 · Fit</div>
    <TestPanel close={()=>location.replace('?demo=1')}/>
  </main>;
}

// No diary store, personal settings, history or backup access in the standalone page.
function TestPanel({close}:{close:()=>void}){
  const [saved,setSaved]=useState(()=>{
    try{return !!sessionStorage.getItem(storageKey)}catch{return false}
  });
  const [editing,setEditing]=useState(!saved);
  const [scene,setScene]=useState<typeof scenes[number][0]>('canteen');
  const [image,setImage]=useState('');
  const [result,setResult]=useState<VisionMealResult>();
  const [status,setStatus]=useState<'idle'|'reading'|'sending'>('idle');
  const [error,setError]=useState('');
  const password=useRef<HTMLInputElement>(null);
  const picker=useRef<HTMLInputElement>(null);
  const pending=useRef<AbortController|null>(null);
  const [running,setRunning]=useState(false);
  const busy=status!=='idle'||running;
  useEffect(()=>()=>pending.current?.abort(),[]);

  function save(){
    const key=password.current?.value.trim();
    if(!key || !/^sk-[!-~]+$/.test(key) || key.length<12){
      setError('请粘贴完整的百炼 Key，以 sk- 开头，不含空格。');
      return;
    }
    try{sessionStorage.setItem(storageKey,key)}
    catch{setError('浏览器禁止会话存储，未能保存。');return}
    if(password.current)password.current.value='';
    setEditing(false);setSaved(true);setError('');setResult(undefined);
  }
  function clear(){
    try{sessionStorage.removeItem(storageKey)}
    catch{setError('未能清除，请关闭当前标签页。');return}
    setSaved(false);setEditing(true);setError('');setImage('');setResult(undefined);
  }
  async function choose(file?:File){
    if(!file || busy)return;
    setStatus('reading');setError('');setImage('');setResult(undefined);
    try{setImage(await compressImageToDataUrl(file))}
    catch{setError('这张图片无法读取，请换一张 JPG 或 PNG。')}
    finally{setStatus('idle')}
  }
  async function identify(){
    if(!image || busy || editing || pending.current)return;
    let key;
    try{key=sessionStorage.getItem(storageKey)}catch{key=null}
    if(!key){setSaved(false);setEditing(true);setError('请重新填写 Key。');return}
    const controller=new AbortController();
    pending.current=controller;
    const timeout=window.setTimeout(()=>controller.abort(),45000);
    setStatus('sending');setError('');setResult(undefined);
    try{
      const meal=await analyzeMealPhoto(image,{visionApiKey:key,visionBaseUrl:provider.baseUrl,
        visionModel:provider.model,mealSource:scene},controller.signal,true);
      setResult(meal);
    }catch(err){
      const message=err instanceof Error?err.message:'';
      setError(controller.signal.aborted?'请求已超时，请稍后再试。':
        /返回 40[13]$/.test(message)?'百炼拒绝了请求，请检查 Key、北京地域和模型权限。':
        /返回 429$/.test(message)?'请求受限，请稍后再试或检查百炼额度。':
        err instanceof TypeError?'连接失败，请检查网络或浏览器的跨域限制。':
        '没有拿到可用的识别结果，请检查百炼服务或换张清晰的照片。');
    }finally{
      window.clearTimeout(timeout);pending.current=null;setStatus('idle');
    }
  }
  const total=result && mealTotals(result.items);
  return <section className="space-y-3.5 text-sm text-slate-900">
    <header className="flex items-start justify-between gap-2">
      <div><h1 className="text-xl font-bold">AI 识餐测试</h1>
        <p className="mt-1 text-xs text-slate-600">不用填资料 · 不写入日记和私教记忆</p></div>
      <button type="button" aria-label="退出测试" onClick={close} className="grid size-10 place-items-center rounded-full bg-slate-100"><X size={17}/></button>
    </header>
    <div className="space-y-3 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-black/5">
      <div className="flex items-center justify-between text-xs font-semibold">
        <span>阿里云百炼 · 北京</span><span className="font-normal text-slate-500">{provider.model}</span>
      </div>
      {editing?<form onSubmit={event=>{event.preventDefault();save()}} className="space-y-3">
        <label className="block text-sm font-semibold">API Key
          <input type="password" autoComplete="off" autoCapitalize="none" spellCheck={false}
            ref={password} placeholder="在这里粘贴 sk- 开头的 Key"
            onChange={()=>setError('')}
            className="mt-2 min-h-12 w-full rounded-xl bg-slate-50 px-3 text-base font-normal outline-emerald-600"/>
        </label>
        <p className="text-xs leading-5 text-slate-600">仅保存在当前标签页的会话中，不同步到正式设置。公用设备用完请清除。</p>
        <button className={primary} type="submit">保存到当前标签页</button>
        {saved && <button type="button" className="w-full text-xs" onClick={()=>{setEditing(false);setError('')}}>取消更换</button>}
      </form>:<div className="flex items-center gap-2 text-xs">
        <span role="status" className="mr-auto flex items-center gap-1 font-semibold text-emerald-800">
          <CheckCircle2 size={16}/>{result?'识别成功':'Key 已保存'}</span>
        <button disabled={busy} className="px-2" onClick={()=>{setEditing(true);setError('')}}>更换</button>
        <button disabled={busy} className="px-2 text-rose-700" onClick={clear}>清除</button>
      </div>}
    </div>
    {!editing && <div className="space-y-3 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-black/5">
      <div className="flex rounded-2xl bg-slate-100 p-1" role="group" aria-label="用餐场景">
        {scenes.map(([id,title])=><button type="button" key={id} disabled={busy} aria-pressed={scene===id}
          onClick={()=>{if(id!==scene){setScene(id);setResult(undefined);setError('')}}}
          className="min-h-10 flex-1 rounded-xl text-xs font-semibold text-slate-600 aria-pressed:bg-white aria-pressed:text-emerald-800 aria-pressed:shadow-sm">{title}</button>)}
      </div>
      <input ref={picker} type="file" accept="image/*" hidden aria-label="餐食照片" onChange={e=>{
        void choose(e.target.files?.[0]);e.target.value='';
      }}/>
      <button type="button" disabled={busy} onClick={()=>picker.current?.click()}
        className="flex w-full flex-col items-center gap-2 rounded-2xl bg-emerald-50 py-4 text-xs font-semibold text-emerald-800">
        {image?<img className="max-h-36 max-w-full rounded-xl object-contain" src={image} alt="待测餐食"/>:<ImagePlus size={25}/>}
        {status==='reading'?'读取中…':image?'换一张照片':'选择餐食照片'}
      </button>
      {image && !result && <button type="button" disabled={busy} className={primary} onClick={identify}>
        {status==='sending'?'正在识别…':'开始识别'}</button>}
    </div>}
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}
    {result && total && <div className="fit-arrive space-y-2 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-black/5">
      <div className="flex items-baseline justify-between"><b className="text-lg">约 {total.kcal} kcal</b><span className="text-xs">{total.totalGrams} g · 蛋白 {total.protein} g</span></div>
      {result.items.map(item=><div key={item.id} className="flex justify-between gap-2 border-t border-slate-100 py-2 text-xs">
        <span className="break-all">{item.name}</span><span className="shrink-0">{item.included?item.grams+' g · '+Math.round(item.grams*item.kcalPer100g/100)+' kcal':'疑似重复，未计入'}</span>
      </div>)}
      <p className="text-xs leading-5 text-slate-600">{ingredientReview(result.items).hint || '份量和热量是估算值，请对照实际称重。'}</p>
    </div>}
    <p className="px-1 text-xs leading-5 text-slate-600">保存不扣费。开始识别时会将压缩照片和场景发送给百炼，可能产生费用。</p>
    {!editing && new URLSearchParams(location.search).get('ai')==='1' &&
      <Suspense fallback={null}><Bench disabled={status!=='idle'} onBusy={setRunning} getKey={()=>sessionStorage.getItem(storageKey)}/></Suspense>}
  </section>;
}
