import type { FitState, Lift } from '../types';
import { cues, machine } from './strength.ts';

type Sample = { total:number; sameLoad:boolean; badLoad:boolean; feedback:string; day:string; age:number; sets:number; kg:number; reps:number; uniform:boolean; easy:boolean; hard:boolean; moderate:boolean };
export type Progress = {
  name:string; samples:Sample[]; action:string; reason:string;
  comparison?:string; holdVolume?:boolean; offerSet?:boolean; target?:number; reset:boolean; advance:boolean;
};

function sample(day:string,age:number,lifts:Lift[],easy:boolean,hard:boolean,moderate:boolean):Sample {
  const {kg,reps}=lifts[0];
  const feedback=lifts.some(l=>l.reserve==='变形')?'动作变形':lifts.some(l=>l.reserve==='0–1')?'余 0–1 次':
    lifts.every(l=>l.reserve==='2+')?'余 2+ 次':'';
  const strained=feedback==='动作变形'||feedback==='余 0–1 次';
  return {day,age,kg,reps,feedback,hard:hard||strained,easy:!hard&&!strained&&(easy||feedback==='余 2+ 次'),moderate,
    total:lifts.reduce((n,l)=>n+l.sets*l.reps,0),
    sameLoad:lifts.every(l=>l.kg===kg),badLoad:lifts.some(l=>machine(l.name)&&l.kg<=0),
    sets:lifts.reduce((n,l)=>n+l.sets,0),
    uniform:lifts.every(l=>l.kg===kg && l.reps===reps && Number.isInteger(l.sets) && l.sets>0)};
}

