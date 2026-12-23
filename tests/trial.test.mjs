import test from 'node:test';
import assert from 'node:assert/strict';
import {createTrial} from '../src/utils/trial.ts';
import {reviewPlan} from '../src/utils/adaptiveCoach.ts';
import {calcScienceProfile} from '../src/utils/science.ts';

const initial={version:3,days:{},weights:[],presets:[],settings:{waterTarget:0,stepsTarget:10000}};
test('trial provides fourteen completed days and a fresh partial diary, including leap day',()=>{
  const date='2028-03-01';
  const state=createTrial(initial,date);
  assert.equal(state.settings.profileMode,'guided');
  assert.equal(state.weights.length,15);
  assert.equal(state.days[date].dietLog,undefined);
  assert.equal(state.days[date].meals.length,1);
  assert.ok(state.days['2028-02-29'].meals.some(m=>m.time==='18:30'));
  for(const day of Object.values(state.days).slice(0,-1)){
    assert.ok(day.meals.every(m=>m.time && m.kcal>0));
    const total=day.meals.reduce((n,m)=>n+m.kcal,0);
    assert.ok(Math.abs(total-state.settings.kcalTarget)<30);
  }
  const ref=calcScienceProfile({...state.settings,weightKg:state.weights.at(-1).kg});
  const review=reviewPlan(state,date,ref.safeKcalMin,ref.tdee,ref.recommendedKcal);
  assert.equal(review.budgetReview.lowCount,0);
  assert.equal(review.quality.verifiedWeek,7);
  assert.equal(review.journey.recover,false);
});
test('starting a new trial discards edits, independent of the initial state',()=>{
  const date='2027-01-01';
  const first=createTrial(initial,date);
  first.days[date].meals.length=0;
  first.settings.kcalTarget=1;
  const fresh=createTrial(initial,date);
  assert.equal(fresh.days[date].meals.length,1);
  assert.notEqual(fresh.settings.kcalTarget,1);
  assert.deepEqual(initial.days,{});
  assert.equal(initial.settings.waterTarget,0);
  assert.equal(fresh.settings.aiApiKey,'');
  assert.equal(fresh.settings.visionApiKey,'');
});
