import type {CoachInput} from './coach.ts';
import type {DayScheduleItem, MealPlanItem} from '../types';

export type CoachAction='meal'|'mealPlan'|'training'|'resume'|'review'|'check'|'today';
export type Focus={title:string;detail:string;why:string;action:CoachAction;label:string;priority:'diet'|'workout';attention:boolean};

export function dailyCoach(input:CoachInput,session:DayScheduleItem|null,meal?:MealPlanItem):Focus {
  const {today:d,summary:s,review:r,settings:p}=input;
  const hour=input.hour??new Date().getHours();
  const wake=p.wakeHour??7;
  const elapsed=hour-wake;
  const logged=d.meals.filter(m=>!m.demo&&!m.isCheat);
  const last=[...logged].sort((a,b)=>b.time.localeCompare(a.time))[0];
  const done=d.workouts.length>0;
  const complete=d.dietLog==='完整';
  const missing=d.dietLog==='漏记'||d.cheatUsed;
  const balance=s.remainingKcal;
  const protein=Math.round(s.protein);
  const gap=Math.max(0,Math.round(p.proteinTarget-s.protein));
  const kcal='已记约 '+s.kcalIn+' kcal，蛋白质 '+protein+' g。';
  const evidence=missing?'今天记录不全，不据此判断热量缺口。':
    '按个人目标 '+p.kcalTarget+' kcal、蛋白质 '+p.proteinTarget+' g 和已记份量估算。运动消耗不重复加回。';
  const focus=(title:string,detail:string,action:CoachAction,label:string,why=evidence,priority:Focus['priority']='diet',attention=false)=>
    ({title,detail,action,label,why,priority,attention});
  if(!input.isToday)return focus(d.date+' · 当日回顾',(d.brief?'当天有简记，热量仅供参考。':kcal)+'训练 '+s.workoutMin+' 分钟。','today','回到今天','只汇总所选日期。动态调整采用近期记录。');
  if(d.feeling==='很饿')return focus('先照顾饥饿感','按食欲正常进餐，主食、蛋白质和蔬菜都留一份。今天不用加练。',meal?'mealPlan':'meal',meal?'看搭配':'记录一餐','你反馈了很饿。'+evidence,'diet',true);
  const hunger=r.hunger;
  const hungerSoon=hunger && hour>=hunger.start-1 && hour<hunger.start+3;
  if(d.feeling==='疲劳'||d.sore==='全身'||r.journey.recover) return focus(done?'训练已记，今天先恢复':'今天先恢复',done?'已练 '+s.workoutMin+' 分钟。正常吃饭，按需补水，不再加练。':hungerSoon && !d.feeling?hunger.text+'今天先恢复，按食欲正常进餐。':'先休息、规律进餐。恢复后再练，疼痛时停练。','review','看恢复建议',r.journey.focus,'workout',true);
  if(d.strengthDraft && (r.training?.draftNotice || d.strengthDraft.recap))
    return focus('跟练待核对',r.training?.draftNotice || '已完成 '+d.strengthDraft.completed.length+' 组，核对时长和感受后保存。','resume','核对训练','保存后才会计入训练记录。','workout');
  if(d.strengthDraft)return focus('跟练进度已保留','已完成 '+d.strengthDraft.completed.length+' 组。可以接着练，也能提前结束，只记做过的组。','resume','回到训练','草稿还没打卡，完成后核对实际时长和体感。','workout');
  if(d.brief)return focus('今天有简记，下一餐照常','已保留「'+d.brief.label+'」。不用补算每一口，也不用加练。','meal','记录下一餐','简记只作回顾，补齐明细后可移除，今天不参与校准。');
  if(d.dietLog==='漏记')return focus('先核对今天的饮食','目前'+kcal+'可以补记饮料、零食或正餐，记不清就留空。','meal','补记一餐','已标记漏记，今天不参与饮食校准。不根据余量减餐。','diet',true);
  if(logged.some(m=>m.parts?.some(p=>p.uncertain)))return focus('还有份量待核对','确认食物克数后再看余量。暂时拿不准也可以稍后补。','check','核对份量','已记入当天，暂不参与多餐均值和热量校准。','diet',true);
  if(!missing && balance<0)return focus('超过参考约 '+Math.abs(balance)+' kcal','先核对份量和重复记录。下一餐照常吃，不用加练抵消。','check','核对记录',evidence,'diet',true);
  if(complete && !missing && s.kcalIn<input.science.safeKcalMin)
    return focus('全天记录低于参考下限',kcal+'先核对漏记，饿了正常吃；若持续偏低，咨询营养师。','check','核对全天','你已确认全天记全。应用参考下限 '+input.science.safeKcalMin+' kcal，不能作为个人诊断。','diet',true);
  if(r.journey.fast&&!r.held)return focus('最近下降较快，先别加量',r.journey.focus,'review','看周均变化','比较前后两周的均重，每周至少称重 3 天。单次称重不能区分脂肪和水分。','diet',true);
  if(r.follow?.gap>=3 && !logged.length && !missing && !complete && !done && !d.restToday && elapsed>=0 && elapsed<13)
    return focus('欢迎回来，从下一餐开始','过去 '+r.follow.gap+' 天没有饮食记录。不必补填，忙的话先简记一次。','meal','轻松记一次','只根据缺少的记录提醒，不推断你没吃饭或没运动。');
  if(elapsed>=13||elapsed<0){
    if(!complete && logged.length && !missing && elapsed>=13)
      return focus('收个尾，今天记全了吗？',kcal+(done?'已练 '+s.workoutMin+' 分钟。':'没练也不用晚上补课。'),'check','核对全天',evidence);
    if(complete || done || elapsed<0 || elapsed>=15)
      return focus(complete?'今天的饮食已确认':'现在可以休息了',(!missing && logged.length?kcal:'')+(done?'训练 '+s.workoutMin+' 分钟，今天不追加任务。':'不用熬夜补进度，明天按计划继续。'),'review','看近期进展',evidence);
  }
  if(!logged.length && !missing && !done && !d.restToday && !d.poorSleep)return focus('从今天第一条记录开始','吃过就按实际份量记。还没吃，可以先看'+(meal?.slot??'餐食')+'搭配。','meal','记一餐','没有记录无法判断实际摄入。'+evidence);
  const target=({早上:8,中午:12,下午:16,晚上:19} as Record<string,number>)[p.workoutTime??''] ??
    (r.usualTime?parseInt(r.usualTime):wake+9);
  const nearMeal=meal && ((meal.slot==='早餐' && elapsed<3) || (meal.slot==='午餐' && elapsed>=3 && elapsed<7) || (meal.slot==='晚餐' && elapsed>=10));
  const lastInfo=last?last.time+' 这次约 '+last.kcal+' kcal，蛋白质 '+Math.round(last.protein)+' g。':'';
  const due=!done && session?.minutes && !d.restToday && !d.poorSleep && hour>=target && elapsed<13;
  if(last && !complete && !missing && !done && !d.restToday && !d.poorSleep && Number(last.time.slice(0,2))===hour){
    const follow=due?'稍后可练 '+session.minutes+' 分钟，不舒服就休息。':
      meal?meal.slot+'参考约 '+meal.kcal+' kcal，蛋白质约 '+Math.round(meal.protein)+' g。':'晚些时候核对全天记录。';
    return focus('已记这顿 · 约 '+last.kcal+' kcal','蛋白质约 '+Math.round(last.protein)+' g。'+follow,
      due?'training':meal?'mealPlan':'check',due?'看稍后安排':meal?'看下一餐':'核对记录',evidence,due?'workout':'diet');
  }
  if(hungerSoon && !missing && !complete && !d.feeling && !d.restToday && !d.poorSleep && meal)
    return focus('现在饿了吗？',hunger.text+'如果现在饿了，可以提前吃。','mealPlan','看'+meal.slot+'搭配','只看你主动反馈的时间，不据此判断原因或调整热量目标。');
  if(due && !nearMeal)return focus('今天练 '+session.minutes+' 分钟',session.title+'。'+(d.sore?'已避开酸痛部位，感觉不适就停。':'时间不够可以缩短。'),'training','看训练',session.note??('按本周安排和'+(p.workoutTime?'你选的训练时段':r.usualTime?'近期训练时间':'起床时间')+'提醒。已练 '+r.training.done+' 天。'),'workout');
  if(done && !nearMeal)return focus('已练 '+s.workoutMin+' 分钟，今天到这里',missing?'正常安排下一餐，按需补水。':kcal+'下一餐按食欲安排。','mealPlan','看今天安排','只按已保存的训练统计。'+evidence,'workout');
  if(d.poorSleep||d.restToday)return focus(d.restToday?'今天留给休息':'今天可以轻松一点',d.restToday?'训练提醒已暂停，饮食照常，不用明天补练。':'昨晚没睡好，今天不加量，可以休息或缩短训练。','review','看本周安排',d.restToday?'按你今天的选择暂停训练。':'依据昨晚睡眠反馈调整。','workout');
  if(missing)return focus('弹性餐日，按食欲进餐','今天的热量记录不完整，不用根据余量减餐。','meal','记录一餐',evidence);
  if(complete)return focus('今天的饮食已确认',kcal+'按需要补水，若还有进餐可继续记录。','review','看近期进展');
  if(meal){
    const source=meal.parts?.filter(x=>x.proteinPer100g>=7 && !/燕麦|米饭|面条|馒头|花生/.test(x.name)).sort((a,b)=>b.grams*b.proteinPer100g-a.grams*a.proteinPer100g)[0];
    const tip=gap>=10 && source?'可搭配'+source.name+' '+source.grams+' g，整餐蛋白质约 '+Math.round(meal.protein)+' g。':'下一餐按食欲搭配，不必凑足数字。';
    return focus(nearMeal?meal.slot+'怎么吃':'下一餐 · '+meal.slot,
      (done?'已练 '+s.workoutMin+' 分钟。':nearMeal?'':lastInfo)+(meal.slot==='加餐'?'按饥饿程度决定是否加餐。':tip),
      'mealPlan','看'+meal.slot+'搭配',evidence+'这份参考约 '+meal.kcal+' kcal，蛋白质 '+meal.protein+' g。');
  }
  return focus('今天已记 '+logged.length+' 条饮食',lastInfo+'份量有变化可以随时改。','check','查看记录');
}
