import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewPlan} from '../src/utils/adaptiveCoach.ts';
import {pickLunch,makePlan} from '../src/utils/plans.ts';
import {eatingWindows} from '../src/utils/mealWindows.ts';
import {progression} from '../src/utils/progression.ts';
const date='2026-03-30';
const day=i=>new Date(Date.parse(date)-86400000*i).toISOString().slice(0,10);
function fixture(){
  const settings={age:28,profileMode:'guided',targetWeight:70,heightCm:170,pace:'gentle',scene:'home',kcalTarget:2250,proteinTarget:100,weeklyWorkoutTarget:2};
  const s={settings,activePlan:makePlan(settings,day(60)),weights:[],days:{}};
  for(let i=1;i<=56;i++){
    s.weights.push({date:day(i),kg:85});
    s.days[day(i)]={date:day(i),meals:['08:00','12:00','19:00'].map(time=>({time,name:'饭',kcal:750,protein:35})),dietLog:'完整',waterLogs:[],
      workouts:i%7===2||i%7===5?[{minutes:20,modes:['home']}]:[]};
  }
  return s;
}
const check=s=>reviewPlan(s,date,1650,2400,2100);
test('split lunch never contributes multiple windows or plateau evidence, including across the hour',()=>{
  assert.equal(eatingWindows([{time:'08:00'},{time:'09:29'},{time:'09:30'},{time:'25:00'}]),2);
  for(const times of [['12:00','12:01'],['11:59','12:01']]){
    const s=fixture();
    for(const d of Object.values(s.days))d.meals=times.map(time=>({time,name:'分项',kcal:1000,protein:45}));
    const r=check(s);
    assert.equal(r.stats.avgKcal,null);
    assert.equal(r.rows[0].value,'0/7 天');
    assert.equal(r.journey.flat,false);
    assert.equal(r.quality.confirmed,0);
    assert.equal(r.patch?.kcalTarget,undefined);
  }
});
test('plateau adjustment is opt-in, capped and never under the formula recommendation',()=>{
  const s=fixture();
  assert.equal(check(s).patch?.kcalTarget,2150);
  assert.equal(s.settings.kcalTarget,2250);
  assert.equal(reviewPlan(s,date,1650,2400,2200).patch?.kcalTarget,2200);
  assert.equal(reviewPlan(s,date,1650,2400,2250).patch?.kcalTarget,undefined);
  for(const change of [
    t=>t.days[day(1)].poorSleep=true,t=>t.days[day(1)].feeling='很饿',t=>t.days[day(1)].dietLog='漏记',
    t=>t.days[day(1)].meals[0].parts=[{uncertain:true}],t=>t.activePlan.reviewedOn=day(18),
    t=>{t.days[day(2)].waist=88;t.days[day(12)].waist=89},
    t=>t.settings.pace='maintain',t=>t.settings.profileMode='journal',t=>t.settings.age=17,
    t=>t.days[day(2)].workouts=[],t=>Object.values(t.days).forEach(d=>delete d.dietLog),
  ]){
    const other=fixture();change(other);
    assert.equal(check(other).patch?.kcalTarget,undefined,String(change));
  }
});
test('unverified portions remain visible, excluded from calibration until reviewed',()=>{
  const s=fixture();
  for(let i=5;i<=8;i++)s.days[day(i)].meals[0].parts=[{uncertain:true}];
  let r=check(s);
  assert.equal(r.quality.confirmed,17);
  assert.equal(r.energy.live,false);
  assert.equal(r.weeksLog[0].days[2].status,'待核量');
  assert.equal(r.weeksLog[0].days[2].kcal,2250);
  assert.equal(r.weeksLog[0].days[2].eligible,false);
});
test('previous month comparison matches load and sets, scheduled lift gets priority',()=>{
  const s=fixture();
  for(const i of [2,9,32]){
    s.days[day(i)].workouts=[{effort:'轻松',minutes:20,lifts:['臀桥','椅子坐站'].map(name=>({name,kg:0,reps:i===32?8:9,sets:1}))}];
  }
  const result=progression(s,date,'',['椅子坐站']).results;
  assert.equal(result[0].name,'椅子坐站');
  assert.equal(result[0].target,10);
  assert.match(result[0].comparison,/8 → 9/);
  assert.equal(result.filter(r=>r.advance).length,1);
  s.days[day(32)].workouts[0].lifts[1].sets=2;
  assert.equal(progression(s,date,'',['椅子坐站']).results[0].comparison,undefined);
});
test('repeated confirmed low intake pauses exercise increases',()=>{
  const s=fixture();
  for(const i of [1,3])s.days[day(i)].meals.forEach(m=>m.kcal=400);
  const r=check(s);
  assert.equal(r.journey.recover,true);
  assert.equal(r.budgetReview.lowCount,2);
  assert.equal(r.patch?.kcalTarget,undefined);
});

