import type { DayRecord, Lift, StrengthDraft, WorkoutEntry } from '../types';

const nhs='https://www.nhs.uk/live-well/exercise/strength-exercises/';
const mayo='https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/';
const bridge='https://www.mayoclinic.org/healthy-lifestyle/adult-health/in-depth/back-pain/art-20546859';
const wall='离墙约一臂，双手与胸同高。身体保持一线，屈肘靠近墙，再推回。';
export const cues: Record<string,{cue:string;url:string}> = {
  '椅子坐站':{cue:'用稳固无轮的椅子。双脚踩实，微微前倾站起，再慢慢坐下。',url:nhs},
  '靠墙俯卧撑':{cue:wall,url:nhs},
  '臀桥':{cue:'仰卧屈膝，脚掌踩地，收紧腹臀，抬髋至肩、髋、膝大致成线，再缓慢落下。',url:bridge},
  '扶椅提踵':{cue:'扶稳椅背，缓慢抬起两侧脚跟，保持平衡再慢慢放下。',url:nhs},
  '站姿后抬腿':{cue:'扶稳椅背，单腿向后小幅抬起，别向后弓腰。左右都做，记录每侧次数。',url:nhs},
  '鸟狗式':{cue:'四点跪撑，手在肩下、膝在髋下。收紧腹部，缓慢伸出对侧手脚，躯干不扭转。记录每侧次数。',url:'https://www.mayoclinic.org/healthy-lifestyle/fitness/in-depth/core-strength/art-20546851'},
  '哑铃划船':{cue:'一手扶稳训练凳，背部保持自然平直。另一手把哑铃拉向腰侧，慢慢放下。左右各做，填单手重量与每侧次数。',url:mayo+'bent-over-row/vid-20084680'},
  '腿举':{cue:'先调好座椅，背部贴靠垫，膝盖沿脚尖方向移动。蹬起时不要锁死膝盖。',url:mayo+'leg-press/vid-20084684'},
  '器械推胸':{cue:'调座椅使握把接近胸部中段。背贴靠垫，平稳推开，不锁死肘关节。',url:mayo+'chest-press/vid-20084687'},
  '坐姿划船':{cue:'胸部贴稳支撑垫，背部自然挺直。向后拉时让肩胛靠近，别借身体摆动。',url:mayo+'seated-row/vid-20084688'},
};
export const machine=(name:string)=>['腿举','器械推胸','坐姿划船','哑铃划船'].includes(name);
export const validReserve=(l:Lift)=>l.reserve===undefined || ['0–1','2+','变形'].includes(l.reserve);
export function exerciseList(title:string,mode:StrengthDraft['mode']){
  const parsed=title.replace(/^轻量 · /,'').split('、').map(n=>n==='坐站'?'椅子坐站':n==='墙面推撑'?'靠墙俯卧撑':n);
  if(parsed.length<=5 && new Set(parsed).size===parsed.length &&
    parsed.every(n=>Object.hasOwn(cues,n) && ((mode==='gym')===machine(n)||n==='哑铃划船'))) return parsed;
  return mode==='gym'?['腿举','器械推胸','坐姿划船']:['椅子坐站','靠墙俯卧撑','臀桥'];
}
export const setGoal=(d:StrengthDraft,name:string)=>d.completed.some(l=>l.name===name && (l.reserve==='变形'||l.reserve==='0–1'))
  ? countSets(d.completed,name) : d.rounds+Number(!!d.extras?.includes(name));
export const totalSets=(d:StrengthDraft)=>d.names.reduce((total,n)=>total+setGoal(d,n),0);

export function recapMinutes(draft:StrengthDraft, now:number) {
  const elapsed=Math.round((now-draft.started)/60000);
  // A long-open draft is not a reliable exercise timer.
  if(!Number.isFinite(elapsed) || now<draft.started || elapsed>180 || elapsed>draft.goalMinutes*2)return '';
  return String(Math.max(1,elapsed));
}

export function canSaveRecap(minutes:string) {
  return /^\d{1,3}$/.test(minutes) && +minutes>0 && +minutes<=180;
}

export function undoWorkoutSave(day:DayRecord, id:string, draft?:StrengthDraft):DayRecord {
  if (!day.workouts.some(w=>w.id===id)) return day;
  return {...day, workouts:day.workouts.filter(w=>w.id!==id),
    strengthDraft:day.strengthDraft ?? draft};
}

export function validDraft(d:StrengthDraft){
  return !!d && ['home','gym'].includes(d.mode) && [1,2].includes(d.rounds) &&
    [d.started,d.restUntil,d.goalMinutes].every(Number.isFinite) &&
    (d.recap===undefined || (!!d.recap && typeof d.recap.minutes==='string' &&
      /^\d{0,3}$/.test(d.recap.minutes) &&
      (d.recap.effort===undefined || ['轻松','适中','吃力'].includes(d.recap.effort)))) &&
    Array.isArray(d.names) && d.names.length>0 && d.names.length<=5 &&
    Array.isArray(d.completed) && (!d.recap || d.completed.length>0) && (d.extras===undefined || (Array.isArray(d.extras) && d.rounds===1 &&
      new Set(d.extras).size===d.extras.length && d.extras.every(n=>d.names.includes(n)))) && d.completed.length<=totalSets(d) && d.completed.every(l=>!!l) &&
    new Set(d.names).size===d.names.length && d.names.every(n=>typeof n==="string" && Object.hasOwn(cues,n) && countSets(d.completed,n)<=d.rounds+Number(!!d.extras?.includes(n))) &&
    d.completed.every(l=>(!machine(l.name)||l.kg>0) && validReserve(l) && d.names.includes(l.name) && l.sets===1 && l.kg>=0 &&
      Number.isFinite(l.kg) && l.kg<=1000 && l.reps<=100 && l.reps>0 && Number.isInteger(l.reps));
}

export function previousSet(history:WorkoutEntry[],name:string,index:number) {
  for(const entry of history) {
    const lifts=entry.lifts?.filter(l=>l.name===name);
    if(!lifts?.length) continue;
    let remaining=index;
    const lift=lifts.find(l=>{remaining-=l.sets;return remaining<0})??lifts.at(-1)!;
    const advice=entry.effort==='吃力'?'上次较吃力，今天先减少次数或负重。':
      '先保持动作稳定，做不到就少做几次。';
    return {lift,advice};
  }
}
export function countSets(list:Lift[], name:string){
  return list.filter(l=>l.name===name).length;
}
export function nextExercise(d:StrengthDraft){
  return d.names.find(n=>countSets(d.completed,n)<setGoal(d,n));
}
export function appendSet(d:StrengthDraft,name:string,reps:number,kg:number,now:number,reserve?:Lift["reserve"]):StrengthDraft {
  if(d.recap||!d.names.includes(name)||!Number.isInteger(reps)||reps<1||reps>100||!Number.isFinite(kg)||kg<0||
    kg>1000||(machine(name)&&kg===0)||countSets(d.completed,name)>=setGoal(d,name)||now<d.restUntil)return d;
  const completed=[...d.completed,{name,kg,reps,sets:1,...(reserve?{reserve}:{})}];
  return {...d,completed,restUntil:completed.length===totalSets({...d,completed})?0:now+75000};
}
