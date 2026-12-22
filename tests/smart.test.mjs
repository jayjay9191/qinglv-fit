import test from 'node:test';
import assert from 'node:assert/strict';
import {progression} from '../src/utils/progression.ts';
import {appendSet,validDraft,nextExercise,totalSets} from '../src/utils/strength.ts';
import {calibrateEnergy} from '../src/utils/science.ts';
import {reviewPlan} from '../src/utils/adaptiveCoach.ts';

const date='2026-03-30';
const day=i=>new Date(Date.parse(date)-i*86400000).toISOString().slice(0,10);
function state(){
  const s={settings:{age:26,pace:'gentle',heightCm:175,targetWeight:75,kcalTarget:2100,proteinTarget:100,weeklyWorkoutTarget:2},
    activePlan:{weekSchedule:[],mealPlan:[]},days:{},weights:[]};
  for(let i=1;i<=28;i++){
    s.days[day(i)]={workouts:[],meals:['07','12','18'].map(hour=>({time:hour+':00',name:'简餐',kcal:700,protein:35}))};
    s.weights.push({date:day(i),kg:85});
  }
  return s;
}
const lift=(reps,kg=20,reserve)=>({name:'腿举',sets:1,reps,kg,reserve});
const workout=(s,i,...lifts)=>s.days[day(i)].workouts=[{effort:'轻松',minutes:20,lifts}];
const result=s=>progression(s,date,'');
const check=s=>reviewPlan(s,date,1600,2400);
test('machine 0 kg never progresses and cannot be logged in guided sets',()=>{
  const s=state();
  for(const i of [3,8])workout(s,i,lift(9,0));
  assert.equal(result(s).results[0].action,'核对负重');
  const draft={names:['腿举'],rounds:1,completed:[],restUntil:0};
  assert.equal(appendSet(draft,'腿举',9,0,200),draft);
});
test('increase from 9+9 to 9+10 blocks other increases for seven days',()=>{
  const s=state();
  workout(s,8,{...lift(9),sets:2});
  workout(s,3,lift(9),lift(10));
  assert.equal(result(s).increased,true);
  assert.equal(result(s).results[0].action,'观察一周');
  assert.equal(progression(s,day(-4),'').increased,false);
});
test('hard set overrides easy session, stops extra sets, survives JSON and blocks weekly increase',()=>{
  const s=state();
  for(const i of [3,8])workout(s,i,lift(9));
  workout(s,1,lift(9,20,'变形'));
  assert.equal(check(s).journey.recover,true);
  assert.equal(check(s).strength[0].action,'先减量');
  assert.match(check(s).context,/变形/);
  const d=appendSet({mode:'gym',started:1,goalMinutes:20,names:['腿举','坐姿划船'],rounds:2,completed:[],restUntil:0},'腿举',9,20,100,'0–1');
  assert.equal(totalSets(d),3);
  assert.equal(nextExercise(d),'坐姿划船');
  assert.ok(validDraft(JSON.parse(JSON.stringify(d))));
  d.completed[0].reserve='invalid';
  assert.ok(!validDraft(d));
});
test('two drops with same load and set count warrant recovery, different loads do not',()=>{
  const s=state();
  workout(s,9,lift(12));workout(s,5,lift(10));workout(s,1,lift(8));
  assert.equal(check(s).strength[0].action,'减量恢复');
  assert.equal(check(s).journey.recover,true);
  assert.equal(reviewPlan(s,day(-2),1600,2400).journey.recover,false);
  workout(s,1,lift(8,25));
  assert.equal(result(s).declining,false);
});
test('four completed weeks calibrate conservatively, reject missing days, abnormal swings or future data',()=>{
  const s=state();
  assert.equal(check(s).energy.estimated,2310);
  for(const i of [6,8,10,12])s.days[day(i)].meals[0].demo=true;
  assert.equal(check(s).energy.live,false);
  assert.equal(check(s).energy.days,17);
  s.weights.push({date:day(-1),kg:300});
  assert.equal(check(s).energy.estimated,2400);
  assert.equal(calibrateEnergy(2400,1600,[85,82,85,85],Array(21).fill(2100)).live,false);
  assert.equal(calibrateEnergy(2400,1600,[85,85,85,85],Array(21).fill(1850)).estimated,2250);
});
test('confirmed maintenance enters consolidation, needs stable data then maintains',()=>{
  const s=state();
  s.settings.pace='maintain';
  s.activePlan.maintenanceSince=day(7);
  assert.equal(check(s).journey.phase,'巩固期');
  s.activePlan.maintenanceSince=day(14);
  assert.equal(check(s).journey.phase,'维持期');
  s.weights.splice(0,6);
  assert.equal(check(s).journey.phase,'巩固期');
});
