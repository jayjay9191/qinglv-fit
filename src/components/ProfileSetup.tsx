import { AiTestButton } from './AiTest';
import { useRef, useState } from 'react';
import { Leaf, ChevronRight, ArrowLeft, House, GraduationCap, Dumbbell, BriefcaseBusiness, Clock3, ShieldCheck } from 'lucide-react';
import type { AppSettings } from '../types';
import type { useFitStore } from '../store/useFitStore';
import { calcScienceProfile } from '../utils/science';
import { menu, scenes, totals } from '../utils/plans';
import { ScienceModal } from './ScienceModal';

const sceneIcons = {home:House, campus:GraduationCap, gym:Dumbbell, travel:BriefcaseBusiness, busy:Clock3};
type Store = ReturnType<typeof useFitStore>;
const primary = 'transition-colors tactile flex w-full h-12 items-center justify-center rounded-2xl apple-btn-primary text-sm font-semibold';
const field = 'mt-1 block w-full min-w-0 rounded-xl bg-[#f4f6f8] px-3 h-12 text-base text-gray-900 outline-emerald-600';
const wrap = 'min-h-dvh mx-auto max-w-[430px] px-5 pt-safe pb-10 text-[#111318] text-sm';
function Backup({store}:{store:Store}) {
  const picker=useRef<HTMLInputElement>(null);
  const [file,select]=useState<File>();
  const [message,notify]=useState('');
  const [busy,setBusy]=useState(false);
  async function restore(){
    if(!file || busy)return;
    setBusy(true);
    try {
      if(store.importJson(await file.text())) { location.reload(); return; }
      notify('无法读取这份备份，原记录未改动。');
    } catch { notify('无法读取文件，请重新选择。'); }
    finally { select(undefined); setBusy(false); }
  }
  function download(){
    try {
      const url=URL.createObjectURL(new Blob([store.exportJson()],{type:'application/json'}));
      const link=document.createElement('a');
      link.href=url;
      link.download='轻律记录.json';
      document.body.append(link);
      try { link.click(); }
      finally { link.remove(); setTimeout(()=>URL.revokeObjectURL(url),30000); }
      store.updateSettings({lastBackupAt:new Date().toISOString()});
      notify('已发起下载，请确认文件已保存。');
    } catch { notify('未能导出，请重试。'); }
  }
  return <div className="py-3 text-center text-xs text-gray-600">
    <input ref={picker} hidden type="file" accept=".json" onChange={e=>{
      select(e.target.files?.[0]); e.target.value=''; notify('');
    }}/>
    <div className="flex justify-center gap-6">
      <button disabled={busy} onClick={()=>picker.current?.click()}>导入备份</button>
      <button disabled={busy} onClick={download}>导出记录</button>
    </div>
    {file && <div className="fit-arrive rounded-2xl bg-white p-3">
      <p role="alert" className="break-all">用「{file.name}」替换本机记录？</p>
      <div className="mt-2 flex justify-center gap-4">
        <button disabled={busy} onClick={()=>select(undefined)}>取消</button>
        <button disabled={busy} className="apple-btn-tinted rounded-full px-4 font-semibold" onClick={restore}>确认导入</button>
      </div>
    </div>}
    <span role="status">{message}</span>
  </div>;
}
function PreviewButton({preview}:{preview:()=>void}){
  return <div className="flex items-stretch gap-2"><button type="button" onClick={preview} className="apple-btn-tinted flex min-w-0 flex-1 items-center justify-between rounded-2xl px-3 py-3 text-left">
    <span><b className="text-sm">免填写体验</b><span className="mt-0.5 block text-xs">仅用示例，不影响已有记录</span></span>
    <ChevronRight size={18}/>
  </button><AiTestButton wide/></div>;
}