// One observation per exercise per calendar day. Keep split workouts together.
export function progression(state:FitState,date:string,pause:string,preferred:string[]=[]) {
  const byName=new Map<string,Sample[]>();
  const start=state.activePlan.startedOn??'';
  for(let age=0;age<56;age++){
    const day=new Date(Date.parse(date)-86400000*age).toISOString().slice(0,10);
    if(day<start)break;
    const workouts=state.days[day]?.workouts??[];
    const names=new Set(workouts.flatMap(w=>w.lifts?.map(l=>l.name)??[]));
    for(const name of names){
      const entries=workouts.filter(w=>w.lifts?.some(l=>l.name===name));
      const lifts=entries.flatMap(w=>w.lifts!.filter(l=>l.name===name));
      const list=byName.get(name)??[];
      list.push(sample(day,age,lifts,entries.every(w=>w.effort==='轻松'),entries.some(w=>w.effort==='吃力'),entries.every(w=>w.effort==='适中')));
      byName.set(name,list);
    }
  }
  // A confirmed increase starts an observation week, including when the user
  // changed the load independently or logged a workout earlier today.
  const increased=[...byName.values()].some(samples=>samples.some((a,i)=>{
    const b=samples[i+1];
    return b && a.age<7 && !a.badLoad && !b.badLoad &&
      (a.sets>b.sets || !a.sameLoad || !b.sameLoad || a.kg>b.kg || (a.kg===b.kg && a.total>b.total));
  }));
  const decline=new Set<string>();
  const strain=new Set<string>();
  for(const [name,samples] of byName){
    const [a,b,c]=samples;
    if(a.age<7 && c && c.age-a.age<=21 && [a,b,c].every(s=>!s.badLoad && s.sameLoad && s.kg===a.kg && s.sets===a.sets)
      && a.total<b.total && b.total<c.total) decline.add(name);
    if(samples.some(s=>s.age<7 && s.hard)) strain.add(name);
  }
  const caution=!!(decline.size || strain.size || [...byName.values()].some(([s])=>s.age<7 && s.badLoad));
  const results:Progress[]=[];
  // Rotate eligible movements by the oldest recorded increase, rather than always
  // awarding the first exercise in a session the only progression opportunity.
  function sinceIncrease(samples:Sample[]){
    return samples.find((a,i)=>{
      const b=samples[i+1];
      return b && a.sameLoad && b.sameLoad && !a.badLoad && !b.badLoad &&
        (a.kg>b.kg || (a.kg===b.kg && a.total>b.total));
    })?.age??56;
  }
  const queue=[...byName].sort((a,b)=>Number(preferred.includes(b[0]))-Number(preferred.includes(a[0])) ||
    sinceIncrease(b[1])-sinceIncrease(a[1]));
  for(const [name,samples] of queue){
    const [last,prior]=samples;
    if(last.age>=28 || state.settings.excludedMoves?.includes(name))continue;
    const baseline=samples.find(s=>s.age>=28 && s.sameLoad && last.sameLoad && !s.badLoad && !last.badLoad &&
      s.sets===last.sets && s.kg===last.kg);
    const comparison=baseline?'同负重同组数 · '+baseline.day.slice(5).replace('-','/')+' 至 '+last.day.slice(5).replace('-','/')+
      ' 合计 '+baseline.total+' → '+last.total+' 次':undefined;
    const holdVolume=!!pause || caution || last.hard;
    const add=(action:string,reason:string,target?:number,reset=false,advance=false)=>
      results.push({name,samples:samples.filter(s=>s.age<28),comparison,holdVolume,action,reason,target,reset,advance,offerSet:advance && !target && last.kg===0});
    if(last.age>=14) add('轻量重启','已隔两周，先用容易控制的难度试一组。',undefined,true);
    else if(last.badLoad) add('核对负重','器械重量记录为零，请先核对器械标重。',undefined,true);
    else if(decline.has(name)) add('减量恢复','相同负重和组数下，总次数连续两次下降。先休息，恢复后轻量试一组。',undefined,true);
    else if(last.hard && last.feedback && last.feedback!=='余 2+ 次') add('先减量','上次'+last.feedback+'，恢复后先降低难度，动作稳定再继续。',undefined,true);
    else if(last.hard) add('先减量','上次整场吃力，恢复后少做几次或减轻负重。',undefined,true);
    else if(pause) add('暂不加量',pause);
    else if(caution) add('暂不加量','近期有动作需要核对或恢复，先保持训练量。');
    else if(increased) add('观察一周','近 7 天已有动作加量，先巩固，不叠加进阶。');
    else if(last.age<2) add('先恢复','刚练过这个动作，隔天再评估。');
    else if(!Object.hasOwn(cues,name)) add('对照记录','自定义动作请自行核对器械和动作标准。');
    else if(!prior || prior.age>=28 || prior.age-last.age>=14) add('建立基线','再记一次相同负重、组数和整场感受。');
    else if(prior.age-last.age<2) add('维持','两次训练日相邻，先拉开间隔再观察。');
    else if(!last.easy || !prior.easy) add('维持','两次记录未显示足够余力，先稳定动作。');
    else if(!last.uniform || !prior.uniform || last.kg!==prior.kg || last.sets!==prior.sets || last.reps!==prior.reps)
      add('巩固上次','两次负重、次数或组数不同，先保持上次水平。');
    else if(last.kg<0 || last.kg>1000 || !Number.isInteger(last.reps) || last.reps<8 || last.reps>12 || last.sets>2) add('维持','超出基础跟练范围，先核对动作和负重。');
    else if(results.some(p=>p.advance)) add('维持','本轮只尝试进阶一个动作。');
    else if(last.reps<12) add('每组试 '+(last.reps+1)+' 次','连续两次同量且有余力。动作稳定再多做一次。',last.reps+1,false,true);
    else if(last.kg>0) add('可试小幅加重','两次每组 12 次且有余力。仅在同一器械能小幅加重时试一组，先回到 8 次。',undefined,false,true);
    else if(last.sets===1) add('可试第 2 组','两次自重 12 次且有余力。时间充足时再加一组，不加次数。',undefined,false,true);
    else add('保持两组','两次自重两组都完成，保持动作幅度与控制。');
  }
  results.sort((a,b)=>Number(b.reset)-Number(a.reset)||Number(b.advance)-Number(a.advance));
  return {results,increased,caution,declining:decline.size>0,
    restToday:results.some(p=>p.samples[0].age<2 && (decline.has(p.name)||p.samples[0].hard))};
}
export function sampleLabel(s:Sample){
  if(s.badLoad)return '器械负重待核对';
  if(!s.uniform && s.sameLoad)return (s.kg?s.kg+' kg':'自重')+' · '+s.sets+' 组合计 '+s.total+' 次';
  return s.uniform?(s.kg?s.kg+' kg':'自重')+' × '+s.reps+' 次 × '+s.sets+' 组':s.sets+' 组 · 分组不同';
}
export function progressText(p:Progress){
  return p.name+'上次 '+sampleLabel(p.samples[0])+'，'+p.action+'。'+p.reason;
}
