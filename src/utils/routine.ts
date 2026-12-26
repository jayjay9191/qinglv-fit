import type { AppSettings, DayRecord, DayScheduleItem, FitState } from '../types';
import { cues, machine } from './strength.ts';

export const patterns:Record<string,string>={
  椅子坐站:'蹲',腿举:'蹲',靠墙俯卧撑:'推',器械推胸:'推',坐姿划船:'拉',哑铃划船:'拉',
  臀桥:'髋',站姿后抬腿:'髋',鸟狗式:'核心',扶椅提踵:'小腿',
};
const lower=['蹲','髋','小腿'];
const area=(name:string)=>lower.includes(patterns[name])?'下肢':patterns[name]==='核心'?'腰腹':'上肢';
export function availableMoves(settings:AppSettings,gym:boolean,sore?:DayRecord['sore']){
  return Object.keys(cues).filter(n=>!settings.excludedMoves?.includes(n) &&
    (n==='哑铃划船'?settings.dumbbell:!machine(n)||gym) &&
    sore!=='全身' && (!sore || (area(n)!==sore && n!=='鸟狗式' && n!=='哑铃划船' &&
      !(sore==='腰腹' && ['蹲','髋'].includes(patterns[n])))));
}
const weekdays=['周一','周二','周三','周四','周五','周六','周日'];
const shift=(date:string,n:number)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
const strength=(d:DayScheduleItem)=>d.minutes>0 && /力量|坐站|俯卧撑|臀桥|推胸|腿举|划船|深蹲|鸟狗式/.test(d.title);
const rest=(day:string,note:string):DayScheduleItem=>({day,title:'休息或自由活动',minutes:0,modes:[],note});