test('brief days contribute to known amounts only, never counted as fully logged or used to cut intake',()=>{
  const s=fixture();
  s.days[day(1)].brief={label:'外食聚餐',kcal:800};
  let r=check(s);
  assert.equal(r.weeksLog[0].days[6].kcal,3050);
  assert.equal(r.weeksLog[0].days[6].eligible,false);
  assert.equal(r.quality.verifiedWeek,6);
  assert.equal(r.stats.avgKcal,2250);
  assert.equal(r.patch?.kcalTarget,undefined);
  assert.match(r.recap.nextStep,/聚餐|简记/);
  s.days[day(1)].meals=[];
  delete s.days[day(1)].brief.kcal;
  r=check(s);
  assert.equal(r.weeksLog[0].days[6].kcal,null);
  assert.match(r.weeksLog[0].coverage,/未核实/);
});
test('steps need matched coverage, and a change triggers a check, not a calorie cut',()=>{
  const s=fixture();
  for(let i=1;i<=14;i++)s.days[day(i)].steps=i<=7?4000:8500;
  assert.match(check(s).recap.nextStep,/8500 → 4000/);
  assert.equal(check(s).patch?.kcalTarget,undefined);
  for(let i=1;i<=3;i++)s.days[day(i)].steps=0;
  assert.equal(check(s).follow.movement,'');
});
test('satiety counts distinct days and respects personalisation preference',()=>{
  const s=fixture();
  for(const i of [1,3,6])s.days[day(i)].meals.forEach(m=>m.fullness='还饿');
  const r=check(s);
  assert.equal(r.follow.hunger,3);
  assert.match(r.recap.nextStep,/吃完仍饿/);
  assert.equal(r.patch?.kcalTarget,undefined);
  s.settings.ignoreHistory=true;
  assert.equal(check(s).follow.hunger,0);
});
test('gap is based only on previous food entries, never flags a brand new user',()=>{
  const s=fixture();
  for(let i=1;i<=5;i++)s.days[day(i)].meals=[];
  assert.equal(check(s).follow.gap,5);
  s.days[day(1)].brief={label:'正常吃了'};
  assert.equal(check(s).follow.gap,0);
  s.days={};
  assert.equal(check(s).follow.gap,-1);
});
test('maintenance notices two rising weeks without automatically cutting',()=>{
  const s=fixture();
  s.settings.pace='maintain';
  for(const w of s.weights)w.kg=w.date>=day(7)?85.6:w.date>=day(14)?85.3:85;
  const r=check(s);
  assert.match(r.recap.nextStep,/回升/);
  assert.equal(r.patch?.kcalTarget,undefined);
  assert.equal(r.follow.stage,null);
});
test('menu ranking uses only listed foods and avoids obvious name conflicts',()=>{
  const menu='米饭、炸鸡、清蒸鱼、西兰花、奶茶';
  assert.deepEqual(pickLunch(menu,{},true).items,['清蒸鱼','西兰花','米饭']);
  assert.deepEqual(pickLunch(menu,{avoidFoods:'海鲜'},true).items,['炸鸡','西兰花','米饭']);
  assert.match(pickLunch('鱼香茄子、米饭',{},true).tip,/蛋白质/);
  assert.equal(pickLunch(menu,{avoidFoods:'素食'},true).items.length,0);
});
test('audit 1 long breaks still have a return point',()=>{
  const s=fixture();
  s.activePlan.startedOn=day(120);
  s.days={[day(91)]:s.days[day(1)]};
  assert.equal(check(s).follow.gap,90);
  s.activePlan.startedOn=day(1);
  assert.equal(check(s).follow.gap,-1);
});
test('audit 2 compare matching weekdays, not different mixes of work and rest days',()=>{
  const s=fixture();
  for(let i=1;i<=7;i++){
    s.days[day(i)].steps=i<=5?4000:0;
    s.days[day(i+7)].steps=i<=5?4000:16000;
  }
  assert.equal(check(s).follow.lessWalking,false);
});
test('audit 3 a pause in preferences must not turn hunger into a cut',()=>{
  const s=fixture();
  s.settings.ignoreHistory=true;
  for(const i of [1,2,3])s.days[day(i)].meals[0].fullness='还饿';
  assert.equal(check(s).patch?.kcalTarget,undefined);
  assert.equal(check(s).follow.satisfaction,'');
});
test('audit 4 unconfirmed high intake cannot change the verified energy estimate',()=>{
  const s=fixture();
  for(const i of [6,14,22])delete s.days[day(i)].dietLog;
  const e=check(s).energy;
  assert.equal(e.confirmedEstimate,true);
  for(const i of [6,14,22])s.days[day(i)].meals[0].kcal+=1800;
  assert.equal(check(s).energy.estimated,e.estimated);
});
test('audit 5 pre-plan workouts do not fill the current week or determine session length',()=>{
  const s=fixture();
  s.activePlan.startedOn=day(-3);
  for(const i of [0,-1])s.days[day(i)]={date:day(i),workouts:[{modes:['home'],minutes:10}],meals:[]};
  const r=reviewPlan(s,day(-3),1650,2400,2100);
  assert.equal(r.training.done,0);
  assert.equal(r.training.typical,undefined);
  assert.equal(r.training.habit,'');
});
import {decodeBackup,backupJson} from '../src/utils/backup.ts';
test('audit 6 reject impossible calendar days, repeated weights and negative measurements',()=>{
  const s=fixture();
  s.version=3;s.presets=[];s.days={};
  const read=x=>decodeBackup(backupJson(x),s.settings,s);
  assert.equal(read(s).weights.length,56);
  for(const bad of [{date:'2026-02-30',kg:85},{...s.weights[0]}])assert.throws(()=>read({...s,weights:[...s.weights,bad]}));
  for(const bad of [{steps:-1},{waterLogs:[{effectiveMl:-1}]},{meals:[{name:'x',time:'12:00',kcal:-1,protein:2}]}]){
    assert.throws(()=>read({...s,days:{[date]:{date,meals:[],workouts:[],waterLogs:[],steps:0,...bad}}}));
  }
});
test('audit 7 menu names containing ingredients are not always main dishes',()=>{
  const raw='米饭、鱼香茄子、鸡蛋糕、鸡尾酒、牛肉面、清蒸鱼';
  assert.deepEqual(pickLunch(raw,{},true).items,['清蒸鱼','鱼香茄子','米饭']);
  assert.equal(pickLunch('鸡精、鱼露、虾片、鸡尾酒、牛奶、黄油、鸡蛋糕、牛油',{},true).items.length,0);
  assert.deepEqual(pickLunch('牛肉面、青菜',{},true).items,['牛肉面','青菜']);
  assert.match(pickLunch('鸡蛋、菠菜',{},true).tip,/主食/);
});
import {diarySuggestions} from '../src/utils/mealMemory.ts';
test('audit 8 pause hides both shortcuts, exclude future, uncertain and demo meals',()=>{
  const meal={name:'A',kcal:500};
  const days={[date]:{meals:[meal,{...meal,name:'B',demo:true},{...meal,name:'C',parts:[{uncertain:true}]}]},[day(-1)]:{meals:[{...meal,name:'D'}]}};
  assert.deepEqual(diarySuggestions(days,date).recentMeals,[meal]);
  assert.deepEqual(diarySuggestions(days,date,true).recentMeals,[]);
  assert.deepEqual(diarySuggestions(days,day(1)).recentMeals,[]);
});
import {flexStatus} from '../src/utils/flexMeal.ts';
test('audit 9 block duplicate flex tickets in both directions including backfills',()=>{
  const s=fixture();
  s.days[day(6)].cheatUsed=true;
  assert.equal(flexStatus(s,date).blocked,true);
  assert.equal(flexStatus(s,day(7)).blocked,true);
  assert.equal(flexStatus(s,day(-1)).blocked,false);
  assert.equal(flexStatus(s,date).daysLeft,1);
  assert.equal(flexStatus(s,day(6)).activeToday,true);
});

test('a two-meal day without confirmation cannot silently offset a missed dinner',()=>{
  const s=fixture();
  const d=s.days[day(2)];
  d.meals.pop();
  delete d.dietLog;
  assert.equal(check(s).budgetReview.budget,2250);
  assert.match(check(s).budgetReview.reason,/03-28/);
});
test('a single unusual weigh-in cannot manufacture rapid loss or a plateau',()=>{
  for(const kg of [78,87]){
    const s=fixture();
    s.weights[0].kg=kg;
    assert.equal(check(s).budgetReview.budget,2250,String(kg));
  }
});
test('small but sustained losses followed by one level week do not justify cuts',()=>{
  const s=fixture();
  s.weights.forEach((w,i)=>w.kg=[85,85,85.15,85.3][Math.floor(i/7)]??85.3);
  assert.equal(check(s).budgetReview.budget,2250);
  assert.equal(check(s).journey.flat,false);
});
test('a single rebound cannot mask ongoing loss in the weekly median',()=>{
  const s=fixture();
  s.weights.slice(0,7).forEach(w=>w.kg=84.7);
  s.weights[0].kg=87;
  assert.equal(check(s).budgetReview.budget,2250);
});
