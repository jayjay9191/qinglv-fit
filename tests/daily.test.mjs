import test from 'node:test';
import assert from 'node:assert/strict';
import {routine,availableMoves} from '../src/utils/routine.ts';
import {alternatives,makePlan,menu,portionPreview} from '../src/utils/plans.ts';
import {usualMeals} from '../src/utils/mealMemory.ts';
import {reviewPlan} from '../src/utils/adaptiveCoach.ts';
import {backupJson,decodeBackup} from '../src/utils/backup.ts';
const date='2026-03-30';
const day=i=>new Date(Date.parse(date)-i*86400000).toISOString().slice(0,10);
const check=s=>reviewPlan(s,date,1600,2400);
function example(){
  const settings={age:26,pace:'gentle',heightCm:175,targetWeight:75,kcalTarget:2100,proteinTarget:100,
    weeklyWorkoutTarget:3,scene:'campus',mealSource:'canteen',experience:'regular',profileMode:'guided'};
  const s={version:3,settings,activePlan:makePlan(settings,day(40)),days:{},weights:[],presets:[]};
  for(let i=0;i<=28;i++){
    s.days[day(i)]={date:day(i),waterLogs:[],steps:0,workouts:[],meals:['07','12','18'].map(hour=>({time:hour+':00',name:'简餐',kcal:700,protein:35}))};
    s.weights.push({date:day(i),kg:85});
  }
  return s;
}
test('routine respects available weights, exclusions, recent patterns, fatigue and rest',()=>{
  const s=example();
  s.settings.dumbbell=true;
  assert.ok(check(s).training.week[0].moves.includes('哑铃划船'));
  s.settings.excludedMoves=['哑铃划船'];
  s.days[date].poorSleep=true;
  s.days[date].sore='上肢';
  const lesson=check(s).training.week[0];
  assert.equal(lesson.minutes,10);
  assert.ok(lesson.moves.every(m=>availableMoves(s.settings,false,'上肢').includes(m)));
  s.days[date].sore='全身';
  assert.equal(check(s).training.week[0].minutes,0);
  delete s.days[date].sore;
  s.days[day(1)].workouts=[{minutes:20,lifts:[{name:'椅子坐站',kg:0,sets:1,reps:9}]}];
  assert.ok(!check(s).training.pool.includes('臀桥'));
  assert.ok(!check(s).training.pool.includes('椅子坐站'));
});
test('offer missed class once with a free next day and no mutation, preserve cardio on a Monday',()=>{
  const s=example();
  const plan=structuredClone(s.activePlan.weekSchedule);
  const later=routine(s,day(-1),false);
  assert.ok(later.week[1].moves.length);
  assert.deepEqual(plan,s.activePlan.weekSchedule);
  s.days[date].workouts=[{minutes:20}];
  assert.equal(routine(s,day(-1),false).week[1].minutes,0);
  s.activePlan.weekSchedule[0].title='散步';
  assert.equal(routine(s,date,false).week[0].moves,undefined);
});
test('partial logs excluded, confirmation requires real meals, no future dates or duplicates in memory',()=>{
  const s=example();
  const m=menu(s.settings)[1];
  for(const i of [1,2,3,-1]){
    const d=s.days[day(i)]??={date:day(i),meals:[]};
    d.meals.push({...m,name:'午餐',time:'12:00'},{...m,name:'午餐',time:'12:00'});
  }
  s.days[day(2)].dietLog='漏记';
  assert.equal(usualMeals(s.days,date)[0].count,2);
  assert.equal(check(s).quality.partial,1);
  assert.equal(check(s).stats.avgKcal>2100,true);
  for(const i of [5,6,7,8])s.days[day(i)].dietLog='漏记';
  assert.equal(check(s).energy.days,17);
  assert.equal(check(s).energy.live,false);
  s.settings.ignoreHistory=true;
  assert.deepEqual(check(s).favorites,[]);
});
test('confirmed intake needed to use calibrated maintenance and unconfirmed records default to formula',()=>{
  const s=example();
  s.weights.forEach(w=>w.kg=74);
  assert.equal(check(s).patch.kcalTarget,2400);
  for(let i=5;i<=22;i++)s.days[day(i)].dietLog='完整';
  assert.equal(check(s).quality.confirmed,18);
  assert.equal(check(s).patch.kcalTarget,2350);
  s.days[day(5)].dietLog='漏记';
  assert.equal(check(s).patch.kcalTarget,2400);
});
test('alternatives honor exclusions and nutrition values, do not modify planned quantities',()=>{
  const s=example().settings;
  s.avoidFoods='鱼、牛肉';
  const m=menu(s)[3];
  const copy=structuredClone(m);
  const choices=alternatives(s,m,650,35,[]);
  assert.ok(choices.length);
  for(const {item} of choices){
    assert.doesNotMatch(item.suggestion,/鱼|牛肉/);
    assert.notEqual(item.suggestion,m.suggestion);
    assert.equal(item.kcal,Math.round(item.parts.reduce((t,p)=>t+p.kcalPer100g*p.grams/100,0)));
  }
  assert.deepEqual(m,copy);
});
test('waist comparisons require a week, feedback survives export, invalid imports fail',()=>{
  const s=example();
  s.days[date].waist=90;s.days[day(4)].waist=93;
  assert.equal(check(s).quality.waistDelta,null);
  Object.assign(s.days[date],{dietLog:'完整',poorSleep:true,sore:'腰腹'});
  s.days[day(8)].waist=92;
  assert.equal(check(s).quality.waistDelta,-2);
  const imported=decodeBackup(backupJson(s),s.settings,s);
  assert.deepEqual(imported.days[date],s.days[date]);
  s.days[date].waist=-80;
  assert.throws(()=>decodeBackup(backupJson(s),s.settings,s));
});

