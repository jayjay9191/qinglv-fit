import {followUp} from './followUp.ts';
import { eatingWindows } from './mealWindows.ts';
import { routine } from './routine.ts';
import { usualMeals } from './mealMemory.ts';
import { calibrateEnergy } from './science.ts';
import { progression, progressText } from './progression.ts';
import { cues } from './strength.ts';
import type { FitState, PlanPatch } from '../types';

const mean = (values: number[]) => values.reduce((sum, n) => sum + n, 0) / values.length;

function medianWeight(values:number[]) {
  const sorted=[...values].sort((a,b)=>a-b);
  const mid=Math.floor(sorted.length/2);
  return sorted.length%2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
}

// Calendar labels only. Subtracting UTC days here avoids daylight-saving drift.
function earlier(day: string, offset: number) {
  return new Date(Date.parse(day + 'T00:00:00Z') - offset * 86400000).toISOString().slice(0, 10);
}

export function reviewPlan(state: FitState, date: string, floor: number, theory?:number, recommended?:number) {
  const { settings, activePlan } = state;
  const dates = Array.from({ length: 14 }, (_, i) => earlier(date, i + 1));
  const since=activePlan.startedOn??'';
  const weights = new Map(state.weights.filter(w => w.date>=since && Number.isFinite(w.kg) && w.kg > 0).map(w => [w.date, w.kg]));
  function recordedMeals(key: string) {
    const day=state.days[key];
    if (key<since || !day) return [];
    return (day.meals??[]).filter(m=>!m.isCheat && !m.demo && Number.isFinite(m.kcal) &&
      m.kcal>0 && Number.isFinite(m.protein));
  }
  function validMeals(key:string){
    const day=state.days[key];
    return day?.brief || day?.cheatUsed || day?.dietLog==='漏记' ? [] : recordedMeals(key);
  }
  const uncertain=(list:ReturnType<typeof validMeals>)=>list.some(m=>m.parts?.some(p=>p.uncertain));
  const multiple = (list: ReturnType<typeof validMeals>) => !uncertain(list) && eatingWindows(list)>=2;
  const verified=(key:string)=>{
    const meals=validMeals(key);
    return state.days[key]?.dietLog==='完整' && multiple(meals) && meals.reduce((n,m)=>n+m.kcal,0)>=floor;
  };
  const verifiedWeek=dates.slice(0,7).filter(verified).length;
  // Two logged meals can be a complete day. Ask only when coverage or intake is atypical.
  const threeMealsTypical=dates.filter(k=>verified(k) && eatingWindows(validMeals(k))>=3).length>=7;
  const incomplete=(k:string)=>{
    const list=validMeals(k);
    if(!multiple(list) || state.days[k]?.dietLog==='完整')return false;
    const total=list.reduce((n,m)=>n+m.kcal,0);
    return total<Math.max(floor,settings.kcalTarget*0.8) || (threeMealsTypical && eatingWindows(list)<3);
  };
  const suspect=dates.find(incomplete);
  // Offer a diary shortcut for isolated entries without changing calibration rules.
  const auditDay=suspect ?? dates.slice(0,7).find(k=>{
    const list=validMeals(k);
    return !state.days[k]?.dietLog && list.length>0 && !multiple(list);
  });
  const minutesOn = (key:string) => key<since ? 0 : state.days[key]?.workouts.reduce((sum,w)=>sum+w.minutes,0) ?? 0;
  const summarize = (keys: string[]) => {
    const kg = keys.flatMap(key => weights.get(key) ?? []);
    const meals=keys.map(validMeals);
    const logged=meals.filter((list,i)=>multiple(list) && !incomplete(keys[i]));
    const kcal = logged.map(list => list.reduce((n, m) => n + m.kcal, 0));
    const protein = logged.map(list => list.reduce((n, m) => n + m.protein, 0));
    const minutes = keys.map(minutesOn).filter(n=>n>0);
    return { kg, logged, kcal, protein, minutes };
  };
  const weeks = [dates.slice(0, 7), dates.slice(7)].map(summarize);
  const [now, prior] = weeks;
  const delta = weeks.every(w => w.kg.length >= 3)
    ? Math.round((mean(now.kg) - mean(prior.kg)) * 100) / 100 : null;
  const adequate = weeks.every(w => w.logged.length >= 5);
  const speedLimit=delta===null?0.9:Math.min(0.9,mean(prior.kg)*0.01);
  // Use a second measure of the same weekly samples. Never discard a weigh-in.
  const medianDelta=delta===null ? null : Math.round(100*(medianWeight(now.kg)-medianWeight(prior.kg)))/100;
  const noisy=delta!==null && medianDelta!==null &&
    (Math.abs(delta-medianDelta)>=0.2-1e-8 || (-delta>speedLimit)!==(-medianDelta>speedLimit));
  // Keep today's reading out of completed weeks. A recent jump can defer a cut,
  // but cannot by itself change a weekly average or explain the cause.
  const readings=[date,...dates].flatMap(key=>weights.get(key)??[]);
  const spikeIndex=readings.slice(0,2).findIndex((kg,i)=>{
    const baseline=readings.slice(i+1,i+8);
    if(baseline.length<3)return false;
    const center=medianWeight(baseline);
    return Math.abs(kg-center)>=Math.max(1,center*0.01);
  });
  const recentSpike=spikeIndex>=0;
  const fast = !noisy && delta !== null && -delta > speedLimit;
  const rate=delta===null?null:Math.round(1000*delta/mean(prior.kg))/10;
  const held = !!activePlan.reviewedOn && activePlan.reviewedOn <= date && activePlan.reviewedOn > earlier(date, 7);
  const avg = now.kcal.length ? Math.round(mean(now.kcal)) : null;
  const protein = now.protein.length ? Math.round(mean(now.protein)) : null;
  const minutes = now.minutes.reduce((sum, n) => sum + n, 0);
  const weightText = delta === null ? '待补称重' : (delta > 0 ? '+' : '') + delta.toFixed(2) + ' kg';
  const lastWeek = dates.slice(0, 7).map(key => key>=since ? state.days[key] : undefined);
  const tired = lastWeek.filter(d => d?.feeling === '疲劳').length;
  const hungry = lastWeek.filter(d => d?.feeling === '很饿').length;
  const times = settings.ignoreHistory?[]:lastWeek.flatMap(d=>{
    const first=d?.workouts.map(w=>w.time).filter(t=>/^([01]\d|2[0-3]):[0-5]\d/.test(t)).sort()[0];
    return first?[Number(first.slice(0,2))]:[];
  });
  const usualTime = times.length >= 3 ? times.sort((a,b) => a-b)[Math.floor(times.length / 2)] + ' 点左右' : '';
  const timing = settings.workoutTime || usualTime;
  const notes: string[] = [];
  const changes: string[] = [];
  const patch: PlanPatch = {};
  const under = weeks.every(w => w.minutes.length < settings.weeklyWorkoutTarget);
  const typical = [...now.minutes, ...prior.minutes].sort((a, b) => a - b);
  const middle = Math.floor(typical.length / 2);
  const median = !typical.length ? 0 : typical.length % 2 ? typical[middle] : (typical[middle - 1] + typical[middle]) / 2;
  const cap = median ? Math.max(15, Math.ceil(median / 5) * 5) : 0;
  const mature = weeks.every(w=>w.kg.length>=3);
  const boundary = Math.max(settings.targetWeight||0,24*(settings.heightCm/100)**2);
  const reached = mature && !noisy && weeks.every(w=>mean(w.kg)<=boundary && medianWeight(w.kg)<=boundary);
  const maintenance = settings.pace==='maintain';
  const todayFeeling=state.days[date]?.feeling;
  const hardToday=state.days[date]?.workouts?.some(w=>w.effort==='吃力');
  const checkIn=state.days[date];
  const unchecked=dates.some(k=>k>=since && !multiple(validMeals(k)));
  const lowCount=dates.slice(0,7).filter(key=>{
    const meals=validMeals(key);
    return state.days[key]?.dietLog==='完整' && !uncertain(meals) && meals.length && meals.reduce((n,m)=>n+m.kcal,0)<floor;
  }).length;
  const recover=lowCount>=2||checkIn?.sore==='全身'||tired>=2 || hungry>=2 || todayFeeling==='疲劳' || todayFeeling==='很饿';
  let missingRun=0;
  for(const key of dates){
    const d=state.days[key];
    if(key<since || d?.cheatUsed || d?.brief || (d?.dietLog!=='漏记' && recordedMeals(key).length))break;
    if(!d && !since && !weights.has(key))break;
    missingRun++;
  }
  const month = [now,prior,...[14,21].map(offset=>summarize(Array.from({length:7},(_,i)=>earlier(date,i+offset+1))))].reverse();
  const averages=month.map(w=>w.kg.length>=3?mean(w.kg):null);
  const follow=followUp(state,date,averages,boundary);
  const hasHistory=follow.gap>=0 || dates.some(key=>recordedMeals(key).length || (key>=since && state.days[key]?.dietLog==='漏记'));
  missingRun=Math.max(missingRun,follow.gap);
  const missingHint=missingRun>=2 && hasHistory?'连续 '+missingRun+' 天饮食记录不全。从下一餐重新记，不用补猜份量。':'';
  const calibration=Array.from({length:21},(_,i)=>{
    const key=earlier(date,i+5);
    const meals=validMeals(key);
    const windows=uncertain(meals)||incomplete(key)?0:eatingWindows(meals);
    const kcal=meals.reduce((sum,m)=>sum+m.kcal,0);
    return {kcal,windows,verified:state.days[key]?.dietLog==='完整' && windows>=2 && kcal>=floor};
  });
  const start=activePlan.startedOn || [...weights.keys(),...Object.keys(state.days)].filter(d=>d<=date).sort()[0] || date;
  const dayNo=Math.max(1,1+Math.floor((Date.parse(date)-Date.parse(start))/86400000));
  const fullMonth=dayNo>28;
  const confirmed=calibration.filter(d=>d.verified).length;
  // Preliminary estimates can use three-window days. A live calibration uses verified days only.
  const energy=calibrateEnergy(theory??floor,floor,fullMonth && !noisy?averages:[],calibration.map(d=>
    d.verified || (confirmed<18 && d.windows>=3) ? d.kcal : null));
  const maintenanceKcal=theory ? Math.max(floor,Math.ceil((confirmed>=18?energy.estimated:theory)/50)*50) : undefined;
  const valid=averages.filter((v):v is number=>v!==null);
  const closeWeeks=fullMonth && valid.length===4 && month.every(w=>w.logged.length>=5) &&
    Math.max(...valid)-Math.min(...valid)<=0.4;
  // Product guardrail: compare two fortnights so one level week cannot eclipse slow progress.
  const easing=closeWeeks && (valid[0]+valid[1]-valid[2]-valid[3])>=0.2-1e-8;
  const spikeHold=recentSpike && !easing && !noisy && !fast && !reached && !maintenance;
  const flat=closeWeeks && !noisy && !easing && !spikeHold;
  const spikeHint=spikeHold?'近期体重波动较大。先维持预算，再按相近条件称 '+(2-spikeIndex)+' 次。':'';
  const weightCheck=noisy?'个别称重可能影响周均值。先核对记录，下次尽量同一时间称。':
    easing?'后两周均重仍低于前两周，先维持预算。':'';
  const mealCheck=suspect?suspect.slice(5)+' 的餐量还没确认。核对正餐、饮料和零食，记全后再评估。':'';
  const reviewCheck=missingHint || spikeHint || weightCheck || mealCheck;
  const transition=activePlan.maintenanceSince ?? (activePlan.previousReview?.pace && activePlan.previousReview.pace!=='maintain'?activePlan.reviewedOn:undefined);
  const consolidating=maintenance && !!transition &&
    (transition>earlier(date,14) || !mature || !adequate || Math.abs(delta??0)>0.4);
  const phase=recover?'恢复调整':fast || noisy?'阶段复盘':consolidating?'巩固期':maintenance?'维持期':reached?'维持评估':
    !mature || !adequate?'适应期':flat || (delta!==null && delta>=0)?'阶段复盘':'稳定减脂';
  const step=phase==='维持期'?3:phase==='适应期'?0:phase==='稳定减脂'?1:2;
  const remaining=held ? 7-Math.round((Date.parse(date)-Date.parse(activePlan.reviewedOn!))/86400000) : 0;
  const anchor=activePlan.reviewedOn??start;
  const elapsed=Math.max(0,Math.round((Date.parse(date)-Date.parse(anchor))/86400000));
  const nextCheck=earlier(date,-(7-elapsed%7));
  const focus = hardToday?'今天已练得吃力，先恢复，不再加练。':recover?'先恢复，核对睡眠和进餐，今天不加练。':
    fast?'先核对餐量和称重条件，暂不扩大缺口。':
    consolidating?'先稳定餐量和训练。维持满两周且周均变化不超过 0.4 kg 后，转入日常维持。':
    maintenance?'保持规律进餐和活动，每周对照体重均值。':
    reached?'连续两周均重已到阶段界线，建议转为维持。':
    reviewCheck?reviewCheck:flat?'四周均重接近，先核对外食用油和漏记，不直接减餐。':
    !mature?'固定相近时段称重，先积累两周记录。':
    !adequate?'优先记全每天的正餐和饮品，先不改预算。':
    delta!==null && delta>=0?'先核对这周的用餐和活动，不根据短期波动减餐。':
    under?'优先完成能坚持的训练，不追补缺席的课。':
    '按当前计划继续，记录餐量和训练后的感受。';
  const journey={consolidating,phase,step,focus,dayNo,nextCheck,averages,remaining,recover,flat,fast,reached};
  const adult = settings.age >= 18 && settings.age <= 64;
  if (delta === null) notes.push(now.kg.length<3 ?
    '近 7 天还差 '+(3-now.kg.length)+' 天达到本周称重样本要求。两周各需 3 天。' :
    '近 7 天称重记录已够，等另一周也有至少 3 天再比较。');
  else if (fast) notes.push('周均体重下降较快，先核对记录，暂不加练。若持续或不适，请咨询医生。');
  else if (settings.pace === 'maintain') notes.push('当前以维持为主，关注周均变化和日常感受。');
  else if (delta >= 0) notes.push('周均体重未下降，先核对份量和漏记，暂不减餐。');
  else notes.push('周均体重在下降，先沿用当前热量目标。');
  if (!adequate) notes.push(now.logged.length<5 ?
    '近 7 天有 '+now.logged.length+' 天记了多餐。下一餐按实记录，暂不据此调热量。' :
    '前一个 7 天的多餐记录不足，暂不据此调热量。');

  if (!held && adult) {
    const belowFloor = settings.kcalTarget < floor;
    if (reached && !maintenance && maintenanceKcal && settings.profileMode==='guided') {
      patch.maintenance=true;
      patch.kcalTarget=Math.max(floor,settings.kcalTarget,maintenanceKcal);
      changes.push('转为维持 · 每日预算 '+settings.kcalTarget+' → '+patch.kcalTarget+' kcal');
    } else if (belowFloor || (!maintenance && (!maintenanceKcal || settings.kcalTarget<maintenanceKcal) && fast && adequate && !suspect && !unchecked && avg !== null && avg >= settings.kcalTarget * 0.9)) {
      if (belowFloor) notes[0] = '当前预算低于重新估算的参考下限，请核对最新体重和阶段目标。';
      patch.kcalTarget = belowFloor ? floor : Math.min(maintenanceKcal??Infinity,settings.kcalTarget+100);
      changes.push('每日预算 ' + settings.kcalTarget + ' → ' + patch.kcalTarget + ' kcal');
    }
    if (!settings.ignoreHistory && !settings.avoidFoods?.trim() && now.logged.length >= 3 && protein !== null && protein < settings.proteinTarget - 5) {
      // Reuse only a recorded meal that fits an existing slot and increases its protein.
      const choices = now.logged.flat().filter(m =>
        Array.isArray(m.parts) && m.parts.length
          ? m.parts.every(p => p?.grams > 0 && typeof p.name === 'string')
          : /\d+\s*(g|克)/i.test(m.name));
      for (const slot of activePlan.mealPlan) {
        const match = choices.find(m => Math.abs(m.kcal - slot.kcal) <= 50 && m.protein >= slot.protein + 5);
        if (!match) continue;
        const suggestion = match.parts?.length ? match.parts.map(p => p.name + p.grams + 'g').join(' + ') : match.name;
        const proposed = activePlan.mealPlan.map(m => m === slot
          ? { ...slot, suggestion, parts: match.parts, kcal: match.kcal, protein: match.protein } : m);
        if (settings.profileMode === 'guided' && (
          proposed.reduce((n,m) => n+m.kcal,0) < floor ||
          Math.abs(proposed.reduce((n,m) => n+m.kcal,0) - (patch.kcalTarget ?? settings.kcalTarget)) > 30 ||
          Math.abs(proposed.reduce((n,m) => n+m.protein,0) - settings.proteinTarget) > 5)) continue;
        patch.mealPlan = proposed;
        changes.push(slot.slot + '换成吃过的 ' + suggestion + '，蛋白 ' + slot.protein + ' → ' + match.protein + 'g');
        break;
      }
      if (!patch.mealPlan) notes.push('记录中的蛋白低于目标，先核对漏记，再按原餐单安排。');
    }
    if ((under && weeks.every(w => w.minutes.length) && typical.length >= 3) || tired>=2) {
      const limit=tired>=2 ? 10 : cap;
      const shortened = activePlan.weekSchedule.filter(d => d.minutes > limit && d.modes.length && !d.isRefeed);
      if (shortened.length) {
        patch.weekSchedule = activePlan.weekSchedule.map(d => {
          if (!shortened.includes(d)) return d;
          const focus = d.title.replace(/^轻量 · /, '').split(/[+＋]/)[0].replace(/\d+\s*(m|分钟)/g, '').trim();
          return { ...d, minutes: limit, title: '轻量 · ' + (focus || '自由活动') };
        });
        changes.push((tired>=2?'近期多次疲劳，恢复后':'两周训练均少于目标，') + shortened.map(d => d.day).join('、') + '缩至每次 ' + limit + ' 分钟');
      }
    }
  }
  const maxMinutes = Math.min(settings.sessionLimit || 35,settings.scene==='busy'||settings.scene==='travel'?20:35);
  const hard = lastWeek.filter(d=>d?.workouts.some(w=>w.effort==='吃力')).length;
  const easy = lastWeek.filter(d=>d?.workouts.length && !d.workouts.some(w=>w.effort==='吃力') &&
    (d.workouts.some(w=>w.effort==='轻松') || (d.feeling==='轻松' && !d.workouts.some(w=>w.effort)))).length;
  if (hard) notes.push('近 7 天有 '+hard+' 天训练吃力，先不加量。下次同动作可少做几次或减轻负重。');
  const lowDay=checkIn?.dietLog==='完整' && !checkIn.cheatUsed && !uncertain(validMeals(date)) &&
    checkIn.meals.reduce((sum,m)=>sum+(m.demo||m.isCheat?0:m.kcal),0)<floor;
  const constrained=!!(lowDay || checkIn?.restToday || checkIn?.sore || checkIn?.poorSleep);
  const pause = missingHint || spikeHint || (uncertain(validMeals(date))?'先核对饮食记录，本轮暂不加量。':lowCount>0?'近期确认摄入偏低，核对记录后再考虑加量。':lowDay?'已确认的全天记录低于参考下限，先核对餐量，暂不加量。':checkIn?.restToday?'已选今天休息，不安排加量。':constrained?'今天有酸痛或睡眠不足反馈，先不加量。':consolidating?'巩固期先维持训练量。':recover?'近期疲劳或饥饿，先恢复。':fast?'周均体重下降较快，先核对饮食。':
    hardToday || hard?'近来有训练吃力的记录，先稳住训练量。':held?'计划调整观察期内先不加量。':
    !adult?'当前年龄不适用自动进阶。':changes.length || settings.kcalTarget<floor?'先复核当前计划和饮食目标。':'');
  const restPlanned=journey.recover || lowDay || !!checkIn?.restToday;
  const scheduled=routine(state,date,restPlanned);
  const {results:strength,increased,caution,declining,restToday}=progression(state,date,pause,scheduled.next?.moves);
  const formIssue=lastWeek[0]?.workouts.some(w=>w.lifts?.some(l=>l.reserve==='变形'));
  const localRecovery=restToday && !formIssue && !declining && !hardToday && !lastWeek[0]?.workouts.some(w=>w.effort==='吃力') &&
    !checkIn?.workouts.length && !recover;
  if(localRecovery)journey.focus='昨天有动作接近极限，避开相关部位，今天不加量。';
  if(restToday && !declining && !localRecovery){
    journey.focus='近期有动作接近极限或训练吃力，今天先恢复。';
    journey.phase='恢复调整';
    journey.step=2;
  }
  if(restToday && !localRecovery && !state.days[date]?.strengthDraft) journey.recover=true;
  if(declining) {
    notes.unshift('同一动作连续两次表现下降，先减量并检查睡眠、饮食和不适。');
    journey.focus=restToday?'先恢复，下次降低难度试一组。疼痛时停练。':'恢复后降低难度试一组，疼痛时停练。';
    journey.phase='恢复调整';
    journey.step=2;
  }
  const strengthContext=strength.filter(p=>Object.hasOwn(cues,p.name)).map(progressText).join(' ');
  if (!missingHint && !spikeHold && !uncertain(validMeals(date)) && !lowCount && !constrained && !consolidating && !caution && !increased && !strength.some(p=>p.advance) && adult && !held && !recover && !fast && !noisy && !reached && !flat && !changes.length && !hardToday && !hard && easy>=2 &&
      mature && adequate && weeks.every(w=>w.minutes.length>=settings.weeklyWorkoutTarget)) {
    const index=activePlan.weekSchedule.findIndex(d=>d.minutes>0 && d.minutes+5<=maxMinutes && median>=d.minutes && !d.isRefeed);
    if(index>=0) {
      const session=activePlan.weekSchedule[index];
      patch.weekSchedule=activePlan.weekSchedule.map((d,i)=>i===index?{...d,minutes:d.minutes+5}:d);
      changes.push('两周都完成目标，近周有两次轻松训练。可试 '+session.day+' '+session.minutes+' → '+(session.minutes+5)+' 分钟');
    }
  }
  if (patch.maintenance && !fast) notes[0]='两周均重都不高于目标体重或 BMI 24 对应体重，确认后停止减量。';
  if (flat && !maintenance && !reached) notes[0]='连续四周均重极差不超过 0.4 kg。先复查份量、酱料和活动量，再看下周。';
  if (tired >= 2) notes.push('近 7 天有 ' + tired + ' 天疲劳，先安排恢复，不追加训练。');
  if (hungry >= 2) notes.push('近 7 天有 ' + hungry + ' 天很饿，复查餐次和实际份量，暂不下调预算。');
  if (held) notes.unshift('上次调整于 ' + activePlan.reviewedOn + '，满 7 天再评估。');
  if (!typical.length && !scheduled.restarting) notes.push('还没有训练记录，完成后再打卡。');
  else if (under && !scheduled.restarting && !journey.recover && !declining && !fast && !patch.weekSchedule && !held) notes.push('训练记录少于目标，先按原计划完成可行的场次。');
  if (activePlan.reviewedOn && !held && activePlan.reviewedOn <= earlier(date, 7) &&
      activePlan.reviewedOn >= earlier(date, 13)) {
    const anchor = activePlan.reviewedOn;
    const before = summarize(Array.from({ length: 7 }, (_, i) => earlier(anchor, i + 1)));
    const after = summarize(Array.from({ length: 7 }, (_, i) => earlier(anchor, -i)));
    const result=['训练 '+before.minutes.length+' → '+after.minutes.length+' 天'];
    if(before.kg.length>=3 && after.kg.length>=3)
      result.push('均重 '+mean(before.kg).toFixed(1)+' → '+mean(after.kg).toFixed(1)+' kg');
    if(before.logged.length>=5 && after.logged.length>=5)
      result.push('多餐日均 '+Math.round(mean(before.kcal))+' → '+Math.round(mean(after.kcal))+' kcal',
        '蛋白 '+Math.round(mean(before.protein))+' → '+Math.round(mean(after.protein))+'g');
    const feedback=(offset:number)=>Array.from({length:7},(_,i)=>state.days[earlier(anchor,offset-i)]).filter(d=>d?.feeling);
    const pre=feedback(7),post=feedback(0);
    if(pre.length>=3 && post.length>=3){
      const burden=(days:typeof pre)=>days.filter(d=>d.feeling==='很饿' || d.feeling==='疲劳').length+'/'+days.length;
      result.push('反馈中很饿或疲劳 '+burden(pre)+' → '+burden(post));
    }
    notes.unshift('调整前后各 7 天，'+result.join('，')+'。');
  }
  // Detail cells use the same dates and eligibility checks as the adjustment.
  const timeline = [...dates].reverse().map(key=>{
    const meals=validMeals(key);
    return {date:key, kg:weights.get(key), minutes:minutesOn(key),
      diet: key<since?'—':state.days[key]?.brief?'简记':state.days[key]?.dietLog==='漏记'?'漏记':key>=since && state.days[key]?.cheatUsed ? '弹性' : uncertain(meals)?'待核量':multiple(meals) ?
        String(Math.round(meals.reduce((n,m)=>n+m.kcal,0))) : meals.length ? '单次' : '—'};
  });
  const missing = (n:number) => Math.max(0,n);
  const evidence = [
    { values:timeline.map(d=>d.diet), unit:'kcal', hint: adequate ?
      '餐次相隔至少 90 分钟才分开计，属应用估算。单时段、待核量、漏记、示例和弹性日不计入均值。' :
      '两周各需 5 天多餐记录。前周缺 '+missing(5-prior.logged.length)+' 天，近周缺 '+missing(5-now.logged.length)+' 天。单次和弹性日不计均值。' },
    { values:timeline.map(d=>d.kg===undefined?'—':String(+d.kg.toFixed(1))), unit:'kg',
      hint:delta===null?'每周至少称重 3 天才比较周均值，未记录的日期不补零。':'按各周实际称重日取平均，比较时使用原始记录。' },
    { values:timeline.map(d=>d.minutes ? String(d.minutes):'—'),unit:'分钟',
      hint:'同一天多次训练合计时长，只算一个训练日。空白代表没有记录。' },
  ];
  const ranges = [timeline[0].date,timeline[7].date].map(d=>d.slice(5).replace('-','/'));
  const rows = [
    { label: '多餐记录', value: now.logged.length + '/7 天', detail: avg === null ? '暂无多餐记录' : now.logged.length + ' 天日均约 ' + avg + ' kcal · 蛋白 ' + protein + 'g' },
    { label: '周均体重变化', value: weightText, detail: delta === null ? '前 7 天称重 ' + prior.kg.length + ' 天 · 近 7 天 ' + now.kg.length + ' 天'
      : mean(prior.kg).toFixed(2) + ' → ' + mean(now.kg).toFixed(2) + ' kg' },
    { label: '训练', value: now.minutes.length + '/' + settings.weeklyWorkoutTarget + ' 天', detail: minutes + ' 分钟 · 上周 ' + prior.minutes.length + ' 天' },
  ];
  // Keep food names and full logs out of the cloud prompt.
  const weeksLog=Array.from({length:4},(_,week)=>{
    const days=Array.from({length:7},(_,i)=>{
      const key=earlier(date,week*7+7-i);
      const d=key>=since?state.days[key]:undefined;
      const meals=recordedMeals(key);
      const eligible=multiple(validMeals(key)) && !incomplete(key);
      const status=key<since?'计划前':d?.brief?'简记':d?.dietLog==='漏记'?'有漏记':d?.cheatUsed?'弹性餐':
        !meals.length?'未记录':uncertain(meals)?'待核量':!multiple(meals)?'单时段':d?.dietLog==='完整'?'已确认':'待核对';
      const lifts=(d?.workouts??[]).flatMap(w=>w.lifts??[]).filter(l=>Number.isInteger(l.sets)&&l.sets>0)
        .map(({name,sets})=>({name,sets}));
      return {date:key,status,brief:d?.brief,eligible,lifts,minutes:minutesOn(key),
        kcal:meals.length||d?.brief?.kcal?meals.reduce((n,m)=>n+m.kcal,0)+(d?.brief?.kcal??0):null,
        protein:meals.reduce((n,m)=>n+m.protein,0),
        water:d?.waterLogs?.reduce((n,w)=>n+w.effectiveMl,0)??0};
    });
    const logged=days.filter(d=>d.eligible);
    const stats={
      avgKcal:logged.length?Math.round(mean(logged.map(d=>d.kcal!))):null,
      workoutDays:days.filter(d=>d.minutes>0).length,
      proteinHitDays:logged.filter(d=>d.protein>=settings.proteinTarget).length,
      waterHitDays:days.filter(d=>d.water>=settings.waterTarget).length,
    };
    const social=days.filter(d=>d.brief || d.status==='弹性餐');
    const uncertainDays=days.filter(d=>d.status!=='已确认').length;
    const total=days.reduce((sum,d)=>sum+(d.kcal??0),0);
    const coverage=!total?'仅有简记或弹性餐，热量未知。':uncertainDays?'已记约 '+Math.round(total)+' kcal · '+uncertainDays+' 天未核实':'7 天已确认，日均约 '+Math.round(total/7)+' kcal。';
    return {days,stats,coverage:total||social.length?coverage:'',social:social.length};
  });
  const stats=weeksLog[0].stats;
  const options=journey.recover && !restPlanned?routine(state,date,true):scheduled;
  const draft=checkIn?.strengthDraft;
  const draftNotice=journey.recover || checkIn?.restToday || lowDay || hardToday
    ? '今天先恢复，只核对已经完成的组。'
    : draft?.names?.some(name=>!options[draft.mode]?.includes(name))
      ? '可练动作有变化，先结算已完成的组。' : '';
  const training={...options,draftNotice};
  if(checkIn?.restToday && !journey.recover)journey.focus='今天主动休息，明天按状态继续，不必补练。';
  const favorites=settings.ignoreHistory?[]:usualMeals(state.days,date);
  const confirmedEstimate=energy.live && confirmed>=18;
  const waist=Object.values(state.days).filter(d=>d.date>=since && d.date<=date && d.date>=earlier(date,28)&&d.waist).sort((a,b)=>b.date.localeCompare(a.date));
  const latest=waist[0];
  const reference=waist.filter(d=>d.date<=earlier(latest.date,7)).at(-1);
  const waistDelta=reference?Math.round((latest.waist!-reference.waist!)*10)/10:null;
  const comparable=strength.filter(({samples:[a,b]})=>b && !a.hard && !a.badLoad && !b.badLoad && a.sameLoad && b.sameLoad && a.kg===b.kg && a.sets===b.sets);
  const maintained=comparable.filter(({samples:[a,b]})=>a.total>=b.total).length;
  const performance=comparable.length?'同重量同组数，'+maintained+'/'+comparable.length+' 个动作总次数持平或增加。':'还没有两次同重量同组数的动作可比。';
  const waistText=waistDelta!==null?'腰围 '+reference!.waist+' → '+latest.waist+' cm。':latest?'最近腰围 '+latest.waist+' cm，隔至少 7 天再比较。':'腰围选填，间隔至少 7 天比较。';
  const quality={missingRun:missingHint?missingRun:0,auditDay,verifiedWeek,waistText,performance,waistDelta,confirmed,partial:dates.filter(k=>state.days[k]?.dietLog==='漏记').length};
  if(!checkIn?.restToday && !journey.recover && !localRecovery && !fast && !consolidating && !reached && !maintenance && !declining && !hardToday){
    if(checkIn?.poorSleep)journey.focus='昨晚没睡好，今天可以休息或缩短训练，不加量。';
    else if(checkIn?.sore)journey.focus='今天避开'+checkIn.sore+'，不适就停下，不用补练。';
    else if(waistDelta!==null && waistDelta<0 && (flat||delta===0) && comparable.length && maintained===comparable.length)
      journey.focus='周均重变化小，腰围记录下降，训练次数保持。先观察，不减餐。';
  }
  if(lowDay)journey.focus='已确认的饮食低于参考下限。先核对餐量，今天不加练。';
  if(lowCount>=2 && !declining){
    journey.focus='近 7 天有 '+lowCount+' 天确认摄入低于参考下限。核对份量，先不减餐或加量。若持续偏低，咨询营养师。';
  }
  const stressed=(d:FitState['days'][string]|undefined)=>!!(d?.poorSleep || d?.sore || d?.feeling==='疲劳' || d?.feeling==='很饿');
  const recentStress=lastWeek.some(stressed);
  const stableTraining=weeks.every(w=>w.minutes.length>=settings.weeklyWorkoutTarget);
  const checked=verifiedWeek>=5 && dates.slice(7).filter(verified).length>=5;
  // Only the days that qualify as confirmed may establish budget adherence.
  const adherence=[dates.slice(0,7),dates.slice(7)].map(keys=>{
    const totals=keys.filter(verified).map(key=>validMeals(key).reduce((n,m)=>n+m.kcal,0));
    return totals.map(kcal=>kcal-settings.kcalTarget);
  });
  const nearTarget=adherence.every(diffs=>diffs.length && Math.abs(mean(diffs))<=100);
  const uneven=checked && nearTarget && adherence.some(diffs=>mean(diffs.map(Math.abs))>200);
  const intakeHint=flat && uneven && !maintenance && !reached?'周平均接近预算，但每天差异较大。先核对份量，暂不下调。':'';
  const observed=(!activePlan.reviewedOn || activePlan.reviewedOn<=earlier(date,28)) &&
    (!activePlan.updatedAt || activePlan.updatedAt.slice(0,10)<=earlier(date,28));
  const canReview=flat && (medianDelta??0)>=0 && !suspect && adult && settings.profileMode==='guided' && !maintenance && !reached && !fast &&
    !journey.recover && !hardToday && !hard && !recentStress && !lowCount && !constrained &&
    !caution && !declining && !increased && !strength.some(p=>p.advance) && !changes.length &&
    !held && observed && stableTraining && checked && nearTarget && !uneven && confirmedEstimate &&
    weeks.every(w=>mean(w.kg)>boundary) && !lastWeek.some(d=>d?.cheatUsed) &&
    !unchecked && !follow.lessWalking && !follow.holdCut && !checkIn?.brief &&
    !uncertain(validMeals(date)) && checkIn?.dietLog!=='漏记' && !checkIn?.cheatUsed && !checkIn?.strengthDraft &&
    (waistDelta===null || waistDelta>=0) && (delta??0)>=0 && (averages[3]??0)>=boundary+1;
  if(canReview && recommended && theory){
    // Never reduce below the current formula recommendation or the conservative calibrated budget.
    const buffer=Math.min(settings.pace==='steady'?500:300,energy.estimated*0.2);
    const lower=Math.max(floor,recommended,Math.ceil((energy.estimated-buffer)/50)*50);
    const target=Math.max(lower,settings.kcalTarget-100);
    if(settings.kcalTarget-target>=50){
      patch.kcalTarget=target;
      changes.push('每日预算 '+settings.kcalTarget+' → '+target+' kcal');
      journey.focus='四周均重接近，餐量与计划相符。核对外食用油后，可试调低 '+(settings.kcalTarget-target)+' kcal，训练不加量。';
      notes[0]='按已确认饮食和四周体重估算，预算不低于公式建议。采用后 7 天复盘，至少 28 天不再下调。';
    }
  }
  const budget=patch.kcalTarget??settings.kcalTarget;
  const decision=budget<settings.kcalTarget?'可选微调':budget>settings.kcalTarget?'建议提高':lowCount||fast||noisy||suspect||spikeHold||missingHint||intakeHint?'先核对':held?'观察中':'暂维持';
  const reason=patch.kcalTarget?notes[0]:maintenance?'维持期不继续压低预算。':fast?'下降较快，先核对餐量和体重。':lowCount?'有全天记录低于参考下限，先核对是否漏记。':
    journey.recover || declining || recentStress || follow.holdCut?'先恢复，暂不减少餐量。':
    (intakeHint || reviewCheck)?intakeHint || reviewCheck:follow.satisfaction || follow.audit?follow.satisfaction||follow.audit:unchecked?'近两周有缺餐、漏记或份量待核对，先不下调。':!checked?'两周各需 5 天确认多餐且达到参考下限，才考虑下调。':
    !flat?'没有连续四周持平的证据。':!confirmedEstimate?'校准数据还不够。':
    !observed?'距上次改计划未满 28 天。':!stableTraining?'先稳定训练频率。':
    !nearTarget?'近两周记录和预算有差异，先核对实际份量。':'先观察腰围、力量和恢复，不继续压低预算。';
  const recoveryDays=lastWeek.filter(stressed).length;
  const budgetReview={budget,decision,reason,lowCount,recoveryDays};
  const context = rows.map(r => r.label + ' ' + r.value + '（' + r.detail + '）').join('；') +
    '。统计截至昨日的两个连续七天窗口，均值仅用至少两餐的记录日。' + notes.join('');
  const planSummary = [
    patch.kcalTarget && '建议预算 ' + patch.kcalTarget + ' kcal',
    patch.mealPlan && '建议采用已记录的高蛋白近似热量备选餐',
    patch.weekSchedule && changes.at(-1),
  ].filter(Boolean).join('，');
  if(changes.length) patch.reason=journey.phase+' · '+changes.join('；');
  // A check-in is a single observation per day. Never infer hunger from meal times.
  const hungerHours=settings.ignoreHistory?[]:Array.from({length:28},(_,i)=>earlier(date,i+1)).flatMap(key=>{
    const d=key>=since?state.days[key]:undefined;
    return d?.feeling==='很饿' && d.hungerHour!==undefined && Number.isInteger(d.hungerHour)?[d.hungerHour]:[];
  });
  const window=Array.from({length:22},(_,start)=>({
    start,count:hungerHours.filter(h=>h>=start && h<start+3).length,
    center:hungerHours.filter(h=>h===start+1).length,
  })).sort((a,b)=>b.count-a.count || b.center-a.center)[0];
  const hunger=window.count>=3?{...window,text:'近 28 天有 '+window.count+' 天在 '+window.start+'–'+(window.start+3)+' 点反馈很饿。'}:undefined;
  const summary=spikeHold && delta!==null?'截至昨天，周均重变化 '+weightText+'。单次称重不决定预算。':delta===null?'两周称重还不够，暂不判断趋势。':
    '周均重'+(delta===0?'持平':delta<0?'下降 '+Math.abs(delta)+' kg':'上升 '+delta+' kg')+'，'+
    (!adequate?'饮食记录有限。':fast?'先核对下降速度。':maintenance?'继续观察维持情况。':'单周变化不能判断体脂。');
  const next=training.next;
  const firstClass=next && training.done+Number(!!checkIn?.workouts.length)<settings.weeklyWorkoutTarget?
    next.day+'预留 '+next.minutes+' 分钟，'+(next.minutes>10?'忙就练 10 分钟。':'按状态完成。'):'下周先安排一节能完成的课，不追补。';
  const canGuide=adult && !constrained && !journey.recover && !fast && !hardToday && !held && !declining && !changes.length && !localRecovery;
  const restartHint=training.restarting?'至少两周没有训练记录。下次先轻松练 '+Math.min(10,next?.minutes??10)+' 分钟，不追补。':'';
  const barrier=canGuide?(follow.maintainHint || follow.satisfaction || missingHint || restartHint || (!maintenance && !reached && (reviewCheck || intakeHint)) || (!maintenance && !reached && (flat || (delta!==null && delta>=0))?
    (waistDelta!==null && waistDelta<0?'腰围记录下降，先保留当前预算。下周按相同条件复测腰围。':follow.audit||
      (flat && checked?'这周选两顿常吃的饭，核对饭量、酱汁和烹调油。复盘时再比较周均重。':'先核对本周是否漏记零食、饮料和聚餐。')):'')):'';
  const nextStep=barrier || (held && !journey.recover && !constrained && !fast && !hardToday && !declining?
    '距复盘还有 '+remaining+' 天，先观察上次调整的效果。':
    journey.recover||constrained||fast||declining||hardToday||held||reached||flat||!adult||changes.length?
    journey.focus:delta===null?'下周选 3 个早晨，在相近条件下称重。':
    !adequate?'下周先记全正餐、零食和饮料，睡前核对。':
    under?'近 7 天练了 '+stats.workoutDays+' 天。'+firstClass:
    '下周沿用当前安排，记录训练后感受和实际餐量。');
  if(barrier)journey.focus=barrier;
  const recap={summary,nextStep,delta,rate};
  return { follow,budgetReview,hunger,recap,weeksLog, training, favorites, quality, energy:{...energy,confirmedEstimate}, strength, journey, rows, evidence, ranges, notes, changes, stats, usualTime, context: '预算'+decision+'。'+reason+summary+nextStep+training.habit+(hunger?.text??'')+waistText+performance+'近两周漏记 '+quality.partial+' 天，已排除。'+
    (training.note??'')+(checkIn?.poorSleep?'睡眠不足，不加量。':'')+(checkIn?.sore?checkIn.sore+'酸痛，避开相关动作。':'')+
    (training.typical?'近期常练 '+training.typical+' 分钟。':'')+(confirmedEstimate?'四周校准日消耗约 '+energy.estimated+' kcal，仅供维持预算参考。':'日消耗未校准。')+(strengthContext?'近28天力量记录（含今天），仅用于下一次训练，'+strengthContext+'。':'')+'截至昨日近七天，训练轻松 '+easy+' 天，吃力 '+hard+' 天。'+journey.phase+'，'+journey.focus+'近四周均重（kg，空值为记录不足）'+averages.map(n=>n?.toFixed(1)??'缺').join('、')+'。'+context + planSummary +
    (timing ? '。可安排训练的时间：' + timing : ''), held, patch: changes.length ? patch : undefined };
}

export type PlanReview = ReturnType<typeof reviewPlan>;