export function Journal({store,edit,preview}:{store:Store;edit:()=>void;preview:()=>void}) {
  return <main className={wrap}>
    <div className="mt-8 flex justify-between"><b>轻律 · 自由记录</b><button onClick={edit}>重新评估 ›</button></div>
    <div className="mt-3"><PreviewButton preview={preview}/></div>
    {store.state.settings.profileMode==='guided' && <p className="mt-4">当前体重超出估算范围，已暂停建议。请核对档案，必要时咨询医生。</p>}
    <input className={field+' mt-6'} type="date" value={store.selectedDate} onChange={e=>e.target.value && store.setSelectedDate(e.target.value)}/>
    <textarea key={store.selectedDate} className={field+' min-h-64 py-4'} placeholder="随手记下吃了什么、活动和感受…" value={store.today.journal || ''} onChange={e=>store.setJournal(e.target.value)}/>
    <p className="my-3 text-xs text-gray-500">{store.saveError?'保存失败，请导出备份':'仅在本机保存 · 不计算饮食或训练目标'}</p>
    <Backup store={store}/>
  </main>;
}
export function ProfileSetup({store,close,preview}:{store:Store;close:()=>void;preview:()=>void}) {
  const prev=store.state.settings;
  const known=store.state.weights.length>0 || (prev.profileMode==='guided' && prev.startWeight>0);
  const [step,setStep]=useState(0);
  const [sources,setSources]=useState(false);
  const [checked,setChecked]=useState(false);
  const [sex,setSex]=useState(known?prev.sex:'');
  const [a,setA]=useState(known?String(prev.age):'');
  const [h,setH]=useState(known?String(prev.heightCm):'');
  const [w,setW]=useState(known?String(store.latestWeight):'');
  const [goal,setGoal]=useState(known && prev.targetWeight < store.latestWeight ? String(prev.targetWeight):'');
  const [draft,set]=useState<AppSettings>({ ...prev, scene:prev.scene??'home', foodBudget:prev.foodBudget??'simple',
    wakeHour:prev.wakeHour??7,sessionLimit:prev.sessionLimit??35, weeklyWorkoutTarget:Math.min(5,Math.max(1,prev.weeklyWorkoutTarget)), experience:prev.experience??'new', pace:prev.pace??'gentle', activityFactor:known?prev.activityFactor:1.2 });
  const bmi=+w/(+h/100)**2;
  const reduce=bmi>=24 && draft.pace!=='maintain';
  const targetWeight=reduce && goal ? +goal : +w;
  const settings={...draft,sex:sex as AppSettings['sex'],age:+a,heightCm:+h,targetWeight,pace:reduce?draft.pace:'maintain' as const};
  const science=calcScienceProfile({...settings,weightKg:+w});
  const meals=step?menu({...settings,kcalTarget:science.recommendedKcal,proteinTarget:science.proteinTarget}):[];
  const sum=totals(meals);
  const complete=a && h && w && sex;
  const valid=Number.isInteger(+a)&& +a>=18 && +a<=64 && +h>=120 && +h<=230 && +w>=35 && +w<=250 && bmi>=18.5;
  const goalOk=!reduce || (!!goal && +goal<+w && +goal/(+h/100)**2>=18.5);
  function input(label:string,value:string,change:(v:string)=>void) {
    return <label className="block min-w-0 text-xs text-gray-600">{label}<input className={field} type="number" inputMode="decimal" placeholder="—" value={value} onChange={e=>change(e.target.value)}/></label>;
  }
  function choices(title:string,key:keyof AppSettings,items:Record<string,string>) {
    return <fieldset><legend className="mb-2 text-xs text-gray-600">{title}</legend>
      <div className="flex gap-1 rounded-2xl bg-[#e9eef1] p-1">{Object.entries(items).map(([k,v])=>{
        const Icon=key==='scene' ? sceneIcons[k as keyof typeof sceneIcons] : undefined;
        return (
        <button key={k} aria-pressed={String(draft[key])===k} className="tactile flex min-h-10 flex-1 flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-xs transition-colors aria-pressed:bg-white aria-pressed:font-bold aria-pressed:text-emerald-700 aria-pressed:shadow-sm"
          onClick={()=>set({...draft,[key]:key==='mealSource' && draft.mealSource===k ? undefined : isNaN(+k)?k:+k})}>{Icon && <Icon size={17} strokeWidth={1.8}/>}{v}</button>);})}</div></fieldset>;
  }
  return <main className={wrap}>
    <header className="my-4 flex items-center gap-2 font-bold text-emerald-700">
      {step?<button aria-label="返回" onClick={()=>setStep(0)}><ArrowLeft size={20}/></button>:<Leaf size={20}/>} 轻律 · Fit
      <div className="ml-auto flex items-center gap-2 text-xs font-medium text-slate-500">
        {step ? '生活习惯' : '基础资料'} · {step+1}/2
        <span className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-200">
          <i className={'block h-full rounded-full bg-emerald-500 transition-all duration-300 '+(step?'w-full':'w-1/2')}/>
        </span>
      </div>
      {prev.profileMode && <button className="ml-2 text-xs text-gray-600" onClick={close}>取消</button>}
    </header>
    <section key={step} className={step?'fit-arrive space-y-3':'fit-arrive space-y-5 pt-4'}>
      <div><h1 className="text-2xl font-bold tracking-tight">{step?'按你的节奏来':'从现在的你开始'}</h1>
        <p className="mt-2 text-[13px] leading-5 text-slate-600">{step?'可随时换场景，已记下的餐食和训练都会保留。':'先估算日常所需。档案保存在本机。'}</p></div>
      {!step?<><PreviewButton preview={preview}/><div className="lux-card space-y-4 rounded-3xl p-4">
        <div className="grid grid-cols-3 gap-2">{input('年龄 · 岁',a,setA)}{input('身高 · cm',h,setH)}{input('体重 · kg',w,setW)}</div>
        <div className="flex items-center gap-2 text-xs text-gray-600">公式所用性别{['女','男'].map((n,i)=><button key={n} className="tactile h-10 flex-1 rounded-xl bg-gray-100 aria-pressed:bg-emerald-100 aria-pressed:text-emerald-800" aria-pressed={sex===(i?'male':'female')} onClick={()=>setSex(i?'male':'female')}>{n}</button>)}</div>
        {choices('平常活动量 · 含运动','activityFactor',{'1.2':'久坐','1.375':'轻度','1.55':'中等','1.725':'较高'})}
        {complete && <p className="animate-fade-in text-xs leading-5 text-emerald-800">{valid?'BMI '+science.bmi+(bmi<24?' · 先维持体重，关注饮食和体能。':' · 下一步选择目标和训练频率。'):'超出应用估算范围，请核对资料或选择只记录。'}</p>}
      </div>
      <div className="rounded-2xl border border-emerald-900/5 bg-[#e9f6f1] p-4 text-xs leading-5 text-[#375850]">
        <b className="flex items-center gap-1.5 text-[13px]"><ShieldCheck size={17}/>计划适用于 18–64 岁一般健康成人</b>
        <p className="my-2">孕期或哺乳期、有进食障碍史、慢性病、正在用药或受伤影响运动时，请先只记录，向医生或营养师确认方案。</p>
        <label className="flex min-h-9 items-center gap-2 font-semibold"><input type="checkbox" className="size-5 accent-emerald-700" checked={checked} onChange={e=>setChecked(e.target.checked)}/>我符合适用条件</label>
      </div>
      <button className={primary} disabled={!complete||!valid||!checked} onClick={()=>setStep(1)}>继续设置 <ChevronRight size={17}/></button>
      <button className="w-full py-1 text-emerald-700" onClick={()=>{store.setupProfile({profileMode:'journal'},0);close()}}>先只记录，不设目标</button>
      <Backup store={store}/></>:<>
        {choices('现在的生活场景','scene',scenes)}
        {bmi>=24 ? <>{choices('体重目标','pace',{maintain:'维持',gentle:'温和减量',steady:'稳步减量'})}
        {reduce && <>{input('阶段目标 · kg',goal,setGoal)}{!goalOk && goal && <p className="text-xs text-amber-700">请低于当前体重，且目标 BMI 不低于 18.5。</p>}</>}</>:null}
        <div className="grid grid-cols-2 gap-3">{choices('训练经验','experience',{new:'起步',regular:'规律'})}{choices('每周训练天数','weeklyWorkoutTarget',{'1':'1','2':'2','3':'3','4':'4','5':'5'})}</div>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" className="size-4 accent-emerald-700" checked={!!draft.lowImpact} onChange={e=>set({...draft,lowImpact:e.target.checked})}/>优先低冲击活动</label>
        <details className="rounded-2xl bg-white px-3 text-xs text-slate-600">
          <summary className="cursor-pointer py-3 font-semibold">我的一天 · 作息、用餐和训练时长</summary>
          <div className="fit-arrive space-y-3 pb-3">
            {choices('通常几点起床','wakeHour',{'6':'6 点','7':'7 点','8':'8 点','9':'9 点','10':'10 点'})}
            {choices('主要在哪吃 · 再点取消，跟随场景','mealSource',{family:'家常',canteen:'食堂',delivery:'外卖'})}
            {choices('单次训练最多','sessionLimit',{'10':'10 分钟','20':'20 分钟','35':'35 分钟'})}
            <label>方便训练的时段<select className={field} value={draft.workoutTime||''} onChange={e=>set({...draft,workoutTime:e.target.value})}>
              <option value="">按记录推测</option>{['早上','中午','下午','晚上'].map(t=><option key={t}>{t}</option>)}</select></label>
          </div>
        </details>
        {choices('用餐偏好','foodBudget',{simple:'经济家常',varied:'多些选择'})}
        <input maxLength={60} aria-label="不吃的食材" className={field+" bg-white"} placeholder="不吃什么？如 牛奶、花生（选填）" value={draft.avoidFoods||''} onChange={e=>set({...draft,avoidFoods:e.target.value})}/>
        <div className="rounded-2xl bg-emerald-50 p-3 text-xs leading-6 text-emerald-900">
          <button className="float-right underline" onClick={()=>setSources(true)}>估算依据</button>
          <b>{reduce && !goalOk?'请先确认阶段目标':science.recommendedKcal+' kcal · 蛋白 '+science.proteinTarget+'g · 水 '+science.waterBaseline+'ml'}</b>
          {goalOk && <p>{meals.length?'参考餐单合计 '+sum.kcal+' kcal / '+sum.protein+'g 蛋白':'暂无匹配的全天餐单，可自行记录。'}</p>}
          <p>按食材名称筛选，不能用于过敏原排查。</p>
        </div>
        <button disabled={!goalOk} className={primary} onClick={()=>{store.setupProfile({...settings,profileMode:'guided'},+w);close()}}>{known?'重新生成计划，保留记录':'开始我的计划'}</button>
      </>}
    </section>
    <ScienceModal open={sources} settings={settings} weightKg={+w} science={science} onClose={()=>setSources(false)}/>
  </main>;
}
