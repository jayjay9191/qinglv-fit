import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewPlan} from '../src/utils/adaptiveCoach.ts';
import {makePlan,menu,suggestMeal} from '../src/utils/plans.ts';
const today='2026-03-01';
const day=i=>new Date(Date.parse(today)-i*86400000).toISOString().slice(0,10);
function example(weeks=[83,82.5,82,81.5]){
  const settings={profileMode:'guided',age:30,heightCm:170,pace:'gentle',targetWeight:72,
    weeklyWorkoutTarget:3,scene:'home',experience:'new',kcalTarget:2000,proteinTarget:95,foodBudget:'simple'};
  const activePlan=makePlan(settings,day(28));
  const state={settings,days:{},weights:[],activePlan};
  for(let i=28;i>0;i--){
    const date=day(i);
    state.weights.push({date,kg:weeks[3-Math.floor((i-1)/7)]});
    state.days[date]={date,meals:[{time:'08:00',kcal:820,protein:36,name:'早餐'},{time:'16:00',kcal:1100,protein:60,name:'正餐'}],
      workouts:[1,3,5].includes(i%7)?[{minutes:25}]:[],feeling:'轻松'};
  }
  return state;
}
const check=s=>reviewPlan(s,today,1600,2350);
test('single weigh-in never switches to maintenance, two qualifying weeks offer a reversible change',()=>{
  const s=example();
  s.weights.at(-1).kg=70;
  assert.equal(check(s).patch?.maintenance,undefined);
  const result=check(example([73,72.5,71.9,71.6]));
  assert.equal(result.journey.phase,'维持评估');
  assert.equal(result.patch.maintenance,true);
  assert.equal(result.patch.kcalTarget,2350);
});
test('do not cut on four steady weeks, ignore data before the program',()=>{
  const s=example([82,82.1,82.2,82]);
  assert.equal(check(s).journey.flat,true);
  assert.equal(check(s).patch,undefined);
  s.activePlan.startedOn=day(5);
  assert.equal(check(s).journey.phase,'适应期');
  assert.equal(check(s).journey.flat,false);
});
test('progress only one session, respect limits, fatigue and observation window',()=>{
  const s=example();
  assert.deepEqual(check(s).patch.weekSchedule.map(d=>d.minutes),[20,0,0,15,0,15,0]);
  s.settings.sessionLimit=15;
  assert.equal(check(s).patch,undefined);
  s.days[day(2)].feeling=s.days[day(3)].feeling='疲劳';
  assert.equal(check(s).journey.recover,true);
  assert.equal(check(s).patch.weekSchedule[0].minutes,10);
  s.activePlan.reviewedOn=day(4);
  assert.equal(check(s).journey.remaining,3);
  assert.equal(check(s).patch,undefined);
});
test('fast loss never compounds above estimated maintenance; no adjustment when already maintaining',()=>{
  const s=example([88,86,84,82]);
  assert.equal(reviewPlan(s,today,1600,2050).patch.kcalTarget,2050);
  s.settings.pace='maintain';
  assert.equal(check(s).patch?.kcalTarget,undefined);
});
test('next meal uses source, budget, actual meal times, wake time and hunger',()=>{
  const {settings:s}=example();
  const logged=[{name:'午餐',time:'12:00'}];
  const options=['family','canteen','delivery'].map(mealSource=>suggestMeal(s,menu({...s,mealSource}),logged,13,900,45,false).item);
  assert.equal(options[0].slot,'晚餐');
  assert.equal(new Set(options.map(m=>m.suggestion)).size,3);
  const small=suggestMeal(s,menu(s),logged,18,220,45,false).item;
  const normal=suggestMeal(s,menu(s),logged,18,220,45,true).item;
  assert.ok(small.kcal<normal.kcal);
  assert.equal(suggestMeal({...s,wakeHour:10},menu(s),[],11,2000,0,false).item.slot,'早餐');
  assert.equal(suggestMeal(s,menu(s),[],18,-5,0,false),undefined);
});