export function routine(state:FitState,date:string,recover:boolean){
  const {settings,days,activePlan}=state;
  const today=days[date];
  const index=(new Date(date).getUTCDay()+6)%7;
  const week=activePlan.weekSchedule.map(d=>({...d}));
  const current=week.find(d=>d.day===weekdays[index]);
  const history=Array.from({length:56},(_,i)=>{
    const key=shift(date,-1-i);
    return key>=(activePlan.startedOn??'')?days[key]:undefined;
  });
  const lastTraining=Object.keys(days).filter(key=>key<date && key>=(activePlan.startedOn??'') &&
    days[key].workouts.some(w=>w.minutes>0)).sort().at(-1);
  const restarting=!!lastTraining && lastTraining<=shift(date,-14) && !today?.workouts.length && !today?.strengthDraft;
  let firstAfterBreak=restarting;
  const done=history.slice(0,index).filter(d=>d?.workouts.length).length;
  const recent=history.flatMap(d=>d?.workouts??[]);
  const durations=recent.map(w=>w.minutes).filter(m=>m>=5).sort((a,b)=>a-b);
  const typical=durations.length>=4 && !settings.ignoreHistory?durations[Math.floor(durations.length/2)]:undefined;
  const yesterday=new Set(days[shift(date,-1)]?.workouts.flatMap(w=>w.lifts?.map(l=>patterns[l.name])??[])??[]);
  const allowed=(gym:boolean)=>availableMoves(settings,gym,today?.sore).filter(n=>!yesterday.has(patterns[n]) &&
    !(yesterday.has('蹲') && patterns[n]==='髋') && !(yesterday.has('髋') && patterns[n]==='蹲'));
  const used=settings.ignoreHistory?[]:recent.filter(w=>w.lifts?.length).slice(0,6).flatMap(w=>[...new Set(w.lifts?.map(l=>patterns[l.name]))]);
  let previous=new Set<string>();
  if(current && !today?.workouts.length && !current.isRefeed){
    if(recover || done>=settings.weeklyWorkoutTarget) Object.assign(current,rest(current.day,recover?'今天先恢复。':'本周已达到训练天数。'));
    else if(!current.minutes && !days[shift(date,-1)]?.workouts.length){
      // Offer a missed class only when the next day is free. Never add a second class.
      const missed=week.find(d=>weekdays.indexOf(d.day)<index && d.minutes && !d.isRefeed &&
        !days[shift(date,weekdays.indexOf(d.day)-index)]?.restToday &&
        !days[shift(date,weekdays.indexOf(d.day)-index)]?.workouts.length &&
        shift(date,weekdays.indexOf(d.day)-index)>=(activePlan.startedOn??activePlan.updatedAt??date));
      const next=week.find(d=>d.day===weekdays[(index+1)%7]);
      const left=week.filter(d=>weekdays.indexOf(d.day)>index && d.minutes).length;
      if(missed && !next?.minutes && left+done<settings.weeklyWorkoutTarget && !today?.poorSleep && !today?.sore){
        Object.assign(current,{...missed,day:current.day,note:'本周有空档，可选做'+missed.day+'的课，不必补练。'});
        Object.assign(missed,rest(missed.day,'已提供其他可选时段。'));
      }
    }
  }
  for(const session of week){
    const offset=weekdays.indexOf(session.day)-index;
    if(offset<0)continue;
    if(!session.minutes || session.isRefeed || (offset===0 && today?.workouts.length)){
      previous=new Set(offset===0?today?.workouts.flatMap(w=>w.lifts?.map(l=>patterns[l.name])??[]):[]);
      continue;
    }
    const now=offset===0;
    if(firstAfterBreak){
      session.minutes=Math.min(10,session.minutes);
      session.note='两周未见训练记录，先轻量试练，不追补。';
      firstAfterBreak=false;
    }
    const limit=Math.min(settings.sessionLimit??35,now && today?.poorSleep?10:Infinity,
      typical && typical<session.minutes-5?Math.max(10,Math.ceil(typical/5)*5):Infinity);
    if(session.minutes>limit){
      session.minutes=limit;
      session.note=now && today?.poorSleep?'睡眠不足，可休息或轻松活动。':'按可用时间和以往时长缩短。';
    }
    if(!strength(session)){
      previous.clear();
      if(now && today?.sore && today.sore!=='上肢')Object.assign(session,rest(session.day,'下肢或腰腹不适，今天不安排有氧。'));
      continue;
    }
    const gym=session.modes.includes('gym');
    const pool=now?allowed(gym):availableMoves(settings,gym).filter(n=>!previous.has(patterns[n]));
    const count=(p:string)=>used.filter(x=>x===p).length;
    const ranked=(items:string[])=>items.sort((a,b)=>count(a)-count(b));
    const upper=ranked(['推','拉'].filter(p=>pool.some(n=>patterns[n]===p)));
    const legs=ranked(['蹲','髋'].filter(p=>pool.some(n=>patterns[n]===p)));
    const order=[...upper.slice(0,1),...legs.slice(0,1),...ranked([...upper.slice(1),...legs.slice(1),'核心']),'小腿'];
    const moves=order.flatMap(pattern=>{
      const choices=pool.filter(n=>patterns[n]===pattern);
      const choice=(gym?choices.find(machine):undefined)??choices[0];
      return choice?[choice]:[];
    }).slice(0,session.minutes<=10?2:3);
    previous=new Set(moves.map(n=>patterns[n]));
    used.push(...previous);
    if(!moves.length) Object.assign(session,rest(session.day,'没有合适的替代动作，先休息。'));
    else {
      if(moves.length===1)session.minutes=Math.min(10,session.minutes);
      session.moves=moves;
      session.title=moves.join('、');
      if(now && today?.sore)session.note='已避开'+today.sore+'，不舒服就停下。';
      else if(now && yesterday.size)session.note='已避开昨天练过的动作模式。';
    }
  }
  const next=week.find(d=>weekdays.indexOf(d.day)>=index+Number(!!today?.workouts.length) && d.minutes>0 && !d.isRefeed);
  const usualMode=settings.ignoreHistory?undefined:(['home','gym','outdoor'] as const)
    .map(mode=>({mode,days:history.filter(d=>d?.workouts.some(w=>w.minutes>0 && w.modes?.includes(mode))).length}))
    .filter(row=>row.days>=3).sort((a,b)=>b.days-a.days)[0];
  const habit=usualMode?'近 8 周有 '+usualMode.days+' 天记录了 '+({home:'居家',gym:'健身房',outdoor:'户外'})[usualMode.mode]+'训练。':'';
  return {week,done,restarting,typical,habit,next,home:allowed(false),gym:allowed(true),
    pool:allowed(!!current?.modes.includes('gym')),note:current?.note};
}
