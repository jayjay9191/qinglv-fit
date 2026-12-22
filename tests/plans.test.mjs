import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calcScienceProfile,goalBounds} from '../src/utils/science.ts';
import {makePlan,menu,scenes,totals} from '../src/utils/plans.ts';

const base={age:26,heightCm:176,weightKg:85,targetWeight:75,sex:'male',pace:'gentle',activityFactor:1.375};
test('maintenance, target reached and budget bounds',()=>{
  const ref=calcScienceProfile(base);
  assert.equal(ref.bmr,1825);
  assert.equal(ref.waterBaseline,1700);
  assert.ok(ref.tdee-ref.recommendedKcal<=300);
  for(const patch of [{weightKg:71,targetWeight:65},{targetWeight:85},{pace:'maintain'}]){
    const m=calcScienceProfile({...base,...patch});
    assert.ok(m.recommendedKcal>=m.tdee);
    assert.ok(goalBounds(m).kcalTarget[0]>=m.tdee);
  }
  const small=calcScienceProfile({...base,age:45,sex:'female',weightKg:53,heightCm:160,activityFactor:1.2});
  assert.equal(small.waterBaseline,1500);
  assert.ok(small.recommendedKcal>=small.safeKcalMin);
});
test('calculate each meal independently from grams and verify the daily estimate across 30 combinations',()=>{
  for(const scene of Object.keys(scenes)){
    for(const [kcalTarget,proteinTarget] of [[1400,65],[1650,80],[1850,80],[2200,105],[2400,100],[2700,105]]){
      const plan=makePlan({scene,kcalTarget,proteinTarget,weeklyWorkoutTarget:3,foodBudget:'simple',experience:'new'},'2026-01-01');
      assert.equal(plan.mealPlan.length,4);
      for(const m of plan.mealPlan){
        assert.equal(m.kcal,Math.round(m.parts.reduce((sum,p)=>sum+p.kcalPer100g*p.grams/100,0)));
        assert.equal(m.protein,Math.round(m.parts.reduce((sum,p)=>sum+p.proteinPer100g*p.grams/100,0)*10)/10);
      }
      const t=totals(plan.mealPlan);
      assert.ok(t.kcal>=kcalTarget && t.kcal<=kcalTarget+30);
      assert.ok(Math.abs(t.protein-proteinTarget)<=5);
      assert.equal(plan.weekSchedule.filter(d=>d.minutes>0).length,3);
      assert.equal(plan.weekSchedule[0].modes[0],scene==='gym'?'gym':'home');
      assert.equal(plan.weekSchedule[0].minutes,15);
    }
  }
});
test('avoid selected foods and withhold impossible menus',()=>{
  const s={scene:'home',kcalTarget:2000,proteinTarget:95,avoidFoods:'牛奶、花生'};
  const list=menu(s);
  assert.equal(list.length,4);
  assert.doesNotMatch(JSON.stringify(list),/牛奶|花生/);
  assert.deepEqual(menu({...s,avoidFoods:'牛奶、豆浆'}),[]);
});
