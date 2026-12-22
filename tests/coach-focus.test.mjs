import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateStrictCoach,answerQuickQuestionLocally,mealChoices} from '../src/utils/coach.ts';
import {makePlan} from '../src/utils/plans.ts';
import {reviewPlan} from '../src/utils/adaptiveCoach.ts';

const date='2026-03-30';
function fixture(hour=17,today={},summary={}){
  const settings={age:29,heightCm:172,targetWeight:71,pace:'gentle',kcalTarget:2100,proteinTarget:100,
    weeklyWorkoutTarget:3,scene:'campus',mealSource:'canteen',experience:'new',wakeHour:7,waterTarget:1700};
  const day={date,waterLogs:[],meals:[{name:'午餐',time:'12:00',kcal:650,protein:34}],workouts:[],...today};
  const state={settings,activePlan:makePlan(settings,date),days:{[date]:day},weights:[]};
  const review=reviewPlan(state,date,1600,2400);
  const stats={kcalIn:650,protein:34,waterMl:0,workoutMin:0,...summary};
  return {settings,today:day,hour,isToday:true,science:{safeKcalMin:1600},review,mealPlan:state.activePlan.mealPlan,
    schedule:review.training.week,weeklyStats:{workoutDays:0},summary:{...stats,remainingKcal:settings.kcalTarget-stats.kcalIn}};
}
const focus=input=>evaluateStrictCoach(input).focus;
test('at dinner the same meal drives both the dashboard and selector, even when water is behind',()=>{
  const input=fixture();
  const {choices}=mealChoices(input);
  assert.ok(choices.length>1);
  assert.equal(focus(input).action,'mealPlan');
  assert.ok(focus(input).detail.includes(Math.round(choices[0].item.protein)+' g'));
  assert.equal(evaluateStrictCoach(input).cards[0].domain,'diet');
  assert.ok(answerQuickQuestionLocally('我现在该做什么？',input).includes(focus(input).title));
});
test('time windows adapt to wake time, first meal, training and evening review',()=>{
  const input=fixture(16);
  assert.equal(focus(input).action,'training');
  input.settings.workoutTime='晚上';
  assert.notEqual(focus(input).action,'training');
  assert.equal(focus(fixture(9,{meals:[]},{kcalIn:0,protein:0})).action,'meal');
  assert.equal(focus(fixture(21)).label,'核对全天');
  assert.equal(focus(fixture(21,{dietLog:'完整'},{kcalIn:2000})).title,'今天的饮食已确认');
  const late=fixture(21);late.settings.wakeHour=10;
  assert.notEqual(focus(late).label,'核对全天');
  assert.equal(focus({...input,isToday:false}).action,'today');
});
test('never compensate excess, assume unlogged calories, or push more work after training',()=>{
  const high=focus(fixture(16,{}, {kcalIn:2300}));
  assert.match(high.detail,/不用加练/);
  assert.match(focus(fixture(16,{dietLog:'漏记'},{kcalIn:2300})).title,/核对/);
  assert.match(focus(fixture(16,{dietLog:'完整'})).title,/下限/);
  const done=fixture(16,{workouts:[{minutes:12}]},{workoutMin:12});
  assert.equal(focus(done).title,'已练 12 分钟，今天到这里');
  assert.match(answerQuickQuestionLocally('今天复盘',done),/训练 12 分钟/);
});
test('fatigue, hunger, unfinished training and chosen rest trigger different follow-ups',()=>{
  assert.equal(focus(fixture(16,{strengthDraft:{completed:[]}})).action,'resume');
  assert.match(focus(fixture(16,{feeling:'疲劳'})).title,/恢复/);
  const hungry=fixture(17,{feeling:'很饿'},{kcalIn:2160});
  assert.match(focus(hungry).title,/饥饿/);
  assert.ok(mealChoices(hungry).choices.length);
  const rest=fixture(16,{restToday:true});
  assert.equal(rest.schedule[0].minutes,0);
  assert.match(focus(rest).title,/休息/);
  assert.doesNotMatch(answerQuickQuestionLocally('今天怎么训练？',rest),/安排 15/);
});
test('a newly logged meal gets acknowledgement before a training reminder',()=>{
  const input=fixture(16,{meals:[{name:'正餐',time:'16:01',kcal:650,protein:34}]});
  assert.match(focus(input).title,/650 kcal/);
  assert.match(focus(input).detail,/稍后/);
});

test('confirmed low intake pauses increases, unconfirmed and partial days do not imply low intake',()=>{
  const low=fixture(16,{dietLog:'完整'});
  assert.equal(low.schedule[0].minutes,0);
  assert.match(low.review.journey.focus,/下限/);
  assert.ok(fixture(16).schedule[0].minutes>0);
  assert.doesNotMatch(focus(fixture(16,{dietLog:'漏记'})).title,/下限/);
});

test('follow-up dinner responds to recorded protein and keeps the original available',()=>{
  const i=fixture(17,{}, {protein:10});
  const part={name:'鸡胸肉',grams:100,kcalPer100g:120,proteinPer100g:22};
  i.mealPlan=[{slot:'晚餐',parts:[part,{name:'熟米饭',grams:100,kcalPer100g:116,proteinPer100g:2.6}],suggestion:'鸡胸肉100g · 熟米饭100g',kcal:236,protein:24.6}];
  const {choices}=mealChoices(i);
  assert.equal(choices[0].item.parts[0].grams,130);
  assert.equal(choices[1].item.parts[0].grams,100);
  i.summary.protein=99;
  assert.equal(mealChoices(i).choices[0].item.kcal,236);
  i.summary.protein=10;
  i.today.dietLog='漏记';
  assert.equal(mealChoices(i).choices[0].item.kcal,236);
});
test('training feedback matches the chosen movement, no additional work after completion',async()=>{
  const {trainingCue}=await import('../src/utils/coach.ts');
  const i=fixture(16,{workouts:[{minutes:15,modes:['home'],effort:'轻松',lifts:[{name:'臀桥',kg:0,reps:9,sets:1}]}]},{workoutMin:15});
  assert.match(trainingCue(i).record,/9 次/);
  assert.match(focus(i).detail,/下次.*不追加/);
  i.settings.excludedMoves=['臀桥'];
  assert.equal(trainingCue(i),undefined);
  assert.match(answerQuickQuestionLocally('臀桥怎么进阶',i),/排除/);
});

test('audit 10 rough entries are not zero intake in the offline coach',()=>{
  const i=fixture(17,{brief:{label:'外食聚餐'},meals:[],dietLog:'漏记'},{kcalIn:0,protein:0});
  const text=answerQuickQuestionLocally('今天复盘',i);
  assert.doesNotMatch(text,/约 0 |剩余/);
  assert.match(text,/未知/);
  i.today.brief.kcal=780;
  assert.match(answerQuickQuestionLocally('今天复盘',i),/780/);
});
test('review a paused session when recovery or movement restrictions change',()=>{
  const strengthDraft={mode:'home',names:['臀桥'],completed:[]};
  assert.match(fixture(17,{strengthDraft,sore:'下肢'}).review.training.draftNotice,/动作|恢复/);
  assert.match(fixture(17,{restToday:true}).review.training.draftNotice,/恢复/);
  assert.match(fixture(17,{workouts:[{effort:'吃力',minutes:20}]}).review.training.draftNotice,/恢复/);
  assert.equal(fixture().review.training.draftNotice,'');
});
