import { useEffect, useRef, useState } from 'react';
import { createTrial } from '../utils/trial';
import { createInitialState } from '../store/useFitStore';
import { reviewPlan } from '../utils/adaptiveCoach';
import { calcScienceProfile } from '../utils/science';
import { askCoachLLM } from '../utils/coach';
import { analyzeMealPhoto, analyzeMealText, BAILIAN_VISION, compressImageToDataUrl, readMenu } from '../utils/visionMeal';
import { mealTotals } from '../utils/mealEstimate';

type Sample={id:string;scene:'canteen'|'delivery'|'family';image:string;ref:[number,number]|null};
const scenes={canteen:'食堂',delivery:'外卖',family:'家常菜'};
const button='w-full min-h-11 rounded-xl bg-emerald-50 font-semibold text-emerald-800 disabled:opacity-50';
const sentence='午饭吃了熟米饭150克、番茄炒蛋半份和一小碗紫菜汤';
const question='最近三天漏记晚餐，聚餐后体重涨了一公斤，停练了一周。下一餐和恢复训练怎么安排？要不要降低热量？';
const dishes=['白米饭','清蒸鲈鱼','番茄炒蛋','炒青菜','红烧肉'];
function menu(){
  const c=document.createElement('canvas');
  c.width=640;c.height=500;
  const ctx=c.getContext('2d')!;
  ctx.fillStyle='white';ctx.fillRect(0,0,640,500);
  ctx.fillStyle='black';ctx.font='42px sans-serif';
  dishes.forEach((name,i)=>ctx.fillText(name+'     '+[2,15,6,4,10][i]+' 元',40,80+i*87));
  return c.toDataURL();
}

function fixture(key:string){
  const date='2026-12-20';
  const state=createTrial(createInitialState(),date);
  for(const day of Object.values(state.days)){
    day.workouts=[];
    if(day.date>='2026-12-17' && day.date<date){day.meals=day.meals.filter(m=>m.time!=='18:30');day.dietLog=undefined}
  }
  const settings={...state.settings,visionApiKey:key,visionBaseUrl:BAILIAN_VISION.baseUrl,
    visionModel:BAILIAN_VISION.model,aiBaseUrl:BAILIAN_VISION.baseUrl,aiModel:'qwen-plus'};
  const latestWeight=state.weights.at(-1)!.kg;
  const science=calcScienceProfile({...settings,weightKg:latestWeight});
  const today=state.days[date];
  const kcalIn=today.meals.reduce((s,m)=>s+m.kcal,0);
  const protein=today.meals.reduce((s,m)=>s+m.protein,0);
  const review=reviewPlan(state,date,science.safeKcalMin,undefined,science.recommendedKcal);
  return {today,settings,latestWeight,science,review,isToday:true,hour:11,schedule:review.training.week,
    mealPlan:state.activePlan.mealPlan,summary:{kcalIn,protein,waterMl:0,workoutKcal:0,workoutMin:0,
      activeBurn:0,netDeficit:0,remainingKcal:settings.kcalTarget-kcalIn},
    weeklyStats:{workoutDays:0,waterHitDays:0,proteinHitDays:0,avgKcal:null},
    cheatStatus:{stamps:0,cycle:7,unlocked:false,activeToday:false,daysLeft:7}};
}

function reason(e:unknown){
  if(!(e instanceof Error))return '未知错误';
  if(e instanceof TypeError)return '图片读取或网络连接失败';
  if(e.name==='TimeoutError')return '超时';
  return e.message.match(/^(?:识图接口返回 |解析接口返回 |API )\d{3}$|^(识别结果不完整|没认出食物|份量或营养数据不完整|缺少菜名或克数|看不清菜名|空回复)/)?.[0]||'返回格式异常';
}

