import test from 'node:test';
import assert from 'node:assert/strict';
import { customNutrition, newestMeals, portionBase, restoreRow, scaleMeal, mealSnapshot, undoMeal } from '../src/utils/diary.ts';
import { diarySuggestions } from '../src/utils/mealMemory.ts';

const meal = { id:'b', time:'12:05', name:'荞麦面 350g', kcal:520, protein:24, fat:16, carb:70 };
const before = { meals:[{...meal,id:'a',time:'18:00'},meal], dietLog:'完整' };

test('backfill sorts by meal time without changing storage order',()=>{
  const list=[meal,before.meals[0]];
  assert.equal(newestMeals(list)[0].id,'a');
  assert.equal(list[0].id,'b');
});
test('same-time records keep their original order and legacy missing times come last',()=>{
  assert.deepEqual(newestMeals([{},meal,{...meal,id:'c'}]).map(m=>m.id),['b','c',undefined]);
});
test('recent meals use the latest serving for duplicate names',()=>{
  const date='2026-10-10';
  const {recentMeals}=diarySuggestions({[date]:{meals:[meal,before.meals[0]]}},date);
  assert.equal(recentMeals[0].id,'a');
});
test('restore deletion in place with its full-day confirmation',()=>{
  const after={meals:before.meals.slice(0,1), steps:400};
  assert.deepEqual(undoMeal(after,mealSnapshot(before,'b')),{...before,steps:400});
});
test('undo addition does not replace new feedback',()=>{
  const after={meals:[{...meal,id:'c'},before.meals[0],{...meal,fullness:'刚好'}]};
  const restored=undoMeal(after,mealSnapshot(before,'c'));
  assert.equal(restored.dietLog,'完整');
  assert.equal(restored.meals[1].fullness,'刚好');
});
test('undo edit respects a later incomplete-day or brief check-in',()=>{
  const after={meals:[before.meals[0],{...meal,kcal:200,fullness:'还饿'}]};
  const restored=undoMeal({...after,dietLog:'漏记'},mealSnapshot(before,'b'));
  assert.equal(restored.dietLog,'漏记');
  assert.equal(restored.meals[1].fullness,'还饿');
  assert.equal(restored.meals[1].kcal,520);
  assert.equal(undoMeal({...after,brief:{label:'记不清了'}},mealSnapshot(before,'b')).dietLog,undefined);
});
test('half serving scales all nutrients with the saved base',()=>{
  assert.deepEqual(scaleMeal(meal,175),{name:'荞麦面 175g',kcal:260,protein:12,carb:35,fat:8});
  assert.equal(scaleMeal(meal,350).kcal,520);
});
test('ambiguous portions and invalid gram values never trigger a conversion',()=>{
  assert.equal(portionBase('牛肉100g + 米饭 150g'),null);
  assert.equal(portionBase('一份炒面'),null);
  assert.equal(scaleMeal(meal,0),undefined);
  assert.equal(scaleMeal(meal,0.5),undefined);
});
test('custom input rejects missing grams, negative amounts and nonfinite entries',()=>{
  for(const args of [['','300','12'],['175','300','-1'],['175','300','200'],['10','1e400','1']])
    assert.equal(typeof customNutrition(...args),'string');
});
test('custom portions retain a non-round gram weight and round once on save',()=>{
  assert.deepEqual(customNutrition('175','299.8','15.15'),{grams:175,kcal:300,protein:15.2});
});

test('consecutive edits: undo B retains edited A and never re-confirms the day',()=>{
  const first={...before,meals:[{...before.meals[0],kcal:123},meal],dietLog:undefined};
  const snapshot=mealSnapshot(first,'b');
  const second={...first,meals:[first.meals[0],{...meal,kcal:250}],steps:500};
  const restored=undoMeal(second,snapshot);
  assert.deepEqual(restored,{...first,steps:500});
  assert.ok(!('meals' in snapshot));
});
test('consecutive deletes: undo B does not resurrect A',()=>{
  const first={meals:[meal],dietLog:undefined};
  const second={meals:[],steps:800};
  assert.deepEqual(undoMeal(second,mealSnapshot(first,'b')),{...first,steps:800});
});

test('恢复餐食后，不能沿用删除之后才做的全天确认',()=>{
  const snapshot=mealSnapshot({...before,dietLog:undefined},'b');
  const day={meals:[before.meals[0]],dietLog:'完整'};
  assert.equal(undoMeal(day,snapshot).dietLog,undefined);
  assert.equal(undoMeal(day,mealSnapshot({...before,dietLog:undefined},'a')).dietLog,undefined);
  assert.equal(undoMeal(day,mealSnapshot({...before,meals:[{...meal,demo:true}]},'b')).dietLog,'完整');
});

test('饮水与训练恢复原顺序，保留期间新增和删除的记录，不重复插入',()=>{
  const [a,b,c,d,e]='abcde'.split('').map(id=>({id}));
  const original=[a,b,c,d];
  assert.deepEqual(restoreRow(original,[a,c,d],'b'),original);
  assert.deepEqual(restoreRow(original,[e,a,d],'b'),[e,a,b,d]);
  assert.deepEqual(restoreRow(original,[c,d],'b'),[b,c,d]);
  assert.deepEqual(restoreRow(original,[a,b,c],'d'),original);
  assert.equal(restoreRow(original,original,'b'),original);
});