test('coach receives the phase and record summaries; an unsolicited provider patch is discarded',async t=>{
  const {askCoachLLM}=await import('../src/utils/coach.ts');
  const {calcScienceProfile}=await import('../src/utils/science.ts');
  const s=example();
  s.settings.aiApiKey='dummy';
  s.settings.aiBaseUrl='https://mock.invalid';
  const input={settings:s.settings,review:check(s),latestWeight:81.5,isToday:true,hour:11,
    science:calcScienceProfile({...s.settings,weightKg:81.5,activityFactor:1.375,sex:'male'}),
    today:{date:today,meals:[],steps:0,waterLogs:[],workouts:[]},weeklyStats:{workoutDays:3},schedule:s.activePlan.weekSchedule,
    mealPlan:s.activePlan.mealPlan,summary:{remainingKcal:2000,protein:0,kcalIn:0,waterMl:0,workoutMin:0,workoutKcal:0}};
  t.mock.method(globalThis,'fetch',async (_url,options)=>{
    const prompt=JSON.parse(options.body).messages[0].content;
    assert.match(prompt,/近四周均重/);
    assert.match(prompt,/稳定减脂/);
    assert.match(prompt,/下一次复盘/);
    assert.ok(!prompt.includes('dummy'));
    return Response.json({choices:[{message:{content:'参考近期记录。\n```plan-patch\n{"kcalTarget":800}\n```'}}]});
  });
  const response=await askCoachLLM('我现在处于哪个阶段？',[],input);
  assert.equal(response.patch,undefined);
  assert.match(response.text,/稳定减脂/);
  const extra=await askCoachLLM('今天怎么训练？',[],input);
  assert.equal(extra.patch,undefined);
});

test('actual workout effort overrides general feeling and blocks progression immediately',()=>{
  const s=example();
  s.days[today]={workouts:[{effort:'吃力',minutes:12}]};
  assert.equal(check(s).patch,undefined);
  delete s.days[today];
  s.days[day(1)].workouts[0].effort='吃力';
  assert.equal(check(s).patch,undefined);
  assert.match(check(s).context,/吃力 1 天/);
  for(const d of Object.values(s.days)) d.feeling=undefined;
  for(const i of [1,3]) s.days[day(i)].workouts[0].effort='轻松';
  assert.equal(check(s).patch.weekSchedule[0].minutes,20);
});

test('progress compares separate days, adjusts one movement, and does not also increase training duration',async()=>{
  const {answerQuickQuestionLocally}=await import('../src/utils/coach.ts');
  const s=example();
  const entry={minutes:25,effort:'轻松',lifts:['靠墙俯卧撑','臀桥'].map(name=>({name,kg:0,reps:9,sets:1}))};
  for(const i of [3,10])s.days[day(i)].workouts=[structuredClone(entry)];
  const r=check(s);
  assert.equal(r.strength.filter(p=>p.advance).length,1);
  assert.equal(r.patch?.weekSchedule,undefined);
  assert.match(r.context,/每组试 10 次/);
  assert.match(answerQuickQuestionLocally('下次怎么练？',{review:r}),/10 次/);
  assert.match(answerQuickQuestionLocally('臀桥如何进阶？',{review:r}),/维持/);
  const raised=structuredClone(s);
  raised.days[day(3)].workouts[0].lifts[0].reps++;
  assert.ok(check(raised).strength.every(p=>p.action==='观察一周'));
  assert.equal(check(raised).patch?.weekSchedule,undefined);
  raised.days[day(1)].workouts=structuredClone(raised.days[day(3)].workouts);
  assert.ok(check(raised).strength.every(p=>p.action==='观察一周'));
  for(const mod of [
    x=>x.days[today]={workouts:[],feeling:'疲劳'},
    x=>x.days[day(1)].workouts[0].effort='吃力',
    x=>x.activePlan.reviewedOn=day(2),
    x=>x.weights.slice(-7).forEach(w=>w.kg-=1.5),
    x=>x.days[day(10)].workouts[0].effort='适中',
    x=>x.days[day(3)].workouts.push(structuredClone(entry)),
    x=>x.activePlan.startedOn=day(5),
    x=>x.days[day(3)].workouts[0].lifts.forEach(l=>l.kg=5),
    x=>x.days[day(3)].workouts[0].lifts.forEach(l=>l.reps=10),
  ]){
    const x=structuredClone(s);mod(x);
    assert.ok(check(x).strength.every(p=>!p.advance),String(mod));
  }
});
test('new load, second set, restart and anonymous online context',()=>{
  const s=example();
  const entry={minutes:25,effort:'轻松',lifts:[{name:'腿举',kg:25,reps:12,sets:2},{name:'私有备注',kg:0,reps:10,sets:1}]};
  for(const i of [3,10])s.days[day(i)].workouts=[entry];
  assert.match(check(s).strength[0].action,/加重/);
  assert.doesNotMatch(check(s).context,/私有备注/);
  entry.lifts[0]={name:'臀桥',kg:0,reps:12,sets:1};
  assert.ok(check(s).strength[0].offerSet);
  s.days[day(3)].workouts=s.days[day(10)].workouts=[];
  s.days[day(20)].workouts=[entry];
  assert.ok(check(s).strength[0].reset);
});
