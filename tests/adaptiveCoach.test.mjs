import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewPlan } from '../src/utils/adaptiveCoach.ts';

const date = '2026-03-10';
const review = state => reviewPlan(state, date, 1500);
function fixture() {
  const state = {
    settings: { age: 22, kcalTarget: 1800, proteinTarget: 110, weeklyWorkoutTarget: 3 },
    activePlan: {
      mealPlan: [{ slot: '午餐', suggestion: '原餐', kcal: 560, protein: 30 }],
      weekSchedule: [{ day: '周二', title: '慢跑', modes: ['outdoor'], minutes: 45 },
        { day: '周三', title: '休息', modes: [], minutes: 0 }],
    },
    days: {}, weights: [],
  };
  for (let i = 0; i <= 14; i++) {
    const key = new Date(Date.parse(date) - i * 86400000).toISOString().slice(0, 10);
    state.weights.push({ date: key, kg: i === 0 ? 120 : i > 7 ? 81.2 : 80 });
    state.days[key] = {
      meals: [{ time: '12:00', kcal: 560, protein: 40, name: '鱼肉饭 400g' },
        { time: '18:00', kcal: 1150, protein: 55, name: '其他' }],
      workouts: [1, 3, 8, 10].includes(i) ? [{ minutes: i < 7 ? 20 : 30 }] : [],
    };
  }
  return state;
}

test('two windows across month boundary, excluding today, preserve rest and original plan', () => {
  const state = fixture();
  const { patch, rows } = review(state);
  assert.equal(rows[1].value, '-1.20 kg');
  assert.equal(patch.kcalTarget, 1900);
  assert.equal(patch.mealPlan[0].protein, 40);
  assert.deepEqual(patch.weekSchedule.map(d => d.minutes), [25, 0]);
  assert.equal(state.activePlan.weekSchedule[0].minutes, 45);
});

test('no calorie adjustment on sparse, demo, same-time, or cheat logs', () => {
  for (const kind of ['demo', 'same', 'cheat', 'single']) {
    const state = fixture();
    for (const day of Object.values(state.days)) {
      if (kind === 'demo') day.meals[1].demo = true;
      if (kind === 'same') day.meals[1].time = '12:00';
      if (kind === 'cheat') day.cheatUsed = true;
      if (kind === 'single') day.meals.pop();
    }
    assert.equal(review(state).patch?.kcalTarget, undefined);
    assert.equal(review(state).patch?.mealPlan, undefined);
  }
});

test('duplicate weigh-ins, minors, cooldown and floor', () => {
  const state = fixture();
  state.weights = Array(7).fill(state.weights[1]);
  assert.equal(review(state).rows[1].value, '待补称重');
  assert.equal(review(state).patch?.kcalTarget, undefined);
  state.settings.kcalTarget = 1200;
  assert.equal(review(state).patch.kcalTarget, 1500);
  state.activePlan.reviewedOn = '2026-03-04';
  assert.equal(review(state).patch, undefined);
  state.activePlan.reviewedOn = '2026-03-03';
  assert.equal(review(state).held, false);
  state.settings.age = 17;
  assert.equal(review(state).patch, undefined);
});

test('no reduction for plateau or missing workouts', () => {
  const state = fixture();
  state.weights.forEach(w => { w.kg = 80; });
  Object.values(state.days).forEach(d => { d.workouts = []; });
  assert.equal(review(state).patch?.kcalTarget, undefined);
  assert.equal(review(state).patch?.weekSchedule, undefined);
});

test('review evidence matches eligibility across the month boundary', () => {
  const state = fixture();
  state.days['2026-03-09'].cheatUsed = true;
  state.days['2026-03-08'].meals[0].time = '';
  state.days['2026-03-07'].meals[1].demo = true;
  delete state.days['2026-03-06'];
  const result = review(state);
  assert.deepEqual(result.ranges, ['02/24','03/03']);
  assert.deepEqual(result.evidence[0].values.slice(-4), ['—','单次','单次','弹性']);
  assert.equal(result.evidence[1].values.at(-1),'80');
  assert.equal(result.evidence[2].values.at(-1),'20');
  assert.equal(result.patch?.kcalTarget,undefined);
});

test('out of scope profiles do not receive automatic proposals', ()=>{
  const state=fixture();
  state.settings.age=65;
  assert.equal(review(state).patch,undefined);
});

test('复盘可核对单餐日，不用空白日、今天或明确漏记日代替',()=>{
  const state=fixture();
  const yesterday=state.days['2026-03-09'];
  yesterday.meals.pop();
  state.days['2026-03-08'].meals=[];
  assert.equal(review(state).quality.auditDay,'2026-03-09');
  yesterday.dietLog='漏记';
  assert.equal(review(state).quality.auditDay,undefined);
  yesterday.dietLog='完整';
  assert.equal(review(state).quality.auditDay,undefined);
  assert.equal(review(state).quality.verifiedWeek,0);
});