test('local effort from yesterday does not cancel unrelated movements',()=>{
  const s=example();
  s.days[day(1)].workouts=[{effort:'适中',minutes:20,lifts:[{name:'椅子坐站',kg:0,reps:9,sets:1,reserve:'0–1'}]}];
  const review=check(s);
  assert.equal(review.journey.recover,false);
  assert.ok(review.training.week[0].moves.includes('靠墙俯卧撑'));
  assert.ok(!review.training.week[0].moves.includes('椅子坐站'));
  s.days[day(1)].workouts[0].effort='吃力';
  assert.equal(check(s).journey.recover,true);
});

test('rolling review keeps partial days visible but out of averages and covers only finished days',()=>{
  const s=example();
  s.days[day(1)].dietLog='漏记';
  s.days[day(1)].meals[0].kcal=2000;
  s.days[day(2)].cheatUsed=true;
  s.days[day(3)].meals[1].demo=true;
  s.days[day(4)].meals.splice(1);
  delete s.days[day(5)];
  s.days[day(6)].workouts.push({minutes:25,lifts:[{name:'深蹲',kg:5,reps:8,sets:3}]});
  s.activePlan.startedOn=day(20);
  const {weeksLog,stats}=check(s);
  assert.deepEqual(weeksLog.flatMap(w=>w.days.map(d=>d.date)).sort(),Array.from({length:28},(_,i)=>day(28-i)));
  assert.deepEqual(weeksLog[0].days.map(d=>d.kcal),[2100,2100,null,700,1400,2100,3400]);
  assert.deepEqual(weeksLog[0].days.map(d=>d.eligible),[true,true,false,false,false,false,false]);
  assert.equal(weeksLog[0].days[1].lifts[0].sets,3);
  // Two real meals plus a demo leave only 1400 kcal unconfirmed. Keep them visible.
  assert.equal(weeksLog[0].days[4].status,'待核对');
  assert.equal(stats.avgKcal,2100);
  assert.equal(stats.workoutDays,1);
  assert.equal(stats.proteinHitDays,2);
  assert.equal(weeksLog[3].stats.avgKcal,null);
});
test('portion edits recalculate from ingredients, zero removes, invalid drafts cannot log',()=>{
  const base={slot:'早餐',parts:[{name:'甲',grams:100,kcalPer100g:110,proteinPer100g:4.5},
    {name:'乙',grams:40,kcalPer100g:300,proteinPer100g:10}],kcal:230,protein:8.5};
  const result=portionPreview(base,{0:'150',1:'0'});
  assert.equal(result.item.kcal,165);
  assert.equal(result.item.protein,6.8);
  assert.equal(result.item.parts.length,1);
  assert.equal(base.parts[0].grams,100);
  for(const value of ['','0','-1','1.5','10000'])assert.equal(portionPreview(base,{0:value,1:'0'}).valid,false);
  assert.equal(portionPreview(base,{}).item,base);
});

test('only dated hunger feedback counts, training habits use days, pause stops personal suggestions',()=>{
  const s=example();
  for(const i of [8,12,16]){
    const d=s.days[day(i)];
    d.feeling='很饿';
    d.hungerHour=17;
    d.workouts=[{minutes:20,modes:['home']}];
  }
  const r=check(s);
  assert.equal(r.hunger.count,3);
  assert.equal(r.hunger.start,16);
  assert.match(r.training.habit,/3 天/);
  assert.match(r.context,/反馈很饿/);
  delete s.days[day(8)].hungerHour;
  assert.equal(check(s).hunger,undefined);
  s.days[day(8)].hungerHour=17;
  s.days[day(1)].workouts=Array(3).fill({minutes:15,time:'17:00'});
  assert.equal(check(s).usualTime,'');
  for(const i of [2,3])s.days[day(i)].workouts=[{minutes:15,time:'18:00'}];
  assert.equal(check(s).usualTime,'18 点左右');
  s.settings.ignoreHistory=true;
  const paused=check(s);
  assert.equal(paused.hunger,undefined);
  assert.equal(paused.usualTime,'');
  assert.equal(paused.training.habit,'');
  assert.doesNotMatch(paused.context,/反馈很饿/);
});
test('weekly coaching avoids trend claims on sparse weights and respects rest',()=>{
  const s=example();
  s.weights=[];
  assert.match(check(s).recap.summary,/称重还不够/);
  s.days[day(0)].restToday=true;
  assert.match(check(s).recap.nextStep,/休息/);
});
