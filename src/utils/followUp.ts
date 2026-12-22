import type {FitState} from '../types';

export function followUp(state:FitState,date:string,averages:(number|null)[],boundary:number){
  const {settings}=state;
  const prior=Array.from({length:56},(_,i)=>{
    const key=new Date(Date.parse(date)-(i+1)*86400000).toISOString().slice(0,10);
    return {key,d:key>=(state.activePlan.startedOn??'')?state.days[key]:undefined};
  });
  const logged=(d:typeof prior[number]['d'])=>d?.brief || d?.cheatUsed || d?.meals?.some(m=>!m.demo&&!m.isCheat);
  let gap=prior.findIndex(({d})=>logged(d));
  if(gap<0){
    const last=Object.keys(state.days).filter(k=>k<prior[prior.length-1].key && k>=(state.activePlan.startedOn??'') && logged(state.days[k])).sort().at(-1);
    if(last)gap=Math.round((Date.parse(date)-Date.parse(last))/86400000)-1;
  }
  const recent=prior.slice(0,14);
  const social=recent.filter(({d})=>d?.brief||d?.cheatUsed).length;
  const weekends=recent.filter(({key,d})=>d && [0,6].includes(new Date(key).getUTCDay()) &&
    (d.brief||d.cheatUsed||d.dietLog==='漏记')).length;
  const [steps,previous]=[0,7].map(start=>{
    const logs=recent.slice(start,start+7).flatMap(({d},i)=>
      d && d.steps>0 && (recent[7-start+i].d?.steps??0)>0?[d.steps]:[]);
    return logs.length>=5?Math.round(logs.reduce((a,b)=>a+b,0)/logs.length):null;
  });
  const lessWalking=steps!==null && previous!==null && previous-steps>=1000 && steps<=previous*0.8;
  const movement=steps!==null && previous!==null?'日均步数 '+previous+' → '+steps+'，仅比较两周都有记录的同一星期几。':'';
  const hunger=recent.filter(({d})=>d?.meals?.some(m=>!m.demo&&!m.isCheat&&m.fullness==='还饿')).length;
  const satisfaction=!settings.ignoreHistory && hunger>=3?'近两周有 '+hunger+' 天吃完仍饿。下一餐检查主食、蔬菜和蛋白质食物是否齐全。':'';
  const audit=weekends>=2?'近两周有 '+weekends+' 个周末日记录不完整。下次外食先记饮料、酱汁和大致份量。':
    social?'近两周有 '+social+' 天含简记或弹性餐。先核对这些天的份量，不用补偿。':
    lessWalking?movement+'先核对是否少带手机，再看通勤和日常走动有无变化。':'';
  const [a,b,c]=averages.slice(-3);
  const rising=a!==null && b!==null && c!==null && c>b && b>a;
  const maintenance=settings.pace==='maintain';
  const maintainHint=maintenance && rising?'连续两周均重回升。先核对称重条件和近期作息，不自动重启减脂。':'';
  const start=settings.startWeight;
  const milestone=!maintenance && c!==null && start>boundary && c>boundary?
    Math.max(boundary,start-5*(1+Math.floor(Math.max(0,start-c)/5))):null;
  const stage=milestone===null || c===null?null:{kg:Math.ceil(milestone*10)/10,percent:Math.min(99,Math.max(0,Math.round(100*(start-c)/(start-boundary))))};
  return {gap,movement,audit,lessWalking,satisfaction,hunger:settings.ignoreHistory?0:hunger,holdCut:hunger>=3,maintainHint,stage};
}
