import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewPlan } from '../src/utils/adaptiveCoach.ts';
import { makePlan } from '../src/utils/plans.ts';
import { backupJson, decodeBackup } from '../src/utils/backup.ts';

const date = i => new Date(Date.UTC(2028,1,10+i)).toISOString().slice(0,10);
const review = (s,i) => reviewPlan(s,date(i),1650,2400,2100);
function simulate(change=()=>{}) {
  const settings={profileMode:'guided',age:28,startWeight:85,targetWeight:70,heightCm:170,pace:'gentle',
    scene:'home',kcalTarget:2250,proteinTarget:100,waterTarget:2000,weeklyWorkoutTarget:2};
  let s={version:3,settings,days:{},presets:[],weights:[],activePlan:{...makePlan(settings,date(0)),startedOn:date(0)}};
  const reviews=[];
  for(let i=0;i<30;i++){
    const d={date:date(i),steps:8000,waterLogs:[],dietLog:'完整',cheatUsed:false,
      meals:['08:00','12:00','18:00'].map((time,j)=>({id:String(j),name:'套餐 400g',time,kcal:750,protein:35})),
      workouts:[1,4].includes(i%7)?[{id:'w',minutes:25,kcal:125,tags:[],time:'16:00',modes:['home']}]:[]};
    s.days[d.date]=d;
    s.weights.push({date:d.date,kg:85});
    change(s,d,i);
    s=decodeBackup(backupJson(s),settings,s);
    const r=review(s,i);
    assert.equal(r.journey.dayNo,i+1);
    const keys=r.weeksLog.flatMap(w=>w.days.map(day=>day.date));
    assert.equal(new Set(keys).size,28);
    assert.equal(keys[6],date(i-1));
    assert.equal(keys[21],date(i-28));
    assert.equal(s.settings.kcalTarget,2250);
    assert.ok((r.patch?.kcalTarget??2250)>=1650);
    reviews.push(r);
  }
  return reviews;
}
const cuts=rs=>rs.flatMap((r,i)=>r.budgetReview.budget<2250?[i+1]:[]);
test('30 days: stable month only offers an optional adjustment after 28 complete days',()=>{
  const rs=simulate();
  assert.deepEqual(cuts(rs),[29,30]);
  assert.equal(rs[29].weeksLog[1].days.some(d=>d.date==='2028-02-29'),true);
});
test('30 days: missing weights, normal loss, training interruption and maintenance never trigger a cut',()=>{
  for(const scenario of [
    (s,d,i)=>{if(i>=15&&i<23)s.weights.pop()},
    (s,d,i)=>{s.weights.at(-1).kg=85-i*0.06},
    (s,d,i)=>{if(i>17)d.workouts=[]},
    s=>{s.settings.pace='maintain'},
    (s,d,i)=>{if(i===24)d.dietLog='漏记'},
    (s,d,i)=>{if(i===23)d.meals[0].parts=[{name:'米饭',grams:100,kcalPer100g:116,proteinPer100g:3,fatPer100g:0,carbPer100g:25,uncertain:true}]},
    (s,d,i)=>{if(i===23)d.brief={label:'外食聚餐'}},
    (s,d,i)=>{if(i===27)d.poorSleep=true},
    (s,d,i)=>{if(i>19)d.steps=3000},
  ])assert.deepEqual(cuts(simulate(scenario)),[],String(scenario));
});
test('30 days: two completely unlogged days at the end cannot look like adherence',()=>{
  assert.deepEqual(cuts(simulate((s,d,i)=>{if(i===26||i===27)d.meals=[]})),[]);
});
test('30 days: unconfirmed meals cannot hide a mismatch between confirmed intake and plan',()=>{
  const rs=simulate((s,d,i)=>{
    if(i===21||i===28){delete d.dietLog;d.meals[0].kcal=0;d.meals[1].kcal=600}
    else d.meals[0].kcal=900;
  });
  assert.deepEqual(cuts(rs),[]);
});
test('30 days: a recent plan review keeps the budget on hold across the month boundary',()=>{
  const rs=simulate((s,d,i)=>{if(i===19)s.activePlan.reviewedOn=d.date});
  assert.equal(rs[19].journey.remaining,7);
  assert.equal(rs[25].held,true);
  assert.equal(rs[26].held,false);
  assert.deepEqual(cuts(rs),[]);
});
test('30 days: rapid weight loss prevents a cut and pauses strength increases',()=>{
  const rs=simulate((s,d,i)=>{s.weights.at(-1).kg=85-i*.19});
  assert.ok(rs.at(-1).journey.fast);
  assert.deepEqual(cuts(rs),[]);
  assert.equal(rs.at(-1).strength.some(x=>x.advance),false);
});
import { monthChart } from '../src/utils/monthChart.ts';
import { weightTrend } from '../src/utils/science.ts';

test('30 days: calendar gaps stay empty and the leap day can be selected',()=>{
  const input=Array.from({length:32},(_,i)=>({date:date(i-1),kg:85-i*.05}))
    .filter(w=>w.date<date(12)||w.date>date(17));
  const chart=monthChart(weightTrend(input).points,date(29));
  assert.equal(chart.coords.length,24);
  assert.equal(chart.paths.length,2);
  assert.equal(chart.missing,6);
  assert.equal(chart.closest(14+19*272/29).date,'2028-02-29');
  assert.equal(chart.coords.at(-1).date,date(29));
  assert.equal(monthChart(weightTrend([{date:date(-1),kg:82}]).points,date(29)),null);
});

test('30 days: calibration needs four elapsed weeks, not a partial first week',()=>{
  const reviews=simulate();
  assert.equal(reviews.findIndex(r=>r.energy.confirmedEstimate),28);
  assert.equal(reviews.findIndex(r=>r.journey.flat),28);
});

test('30 days: return to strength training after a two-week interruption starts light',()=>{
  const reviews=simulate((s,d,i)=>{
    if(i>=14)d.workouts=[];
    for(const w of d.workouts){
      w.effort='轻松';
      w.lifts=[{name:'臀桥',kg:0,reps:12,sets:2}];
    }
  });
  assert.equal(reviews.at(-1).strength[0].action,'轻量重启');
  assert.equal(reviews.at(-1).strength[0].advance,false);
});

test('30 days: an old waist reading before the plan is excluded from comparisons',()=>{
  const reviews=simulate((s,d,i)=>{
    if(i===0)s.days[date(-1)]={...d,date:date(-1),waist:95};
    if(i===14)d.waist=91;
  });
  assert.equal(reviews[14].quality.waistDelta,null);
});
test('30 days: unconfirmed dinner gap, single rebound and slow progress never cut the budget',()=>{
  for(const scenario of [
    (s,d,i)=>{if(i===27){d.meals.pop();delete d.dietLog}},
    (s,d,i)=>{if(i===27)s.weights.at(-1).kg=87},
    (s,d,i)=>{s.weights.at(-1).kg=i<8?85.3:i<15?85.15:85},
  ])assert.deepEqual(cuts(simulate(scenario)),[],String(scenario));
});
test('30 days: two verified meals are valid and correcting a gap reopens review',()=>{
  assert.deepEqual(cuts(simulate((s,d)=>{d.meals.pop();d.meals[1].kcal=1500})),[29,30]);
  assert.deepEqual(cuts(simulate((s,d,i)=>{
    if(i===27){d.meals.pop();delete d.dietLog}
    if(i===29){s.days[date(27)].meals=d.meals;s.days[date(27)].dietLog='完整'}
  })),[30]);
});