export default function AiBench({getKey,onBusy,disabled}:{getKey:()=>string|null;onBusy:(v:boolean)=>void;disabled:boolean}){
  const [model,setModel]=useState('qwen3-vl-plus');
  const [samples,setSamples]=useState<Sample[]>([]);
  const [lines,setLines]=useState<string[]>([]);
  const [progress,setProgress]=useState('');
  const pending=useRef<AbortController|null>(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  const busy=!!progress||disabled;
  async function load(file?:File){
    if(busy)return;
    setProgress('读取中');setSamples([]);setLines([]);
    try{
      const data:Sample[]=file?JSON.parse(await file.text()):await (await fetch('http://127.0.0.1:4297/fit-samples.json',
        {credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(6000)})).json();
      if(!Array.isArray(data)||!data.length||data.length>20||!data.every(s=>
        /^[\w.-]{1,36}$/.test(s.id)&&Object.hasOwn(scenes,s.scene)&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(s.image)&&
        (!s.ref||(Array.isArray(s.ref)&&s.ref.length===2&&s.ref.every(v=>Number.isFinite(v)&&v>0)))))throw Error();
      setSamples(data);
    }catch{setLines(['未读取到本机样本，请选择有效的 JSON 样本包。'])}
    finally{setProgress('')}
  }
  async function run(mode:'photos'|'text'|'menu'|'coach'){
    if(busy||pending.current)return;
    const ctrl=new AbortController();
    pending.current=ctrl;onBusy(true);setLines([]);
    const log=(s:string)=>setLines(l=>[...l,s]);
    try{
      const key=getKey();
      if(!key){log('请重新填写 Key');return}
      const input=fixture(key);
      const {settings}=input;
      settings.visionModel=model;
      if(mode==='text'){
        setProgress('文字记餐');
        const meal=await analyzeMealText(sentence,settings);
        log('文字 · '+meal.items.map(i=>i.name+i.grams+'g').join('、')+' · '+mealTotals(meal.items).kcal+' kcal');
        return;
      }
      if(mode==='menu'){
        setProgress('模拟菜单');
        log('菜单 · '+await readMenu(menu(),settings));
        return;
      }
      if(mode==='coach'){
        setProgress('私教');
        const reply=await askCoachLLM(question,[],input);
        log('私教 · '+reply.text+(reply.patch?'（含计划修改，未应用）':''));
        return;
      }
      log(model+' · 无菜名示例');
      let n=0,g=0,k=0;
      for(const [i,s] of samples.entries()){
        if(ctrl.signal.aborted)break;
        setProgress('识别 '+(i+1)+' / '+samples.length);
        const blob=await (await fetch(s.image)).blob();
        const image=await compressImageToDataUrl(new File([blob],s.id,{type:blob.type}));
        let result;
        try{result=await analyzeMealPhoto(image,{...settings,mealSource:s.scene},AbortSignal.any([ctrl.signal,AbortSignal.timeout(45000)]),true)}
        catch(e){
          if(ctrl.signal.aborted)throw e;
          const message=reason(e);
          log(s.id+' · '+message);
          if(/接口返回|连接失败|超时/.test(message))break;
          continue;
        }
        const a=mealTotals(result.items);
        let diff='无称重';
        if(s.ref){
          const dg=a.totalGrams-s.ref[0],dk=a.kcal-s.ref[1];
          n++;g+=Math.abs(dg);k+=Math.abs(dk);
          diff='偏差 '+dg.toFixed(1)+' g / '+dk.toFixed(1)+' kcal';
        }
        log(s.id+' · '+a.totalGrams+' g / '+a.kcal+' kcal · '+diff+' · '+result.items.filter(x=>x.included).map(x=>x.name+x.grams+'g').join('、'));
      }
      if(n)log(n+' 张标注样本平均绝对误差 '+(g/n).toFixed(1)+' g / '+(k/n).toFixed(1)+' kcal');
    }catch(e){
      log(ctrl.signal.aborted?'已停止':'测试中断 · '+reason(e));
    }finally{pending.current=null;onBusy(false);setProgress('')}
  }
  return <details className="rounded-2xl bg-white p-3 text-xs leading-5">
    <summary className="cursor-pointer py-2 font-bold">批量与其他 AI 测试</summary>
    <div className="space-y-2">
      <p>仅在本机读取样本包。开始测试才发给百炼，可能产生费用。新测试会替换结果。</p>
      <label className="block">批量与菜单模型 <select disabled={busy} className="min-h-10 rounded-lg bg-slate-100 px-2" value={model} onChange={e=>{setModel(e.target.value);setLines([])}}>
        <option>qwen-vl-plus</option><option>qwen3-vl-plus</option>
      </select></label>
      <button disabled={busy} className={button} onClick={()=>load()}>读取本机测试包</button>
      <input type="file" accept=".json" aria-label="选择样本包" disabled={busy} className="max-w-full" onChange={e=>{
        const f=e.target.files?.[0];if(f)void load(f);e.target.value='';
      }}/>
      {!!samples.length&&<><div className="grid grid-cols-4 gap-1">{samples.map((s,i)=><div key={i}>
        <img src={s.image} alt={s.id} className="aspect-square w-full rounded-lg object-cover"/>{scenes[s.scene]}</div>)}</div>
        <button className={button} disabled={busy} onClick={()=>run('photos')}>开始批量识餐（{samples.length} 张）</button></>}
      <p>使用虚拟档案、午餐描述、模拟菜单和漏记后复训问题。私教与文字使用 qwen-plus。</p>
      <div className="flex gap-2">
        <button className={button} disabled={busy} onClick={()=>run('text')}>测文字</button>
        <button className={button} disabled={busy} onClick={()=>run('menu')}>测菜单</button>
        <button className={button} disabled={busy} onClick={()=>run('coach')}>测私教</button>
      </div>
      {progress&&<p role="status">{progress} {progress!=='读取中'&&<button className="p-2" onClick={()=>pending.current?.abort()}>停止后续请求</button>}</p>}
      {lines.map((s,i)=><p className="break-words border-t border-slate-100 pt-2" key={i}>{s}</p>)}
    </div>
  </details>
}
